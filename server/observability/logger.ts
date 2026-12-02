import {context, trace} from '@opentelemetry/api';
import {redactObject, redactPii} from './piiRedactor.js';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  readonly timestamp: string;
  readonly level: LogLevel;
  readonly service: string;
  readonly component: string;
  readonly event: string;
  readonly traceId: string;
  readonly spanId: string;
  readonly sessionId?: string;
  readonly latencyMs?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

function getActiveTraceIds(): {readonly traceId: string; readonly spanId: string} {
  const activeSpan = trace.getSpan(context.active());
  if (!activeSpan) {
    return {traceId: 'no-active-trace', spanId: 'no-active-span'};
  }
  const spanContext = activeSpan.spanContext();
  return {
    traceId: spanContext.traceId,
    spanId: spanContext.spanId,
  };
}

/**
 * Structured JSON logger with automatic OpenTelemetry trace correlation
 * and mandatory PII redaction on all fields.
 */
export class StructuredLogger {
  private readonly service =
    process.env.OTEL_SERVICE_NAME || 'family-travel-app';

  constructor(private readonly component: string) {}

  log(
    level: LogLevel,
    event: string,
    fields?: {
      readonly sessionId?: string;
      readonly traceId?: string;
      readonly latencyMs?: number;
      readonly metadata?: Readonly<Record<string, unknown>>;
    },
  ): StructuredLogEntry {
    const active = getActiveTraceIds();
    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      service: this.service,
      component: this.component,
      event: redactPii(event),
      traceId: fields?.traceId ?? active.traceId,
      spanId: active.spanId,
      ...(fields?.sessionId ? {sessionId: fields.sessionId} : {}),
      ...(fields?.latencyMs != null ? {latencyMs: fields.latencyMs} : {}),
      ...(fields?.metadata
        ? {metadata: redactObject(fields.metadata)}
        : {}),
    };

    if (process.env.NODE_ENV !== 'test') {
      const serialized = JSON.stringify(entry);
      if (level === 'error') {
        console.error(serialized);
      } else {
        console.log(serialized);
      }
    }
    return entry;
  }

  info(
    event: string,
    fields?: {
      readonly sessionId?: string;
      readonly traceId?: string;
      readonly latencyMs?: number;
      readonly metadata?: Readonly<Record<string, unknown>>;
    },
  ): StructuredLogEntry {
    return this.log('info', event, fields);
  }

  warn(
    event: string,
    fields?: {
      readonly sessionId?: string;
      readonly traceId?: string;
      readonly latencyMs?: number;
      readonly metadata?: Readonly<Record<string, unknown>>;
    },
  ): StructuredLogEntry {
    return this.log('warn', event, fields);
  }

  error(
    event: string,
    fields?: {
      readonly sessionId?: string;
      readonly traceId?: string;
      readonly latencyMs?: number;
      readonly metadata?: Readonly<Record<string, unknown>>;
    },
  ): StructuredLogEntry {
    return this.log('error', event, fields);
  }
}

export function createLogger(component: string): StructuredLogger {
  return new StructuredLogger(component);
}
