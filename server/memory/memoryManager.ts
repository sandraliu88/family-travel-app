import type {FamilyMemory} from '../../shared/types.js';
import type {
  ConversationMessage,
  FamilyTravelDatabase,
} from '../db/database.js';
import {createLogger} from '../observability/logger.js';
import {redactPii} from '../observability/piiRedactor.js';
import {withSpan} from '../observability/telemetry.js';
import type {ModelRouter} from '../orchestrator/modelRouter.js';
import type {VectorMemoryStore} from './vectorStore.js';

const logger = createLogger('memory_manager');

export interface SessionContext {
  readonly sessionId: string;
  readonly summary: string;
  readonly recentMessages: readonly ConversationMessage[];
  readonly recalledMemories: readonly FamilyMemory[];
}

interface ExtractedPreference {
  readonly category: FamilyMemory['category'];
  readonly fact: string;
}

const PREFERENCE_EXTRACTORS: ReadonlyArray<{
  readonly category: FamilyMemory['category'];
  readonly pattern: RegExp;
}> = [
  {
    category: 'allergy',
    pattern: /\b(?:allergic to|allergy to|no|avoid)\s+([a-z\s]{2,28})\b/i,
  },
  {
    category: 'sleep',
    pattern:
      /\b(?:naps?\s+(?:at|around)|nap\s+window|bedtime\s+is)\s+([0-9:a-z\s-]{2,24})/i,
  },
  {
    category: 'feeding',
    pattern:
      /\b(?:breastfeeding|nursing|pumping|formula|starting solids|eats?\s+solids|needs?\s+high\s*chair|warm\s+water)\b/i,
  },
  {
    category: 'mobility',
    pattern:
      /\b(?:double stroller|compact stroller|travel stroller|umbrella stroller|baby carrier|step-free|no stairs)\b/i,
  },
];

/**
 * Coordinates sliding-window conversation history, automatic compaction,
 * semantic vector recall, and non-blocking background memory extraction.
 */
export class MemoryManager {
  private readonly pendingJobs = new Set<Promise<void>>();

  constructor(
    private readonly db: FamilyTravelDatabase,
    private readonly vectorStore: VectorMemoryStore,
    private readonly modelRouter: ModelRouter,
    private readonly compactionThreshold: number = 8,
    private readonly recentWindowSize: number = 4,
  ) {}

  async loadSessionContext(
    sessionId: string,
    currentQuery: string,
  ): Promise<SessionContext> {
    const session = this.db.ensureSession(sessionId);
    const activeMessages = this.db.getActiveMessages(sessionId);
    const recalledMemories = await this.vectorStore.recallRelevantMemories(
      currentQuery,
      4,
    );

    return {
      sessionId,
      summary: session.summary,
      recentMessages: activeMessages.slice(-this.recentWindowSize),
      recalledMemories,
    };
  }

  recordTurn(
    sessionId: string,
    userMessage: string,
    assistantReply: string,
  ): void {
    this.db.appendMessage(sessionId, 'user', redactPii(userMessage));
    this.db.appendMessage(sessionId, 'assistant', redactPii(assistantReply));
  }

  /**
   * Schedules durable memory extraction and conversation history compaction
   * asynchronously off the request latency path.
   */
  scheduleAsyncMaintenance(
    sessionId: string,
    userMessage: string,
    traceId: string,
  ): void {
    const job = (async () => {
      try {
        await this.extractAndStoreMemories(sessionId, userMessage, traceId);
        await this.compactHistoryIfNeeded(sessionId, traceId);
      } catch (err) {
        logger.warn('async_memory_maintenance_failed', {
          sessionId,
          traceId,
          metadata: {
            error: err instanceof Error ? err.message : String(err),
          },
        });
      }
    })();

    this.pendingJobs.add(job);
    void job.finally(() => {
      this.pendingJobs.delete(job);
    });
  }

  /** Waits for all queued async memory/compaction jobs (primarily for tests & clean shutdown). */
  async flushAsyncJobs(): Promise<void> {
    await Promise.allSettled([...this.pendingJobs]);
  }

  /** Compacts older conversation messages into a persistent rolling summary when threshold is exceeded. */
  async compactHistoryIfNeeded(
    sessionId: string,
    traceId?: string,
  ): Promise<boolean> {
    const activeMessages = this.db.getActiveMessages(sessionId);
    if (activeMessages.length <= this.compactionThreshold) {
      return false;
    }

    const toCompact = activeMessages.slice(
      0,
      activeMessages.length - this.recentWindowSize,
    );
    if (toCompact.length === 0) {
      return false;
    }

    return withSpan(
      'memory.compact_history',
      {
        'memory.session_id': sessionId,
        'memory.messages_to_compact': toCompact.length,
      },
      async () => {
        const session = this.db.ensureSession(sessionId);
        const transcript = toCompact
          .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
          .join('\n');

        let compactedSummary = '';
        if (this.modelRouter.isLiveEnabled()) {
          try {
            const generated = await this.modelRouter.generateText({
              tier: 'fast',
              systemInstruction:
                'Summarize this family travel conversation into 3 concise bullet points preserving destination cities, baby needs (feeding/solids/stroller/naps), and decisions made. Never include PII.',
              prompt: `Prior summary:\n${session.summary || 'None'}\n\nNew turns to compact:\n${transcript}`,
            });
            compactedSummary = redactPii(generated.text);
          } catch {
            compactedSummary = this.buildDeterministicSummary(
              session.summary,
              toCompact,
            );
          }
        } else {
          compactedSummary = this.buildDeterministicSummary(
            session.summary,
            toCompact,
          );
        }

        this.db.markMessagesCompacted(
          sessionId,
          toCompact.map((m) => m.id),
          compactedSummary,
        );

        logger.info('conversation_history_compacted', {
          sessionId,
          traceId,
          metadata: {
            compactedMessageCount: toCompact.length,
            remainingActiveCount: activeMessages.length - toCompact.length,
          },
        });
        return true;
      },
    );
  }

  private buildDeterministicSummary(
    priorSummary: string,
    messages: readonly ConversationMessage[],
  ): string {
    const userPoints = messages
      .filter((m) => m.role === 'user')
      .map((m) => redactPii(m.content).slice(0, 90));
    const latestBullet = `- Earlier family requests: ${userPoints.join('; ')}`;
    return priorSummary ? `${priorSummary}\n${latestBullet}` : latestBullet;
  }

  private async extractAndStoreMemories(
    sessionId: string,
    userMessage: string,
    traceId: string,
  ): Promise<void> {
    const sanitized = redactPii(userMessage);
    const extracted: ExtractedPreference[] = [];

    for (const rule of PREFERENCE_EXTRACTORS) {
      const match = sanitized.match(rule.pattern);
      if (match) {
        extracted.push({
          category: rule.category,
          fact: `Parent noted: "${match[0].trim()}"`,
        });
      }
    }

    const ageMatch = sanitized.match(/\b(\d{1,2})\s*[- ]?month[- ]?old\b/i);
    if (ageMatch) {
      extracted.push({
        category: 'general',
        fact: `Baby is ${ageMatch[1]} months old.`,
      });
    }

    for (const pref of extracted) {
      await this.vectorStore.rememberFact({
        sessionId,
        category: pref.category,
        fact: pref.fact,
      });
    }

    if (extracted.length > 0) {
      logger.info('async_family_memories_stored', {
        sessionId,
        traceId,
        metadata: {storedCount: extracted.length},
      });
    }
  }
}
