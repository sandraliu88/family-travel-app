import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import type {PendingApproval} from '../shared/types.js';
import {FamilyTravelDatabase} from '../server/db/database.js';
import {VectorMemoryStore} from '../server/memory/vectorStore.js';
import {
  executeRegisteredTool,
  getToolDeclarations,
  listToolNames,
} from '../server/tools/registry.js';
import type {ToolExecutionContext} from '../server/tools/toolTypes.js';

describe('Custom LLM Tool Registry & Guided Error Handling', () => {
  let db: FamilyTravelDatabase;
  let vectorStore: VectorMemoryStore;
  let ctx: ToolExecutionContext;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    db = new FamilyTravelDatabase(':memory:');
    vectorStore = new VectorMemoryStore(db, () => null);
    const proposedApprovals: PendingApproval[] = [];
    ctx = {
      sessionId: 'test-session',
      traceId: 'trace-tools-1',
      db,
      vectorStore,
      proposedApprovals,
    };
  });

  afterEach(() => {
    db.close();
  });

  it('registers 5 custom FunctionDeclarations with explicit descriptions and schemas', () => {
    const declarations = getToolDeclarations();
    expect(declarations.length).toBe(5);
    expect(listToolNames()).toEqual([
      'search_baby_stops',
      'analyze_itinerary_rhythm',
      'propose_plan_update',
      'audit_packing_readiness',
      'remember_family_preference',
    ]);
    for (const decl of declarations) {
      expect(decl.description?.length).toBeGreaterThan(40);
      expect(decl.parameters).toBeDefined();
    }
  });

  it('returns guided error with validOptions for unknown tools and invalid schemas', async () => {
    const unknown = await executeRegisteredTool('nonexistent_tool', {}, ctx);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.errorCode).toBe('UNKNOWN_TOOL');
      expect(unknown.validOptions).toContain('search_baby_stops');
    }

    const invalidArgs = await executeRegisteredTool(
      'search_baby_stops',
      {category: 'invalid_category', limit: 999},
      ctx,
    );
    expect(invalidArgs.ok).toBe(false);
    if (!invalidArgs.ok) {
      expect(invalidArgs.errorCode).toBe('INVALID_ARGUMENTS');
      expect(invalidArgs.recoveryHint).toContain('JSON schema');
    }
  });

  it('returns a helpful recoveryHint when city or amenity combination has zero matches', async () => {
    const res = await executeRegisteredTool(
      'search_baby_stops',
      {city: 'Reykjavik'},
      ctx,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errorCode).toBe('NO_MATCHING_RESULTS');
      expect(res.recoveryHint).toContain('Google Maps');
      expect(res.validOptions).toContain('Tokyo');
    }
  });

  it('stages a HITL approval without mutating Trip Plan until human approves', async () => {
    const initialCount = db.getTripPlan().stops.length;
    const res = await executeRegisteredTool(
      'propose_plan_update',
      {
        actionType: 'insert_trip_stop',
        title: 'Add Yerba Buena Gardens break',
        rationale: 'Adds a flat grassy snack break after museum time.',
        stopId: 'sf-yerba-buena-rest',
        insertIndex: 1,
      },
      ctx,
    );

    expect(res.ok).toBe(true);
    expect(ctx.proposedApprovals.length).toBe(1);
    expect(db.getTripPlan().stops.length).toBe(initialCount);
  });
});
