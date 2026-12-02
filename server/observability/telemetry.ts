import {
  SpanStatusCode,
  trace,
  type Attributes,
  type Span,
} from '@opentelemetry/api';
import crypto from 'node:crypto';
import type {
  AgentIntent,
  ModelTier,
  RoutedAgent,
} from '../../shared/types.js';
import type {FamilyTravelDatabase} from '../db/database.js';
import {createLogger} from './logger.js';
import {redactPii} from './piiRedactor.js';

const tracer = trace.getTracer('family-travel-app', '2.0.0');
const logger = createLogger('telemetry');

export type OutcomeStatus =
  | 'success'
  | 'fallback'
  | 'blocked_security'
  | 'medical_safety_notice'
  | 'error';

export interface InteractionTelemetryRecord {
  readonly traceId: string;
  readonly sessionId: string;
  readonly userPromptPreview: string;
  readonly classifiedIntent: AgentIntent;
  readonly routedAgent: RoutedAgent;
  readonly modelTier: ModelTier;
  readonly modelUsed: string;
  readonly toolsInvoked: readonly string[];
  readonly guardrailAction: string;
  readonly hitlProposedCount: number;
  readonly outcomeStatus: OutcomeStatus;
  readonly latencyMs: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly piiRedactedCount: number;
}

/** Runs an async unit of work inside a named OpenTelemetry span with sanitized attributes. */
export async function withSpan<T>(
  spanName: string,
  attributes: Attributes,
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return tracer.startActiveSpan(spanName, async (span) => {
    for (const [key, val] of Object.entries(attributes)) {
      if (typeof val === 'string') {
        span.setAttribute(key, redactPii(val));
      } else if (val !== undefined) {
        span.setAttribute(key, val);
      }
    }
    try {
      const result = await fn(span);
      span.setStatus({code: SpanStatusCode.OK});
      return result;
    } catch (err) {
      span.recordException(err instanceof Error ? err : new Error(String(err)));
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: err instanceof Error ? redactPii(err.message) : 'Span error',
      });
      throw err;
    } finally {
      span.end();
    }
  });
}

/** Returns the active OpenTelemetry traceId or generates a W3C 32-hex fallback traceId. */
export function resolveTraceId(span?: Span): string {
  const ctx = span?.spanContext();
  if (ctx && ctx.traceId && ctx.traceId !== '00000000000000000000000000000000') {
    return ctx.traceId;
  }
  return crypto.randomBytes(16).toString('hex');
}

/** Captures structured intent-vs-outcome telemetry to both SQLite and structured logs. */
export function recordInteractionOutcome(
  db: FamilyTravelDatabase,
  record: InteractionTelemetryRecord,
): void {
  const sanitizedPreview = redactPii(record.userPromptPreview).slice(0, 160);
  db.insertTelemetry({
    ...record,
    userPromptPreview: sanitizedPreview,
  });

  logger.info('agent_interaction_completed', {
    sessionId: record.sessionId,
    traceId: record.traceId,
    latencyMs: record.latencyMs,
    metadata: {
      intent: record.classifiedIntent,
      routedAgent: record.routedAgent,
      modelTier: record.modelTier,
      modelUsed: record.modelUsed,
      toolsInvoked: record.toolsInvoked,
      guardrailAction: record.guardrailAction,
      hitlProposedCount: record.hitlProposedCount,
      outcomeStatus: record.outcomeStatus,
      inputTokens: record.inputTokens,
      outputTokens: record.outputTokens,
      piiRedactedCount: record.piiRedactedCount,
    },
  });
}
