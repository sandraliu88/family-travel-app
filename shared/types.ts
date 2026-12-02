export type StopCategory = 'mother_room' | 'rest_stop' | 'baby_sight';

export type Amenity =
  | 'nursing_room'
  | 'changing_table'
  | 'stroller_accessible'
  | 'elevator'
  | 'high_chair'
  | 'baby_cafe'
  | 'hot_water'
  | 'bottle_warmer'
  | 'quiet_space'
  | 'comfy_seating'
  | 'sink'
  | 'privacy_lock'
  | 'partner_friendly'
  | 'free_entry';

export type CalmLevel = 'quiet' | 'moderate' | 'lively';

export type ChecklistCategory =
  | 'diaper_bag'
  | 'solids_feeding'
  | 'stroller_sleep'
  | 'transit';

export type AppTab = 'explore' | 'planner' | 'checklist' | 'add';

export interface ParentTip {
  readonly id: string;
  readonly author: string;
  readonly note: string;
  readonly createdDate: string;
  readonly verifiedClean: boolean;
}

export interface BabyStop {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly neighborhood: string;
  readonly category: StopCategory;
  readonly summary: string;
  readonly accessNotes: string;
  readonly hours: string;
  readonly ageRange: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly rating: number;
  readonly calmLevel: CalmLevel;
  readonly amenities: readonly Amenity[];
  readonly tips: readonly ParentTip[];
  readonly communityVerified: boolean;
  readonly mapsUri?: string;
}

export interface CreateStopInput {
  readonly name: string;
  readonly city: string;
  readonly neighborhood: string;
  readonly category: StopCategory;
  readonly summary: string;
  readonly accessNotes: string;
  readonly hours: string;
  readonly ageRange: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly calmLevel: CalmLevel;
  readonly amenities: readonly Amenity[];
  readonly initialTip?: string;
  readonly mapsUri?: string;
}

export interface PlannedStop {
  readonly stopId: string;
  readonly timeSlot: string;
  readonly parentNote: string;
  readonly visited: boolean;
}

export interface TripPlan {
  readonly city: string;
  readonly tripTitle: string;
  readonly babyAgeMonths: number;
  readonly feedingIntervalHours: number;
  readonly stops: readonly PlannedStop[];
}

export interface ChecklistItem {
  readonly id: string;
  readonly label: string;
  readonly category: ChecklistCategory;
  readonly checked: boolean;
  readonly tip: string;
}

// --- Multi-Agent Orchestration, Memory, HITL & Observability Contracts ---

export type AgentIntent =
  | 'urgent_care'
  | 'itinerary_planning'
  | 'live_maps_discovery'
  | 'packing_audit'
  | 'memory_preference'
  | 'medical_emergency'
  | 'blocked_security'
  | 'general_help';

export type ModelTier = 'fast' | 'balanced' | 'reasoning' | 'deterministic';

export type RoutedAgent =
  | 'care_planner_specialist'
  | 'live_maps_scout'
  | 'multi_agent_synthesizer'
  | 'safety_guardrail'
  | 'offline_fallback';

export type PendingApprovalType =
  | 'insert_trip_stop'
  | 'save_discovered_stop'
  | 'add_checklist_item';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface PendingApproval {
  readonly id: string;
  readonly sessionId: string;
  readonly type: PendingApprovalType;
  readonly title: string;
  readonly rationale: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly status: ApprovalStatus;
  readonly createdAt: string;
  readonly decidedAt?: string;
}

export interface GroundedMapPlace {
  readonly title: string;
  readonly uri: string;
  readonly placeId?: string;
}

export interface FamilyMemory {
  readonly id: string;
  readonly sessionId: string;
  readonly category: 'feeding' | 'sleep' | 'mobility' | 'allergy' | 'general';
  readonly fact: string;
  readonly createdAt: string;
}

export interface AgentChatRequest {
  readonly sessionId: string;
  readonly message: string;
  readonly cityHint?: string;
  readonly coordinates?: {
    readonly latitude: number;
    readonly longitude: number;
  };
}

export interface AgentChatResponse {
  readonly sessionId: string;
  readonly traceId: string;
  readonly reply: string;
  readonly intent: AgentIntent;
  readonly routedAgent: RoutedAgent;
  readonly modelUsed: string;
  readonly modelTier: ModelTier;
  readonly toolsInvoked: readonly string[];
  readonly groundedPlaces: readonly GroundedMapPlace[];
  readonly pendingApprovals: readonly PendingApproval[];
  readonly recalledMemories: readonly string[];
  readonly guardrailNotice?: string;
  readonly historyCompacted: boolean;
  readonly latencyMs: number;
}

export interface ObservabilitySummary {
  readonly totalInteractions: number;
  readonly intentBreakdown: Readonly<Record<string, number>>;
  readonly outcomeBreakdown: Readonly<Record<string, number>>;
  readonly avgLatencyMs: number;
  readonly approvalDecisions: Readonly<Record<string, number>>;
  readonly recentTraces: readonly {
    readonly traceId: string;
    readonly intent: string;
    readonly routedAgent: string;
    readonly modelUsed: string;
    readonly outcomeStatus: string;
    readonly latencyMs: number;
    readonly createdAt: string;
  }[];
}
