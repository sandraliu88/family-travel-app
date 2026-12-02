import express, {type Express, type Request, type Response} from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import {z} from 'zod';
import type {
  Amenity,
  ChecklistCategory,
  StopCategory,
} from '../shared/types.js';
import {FamilyTravelDatabase} from './db/database.js';
import {MemoryManager} from './memory/memoryManager.js';
import {VectorMemoryStore} from './memory/vectorStore.js';
import {createLogger} from './observability/logger.js';
import {resolveTraceId, withSpan} from './observability/telemetry.js';
import {AgentOrchestrator} from './orchestrator/agentOrchestrator.js';
import {ModelRouter} from './orchestrator/modelRouter.js';

const logger = createLogger('http_api');

const createStopBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  city: z.string().trim().min(1).max(80),
  neighborhood: z.string().trim().max(80).default('Central'),
  category: z.enum(['mother_room', 'rest_stop', 'baby_sight']),
  summary: z.string().trim().max(500).default(''),
  accessNotes: z.string().trim().max(500).default(''),
  hours: z.string().trim().max(120).default('Check venue hours'),
  ageRange: z.string().trim().max(60).default('0-24 months'),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  calmLevel: z.enum(['quiet', 'moderate', 'lively']).default('quiet'),
  amenities: z.array(z.string()).default([]),
  initialTip: z.string().trim().max(400).optional(),
  mapsUri: z.string().url().optional(),
});

const addTipBodySchema = z.object({
  author: z.string().trim().max(60).default('Fellow Parent'),
  note: z.string().trim().min(1).max(400),
  verifiedClean: z.boolean().default(true),
});

const updatePlanBodySchema = z.object({
  city: z.string().trim().min(1).max(80),
  tripTitle: z.string().trim().max(140),
  babyAgeMonths: z.number().int().min(0).max(36),
  feedingIntervalHours: z.number().min(0.5).max(12),
  stops: z.array(
    z.object({
      stopId: z.string().trim().min(1),
      timeSlot: z.string().max(120),
      parentNote: z.string().max(300),
      visited: z.boolean(),
    }),
  ),
});

const addChecklistBodySchema = z.object({
  label: z.string().trim().min(1).max(160),
  category: z.enum([
    'solids_feeding',
    'stroller_sleep',
    'diaper_bag',
    'transit',
  ]),
  tip: z.string().trim().max(240).default(''),
});

const agentChatBodySchema = z.object({
  sessionId: z.string().trim().min(1).max(80).default('default-session'),
  message: z.string().trim().min(1).max(1600),
  cityHint: z.string().trim().max(80).optional(),
  coordinates: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .optional(),
});

const approvalDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
});

export interface AppRuntime {
  readonly app: Express;
  readonly db: FamilyTravelDatabase;
  readonly vectorStore: VectorMemoryStore;
  readonly memoryManager: MemoryManager;
  readonly orchestrator: AgentOrchestrator;
  readonly modelRouter: ModelRouter;
}

/** Builds a fully wired Express app with persistent SQLite, multi-agent orchestration & observability. */
export function createAppRuntime(options?: {
  readonly dbPath?: string;
  readonly apiKey?: string;
  readonly serveStaticDir?: string;
}): AppRuntime {
  const db = new FamilyTravelDatabase(options?.dbPath);
  const modelRouter = new ModelRouter(options?.apiKey);
  const vectorStore = new VectorMemoryStore(db, () => modelRouter.getClient());
  const memoryManager = new MemoryManager(db, vectorStore, modelRouter);
  const orchestrator = new AgentOrchestrator(
    db,
    vectorStore,
    memoryManager,
    modelRouter,
  );

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );
  app.use(express.json({limit: '256kb'}));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.NODE_ENV === 'test',
  });
  app.use('/api', apiLimiter);

  // Health & runtime status (never returns any secrets!)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'family-travel-app',
      liveGeminiConfigured: modelRouter.isLiveEnabled(),
    });
  });

  // --- Stops CRUD ---
  app.get('/api/stops', (req: Request, res: Response) => {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const category =
      typeof req.query.category === 'string' && req.query.category !== 'all'
        ? (req.query.category as StopCategory)
        : undefined;
    const searchQuery =
      typeof req.query.q === 'string' ? req.query.q : undefined;
    const urgentCareOnly = req.query.urgent === 'true';

    const result = db.listStops({city, category, searchQuery, urgentCareOnly});
    res.json(result);
  });

  app.post('/api/stops', (req: Request, res: Response) => {
    const parsed = createStopBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid stop payload', issues: parsed.error.issues});
      return;
    }
    const created = db.createStop({
      ...parsed.data,
      amenities: parsed.data.amenities as Amenity[],
    });
    res.status(201).json({stop: created});
  });

  app.post('/api/stops/:id/tips', (req: Request, res: Response) => {
    const parsed = addTipBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid tip payload', issues: parsed.error.issues});
      return;
    }
    try {
      const updated = db.addParentTip(
        String(req.params.id),
        parsed.data.author,
        parsed.data.note,
        parsed.data.verifiedClean,
      );
      res.json({stop: updated});
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Stop not found',
      });
    }
  });

  // --- Trip Plan ---
  app.get('/api/plan', (_req: Request, res: Response) => {
    res.json({plan: db.getTripPlan()});
  });

  app.put('/api/plan', (req: Request, res: Response) => {
    const parsed = updatePlanBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid trip plan payload', issues: parsed.error.issues});
      return;
    }
    const updated = db.saveTripPlan(parsed.data);
    res.json({plan: updated});
  });

  // --- Checklist ---
  app.get('/api/checklist', (_req: Request, res: Response) => {
    res.json({items: db.listChecklist()});
  });

  app.post('/api/checklist', (req: Request, res: Response) => {
    const parsed = addChecklistBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid checklist item', issues: parsed.error.issues});
      return;
    }
    const item = db.addChecklistItem(
      parsed.data.label,
      parsed.data.category as ChecklistCategory,
      parsed.data.tip,
    );
    res.status(201).json({item});
  });

  app.post('/api/checklist/:id/toggle', (req: Request, res: Response) => {
    try {
      const item = db.toggleChecklistItem(String(req.params.id));
      res.json({item});
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Checklist item not found',
      });
    }
  });

  app.delete('/api/checklist/:id', (req: Request, res: Response) => {
    db.deleteChecklistItem(String(req.params.id));
    res.status(204).end();
  });

  // --- Multi-Agent Concierge Chat ---
  app.post('/api/agent/chat', async (req: Request, res: Response) => {
    const parsed = agentChatBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid agent chat request',
        issues: parsed.error.issues,
      });
      return;
    }

    try {
      const result = await orchestrator.handleChat(parsed.data);
      res.setHeader('X-Trace-Id', result.traceId);
      res.json(result);
    } catch (err) {
      logger.error('agent_chat_endpoint_error', {
        sessionId: parsed.data.sessionId,
        metadata: {error: err instanceof Error ? err.message : String(err)},
      });
      res.status(500).json({error: 'Unable to process request right now.'});
    }
  });

  // --- Human-in-the-Loop Approvals ---
  app.get('/api/approvals', (req: Request, res: Response) => {
    const status =
      req.query.status === 'pending' ||
      req.query.status === 'approved' ||
      req.query.status === 'rejected'
        ? req.query.status
        : undefined;
    res.json({approvals: db.listPendingApprovals(status)});
  });

  app.post('/api/approvals/:id/decision', async (req: Request, res: Response) => {
    const parsed = approvalDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Decision must be "approved" or "rejected".'});
      return;
    }

    try {
      const resolved = await withSpan(
        'hitl.resolve_approval',
        {
          'hitl.approval_id': String(req.params.id),
          'hitl.decision': parsed.data.decision,
        },
        async (span) => {
          const updated = db.resolveApproval(
            String(req.params.id),
            parsed.data.decision,
          );
          logger.info('hitl_decision_recorded', {
            sessionId: updated.sessionId,
            traceId: resolveTraceId(span),
            metadata: {
              approvalId: updated.id,
              type: updated.type,
              decision: updated.status,
            },
          });
          return updated;
        },
      );
      res.json({
        approval: resolved,
        plan: db.getTripPlan(),
        checklist: db.listChecklist(),
        stops: db.listStops().stops,
      });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Approval not found',
      });
    }
  });

  // --- Durable Memories & Observability Summary ---
  app.get('/api/memories', (_req: Request, res: Response) => {
    const memories = db.listVectorMemories().map(({embedding: _e, ...rest}) => rest);
    res.json({memories});
  });

  app.get('/api/observability/summary', (_req: Request, res: Response) => {
    res.json(db.getObservabilitySummary());
  });

  // --- Production Static Frontend Serving ---
  const staticDir = options?.serveStaticDir ?? path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  return {app, db, vectorStore, memoryManager, orchestrator, modelRouter};
}
