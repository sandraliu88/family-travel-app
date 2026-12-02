import {Type, type FunctionDeclaration} from '@google/genai';
import {z} from 'zod';
import type {
  Amenity,
  ChecklistCategory,
  FamilyMemory,
  StopCategory,
} from '../../shared/types.js';
import {createLogger} from '../observability/logger.js';
import {withSpan} from '../observability/telemetry.js';
import type {
  RegisteredTool,
  ToolExecutionContext,
  ToolResult,
} from './toolTypes.js';

const logger = createLogger('tool_registry');

const STOP_CATEGORY_VALUES = [
  'mother_room',
  'rest_stop',
  'baby_sight',
] as const;

const AMENITY_VALUES = [
  'nursing_room',
  'changing_table',
  'stroller_accessible',
  'elevator',
  'high_chair',
  'baby_cafe',
  'hot_water',
  'bottle_warmer',
  'quiet_space',
  'comfy_seating',
  'sink',
  'privacy_lock',
  'partner_friendly',
  'free_entry',
] as const;

const CHECKLIST_CATEGORY_VALUES = [
  'solids_feeding',
  'stroller_sleep',
  'diaper_bag',
  'transit',
] as const;

const MEMORY_CATEGORY_VALUES = [
  'feeding',
  'sleep',
  'mobility',
  'allergy',
  'general',
] as const;

// ---------------------------------------------------------------------------
// Tool 1: search_baby_stops
// ---------------------------------------------------------------------------

const searchStopsSchema = z.object({
  city: z.string().trim().max(80).optional(),
  category: z.enum(STOP_CATEGORY_VALUES).optional(),
  requiredAmenities: z.array(z.enum(AMENITY_VALUES)).max(8).optional(),
  semanticQuery: z.string().trim().max(200).optional(),
  urgentCareOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(10).optional(),
});

const searchBabyStopsTool: RegisteredTool = {
  name: 'search_baby_stops',
  declaration: {
    name: 'search_baby_stops',
    description:
      'Searches the verified persistent Family Travel database for Mother Rooms, Rest & Snack Stops, and Baby-Friendly Sights. ' +
      'Use this FIRST whenever a parent asks for nursing rooms, changing tables, high-chair cafes, stroller-smooth parks, or calm rest spots. ' +
      'Returns matched stops ranked by relevance and cleanliness, or a guided recovery hint with available cities/filters if zero matches are found.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        city: {
          type: Type.STRING,
          description:
            'Optional city name filter (e.g., "San Francisco", "Tokyo", "London"). Omit to search all saved cities.',
        },
        category: {
          type: Type.STRING,
          enum: [...STOP_CATEGORY_VALUES],
          description:
            'Optional stop category: mother_room (private nursing/feeding suites), rest_stop (changing tables & high-chair cafes), or baby_sight (stroller-smooth parks/museums).',
        },
        requiredAmenities: {
          type: Type.ARRAY,
          items: {type: Type.STRING, enum: [...AMENITY_VALUES]},
          description:
            'Amenities that every returned stop MUST have (e.g., ["stroller_accessible", "high_chair"]).',
        },
        semanticQuery: {
          type: Type.STRING,
          description:
            'Optional free-text description for semantic ranking (e.g., "quiet dim aquarium for tired baby" or "airport terminal hot water").',
        },
        urgentCareOnly: {
          type: Type.BOOLEAN,
          description:
            'Set true when the parent urgently needs a Mother Room or changing table right now.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximum stops to return (1-10, defaults to 5).',
        },
      },
    },
  },
  inputSchema: searchStopsSchema,
  async execute(rawArgs, ctx): Promise<ToolResult> {
    const args = searchStopsSchema.parse(rawArgs);
    const {stops, availableCities} = ctx.db.listStops({
      city: args.city,
      category: args.category as StopCategory | undefined,
      requiredAmenities: args.requiredAmenities as Amenity[] | undefined,
      urgentCareOnly: args.urgentCareOnly,
    });

    if (stops.length === 0) {
      const cityMatched =
        !args.city ||
        availableCities.some(
          (c) => c.toLowerCase() === args.city!.toLowerCase(),
        );
      return {
        ok: false,
        errorCode: 'NO_MATCHING_RESULTS',
        message: cityMatched
          ? `No saved stops matched all filters in ${args.city ?? 'all cities'}.`
          : `City "${args.city}" is not in the curated local database yet.`,
        recoveryHint: cityMatched
          ? 'Retry search_baby_stops with fewer requiredAmenities or omit category.'
          : 'Switch to Live Maps Discovery (Google Maps grounding) for this city, or search one of the available curated cities.',
        validOptions: availableCities,
      };
    }

    const ranked = args.semanticQuery
      ? ctx.vectorStore.semanticRankStops(args.semanticQuery, stops)
      : stops;
    const limited = ranked.slice(0, args.limit ?? 5);

    return {
      ok: true,
      data: {
        totalMatched: stops.length,
        availableCities,
        stops: limited.map((s) => ({
          id: s.id,
          name: s.name,
          city: s.city,
          neighborhood: s.neighborhood,
          category: s.category,
          rating: s.rating,
          calmLevel: s.calmLevel,
          hours: s.hours,
          accessNotes: s.accessNotes,
          amenities: s.amenities,
          latestTip: s.tips[0]?.note ?? null,
        })),
      },
    };
  },
};

// ---------------------------------------------------------------------------
// Tool 2: analyze_itinerary_rhythm
// ---------------------------------------------------------------------------

const analyzeItinerarySchema = z.object({
  includeCandidatePitStops: z.boolean().optional(),
});

const analyzeItineraryRhythmTool: RegisteredTool = {
  name: 'analyze_itinerary_rhythm',
  declaration: {
    name: 'analyze_itinerary_rhythm',
    description:
      'Inspects the parent’s active Trip Plan in SQLite against their baby’s age and feeding/snack interval. ' +
      'Detects back-to-back baby sights without a rest or Mother Room break, missing Mother Rooms, and unvisited stops. ' +
      'Returns actionable pit-stop candidates and exact insertion indices so you can propose a balanced update via propose_plan_update.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeCandidatePitStops: {
          type: Type.BOOLEAN,
          description:
            'Whether to include curated Mother Room & Rest Stop candidates from the same city (defaults to true).',
        },
      },
    },
  },
  inputSchema: analyzeItinerarySchema,
  async execute(rawArgs, ctx): Promise<ToolResult> {
    const args = analyzeItinerarySchema.parse(rawArgs);
    const plan = ctx.db.getTripPlan();
    const {stops: cityStops} = ctx.db.listStops({city: plan.city});
    const byId = new Map(ctx.db.listStops().stops.map((s) => [s.id, s]));

    const resolvedStops = plan.stops
      .map((item, index) => {
        const stop = byId.get(item.stopId);
        if (!stop) {
          return null;
        }
        return {
          index,
          stopId: stop.id,
          name: stop.name,
          category: stop.category,
          timeSlot: item.timeSlot,
          visited: item.visited,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const gaps: Array<{
      readonly issue: string;
      readonly suggestedInsertIndex: number;
    }> = [];

    for (let i = 0; i < resolvedStops.length - 1; i++) {
      if (
        resolvedStops[i].category === 'baby_sight' &&
        resolvedStops[i + 1].category === 'baby_sight'
      ) {
        gaps.push({
          issue: `Back-to-back sights ("${resolvedStops[i].name}" -> "${resolvedStops[i + 1].name}") without a Mother Room or Rest Stop break.`,
          suggestedInsertIndex: i + 1,
        });
      }
    }

    const hasMotherRoom = resolvedStops.some(
      (s) => s.category === 'mother_room',
    );
    if (!hasMotherRoom) {
      gaps.push({
        issue: `No verified Mother Room is currently included in your ${plan.city} plan.`,
        suggestedInsertIndex: Math.min(1, resolvedStops.length),
      });
    }

    const plannedIds = new Set(plan.stops.map((s) => s.stopId));
    const candidates =
      args.includeCandidatePitStops === false
        ? []
        : cityStops
            .filter(
              (s) =>
                !plannedIds.has(s.id) &&
                (s.category === 'mother_room' || s.category === 'rest_stop'),
            )
            .slice(0, 4)
            .map((s) => ({
              stopId: s.id,
              name: s.name,
              category: s.category,
              neighborhood: s.neighborhood,
              amenities: s.amenities,
            }));

    return {
      ok: true,
      data: {
        city: plan.city,
        tripTitle: plan.tripTitle,
        babyAgeMonths: plan.babyAgeMonths,
        feedingIntervalHours: plan.feedingIntervalHours,
        balanced: gaps.length === 0 && resolvedStops.length > 0,
        plannedStops: resolvedStops,
        rhythmGaps: gaps,
        candidatePitStops: candidates,
      },
    };
  },
};

// ---------------------------------------------------------------------------
// Tool 3: propose_plan_update (Human-in-the-Loop Mutation Tool)
// ---------------------------------------------------------------------------

const proposePlanUpdateSchema = z.object({
  actionType: z.enum([
    'insert_trip_stop',
    'add_checklist_item',
    'save_discovered_stop',
  ]),
  title: z.string().trim().min(3).max(120),
  rationale: z.string().trim().min(5).max(300),
  stopId: z.string().trim().optional(),
  insertIndex: z.number().int().min(0).max(50).optional(),
  timeSlot: z.string().trim().max(100).optional(),
  checklistLabel: z.string().trim().max(120).optional(),
  checklistCategory: z.enum(CHECKLIST_CATEGORY_VALUES).optional(),
  checklistTip: z.string().trim().max(200).optional(),
});

const proposePlanUpdateTool: RegisteredTool = {
  name: 'propose_plan_update',
  declaration: {
    name: 'propose_plan_update',
    description:
      'Stages a Human-in-the-Loop (HITL) approval card for any state change (inserting a pit stop into the Trip Plan or adding a missing item to the Packing Checklist). ' +
      'NEVER assume mutations happen silently—always use this tool when recommending a concrete addition so the parent can review and tap Approve or Dismiss.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actionType: {
          type: Type.STRING,
          enum: [
            'insert_trip_stop',
            'add_checklist_item',
            'save_discovered_stop',
          ],
          description: 'Type of user-approved change to stage.',
        },
        title: {
          type: Type.STRING,
          description:
            'Short parent-facing card title (e.g., "Insert Isetan 6F Baby Room at Stop #2").',
        },
        rationale: {
          type: Type.STRING,
          description:
            'Clear 1-sentence reason explaining why this helps the baby’s rhythm or comfort.',
        },
        stopId: {
          type: Type.STRING,
          description:
            'Required when actionType is insert_trip_stop. Must match a valid stop ID returned by search_baby_stops or analyze_itinerary_rhythm.',
        },
        insertIndex: {
          type: Type.INTEGER,
          description: 'Zero-based position in the Trip Plan (defaults to end).',
        },
        timeSlot: {
          type: Type.STRING,
          description:
            'Suggested timing label (e.g., "11:15 AM · Nursing & snack recharge").',
        },
        checklistLabel: {
          type: Type.STRING,
          description: 'Required when actionType is add_checklist_item.',
        },
        checklistCategory: {
          type: Type.STRING,
          enum: [...CHECKLIST_CATEGORY_VALUES],
          description: 'Checklist section for add_checklist_item.',
        },
        checklistTip: {
          type: Type.STRING,
          description: 'Optional helpful packing tip for the parent.',
        },
      },
      required: ['actionType', 'title', 'rationale'],
    },
  },
  inputSchema: proposePlanUpdateSchema,
  async execute(rawArgs, ctx): Promise<ToolResult> {
    const args = proposePlanUpdateSchema.parse(rawArgs);

    if (args.actionType === 'insert_trip_stop') {
      if (!args.stopId) {
        return {
          ok: false,
          errorCode: 'INVALID_ARGUMENTS',
          message: 'stopId is required when actionType is insert_trip_stop.',
          recoveryHint:
            'Call search_baby_stops or analyze_itinerary_rhythm first to obtain a valid stopId, then retry propose_plan_update.',
        };
      }
      const stop = ctx.db.getStopById(args.stopId);
      if (!stop) {
        const sampleIds = ctx.db
          .listStops()
          .stops.slice(0, 5)
          .map((s) => s.id);
        return {
          ok: false,
          errorCode: 'NOT_FOUND',
          message: `Stop "${args.stopId}" was not found in the database.`,
          recoveryHint:
            'Use an exact stopId returned by search_baby_stops or analyze_itinerary_rhythm.',
          validOptions: sampleIds,
        };
      }

      const approval = ctx.db.createPendingApproval({
        sessionId: ctx.sessionId,
        type: 'insert_trip_stop',
        title: args.title,
        rationale: args.rationale,
        payload: {
          stopId: stop.id,
          stopName: stop.name,
          insertIndex: args.insertIndex ?? ctx.db.getTripPlan().stops.length,
          timeSlot: args.timeSlot ?? 'Recommended baby break',
          parentNote: stop.accessNotes,
        },
      });
      ctx.proposedApprovals.push(approval);
      return {
        ok: true,
        data: {
          approvalId: approval.id,
          status: approval.status,
          message:
            'Staged for Human-in-the-Loop parent approval. Tell the parent they can tap Approve to apply it.',
        },
      };
    }

    if (args.actionType === 'add_checklist_item') {
      if (!args.checklistLabel) {
        return {
          ok: false,
          errorCode: 'INVALID_ARGUMENTS',
          message:
            'checklistLabel is required when actionType is add_checklist_item.',
          recoveryHint:
            'Provide a concise checklistLabel and checklistCategory, then retry.',
        };
      }
      const approval = ctx.db.createPendingApproval({
        sessionId: ctx.sessionId,
        type: 'add_checklist_item',
        title: args.title,
        rationale: args.rationale,
        payload: {
          label: args.checklistLabel,
          category:
            (args.checklistCategory as ChecklistCategory) ?? 'solids_feeding',
          tip: args.checklistTip ?? '',
        },
      });
      ctx.proposedApprovals.push(approval);
      return {
        ok: true,
        data: {
          approvalId: approval.id,
          status: approval.status,
          message:
            'Staged checklist addition for parent approval. Inform the parent to tap Approve.',
        },
      };
    }

    return {
      ok: false,
      errorCode: 'INVALID_ARGUMENTS',
      message:
        'save_discovered_stop is staged automatically from verified Google Maps grounding results.',
      recoveryHint:
        'Use insert_trip_stop for existing stops or add_checklist_item for packing list suggestions.',
    };
  },
};

// ---------------------------------------------------------------------------
// Tool 4: audit_packing_readiness
// ---------------------------------------------------------------------------

const auditPackingSchema = z.object({
  focusCategory: z.enum(CHECKLIST_CATEGORY_VALUES).optional(),
});

const auditPackingReadinessTool: RegisteredTool = {
  name: 'audit_packing_readiness',
  declaration: {
    name: 'audit_packing_readiness',
    description:
      'Audits the family’s packing checklist against their active Trip Plan (for example checking whether solids/high-chair gear, stroller sunshade, and diaper-bag items are packed). ' +
      'Use when a parent asks "am I ready?", "what should I pack?", or before leaving for a trip.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusCategory: {
          type: Type.STRING,
          enum: [...CHECKLIST_CATEGORY_VALUES],
          description:
            'Optional category to focus on: solids_feeding, stroller_sleep, diaper_bag, or transit.',
        },
      },
    },
  },
  inputSchema: auditPackingSchema,
  async execute(rawArgs, ctx): Promise<ToolResult> {
    const args = auditPackingSchema.parse(rawArgs);
    const allItems = ctx.db.listChecklist();
    const scoped = args.focusCategory
      ? allItems.filter((item) => item.category === args.focusCategory)
      : allItems;
    const unpacked = scoped.filter((item) => !item.checked);
    const plan = ctx.db.getTripPlan();

    return {
      ok: true,
      data: {
        tripCity: plan.city,
        babyAgeMonths: plan.babyAgeMonths,
        totalItems: scoped.length,
        packedCount: scoped.length - unpacked.length,
        unpackedItems: unpacked.map((i) => ({
          id: i.id,
          label: i.label,
          category: i.category,
          tip: i.tip,
        })),
      },
    };
  },
};

// ---------------------------------------------------------------------------
// Tool 5: remember_family_preference
// ---------------------------------------------------------------------------

const rememberPreferenceSchema = z.object({
  category: z.enum(MEMORY_CATEGORY_VALUES),
  fact: z.string().trim().min(4).max(200),
});

const rememberFamilyPreferenceTool: RegisteredTool = {
  name: 'remember_family_preference',
  declaration: {
    name: 'remember_family_preference',
    description:
      'Persists a durable family travel preference (such as baby allergies, nap timing, stroller size, or feeding style) into the semantic vector memory store for future sessions. ' +
      'NEVER store PII like emails, phone numbers, passport numbers, or home street addresses.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          enum: [...MEMORY_CATEGORY_VALUES],
          description:
            'Memory domain: feeding, sleep, mobility, allergy, or general.',
        },
        fact: {
          type: Type.STRING,
          description:
            'Concise non-PII preference fact (e.g., "Baby naps around 11:00 AM in compact travel stroller").',
        },
      },
      required: ['category', 'fact'],
    },
  },
  inputSchema: rememberPreferenceSchema,
  async execute(rawArgs, ctx): Promise<ToolResult> {
    const args = rememberPreferenceSchema.parse(rawArgs);
    const saved = await ctx.vectorStore.rememberFact({
      sessionId: ctx.sessionId,
      category: args.category as FamilyMemory['category'],
      fact: args.fact,
    });
    return {
      ok: true,
      data: {
        memoryId: saved.id,
        category: saved.category,
        fact: saved.fact,
      },
    };
  },
};

// ---------------------------------------------------------------------------
// Registry & Traced Dispatcher
// ---------------------------------------------------------------------------

const TOOLS: readonly RegisteredTool[] = [
  searchBabyStopsTool,
  analyzeItineraryRhythmTool,
  proposePlanUpdateTool,
  auditPackingReadinessTool,
  rememberFamilyPreferenceTool,
];

const TOOL_MAP = new Map<string, RegisteredTool>(
  TOOLS.map((tool) => [tool.name, tool]),
);

/** Returns all custom Gemini FunctionDeclarations for tool-enabled model calls. */
export function getToolDeclarations(): FunctionDeclaration[] {
  return TOOLS.map((tool) => tool.declaration);
}

/** Lists all registered custom tool names. */
export function listToolNames(): readonly string[] {
  return TOOLS.map((tool) => tool.name);
}

/**
 * Validates arguments against the tool's strict Zod schema, executes inside an
 * OpenTelemetry span, and guarantees structured guided error responses.
 */
export async function executeRegisteredTool(
  toolName: string,
  rawArgs: unknown,
  ctx: ToolExecutionContext,
): Promise<ToolResult> {
  return withSpan(
    `tool.execute.${toolName}`,
    {
      'tool.name': toolName,
      'app.session_id': ctx.sessionId,
    },
    async (span) => {
      const tool = TOOL_MAP.get(toolName);
      if (!tool) {
        span.setAttribute('tool.ok', false);
        return {
          ok: false,
          errorCode: 'UNKNOWN_TOOL',
          message: `Tool "${toolName}" is not registered.`,
          recoveryHint: 'Select one of the valid registered tools listed below.',
          validOptions: listToolNames(),
        };
      }

      const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
      if (!parsed.success) {
        const issues = parsed.error.issues
          .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
          .join('; ');
        span.setAttribute('tool.ok', false);
        logger.warn('tool_argument_validation_failed', {
          sessionId: ctx.sessionId,
          traceId: ctx.traceId,
          metadata: {toolName, issues},
        });
        return {
          ok: false,
          errorCode: 'INVALID_ARGUMENTS',
          message: `Invalid arguments for ${toolName}: ${issues}`,
          recoveryHint:
            'Fix the parameter types/enums to match the JSON schema and retry the tool call.',
        };
      }

      try {
        const result = await tool.execute(parsed.data, ctx);
        span.setAttribute('tool.ok', result.ok);
        logger.info('tool_executed', {
          sessionId: ctx.sessionId,
          traceId: ctx.traceId,
          metadata: {
            toolName,
            ok: result.ok,
            errorCode: result.ok ? null : result.errorCode,
          },
        });
        return result;
      } catch (err) {
        span.setAttribute('tool.ok', false);
        logger.error('tool_execution_exception', {
          sessionId: ctx.sessionId,
          traceId: ctx.traceId,
          metadata: {
            toolName,
            error: err instanceof Error ? err.message : String(err),
          },
        });
        return {
          ok: false,
          errorCode: 'INTERNAL_ERROR',
          message: `Tool "${toolName}" encountered an unexpected error.`,
          recoveryHint:
            'Answer calmly using available context or try a simpler query.',
        };
      }
    },
  );
}
