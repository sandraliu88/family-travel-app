import {getNodeAutoInstrumentations} from '@opentelemetry/auto-instrumentations-node';
import {OTLPTraceExporter} from '@opentelemetry/exporter-trace-otlp-proto';
import {resourceFromAttributes} from '@opentelemetry/resources';
import {NodeSDK} from '@opentelemetry/sdk-node';
import {
  ConsoleSpanExporter,
  SimpleSpanProcessor,
  type SpanProcessor,
} from '@opentelemetry/sdk-trace-base';
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from '@opentelemetry/semantic-conventions';

const serviceName = process.env.OTEL_SERVICE_NAME || 'family-travel-app';
const otlpEndpoint = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim();
const enableConsoleExport = process.env.OTEL_CONSOLE_EXPORT === 'true';

const spanProcessors: SpanProcessor[] = [];

if (otlpEndpoint) {
  spanProcessors.push(
    new SimpleSpanProcessor(new OTLPTraceExporter({url: otlpEndpoint})),
  );
} else if (enableConsoleExport) {
  spanProcessors.push(new SimpleSpanProcessor(new ConsoleSpanExporter()));
}

const sdk = new NodeSDK({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: serviceName,
    [ATTR_SERVICE_VERSION]: '2.0.0',
  }),
  spanProcessors,
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': {enabled: false},
    }),
  ],
});

sdk.start();

const shutdown = () => {
  void sdk
    .shutdown()
    .catch((err: unknown) => {
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          component: 'instrumentation',
          event: 'otel_shutdown_failed',
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    })
    .finally(() => process.exit(0));
};

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
