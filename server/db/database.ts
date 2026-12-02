import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Amenity,
  ApprovalStatus,
  BabyStop,
  CalmLevel,
  ChecklistCategory,
  ChecklistItem,
  CreateStopInput,
  FamilyMemory,
  ObservabilitySummary,
  ParentTip,
  PendingApproval,
  PendingApprovalType,
  PlannedStop,
  StopCategory,
  TripPlan,
} from '../../shared/types.js';
import type {InteractionTelemetryRecord} from '../observability/telemetry.js';
import {
  DEFAULT_CITY_COORDINATES,
  INITIAL_CHECKLIST,
  INITIAL_STOPS,
  INITIAL_TRIP_PLAN,
} from './seedData.js';

export interface ConversationMessage {
  readonly id: number;
  readonly sessionId: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly compacted: boolean;
  readonly createdAt: string;
}

export interface VectorMemoryRow {
  readonly id: string;
  readonly sessionId: string;
  readonly category: FamilyMemory['category'];
  readonly fact: string;
  readonly embedding: readonly number[];
  readonly createdAt: string;
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

/**
 * Persistent SQLite store backing stops, plans, checklist, multi-turn sessions,
 * compacted summaries, semantic vector memories, HITL approvals, and telemetry.
 */
export class FamilyTravelDatabase {
  private readonly db: Database.Database;

  constructor(dbPath: string = process.env.DATABASE_PATH || './data/family_travel.db') {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(dbPath)), {recursive: true});
    }
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.migrate();
    this.seedIfEmpty();
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS stops (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        city TEXT NOT NULL,
        neighborhood TEXT NOT NULL,
        category TEXT NOT NULL,
        summary TEXT NOT NULL,
        access_notes TEXT NOT NULL,
        hours TEXT NOT NULL,
        age_range TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        rating REAL NOT NULL,
        calm_level TEXT NOT NULL,
        amenities_json TEXT NOT NULL,
        community_verified INTEGER NOT NULL DEFAULT 1,
        maps_uri TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS parent_tips (
        id TEXT PRIMARY KEY,
        stop_id TEXT NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
        author TEXT NOT NULL,
        note TEXT NOT NULL,
        created_date TEXT NOT NULL,
        verified_clean INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS trip_plans (
        id TEXT PRIMARY KEY,
        city TEXT NOT NULL,
        trip_title TEXT NOT NULL,
        baby_age_months INTEGER NOT NULL,
        feeding_interval_hours REAL NOT NULL,
        stops_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS checklist_items (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        category TEXT NOT NULL,
        checked INTEGER NOT NULL DEFAULT 0,
        tip TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        summary TEXT NOT NULL DEFAULT '',
        compaction_count INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        compacted INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS family_memories (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        category TEXT NOT NULL,
        fact TEXT NOT NULL,
        embedding_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pending_approvals (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        rationale TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        decided_at TEXT
      );

      CREATE TABLE IF NOT EXISTS interaction_telemetry (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trace_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        user_prompt_preview TEXT NOT NULL,
        classified_intent TEXT NOT NULL,
        routed_agent TEXT NOT NULL,
        model_tier TEXT NOT NULL,
        model_used TEXT NOT NULL,
        tools_invoked_json TEXT NOT NULL,
        guardrail_action TEXT NOT NULL,
        hitl_proposed_count INTEGER NOT NULL DEFAULT 0,
        outcome_status TEXT NOT NULL,
        latency_ms INTEGER NOT NULL,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        pii_redacted_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
    `);
  }

  private seedIfEmpty(): void {
    const stopCount = (
      this.db.prepare('SELECT COUNT(*) AS count FROM stops').get() as {
        count: number;
      }
    ).count;

    if (stopCount === 0) {
      const insertStop = this.db.prepare(`
        INSERT INTO stops (
          id, name, city, neighborhood, category, summary, access_notes,
          hours, age_range, latitude, longitude, rating, calm_level,
          amenities_json, community_verified, maps_uri, created_at
        ) VALUES (
          @id, @name, @city, @neighborhood, @category, @summary, @accessNotes,
          @hours, @ageRange, @latitude, @longitude, @rating, @calmLevel,
          @amenitiesJson, @communityVerified, @mapsUri, @createdAt
        )
      `);
      const insertTip = this.db.prepare(`
        INSERT INTO parent_tips (id, stop_id, author, note, created_date, verified_clean)
        VALUES (@id, @stopId, @author, @note, @createdDate, @verifiedClean)
      `);

      const seedTx = this.db.transaction(() => {
        const now = new Date().toISOString();
        for (const stop of INITIAL_STOPS) {
          insertStop.run({
            id: stop.id,
            name: stop.name,
            city: stop.city,
            neighborhood: stop.neighborhood,
            category: stop.category,
            summary: stop.summary,
            accessNotes: stop.accessNotes,
            hours: stop.hours,
            ageRange: stop.ageRange,
            latitude: stop.latitude,
            longitude: stop.longitude,
            rating: stop.rating,
            calmLevel: stop.calmLevel,
            amenitiesJson: JSON.stringify(stop.amenities),
            communityVerified: stop.communityVerified ? 1 : 0,
            mapsUri: stop.mapsUri ?? null,
            createdAt: now,
          });
          for (const tip of stop.tips) {
            insertTip.run({
              id: tip.id,
              stopId: stop.id,
              author: tip.author,
              note: tip.note,
              createdDate: tip.createdDate,
              verifiedClean: tip.verifiedClean ? 1 : 0,
            });
          }
        }
      });
      seedTx();
    }

    const planCount = (
      this.db.prepare('SELECT COUNT(*) AS count FROM trip_plans').get() as {
        count: number;
      }
    ).count;
    if (planCount === 0) {
      this.saveTripPlan(INITIAL_TRIP_PLAN);
    }

    const checklistCount = (
      this.db
        .prepare('SELECT COUNT(*) AS count FROM checklist_items')
        .get() as {count: number}
    ).count;
    if (checklistCount === 0) {
      const insertItem = this.db.prepare(`
        INSERT INTO checklist_items (id, label, category, checked, tip)
        VALUES (@id, @label, @category, @checked, @tip)
      `);
      const seedChecklist = this.db.transaction(() => {
        for (const item of INITIAL_CHECKLIST) {
          insertItem.run({
            id: item.id,
            label: item.label,
            category: item.category,
            checked: item.checked ? 1 : 0,
            tip: item.tip,
          });
        }
      });
      seedChecklist();
    }
  }

  // --- Stops & Tips ---

  listStops(filters?: {
    readonly city?: string;
    readonly category?: StopCategory;
    readonly requiredAmenities?: readonly Amenity[];
    readonly searchQuery?: string;
    readonly urgentCareOnly?: boolean;
  }): {readonly stops: readonly BabyStop[]; readonly availableCities: readonly string[]} {
    const rawStops = this.db
      .prepare('SELECT * FROM stops ORDER BY created_at DESC, rating DESC')
      .all() as Array<Record<string, unknown>>;
    const rawTips = this.db
      .prepare('SELECT * FROM parent_tips ORDER BY rowid DESC')
      .all() as Array<Record<string, unknown>>;

    const tipsByStop = new Map<string, ParentTip[]>();
    for (const row of rawTips) {
      const stopId = String(row.stop_id);
      const list = tipsByStop.get(stopId) ?? [];
      list.push({
        id: String(row.id),
        author: String(row.author),
        note: String(row.note),
        createdDate: String(row.created_date),
        verifiedClean: Number(row.verified_clean) === 1,
      });
      tipsByStop.set(stopId, list);
    }

    const allStops: BabyStop[] = rawStops.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      city: String(row.city),
      neighborhood: String(row.neighborhood),
      category: String(row.category) as StopCategory,
      summary: String(row.summary),
      accessNotes: String(row.access_notes),
      hours: String(row.hours),
      ageRange: String(row.age_range),
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      rating: Number(row.rating),
      calmLevel: String(row.calm_level) as CalmLevel,
      amenities: JSON.parse(String(row.amenities_json)) as Amenity[],
      tips: tipsByStop.get(String(row.id)) ?? [],
      communityVerified: Number(row.community_verified) === 1,
      mapsUri: row.maps_uri ? String(row.maps_uri) : undefined,
    }));

    const availableCities = Array.from(
      new Set(allStops.map((stop) => stop.city)),
    ).sort();

    const cityFilter = (filters?.city ?? '').trim().toLowerCase();
    const query = (filters?.searchQuery ?? '').trim().toLowerCase();
    const reqAmenities = filters?.requiredAmenities ?? [];
    const urgent = filters?.urgentCareOnly ?? false;

    let matched = allStops.filter((stop) => {
      if (cityFilter && stop.city.toLowerCase() !== cityFilter) {
        return false;
      }
      if (filters?.category && stop.category !== filters.category) {
        return false;
      }
      if (
        urgent &&
        stop.category !== 'mother_room' &&
        !stop.amenities.includes('nursing_room') &&
        !stop.amenities.includes('changing_table')
      ) {
        return false;
      }
      if (
        reqAmenities.length > 0 &&
        !reqAmenities.every((amenity) => stop.amenities.includes(amenity))
      ) {
        return false;
      }
      if (query) {
        const tipText = stop.tips.map((t) => t.note).join(' ');
        const haystack =
          `${stop.name} ${stop.city} ${stop.neighborhood} ${stop.summary} ${stop.accessNotes} ${tipText}`.toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });

    if (urgent) {
      matched = [...matched].sort((a, b) => {
        const rankA = a.category === 'mother_room' ? 0 : 1;
        const rankB = b.category === 'mother_room' ? 0 : 1;
        return rankA !== rankB ? rankA - rankB : b.rating - a.rating;
      });
    }

    return {stops: matched, availableCities};
  }

  getStopById(stopId: string): BabyStop | null {
    const {stops} = this.listStops();
    return stops.find((stop) => stop.id === stopId) ?? null;
  }

  createStop(input: CreateStopInput): BabyStop {
    const name = input.name.trim();
    const city = input.city.trim();
    if (!name || !city) {
      throw new Error('Both stop name and city are required.');
    }

    const fallback = DEFAULT_CITY_COORDINATES[city] ?? [37.7749, -122.4194];
    const latitude =
      input.latitude != null && input.latitude !== 0
        ? input.latitude
        : fallback[0];
    const longitude =
      input.longitude != null && input.longitude !== 0
        ? input.longitude
        : fallback[1];

    const id = makeId('stop');
    const now = new Date().toISOString();
    const today = now.slice(0, 10);

    this.db
      .prepare(`
        INSERT INTO stops (
          id, name, city, neighborhood, category, summary, access_notes,
          hours, age_range, latitude, longitude, rating, calm_level,
          amenities_json, community_verified, maps_uri, created_at
        ) VALUES (
          @id, @name, @city, @neighborhood, @category, @summary, @accessNotes,
          @hours, @ageRange, @latitude, @longitude, @rating, @calmLevel,
          @amenitiesJson, 1, @mapsUri, @createdAt
        )
      `)
      .run({
        id,
        name,
        city,
        neighborhood: input.neighborhood.trim() || 'Central',
        category: input.category,
        summary: input.summary.trim() || 'Parent-recommended baby stop.',
        accessNotes:
          input.accessNotes.trim() ||
          'Check main entrance signage for step-free stroller access.',
        hours: input.hours.trim() || 'Check venue hours',
        ageRange: input.ageRange.trim() || '0-24 months',
        latitude,
        longitude,
        rating: 4.8,
        calmLevel: input.calmLevel,
        amenitiesJson: JSON.stringify(input.amenities),
        mapsUri: input.mapsUri ?? null,
        createdAt: now,
      });

    if (input.initialTip?.trim()) {
      this.db
        .prepare(`
          INSERT INTO parent_tips (id, stop_id, author, note, created_date, verified_clean)
          VALUES (@id, @stopId, 'You', @note, @createdDate, 1)
        `)
        .run({
          id: makeId('tip'),
          stopId: id,
          note: input.initialTip.trim(),
          createdDate: today,
        });
    }

    return this.getStopById(id)!;
  }

  addParentTip(
    stopId: string,
    author: string,
    note: string,
    verifiedClean: boolean,
  ): BabyStop {
    const existing = this.getStopById(stopId);
    if (!existing) {
      throw new Error(`Stop not found: ${stopId}`);
    }
    const cleanNote = note.trim();
    if (!cleanNote) {
      throw new Error('Tip note must not be empty.');
    }
    this.db
      .prepare(`
        INSERT INTO parent_tips (id, stop_id, author, note, created_date, verified_clean)
        VALUES (@id, @stopId, @author, @note, @createdDate, @verifiedClean)
      `)
      .run({
        id: makeId('tip'),
        stopId,
        author: author.trim() || 'Fellow Parent',
        note: cleanNote,
        createdDate: new Date().toISOString().slice(0, 10),
        verifiedClean: verifiedClean ? 1 : 0,
      });
    if (verifiedClean) {
      this.db
        .prepare('UPDATE stops SET community_verified = 1 WHERE id = ?')
        .run(stopId);
    }
    return this.getStopById(stopId)!;
  }

  // --- Trip Plan ---

  getTripPlan(): TripPlan {
    const row = this.db
      .prepare('SELECT * FROM trip_plans WHERE id = ?')
      .get('default') as Record<string, unknown> | undefined;
    if (!row) {
      return INITIAL_TRIP_PLAN;
    }
    return {
      city: String(row.city),
      tripTitle: String(row.trip_title),
      babyAgeMonths: Number(row.baby_age_months),
      feedingIntervalHours: Number(row.feeding_interval_hours),
      stops: JSON.parse(String(row.stops_json)) as PlannedStop[],
    };
  }

  saveTripPlan(plan: TripPlan): TripPlan {
    const normalized: TripPlan = {
      city: plan.city.trim() || 'San Francisco',
      tripTitle:
        plan.tripTitle.trim() || `Baby-Paced Day in ${plan.city || 'San Francisco'}`,
      babyAgeMonths: Math.max(0, Math.min(36, Math.round(plan.babyAgeMonths))),
      feedingIntervalHours:
        plan.feedingIntervalHours > 0 ? plan.feedingIntervalHours : 3,
      stops: plan.stops,
    };

    this.db
      .prepare(`
        INSERT INTO trip_plans (id, city, trip_title, baby_age_months, feeding_interval_hours, stops_json, updated_at)
        VALUES ('default', @city, @tripTitle, @babyAgeMonths, @feedingIntervalHours, @stopsJson, @updatedAt)
        ON CONFLICT(id) DO UPDATE SET
          city = excluded.city,
          trip_title = excluded.trip_title,
          baby_age_months = excluded.baby_age_months,
          feeding_interval_hours = excluded.feeding_interval_hours,
          stops_json = excluded.stops_json,
          updated_at = excluded.updated_at
      `)
      .run({
        city: normalized.city,
        tripTitle: normalized.tripTitle,
        babyAgeMonths: normalized.babyAgeMonths,
        feedingIntervalHours: normalized.feedingIntervalHours,
        stopsJson: JSON.stringify(normalized.stops),
        updatedAt: new Date().toISOString(),
      });

    return this.getTripPlan();
  }

  // --- Checklist ---

  listChecklist(): readonly ChecklistItem[] {
    const rows = this.db
      .prepare('SELECT * FROM checklist_items ORDER BY rowid ASC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      label: String(row.label),
      category: String(row.category) as ChecklistCategory,
      checked: Number(row.checked) === 1,
      tip: String(row.tip),
    }));
  }

  toggleChecklistItem(itemId: string): ChecklistItem {
    const row = this.db
      .prepare('SELECT * FROM checklist_items WHERE id = ?')
      .get(itemId) as Record<string, unknown> | undefined;
    if (!row) {
      throw new Error(`Checklist item not found: ${itemId}`);
    }
    const nextChecked = Number(row.checked) === 1 ? 0 : 1;
    this.db
      .prepare('UPDATE checklist_items SET checked = ? WHERE id = ?')
      .run(nextChecked, itemId);
    return {
      id: String(row.id),
      label: String(row.label),
      category: String(row.category) as ChecklistCategory,
      checked: nextChecked === 1,
      tip: String(row.tip),
    };
  }

  addChecklistItem(
    label: string,
    category: ChecklistCategory,
    tip: string = '',
  ): ChecklistItem {
    const cleanLabel = label.trim();
    if (!cleanLabel) {
      throw new Error('Checklist label must not be empty.');
    }
    const id = makeId('chk');
    this.db
      .prepare(`
        INSERT INTO checklist_items (id, label, category, checked, tip)
        VALUES (@id, @label, @category, 0, @tip)
      `)
      .run({id, label: cleanLabel, category, tip: tip.trim()});
    return {id, label: cleanLabel, category, checked: false, tip: tip.trim()};
  }

  deleteChecklistItem(itemId: string): void {
    this.db.prepare('DELETE FROM checklist_items WHERE id = ?').run(itemId);
  }

  // --- Sessions, Conversation History & Compaction ---

  ensureSession(sessionId: string): {
    readonly id: string;
    readonly summary: string;
    readonly compactionCount: number;
  } {
    const existing = this.db
      .prepare('SELECT id, summary, compaction_count FROM sessions WHERE id = ?')
      .get(sessionId) as Record<string, unknown> | undefined;
    if (existing) {
      return {
        id: String(existing.id),
        summary: String(existing.summary),
        compactionCount: Number(existing.compaction_count),
      };
    }
    this.db
      .prepare(
        'INSERT INTO sessions (id, summary, compaction_count, updated_at) VALUES (?, ?, 0, ?)',
      )
      .run(sessionId, '', new Date().toISOString());
    return {id: sessionId, summary: '', compactionCount: 0};
  }

  appendMessage(
    sessionId: string,
    role: 'user' | 'assistant',
    content: string,
  ): void {
    this.ensureSession(sessionId);
    this.db
      .prepare(`
        INSERT INTO conversation_messages (session_id, role, content, compacted, created_at)
        VALUES (?, ?, ?, 0, ?)
      `)
      .run(sessionId, role, content, new Date().toISOString());
  }

  getActiveMessages(sessionId: string): readonly ConversationMessage[] {
    const rows = this.db
      .prepare(`
        SELECT id, session_id, role, content, compacted, created_at
        FROM conversation_messages
        WHERE session_id = ? AND compacted = 0
        ORDER BY id ASC
      `)
      .all(sessionId) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: Number(row.id),
      sessionId: String(row.session_id),
      role: String(row.role) as 'user' | 'assistant',
      content: String(row.content),
      compacted: Number(row.compacted) === 1,
      createdAt: String(row.created_at),
    }));
  }

  markMessagesCompacted(
    sessionId: string,
    messageIds: readonly number[],
    newSummary: string,
  ): void {
    if (messageIds.length === 0) {
      return;
    }
    const tx = this.db.transaction(() => {
      const mark = this.db.prepare(
        'UPDATE conversation_messages SET compacted = 1 WHERE id = ? AND session_id = ?',
      );
      for (const id of messageIds) {
        mark.run(id, sessionId);
      }
      this.db
        .prepare(`
          UPDATE sessions
          SET summary = ?, compaction_count = compaction_count + 1, updated_at = ?
          WHERE id = ?
        `)
        .run(newSummary, new Date().toISOString(), sessionId);
    });
    tx();
  }

  // --- Vector Memories ---

  saveVectorMemory(params: {
    readonly sessionId: string;
    readonly category: FamilyMemory['category'];
    readonly fact: string;
    readonly embedding: readonly number[];
  }): FamilyMemory {
    const normalized = params.fact.trim();
    const existing = this.db
      .prepare(
        'SELECT id, session_id, category, fact, created_at FROM family_memories WHERE lower(fact) = lower(?)',
      )
      .get(normalized) as Record<string, unknown> | undefined;

    if (existing) {
      return {
        id: String(existing.id),
        sessionId: String(existing.session_id),
        category: String(existing.category) as FamilyMemory['category'],
        fact: String(existing.fact),
        createdAt: String(existing.created_at),
      };
    }

    const id = makeId('mem');
    const createdAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO family_memories (id, session_id, category, fact, embedding_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        params.sessionId,
        params.category,
        normalized,
        JSON.stringify(params.embedding),
        createdAt,
      );
    return {
      id,
      sessionId: params.sessionId,
      category: params.category,
      fact: normalized,
      createdAt,
    };
  }

  listVectorMemories(): readonly VectorMemoryRow[] {
    const rows = this.db
      .prepare('SELECT * FROM family_memories ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id),
      sessionId: String(row.session_id),
      category: String(row.category) as FamilyMemory['category'],
      fact: String(row.fact),
      embedding: JSON.parse(String(row.embedding_json)) as number[],
      createdAt: String(row.created_at),
    }));
  }

  // --- Human-in-the-Loop Pending Approvals ---

  createPendingApproval(params: {
    readonly sessionId: string;
    readonly type: PendingApprovalType;
    readonly title: string;
    readonly rationale: string;
    readonly payload: Readonly<Record<string, unknown>>;
  }): PendingApproval {
    const id = makeId('hitl');
    const createdAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO pending_approvals (id, session_id, type, title, rationale, payload_json, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
      `)
      .run(
        id,
        params.sessionId,
        params.type,
        params.title,
        params.rationale,
        JSON.stringify(params.payload),
        createdAt,
      );
    return {
      id,
      sessionId: params.sessionId,
      type: params.type,
      title: params.title,
      rationale: params.rationale,
      payload: params.payload,
      status: 'pending',
      createdAt,
    };
  }

  listPendingApprovals(status?: ApprovalStatus): readonly PendingApproval[] {
    const rows = (
      status
        ? this.db
            .prepare(
              'SELECT * FROM pending_approvals WHERE status = ? ORDER BY created_at DESC',
            )
            .all(status)
        : this.db
            .prepare('SELECT * FROM pending_approvals ORDER BY created_at DESC')
            .all()
    ) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: String(row.id),
      sessionId: String(row.session_id),
      type: String(row.type) as PendingApprovalType,
      title: String(row.title),
      rationale: String(row.rationale),
      payload: JSON.parse(String(row.payload_json)) as Record<string, unknown>,
      status: String(row.status) as ApprovalStatus,
      createdAt: String(row.created_at),
      decidedAt: row.decided_at ? String(row.decided_at) : undefined,
    }));
  }

  getApprovalById(approvalId: string): PendingApproval | null {
    const row = this.db
      .prepare('SELECT * FROM pending_approvals WHERE id = ?')
      .get(approvalId) as Record<string, unknown> | undefined;
    if (!row) {
      return null;
    }
    return {
      id: String(row.id),
      sessionId: String(row.session_id),
      type: String(row.type) as PendingApprovalType,
      title: String(row.title),
      rationale: String(row.rationale),
      payload: JSON.parse(String(row.payload_json)) as Record<string, unknown>,
      status: String(row.status) as ApprovalStatus,
      createdAt: String(row.created_at),
      decidedAt: row.decided_at ? String(row.decided_at) : undefined,
    };
  }

  resolveApproval(
    approvalId: string,
    decision: 'approved' | 'rejected',
  ): PendingApproval {
    const existing = this.getApprovalById(approvalId);
    if (!existing) {
      throw new Error(`Approval request not found: ${approvalId}`);
    }
    if (existing.status !== 'pending') {
      return existing;
    }

    if (decision === 'approved') {
      this.executeApprovedAction(existing);
    }

    const decidedAt = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE pending_approvals SET status = ?, decided_at = ? WHERE id = ?',
      )
      .run(decision, decidedAt, approvalId);

    return this.getApprovalById(approvalId)!;
  }

  private executeApprovedAction(approval: PendingApproval): void {
    const payload = approval.payload;
    if (approval.type === 'insert_trip_stop') {
      const stopId = String(payload.stopId ?? '');
      const insertIndex = Number(payload.insertIndex ?? 0);
      const timeSlot = String(payload.timeSlot ?? 'Recommended baby break');
      const parentNote = String(payload.parentNote ?? '');
      const plan = this.getTripPlan();
      if (!stopId || plan.stops.some((s) => s.stopId === stopId)) {
        return;
      }
      const clampedIndex = Math.max(
        0,
        Math.min(plan.stops.length, insertIndex),
      );
      const nextStops: PlannedStop[] = [
        ...plan.stops.slice(0, clampedIndex),
        {stopId, timeSlot, parentNote, visited: false},
        ...plan.stops.slice(clampedIndex),
      ];
      this.saveTripPlan({...plan, stops: nextStops});
      return;
    }

    if (approval.type === 'save_discovered_stop') {
      this.createStop({
        name: String(payload.name ?? 'Discovered Stop'),
        city: String(payload.city ?? 'My Trip'),
        neighborhood: String(payload.neighborhood ?? 'Discovered via Maps'),
        category: (payload.category as StopCategory) ?? 'rest_stop',
        summary: String(payload.summary ?? 'Parent-approved Maps stop.'),
        accessNotes: String(
          payload.accessNotes ?? 'Check Google Maps for step-free entry.',
        ),
        hours: String(payload.hours ?? 'Check Google Maps hours'),
        ageRange: String(payload.ageRange ?? '0-24 months'),
        calmLevel: (payload.calmLevel as CalmLevel) ?? 'moderate',
        amenities: Array.isArray(payload.amenities)
          ? (payload.amenities as Amenity[])
          : ['stroller_accessible'],
        mapsUri: payload.mapsUri ? String(payload.mapsUri) : undefined,
      });
      return;
    }

    if (approval.type === 'add_checklist_item') {
      this.addChecklistItem(
        String(payload.label ?? 'Baby travel item'),
        (payload.category as ChecklistCategory) ?? 'solids_feeding',
        String(payload.tip ?? ''),
      );
    }
  }

  // --- Intent-vs-Outcome Telemetry ---

  insertTelemetry(record: InteractionTelemetryRecord): void {
    this.db
      .prepare(`
        INSERT INTO interaction_telemetry (
          trace_id, session_id, user_prompt_preview, classified_intent,
          routed_agent, model_tier, model_used, tools_invoked_json,
          guardrail_action, hitl_proposed_count, outcome_status,
          latency_ms, input_tokens, output_tokens, pii_redacted_count, created_at
        ) VALUES (
          @traceId, @sessionId, @userPromptPreview, @classifiedIntent,
          @routedAgent, @modelTier, @modelUsed, @toolsInvokedJson,
          @guardrailAction, @hitlProposedCount, @outcomeStatus,
          @latencyMs, @inputTokens, @outputTokens, @piiRedactedCount, @createdAt
        )
      `)
      .run({
        traceId: record.traceId,
        sessionId: record.sessionId,
        userPromptPreview: record.userPromptPreview,
        classifiedIntent: record.classifiedIntent,
        routedAgent: record.routedAgent,
        modelTier: record.modelTier,
        modelUsed: record.modelUsed,
        toolsInvokedJson: JSON.stringify(record.toolsInvoked),
        guardrailAction: record.guardrailAction,
        hitlProposedCount: record.hitlProposedCount,
        outcomeStatus: record.outcomeStatus,
        latencyMs: record.latencyMs,
        inputTokens: record.inputTokens,
        outputTokens: record.outputTokens,
        piiRedactedCount: record.piiRedactedCount,
        createdAt: new Date().toISOString(),
      });
  }

  getObservabilitySummary(): ObservabilitySummary {
    const totals = this.db
      .prepare(
        'SELECT COUNT(*) AS count, COALESCE(AVG(latency_ms), 0) AS avg_latency FROM interaction_telemetry',
      )
      .get() as {count: number; avg_latency: number};

    const intentRows = this.db
      .prepare(
        'SELECT classified_intent AS key, COUNT(*) AS count FROM interaction_telemetry GROUP BY classified_intent',
      )
      .all() as Array<{key: string; count: number}>;

    const outcomeRows = this.db
      .prepare(
        'SELECT outcome_status AS key, COUNT(*) AS count FROM interaction_telemetry GROUP BY outcome_status',
      )
      .all() as Array<{key: string; count: number}>;

    const approvalRows = this.db
      .prepare(
        'SELECT status AS key, COUNT(*) AS count FROM pending_approvals GROUP BY status',
      )
      .all() as Array<{key: string; count: number}>;

    const recentRows = this.db
      .prepare(`
        SELECT trace_id, classified_intent, routed_agent, model_used, outcome_status, latency_ms, created_at
        FROM interaction_telemetry
        ORDER BY id DESC
        LIMIT 12
      `)
      .all() as Array<Record<string, unknown>>;

    const toRecord = (rows: Array<{key: string; count: number}>) => {
      const result: Record<string, number> = {};
      for (const row of rows) {
        result[row.key] = row.count;
      }
      return result;
    };

    return {
      totalInteractions: totals.count,
      intentBreakdown: toRecord(intentRows),
      outcomeBreakdown: toRecord(outcomeRows),
      avgLatencyMs: Math.round(totals.avg_latency),
      approvalDecisions: toRecord(approvalRows),
      recentTraces: recentRows.map((row) => ({
        traceId: String(row.trace_id),
        intent: String(row.classified_intent),
        routedAgent: String(row.routed_agent),
        modelUsed: String(row.model_used),
        outcomeStatus: String(row.outcome_status),
        latencyMs: Number(row.latency_ms),
        createdAt: String(row.created_at),
      })),
    };
  }
}
