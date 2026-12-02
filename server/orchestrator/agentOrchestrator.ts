import type {Content} from '@google/genai';
import type {
  AgentChatRequest,
  AgentChatResponse,
  AgentIntent,
  Amenity,
  GroundedMapPlace,
  ModelTier,
  PendingApproval,
  RoutedAgent,
  StopCategory,
} from '../../shared/types.js';
import type {FamilyTravelDatabase} from '../db/database.js';
import {
  evaluateInputGuardrails,
  evaluateOutputGuardrails,
} from '../guardrails/securityGuardrails.js';
import type {MemoryManager, SessionContext} from '../memory/memoryManager.js';
import type {VectorMemoryStore} from '../memory/vectorStore.js';
import {createLogger} from '../observability/logger.js';
import {
  recordInteractionOutcome,
  resolveTraceId,
  withSpan,
  type OutcomeStatus,
} from '../observability/telemetry.js';
import {
  executeRegisteredTool,
  getToolDeclarations,
} from '../tools/registry.js';
import type {ToolExecutionContext} from '../tools/toolTypes.js';
import type {ModelRouter} from './modelRouter.js';
import {
  CARE_PLANNER_SPECIALIST_PROMPT,
  INTENT_ROUTER_SYSTEM_PROMPT,
  LIVE_MAPS_SCOUT_PROMPT,
  SYNTHESIZER_SYSTEM_PROMPT,
} from './prompts.js';

const logger = createLogger('agent_orchestrator');
const MAX_TOOL_ITERATIONS = 4;

export interface RouteDecision {
  readonly intent: AgentIntent;
  readonly complexity: 'low' | 'high';
  readonly needsLiveMaps: boolean;
  readonly needsLocalTools: boolean;
  readonly targetCity: string;
}

interface RawGroundingChunk {
  readonly maps?: {
    readonly title?: string;
    readonly uri?: string;
    readonly placeId?: string;
  };
}

/** Deterministic intent classifier used offline and as a fast sanity fallback. */
export function classifyIntentHeuristically(
  message: string,
  cityHint: string | undefined,
  knownCities: readonly string[],
): RouteDecision {
  const lower = message.toLowerCase();

  const mentionedKnownCity = knownCities.find((city) =>
    lower.includes(city.toLowerCase()),
  );
  const targetCity = mentionedKnownCity ?? cityHint?.trim() ?? '';

  const mentionsUnknownDestination =
    /\b(?:in|near|around|at)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/.test(
      message,
    ) && !mentionedKnownCity;

  if (
    /\b(?:pack|packing|checklist|bring|diaper bag|ready to go|forgot)\b/.test(
      lower,
    )
  ) {
    return {
      intent: 'packing_audit',
      complexity: 'low',
      needsLiveMaps: false,
      needsLocalTools: true,
      targetCity,
    };
  }

  if (
    /\b(?:remember|keep in mind|note that|my baby is|allergic to|naps at|we use a)\b/.test(
      lower,
    )
  ) {
    return {
      intent: 'memory_preference',
      complexity: 'low',
      needsLiveMaps: false,
      needsLocalTools: true,
      targetCity,
    };
  }

  if (
    /\b(?:itinerary|day plan|schedule|rhythm|balance|pit stop|reorder|plan a day|plan my morning|back-to-back)\b/.test(
      lower,
    )
  ) {
    return {
      intent: 'itinerary_planning',
      complexity: 'high',
      needsLiveMaps: mentionsUnknownDestination,
      needsLocalTools: true,
      targetCity,
    };
  }

  if (
    /\b(?:urgent|right now|emergency nursing|crying|hungry now|nearest mother room|need a mother room|need a changing table)\b/.test(
      lower,
    )
  ) {
    return {
      intent: 'urgent_care',
      complexity: 'low',
      needsLiveMaps: mentionsUnknownDestination,
      needsLocalTools: true,
      targetCity,
    };
  }

  if (
    mentionsUnknownDestination ||
    /\b(?:google maps|near me|nearby|live|find places|shibuya|paris|kyoto|airport terminal)\b/.test(
      lower,
    )
  ) {
    return {
      intent: 'live_maps_discovery',
      complexity: 'low',
      needsLiveMaps: true,
      needsLocalTools: Boolean(mentionedKnownCity),
      targetCity,
    };
  }

  return {
    intent: 'general_help',
    complexity: 'low',
    needsLiveMaps: false,
    needsLocalTools: true,
    targetCity,
  };
}

/** Selects the optimal Gemini model tier based on classified intent and complexity. */
export function selectModelTier(
  decision: RouteDecision,
): Exclude<ModelTier, 'deterministic'> {
  if (
    decision.complexity === 'high' ||
    decision.intent === 'itinerary_planning'
  ) {
    return 'reasoning';
  }
  if (
    decision.intent === 'packing_audit' ||
    decision.intent === 'memory_preference'
  ) {
    return 'fast';
  }
  return 'balanced';
}

function buildContextPreamble(
  ctx: SessionContext,
  cityHint?: string,
): string {
  const parts: string[] = [];
  if (cityHint?.trim()) {
    parts.push(`Active city filter: ${cityHint.trim()}`);
  }
  if (ctx.summary) {
    parts.push(`Compacted earlier session summary:\n${ctx.summary}`);
  }
  if (ctx.recalledMemories.length > 0) {
    const memLines = ctx.recalledMemories
      .map((m) => `- [${m.category}] ${m.fact}`)
      .join('\n');
    parts.push(`Recalled durable family preferences:\n${memLines}`);
  }
  if (ctx.recentMessages.length > 0) {
    const historyLines = ctx.recentMessages
      .map((m) => `${m.role === 'user' ? 'Parent' : 'Assistant'}: ${m.content}`)
      .join('\n');
    parts.push(`Recent conversation turns:\n${historyLines}`);
  }
  return parts.join('\n\n');
}

function inferStopDraftFromMapPlace(
  place: GroundedMapPlace,
  query: string,
  city: string,
): Record<string, unknown> {
  const lower = `${place.title} ${query}`.toLowerCase();
  let category: StopCategory = 'rest_stop';
  const amenities: Amenity[] = ['stroller_accessible'];

  if (
    lower.includes('nursing') ||
    lower.includes('mother') ||
    lower.includes('baby room') ||
    lower.includes('nursery')
  ) {
    category = 'mother_room';
    amenities.push('nursing_room', 'changing_table', 'quiet_space');
  } else if (
    lower.includes('park') ||
    lower.includes('garden') ||
    lower.includes('aquarium') ||
    lower.includes('museum')
  ) {
    category = 'baby_sight';
    amenities.push('changing_table', 'elevator');
  } else {
    amenities.push('changing_table');
  }

  if (
    lower.includes('cafe') ||
    lower.includes('high chair') ||
    lower.includes('snack') ||
    lower.includes('restaurant')
  ) {
    amenities.push('high_chair', 'baby_cafe');
  }

  return {
    name: place.title,
    city: city || 'My Trip',
    neighborhood: 'Discovered via Google Maps',
    category,
    summary: `Grounded via Google Maps for "${query.slice(0, 80)}".`,
    accessNotes: 'Open in Google Maps for live step-free entry & hours.',
    hours: 'Check Google Maps hours',
    ageRange: '0-24 months',
    calmLevel: 'moderate',
    amenities: Array.from(new Set(amenities)),
    mapsUri: place.uri,
  };
}

/**
 * Multi-agent orchestrator coordinating guardrails, intent routing, dynamic
 * model selection, custom function-calling tools, Google Maps grounding,
 * Human-in-the-Loop approvals, semantic vector memory, and OTel observability.
 */
export class AgentOrchestrator {
  constructor(
    private readonly db: FamilyTravelDatabase,
    private readonly vectorStore: VectorMemoryStore,
    private readonly memoryManager: MemoryManager,
    private readonly modelRouter: ModelRouter,
  ) {}

  async handleChat(request: AgentChatRequest): Promise<AgentChatResponse> {
    const startMs = Date.now();
    const sessionId = request.sessionId.trim() || 'default-session';

    return withSpan(
      'agent.orchestrator.handle_chat',
      {
        'app.session_id': sessionId,
        'app.city_hint': request.cityHint ?? '',
      },
      async (rootSpan) => {
        const traceId = resolveTraceId(rootSpan);
        const toolsInvoked: string[] = [];
        const proposedApprovals: PendingApproval[] = [];
        let groundedPlaces: GroundedMapPlace[] = [];
        let inputTokens = 0;
        let outputTokens = 0;

        // 1. Input Security & Pediatric Medical Safety Guardrails
        const verdict = evaluateInputGuardrails(request.message);
        if (!verdict.allowed) {
          const isMedical = verdict.action === 'medical_emergency_redirect';
          const intent: AgentIntent = isMedical
            ? 'medical_emergency'
            : 'blocked_security';
          const outcomeStatus: OutcomeStatus = isMedical
            ? 'medical_safety_notice'
            : 'blocked_security';
          const latencyMs = Date.now() - startMs;

          recordInteractionOutcome(this.db, {
            traceId,
            sessionId,
            userPromptPreview: request.message,
            classifiedIntent: intent,
            routedAgent: 'safety_guardrail',
            modelTier: 'deterministic',
            modelUsed: 'guardrail-engine',
            toolsInvoked: [],
            guardrailAction: verdict.action,
            hitlProposedCount: 0,
            outcomeStatus,
            latencyMs,
            inputTokens: 0,
            outputTokens: 0,
            piiRedactedCount: verdict.piiRedactedCount,
          });

          return {
            sessionId,
            traceId,
            reply: verdict.safeResponse,
            intent,
            routedAgent: 'safety_guardrail',
            modelUsed: 'guardrail-engine',
            modelTier: 'deterministic',
            toolsInvoked: [],
            groundedPlaces: [],
            pendingApprovals: [],
            recalledMemories: [],
            guardrailNotice: verdict.reason,
            historyCompacted: false,
            latencyMs,
          };
        }

        const sanitizedMessage = verdict.sanitizedMessage;

        // 2. Load persistent session history, compacted summary & semantic vector memories
        const sessionCtx = await this.memoryManager.loadSessionContext(
          sessionId,
          sanitizedMessage,
        );
        const recalledMemories = sessionCtx.recalledMemories.map((m) => m.fact);

        // 3. Intent Router Agent (fast model tier with deterministic fallback)
        const knownCities = this.db.listStops().availableCities;
        const routeDecision = await this.routeIntent(
          sanitizedMessage,
          request.cityHint,
          knownCities,
        );
        const targetTier = selectModelTier(routeDecision);
        rootSpan.setAttribute('agent.intent', routeDecision.intent);
        rootSpan.setAttribute('agent.model_tier', targetTier);

        const toolCtx: ToolExecutionContext = {
          sessionId,
          traceId,
          db: this.db,
          vectorStore: this.vectorStore,
          proposedApprovals,
        };

        let rawReply = '';
        let routedAgent: RoutedAgent = 'care_planner_specialist';
        let modelUsed = 'deterministic-tool-runner';
        let modelTier: ModelTier = 'deterministic';
        let outcomeStatus: OutcomeStatus = 'success';

        // 4. Multi-Agent Specialist Dispatch
        if (this.modelRouter.isLiveEnabled()) {
          try {
            const preamble = buildContextPreamble(
              sessionCtx,
              routeDecision.targetCity || request.cityHint,
            );
            const runLocal = routeDecision.needsLocalTools;
            const runMaps = routeDecision.needsLiveMaps;

            if (runLocal && runMaps) {
              routedAgent = 'multi_agent_synthesizer';
              const [localRes, mapsRes] = await Promise.all([
                this.runCarePlannerSpecialist(
                  sanitizedMessage,
                  preamble,
                  targetTier,
                  toolCtx,
                  toolsInvoked,
                ),
                this.runLiveMapsScout(
                  sanitizedMessage,
                  routeDecision.targetCity || request.cityHint || '',
                  request.coordinates,
                  toolCtx,
                ),
              ]);
              groundedPlaces = [...mapsRes.places];
              inputTokens += localRes.inputTokens + mapsRes.inputTokens;
              outputTokens += localRes.outputTokens + mapsRes.outputTokens;

              const synthesized = await this.modelRouter.generateText({
                tier: 'balanced',
                systemInstruction: SYNTHESIZER_SYSTEM_PROMPT,
                prompt: `Parent asked: ${sanitizedMessage}\n\nCare & Planner Specialist:\n${localRes.text}\n\nLive Maps Scout:\n${mapsRes.text}`,
              });
              rawReply = synthesized.text;
              modelUsed = `${localRes.modelUsed} + ${mapsRes.modelUsed}`;
              modelTier = localRes.tier;
              inputTokens += synthesized.inputTokens;
              outputTokens += synthesized.outputTokens;
            } else if (runMaps) {
              routedAgent = 'live_maps_scout';
              const mapsRes = await this.runLiveMapsScout(
                sanitizedMessage,
                routeDecision.targetCity || request.cityHint || '',
                request.coordinates,
                toolCtx,
              );
              rawReply = mapsRes.text;
              groundedPlaces = [...mapsRes.places];
              modelUsed = mapsRes.modelUsed;
              modelTier = mapsRes.tier;
              inputTokens += mapsRes.inputTokens;
              outputTokens += mapsRes.outputTokens;
            } else {
              routedAgent = 'care_planner_specialist';
              const localRes = await this.runCarePlannerSpecialist(
                sanitizedMessage,
                preamble,
                targetTier,
                toolCtx,
                toolsInvoked,
              );
              rawReply = localRes.text;
              modelUsed = localRes.modelUsed;
              modelTier = localRes.tier;
              inputTokens += localRes.inputTokens;
              outputTokens += localRes.outputTokens;
            }
          } catch (err) {
            logger.error('live_orchestration_failed_using_fallback', {
              sessionId,
              traceId,
              metadata: {
                error: err instanceof Error ? err.message : String(err),
              },
            });
            outcomeStatus = 'fallback';
            routedAgent = 'offline_fallback';
            rawReply = await this.runDeterministicToolFallback(
              sanitizedMessage,
              routeDecision,
              toolCtx,
              toolsInvoked,
              recalledMemories,
            );
          }
        } else {
          // Offline / CI / no-key mode: executes real custom tools + HITL + memory deterministically
          outcomeStatus = 'fallback';
          routedAgent = 'offline_fallback';
          rawReply = await this.runDeterministicToolFallback(
            sanitizedMessage,
            routeDecision,
            toolCtx,
            toolsInvoked,
            recalledMemories,
          );
        }

        // 5. Output Guardrails & PII Scrubbing
        const outputCheck = evaluateOutputGuardrails(rawReply);
        const finalReply =
          outputCheck.safeText ||
          'I am here to help you find calm mother rooms, high-chair cafes, and stroller-smooth sights.';

        // 6. Persist conversation turn & schedule async background memory + compaction
        this.memoryManager.recordTurn(sessionId, sanitizedMessage, finalReply);
        const preCompactionActive = this.db.getActiveMessages(sessionId).length;
        this.memoryManager.scheduleAsyncMaintenance(
          sessionId,
          sanitizedMessage,
          traceId,
        );

        const latencyMs = Date.now() - startMs;
        recordInteractionOutcome(this.db, {
          traceId,
          sessionId,
          userPromptPreview: sanitizedMessage,
          classifiedIntent: routeDecision.intent,
          routedAgent,
          modelTier,
          modelUsed,
          toolsInvoked,
          guardrailAction: verdict.action,
          hitlProposedCount: proposedApprovals.length,
          outcomeStatus,
          latencyMs,
          inputTokens,
          outputTokens,
          piiRedactedCount:
            verdict.piiRedactedCount + outputCheck.redactionCount,
        });

        return {
          sessionId,
          traceId,
          reply: finalReply,
          intent: routeDecision.intent,
          routedAgent,
          modelUsed,
          modelTier,
          toolsInvoked,
          groundedPlaces,
          pendingApprovals: proposedApprovals,
          recalledMemories,
          historyCompacted: preCompactionActive > 8,
          latencyMs,
        };
      },
    );
  }

  private async routeIntent(
    message: string,
    cityHint: string | undefined,
    knownCities: readonly string[],
  ): Promise<RouteDecision> {
    const heuristic = classifyIntentHeuristically(
      message,
      cityHint,
      knownCities,
    );

    if (!this.modelRouter.isLiveEnabled()) {
      return heuristic;
    }

    return withSpan('agent.intent_router', {}, async () => {
      try {
        const res = await this.modelRouter.generateText({
          tier: 'fast',
          systemInstruction: INTENT_ROUTER_SYSTEM_PROMPT,
          prompt: `Known curated cities: ${knownCities.join(', ')}\nActive city filter: ${cityHint || 'none'}\nParent message: ${message}`,
          jsonMode: true,
        });
        const parsed = JSON.parse(res.text) as Partial<RouteDecision>;
        if (parsed.intent) {
          return {
            intent: parsed.intent,
            complexity: parsed.complexity === 'high' ? 'high' : 'low',
            needsLiveMaps: Boolean(parsed.needsLiveMaps),
            needsLocalTools: parsed.needsLocalTools !== false,
            targetCity:
              typeof parsed.targetCity === 'string' && parsed.targetCity.trim()
                ? parsed.targetCity.trim()
                : heuristic.targetCity,
          };
        }
      } catch {
        // Fallback smoothly to deterministic heuristic router.
      }
      return heuristic;
    });
  }

  private async runCarePlannerSpecialist(
    message: string,
    preamble: string,
    tier: Exclude<ModelTier, 'deterministic'>,
    toolCtx: ToolExecutionContext,
    toolsInvoked: string[],
  ): Promise<{
    readonly text: string;
    readonly modelUsed: string;
    readonly tier: ModelTier;
    readonly inputTokens: number;
    readonly outputTokens: number;
  }> {
    return withSpan(
      'agent.care_planner_specialist',
      {'agent.requested_tier': tier},
      async () => {
        const contents: Content[] = [
          {
            role: 'user',
            parts: [
              {
                text: preamble
                  ? `${preamble}\n\nCurrent parent request: ${message}`
                  : message,
              },
            ],
          },
        ];

        let totalIn = 0;
        let totalOut = 0;
        let lastModel = this.modelRouter.resolveModelName(tier);
        let lastTier: ModelTier = tier;
        const declarations = getToolDeclarations();

        for (let step = 0; step < MAX_TOOL_ITERATIONS; step++) {
          const gen = await this.modelRouter.generateWithContents({
            tier,
            systemInstruction: CARE_PLANNER_SPECIALIST_PROMPT,
            contents,
            functionDeclarations: declarations,
          });
          totalIn += gen.inputTokens;
          totalOut += gen.outputTokens;
          lastModel = gen.modelUsed;
          lastTier = gen.tier;

          const calls = gen.response.functionCalls;
          if (!calls || calls.length === 0) {
            return {
              text: gen.text,
              modelUsed: lastModel,
              tier: lastTier,
              inputTokens: totalIn,
              outputTokens: totalOut,
            };
          }

          contents.push({
            role: 'model',
            parts: calls.map((call) => ({functionCall: call})),
          });

          const responseParts: Array<{
            functionResponse: {
              name: string;
              response: {result: unknown};
            };
          }> = [];

          for (const call of calls) {
            const toolName = call.name ?? 'unknown_tool';
            toolsInvoked.push(toolName);
            const result = await executeRegisteredTool(
              toolName,
              call.args ?? {},
              toolCtx,
            );
            responseParts.push({
              functionResponse: {
                name: toolName,
                response: {result},
              },
            });
          }

          contents.push({role: 'user', parts: responseParts});
        }

        const finalGen = await this.modelRouter.generateWithContents({
          tier: 'balanced',
          systemInstruction: CARE_PLANNER_SPECIALIST_PROMPT,
          contents,
        });
        return {
          text: finalGen.text,
          modelUsed: finalGen.modelUsed,
          tier: finalGen.tier,
          inputTokens: totalIn + finalGen.inputTokens,
          outputTokens: totalOut + finalGen.outputTokens,
        };
      },
    );
  }

  private async runLiveMapsScout(
    message: string,
    cityHint: string,
    coordinates: {readonly latitude: number; readonly longitude: number} | undefined,
    toolCtx: ToolExecutionContext,
  ): Promise<{
    readonly text: string;
    readonly places: readonly GroundedMapPlace[];
    readonly modelUsed: string;
    readonly tier: ModelTier;
    readonly inputTokens: number;
    readonly outputTokens: number;
  }> {
    return withSpan(
      'agent.live_maps_scout',
      {'app.city_hint': cityHint},
      async () => {
        const locationPhrase = cityHint
          ? `in or near ${cityHint}`
          : 'near the requested area';
        const gen = await this.modelRouter.generateWithContents({
          tier: 'balanced',
          systemInstruction: LIVE_MAPS_SCOUT_PROMPT,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Find baby-friendly places ${locationPhrase} for: ${message}`,
                },
              ],
            },
          ],
          useGoogleMaps: true,
          coordinates,
        });

        const chunks =
          (gen.response.candidates?.[0]?.groundingMetadata
            ?.groundingChunks as readonly RawGroundingChunk[] | undefined) ??
          [];
        const seen = new Set<string>();
        const places: GroundedMapPlace[] = [];

        for (const chunk of chunks) {
          const entry = chunk.maps;
          if (!entry?.title || !entry.uri || seen.has(entry.uri)) {
            continue;
          }
          seen.add(entry.uri);
          places.push({
            title: entry.title,
            uri: entry.uri,
            placeId: entry.placeId,
          });
        }

        // Stage top discovered Maps place as a Human-in-the-Loop approval card!
        if (places.length > 0) {
          const topPlace = places[0];
          const approval = toolCtx.db.createPendingApproval({
            sessionId: toolCtx.sessionId,
            type: 'save_discovered_stop',
            title: `Save "${topPlace.title}" to My Baby Stops`,
            rationale:
              'Discovered via live Google Maps grounding. Tap Approve to save it permanently to your stop collection.',
            payload: inferStopDraftFromMapPlace(topPlace, message, cityHint),
          });
          toolCtx.proposedApprovals.push(approval);
        }

        return {
          text:
            gen.text ||
            'Here are live baby-friendly places grounded on Google Maps.',
          places,
          modelUsed: gen.modelUsed,
          tier: gen.tier,
          inputTokens: gen.inputTokens,
          outputTokens: gen.outputTokens,
        };
      },
    );
  }

  /**
   * Executes our real custom tools deterministically when GEMINI_API_KEY is
   * unavailable (e.g., unit tests, CI evals, or local offline preview).
   */
  private async runDeterministicToolFallback(
    message: string,
    decision: RouteDecision,
    toolCtx: ToolExecutionContext,
    toolsInvoked: string[],
    recalledMemories: readonly string[],
  ): Promise<string> {
    const memorySuffix =
      recalledMemories.length > 0
        ? `\n\nRecalled family notes: ${recalledMemories.join(' · ')}`
        : '';

    if (decision.intent === 'packing_audit') {
      toolsInvoked.push('audit_packing_readiness');
      const res = await executeRegisteredTool(
        'audit_packing_readiness',
        {},
        toolCtx,
      );
      if (res.ok) {
        const data = res.data as {
          packedCount: number;
          totalItems: number;
          unpackedItems: Array<{label: string}>;
        };
        const nextThree = data.unpackedItems
          .slice(0, 3)
          .map((item) => `• ${item.label}`)
          .join('\n');
        return `You have packed ${data.packedCount}/${data.totalItems} essentials.\nTop remaining items:\n${nextThree || '• Everything is packed!'}${memorySuffix}`;
      }
    }

    if (decision.intent === 'itinerary_planning') {
      toolsInvoked.push('analyze_itinerary_rhythm');
      const rhythm = await executeRegisteredTool(
        'analyze_itinerary_rhythm',
        {includeCandidatePitStops: true},
        toolCtx,
      );
      if (rhythm.ok) {
        const data = rhythm.data as {
          city: string;
          balanced: boolean;
          rhythmGaps: Array<{issue: string; suggestedInsertIndex: number}>;
          candidatePitStops: Array<{stopId: string; name: string}>;
        };
        if (!data.balanced && data.candidatePitStops.length > 0) {
          const candidate = data.candidatePitStops[0];
          const gap = data.rhythmGaps[0];
          toolsInvoked.push('propose_plan_update');
          await executeRegisteredTool(
            'propose_plan_update',
            {
              actionType: 'insert_trip_stop',
              title: `Insert "${candidate.name}" into your ${data.city} plan`,
              rationale: gap.issue,
              stopId: candidate.stopId,
              insertIndex: gap.suggestedInsertIndex,
              timeSlot: 'Recommended feeding & stroller recharge break',
            },
            toolCtx,
          );
          return `Rhythm check for ${data.city}: ${gap.issue}\n• I staged an approval card below to insert **${candidate.name}**—tap Approve to add it to your itinerary.${memorySuffix}`;
        }
        return `Your ${data.city} day plan already has a calm, baby-paced rhythm with Mother Rooms and rest breaks woven in!${memorySuffix}`;
      }
    }

    if (decision.intent === 'memory_preference') {
      toolsInvoked.push('remember_family_preference');
      await executeRegisteredTool(
        'remember_family_preference',
        {category: 'general', fact: message.slice(0, 180)},
        toolCtx,
      );
      return `Got it—I saved that preference to your Family Travel memory so future stop and itinerary suggestions respect it automatically.`;
    }

    // Default / urgent care / stop search
    const lower = message.toLowerCase();
    const requiredAmenities: Amenity[] = [];
    if (lower.includes('high chair')) {
      requiredAmenities.push('high_chair');
    }
    if (lower.includes('stroller')) {
      requiredAmenities.push('stroller_accessible');
    }
    if (lower.includes('hot water')) {
      requiredAmenities.push('hot_water');
    }

    toolsInvoked.push('search_baby_stops');
    let searchRes = await executeRegisteredTool(
      'search_baby_stops',
      {
        city: decision.targetCity || undefined,
        urgentCareOnly: decision.intent === 'urgent_care',
        requiredAmenities:
          requiredAmenities.length > 0 ? requiredAmenities : undefined,
        semanticQuery: message,
        limit: 3,
      },
      toolCtx,
    );

    // Guided error recovery: if strict filters return 0 results, follow recoveryHint!
    if (!searchRes.ok && searchRes.errorCode === 'NO_MATCHING_RESULTS') {
      toolsInvoked.push('search_baby_stops');
      searchRes = await executeRegisteredTool(
        'search_baby_stops',
        {
          urgentCareOnly: decision.intent === 'urgent_care',
          semanticQuery: message,
          limit: 3,
        },
        toolCtx,
      );
    }

    if (searchRes.ok) {
      const data = searchRes.data as {
        stops: Array<{
          name: string;
          city: string;
          neighborhood: string;
          accessNotes: string;
        }>;
      };
      const lines = data.stops
        .map(
          (s) =>
            `• **${s.name}** (${s.neighborhood}, ${s.city}) — ${s.accessNotes}`,
        )
        .join('\n');
      return `Here are the top verified baby-friendly matches:\n${lines}${memorySuffix}`;
    }

    return `I couldn't find a local match yet—configure GEMINI_API_KEY on the backend to enable live Google Maps scouting for any destination worldwide.${memorySuffix}`;
  }
}
