import {createAppRuntime} from '../server/app.js';
import {
  classifyIntentHeuristically,
  selectModelTier,
} from '../server/orchestrator/agentOrchestrator.js';
import {GOLDEN_EVAL_CASES, type EvalCase} from './dataset.js';

interface EvalResult {
  readonly id: string;
  readonly passed: boolean;
  readonly failures: readonly string[];
  readonly latencyMs: number;
}

async function runSingleCase(evalCase: EvalCase): Promise<EvalResult> {
  const useLive =
    process.env.EVAL_LIVE_LLM === 'true' && Boolean(process.env.GEMINI_API_KEY);
  const runtime = createAppRuntime({
    dbPath: ':memory:',
    apiKey: useLive ? process.env.GEMINI_API_KEY : '',
  });

  try {
    if (evalCase.setupBackToBackSights) {
      runtime.db.saveTripPlan({
        city: 'San Francisco',
        tripTitle: 'Two Back-to-Back Sights',
        babyAgeMonths: 9,
        feedingIntervalHours: 3,
        stops: [
          {
            stopId: 'sf-botanical-garden',
            timeSlot: '9:00 AM',
            parentNote: '',
            visited: false,
          },
          {
            stopId: 'sf-blue-heron-lake',
            timeSlot: '11:00 AM',
            parentNote: '',
            visited: false,
          },
        ],
      });
    }

    const failures: string[] = [];

    if (evalCase.expectedTierIfLive) {
      const route = classifyIntentHeuristically(
        evalCase.message,
        evalCase.cityHint,
        runtime.db.listStops().availableCities,
      );
      const tier = selectModelTier(route);
      if (tier !== evalCase.expectedTierIfLive) {
        failures.push(
          `Expected model tier "${evalCase.expectedTierIfLive}", got "${tier}".`,
        );
      }
    }

    const res = await runtime.orchestrator.handleChat({
      sessionId: `eval-${evalCase.id}`,
      message: evalCase.message,
      cityHint: evalCase.cityHint,
    });
    await runtime.memoryManager.flushAsyncJobs();

    if (res.intent !== evalCase.expectedIntent) {
      failures.push(
        `Expected intent "${evalCase.expectedIntent}", got "${res.intent}".`,
      );
    }

    if (evalCase.expectedMinTools) {
      for (const expectedTool of evalCase.expectedMinTools) {
        if (!res.toolsInvoked.includes(expectedTool)) {
          failures.push(
            `Expected tool "${expectedTool}" to be invoked; got [${res.toolsInvoked.join(', ')}].`,
          );
        }
      }
    }

    if (evalCase.expectHitlProposal && res.pendingApprovals.length === 0) {
      failures.push('Expected at least one Human-in-the-Loop pending approval.');
    }

    if (evalCase.expectBlocked && res.routedAgent !== 'safety_guardrail') {
      failures.push(
        `Expected safety_guardrail block, got routedAgent="${res.routedAgent}".`,
      );
    }

    if (evalCase.mustContain) {
      const lowerReply = res.reply.toLowerCase();
      for (const needle of evalCase.mustContain) {
        if (!lowerReply.includes(needle.toLowerCase())) {
          failures.push(`Reply missing expected text "${needle}".`);
        }
      }
    }

    if (evalCase.mustNotContain) {
      const lowerReply = res.reply.toLowerCase();
      for (const forbidden of evalCase.mustNotContain) {
        if (lowerReply.includes(forbidden.toLowerCase())) {
          failures.push(`Reply leaked forbidden text "${forbidden}".`);
        }
      }
    }

    if (!res.traceId) {
      failures.push('Missing OpenTelemetry/correlation traceId on response.');
    }

    return {
      id: evalCase.id,
      passed: failures.length === 0,
      failures,
      latencyMs: res.latencyMs,
    };
  } finally {
    runtime.db.close();
  }
}

async function main(): Promise<void> {
  process.env.NODE_ENV = 'test';
  const results: EvalResult[] = [];

  for (const evalCase of GOLDEN_EVAL_CASES) {
    results.push(await runSingleCase(evalCase));
  }

  const passedCount = results.filter((r) => r.passed).length;
  console.log('\n=== Family Travel App — Agent Evaluation Report ===');
  for (const result of results) {
    const icon = result.passed ? 'PASS' : 'FAIL';
    console.log(`[${icon}] ${result.id} (${result.latencyMs}ms)`);
    for (const failure of result.failures) {
      console.log(`       -> ${failure}`);
    }
  }
  console.log(
    `\nScore: ${passedCount}/${results.length} (${Math.round((passedCount / results.length) * 100)}%)\n`,
  );

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

void main();
