import {
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
  type GenerateContentResponse,
} from '@google/genai';
import type {ModelTier} from '../../shared/types.js';
import {createLogger} from '../observability/logger.js';
import {withSpan} from '../observability/telemetry.js';

const logger = createLogger('model_router');

export interface ModelGenerationResult {
  readonly response: GenerateContentResponse;
  readonly text: string;
  readonly modelUsed: string;
  readonly tier: ModelTier;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

const MODEL_BY_TIER: Record<Exclude<ModelTier, 'deterministic'>, string> = {
  fast: process.env.GEMINI_MODEL_FAST || 'gemini-2.5-flash-lite',
  balanced: process.env.GEMINI_MODEL_BALANCED || 'gemini-2.5-flash',
  reasoning: process.env.GEMINI_MODEL_REASONING || 'gemini-2.5-pro',
};

const FALLBACK_ORDER: Record<
  Exclude<ModelTier, 'deterministic'>,
  readonly Exclude<ModelTier, 'deterministic'>[]
> = {
  reasoning: ['reasoning', 'balanced', 'fast'],
  balanced: ['balanced', 'fast'],
  fast: ['fast', 'balanced'],
};

/**
 * Backend-only Gemini client with dynamic tier routing (`fast`, `balanced`,
 * `reasoning`), automatic fallback on transient failures, and OTel gen_ai spans.
 */
export class ModelRouter {
  private readonly client: GoogleGenAI | null;

  constructor(apiKey?: string) {
    const resolved = (
      apiKey ??
      process.env.GEMINI_API_KEY ??
      process.env.API_KEY ??
      ''
    ).trim();
    this.client = resolved ? new GoogleGenAI({apiKey: resolved}) : null;
  }

  isLiveEnabled(): boolean {
    return this.client !== null;
  }

  getClient(): GoogleGenAI | null {
    return this.client;
  }

  resolveModelName(tier: Exclude<ModelTier, 'deterministic'>): string {
    return MODEL_BY_TIER[tier];
  }

  async generateText(params: {
    readonly tier: Exclude<ModelTier, 'deterministic'>;
    readonly systemInstruction: string;
    readonly prompt: string;
    readonly jsonMode?: boolean;
  }): Promise<ModelGenerationResult> {
    return this.generateWithContents({
      tier: params.tier,
      systemInstruction: params.systemInstruction,
      contents: [{role: 'user', parts: [{text: params.prompt}]}],
      jsonMode: params.jsonMode,
    });
  }

  async generateWithContents(params: {
    readonly tier: Exclude<ModelTier, 'deterministic'>;
    readonly systemInstruction: string;
    readonly contents: Content[];
    readonly functionDeclarations?: FunctionDeclaration[];
    readonly useGoogleMaps?: boolean;
    readonly coordinates?: {
      readonly latitude: number;
      readonly longitude: number;
    };
    readonly jsonMode?: boolean;
  }): Promise<ModelGenerationResult> {
    if (!this.client) {
      throw new Error('GEMINI_API_KEY is not configured on the backend server.');
    }

    const tiersToTry = FALLBACK_ORDER[params.tier];
    let lastError: unknown;

    for (const activeTier of tiersToTry) {
      const modelName = this.resolveModelName(activeTier);
      try {
        return await withSpan(
          'gen_ai.generate_content',
          {
            'gen_ai.system': 'google_genai',
            'gen_ai.request.model': modelName,
            'gen_ai.model_tier': activeTier,
            'gen_ai.uses_custom_tools': Boolean(
              params.functionDeclarations?.length,
            ),
            'gen_ai.uses_google_maps': Boolean(params.useGoogleMaps),
          },
          async (span) => {
            const tools: Array<
              | {functionDeclarations: FunctionDeclaration[]}
              | {googleMaps: Record<string, never>}
            > = [];

            if (params.useGoogleMaps) {
              tools.push({googleMaps: {}});
            } else if (
              params.functionDeclarations &&
              params.functionDeclarations.length > 0
            ) {
              tools.push({functionDeclarations: params.functionDeclarations});
            }

            const config: Record<string, unknown> = {
              systemInstruction: params.systemInstruction,
            };

            if (tools.length > 0) {
              config.tools = tools;
            }
            if (params.jsonMode) {
              config.responseMimeType = 'application/json';
            }
            if (params.useGoogleMaps && params.coordinates) {
              config.toolConfig = {
                retrievalConfig: {
                  latLng: {
                    latitude: params.coordinates.latitude,
                    longitude: params.coordinates.longitude,
                  },
                },
              };
            }

            const response = await this.client!.models.generateContent({
              model: modelName,
              contents: params.contents,
              config,
            });

            const inputTokens = response.usageMetadata?.promptTokenCount ?? 0;
            const outputTokens =
              response.usageMetadata?.candidatesTokenCount ?? 0;
            span.setAttribute('gen_ai.usage.input_tokens', inputTokens);
            span.setAttribute('gen_ai.usage.output_tokens', outputTokens);

            return {
              response,
              text: (response.text ?? '').trim(),
              modelUsed: modelName,
              tier: activeTier,
              inputTokens,
              outputTokens,
            };
          },
        );
      } catch (err) {
        lastError = err;
        logger.warn('model_tier_fallback', {
          metadata: {
            failedTier: activeTier,
            failedModel: modelName,
            error: err instanceof Error ? err.message : String(err),
          },
        });
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('All Gemini model tiers failed.');
  }
}
