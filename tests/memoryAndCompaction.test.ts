import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {FamilyTravelDatabase} from '../server/db/database.js';
import {MemoryManager} from '../server/memory/memoryManager.js';
import {VectorMemoryStore} from '../server/memory/vectorStore.js';
import {ModelRouter} from '../server/orchestrator/modelRouter.js';

describe('Persistent Memory, Vector Recall & History Compaction', () => {
  let db: FamilyTravelDatabase;
  let vectorStore: VectorMemoryStore;
  let memoryManager: MemoryManager;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = new FamilyTravelDatabase(':memory:');
    const modelRouter = new ModelRouter('');
    vectorStore = new VectorMemoryStore(db, () => null);
    memoryManager = new MemoryManager(db, vectorStore, modelRouter, 6, 2);
  });

  afterEach(() => {
    db.close();
  });

  it('recalls semantically relevant durable family memories via cosine similarity', async () => {
    await vectorStore.rememberFact({
      sessionId: 'sess-1',
      category: 'allergy',
      fact: 'Baby has a mild peanut allergy; choose fruit and oat snacks.',
    });
    await vectorStore.rememberFact({
      sessionId: 'sess-1',
      category: 'mobility',
      fact: 'Traveling with a compact umbrella stroller that fits narrow elevators.',
    });

    const snackRecall = await vectorStore.recallRelevantMemories(
      'peanut allergy snack recommendations',
      2,
    );
    expect(snackRecall.length).toBeGreaterThan(0);
    expect(snackRecall[0].category).toBe('allergy');
  });

  it('compacts older conversation turns into a persistent rolling summary', async () => {
    const sessionId = 'sess-compact';
    for (let i = 1; i <= 5; i++) {
      memoryManager.recordTurn(
        sessionId,
        `Turn ${i}: looking for mother rooms in Tokyo`,
        `Assistant reply ${i}`,
      );
    }

    expect(db.getActiveMessages(sessionId).length).toBe(10);

    const compacted = await memoryManager.compactHistoryIfNeeded(
      sessionId,
      'trace-compact',
    );
    expect(compacted).toBe(true);
    expect(db.getActiveMessages(sessionId).length).toBe(2);

    const session = db.ensureSession(sessionId);
    expect(session.compactionCount).toBe(1);
    expect(session.summary).toContain('Turn 1');
  });

  it('extracts preferences asynchronously off the request path', async () => {
    memoryManager.scheduleAsyncMaintenance(
      'sess-async',
      'Our 10-month-old naps at 11am and we use a compact stroller.',
      'trace-async',
    );
    await memoryManager.flushAsyncJobs();

    const stored = db.listVectorMemories();
    expect(stored.length).toBeGreaterThanOrEqual(2);
    expect(stored.some((m) => m.fact.includes('10 months old'))).toBe(true);
  });
});
