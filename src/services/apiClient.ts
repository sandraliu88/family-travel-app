import type {
  AgentChatRequest,
  AgentChatResponse,
  BabyStop,
  ChecklistCategory,
  ChecklistItem,
  CreateStopInput,
  ObservabilitySummary,
  PendingApproval,
  TripPlan,
} from '../types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as {error?: string};
      if (body.error) {
        message = body.error;
      }
    } catch {
      // Fall back to HTTP status string.
    }
    throw new Error(message);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const apiClient = {
  async fetchHealth(): Promise<{
    readonly status: string;
    readonly liveGeminiConfigured: boolean;
  }> {
    return jsonFetch('/api/health');
  },

  async listStops(): Promise<{
    readonly stops: readonly BabyStop[];
    readonly availableCities: readonly string[];
  }> {
    return jsonFetch('/api/stops');
  },

  async createStop(input: CreateStopInput): Promise<BabyStop> {
    const res = await jsonFetch<{readonly stop: BabyStop}>('/api/stops', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.stop;
  },

  async addParentTip(
    stopId: string,
    author: string,
    note: string,
    verifiedClean: boolean,
  ): Promise<BabyStop> {
    const res = await jsonFetch<{readonly stop: BabyStop}>(
      `/api/stops/${encodeURIComponent(stopId)}/tips`,
      {
        method: 'POST',
        body: JSON.stringify({author, note, verifiedClean}),
      },
    );
    return res.stop;
  },

  async getTripPlan(): Promise<TripPlan> {
    const res = await jsonFetch<{readonly plan: TripPlan}>('/api/plan');
    return res.plan;
  },

  async updateTripPlan(plan: TripPlan): Promise<TripPlan> {
    const res = await jsonFetch<{readonly plan: TripPlan}>('/api/plan', {
      method: 'PUT',
      body: JSON.stringify(plan),
    });
    return res.plan;
  },

  async listChecklist(): Promise<readonly ChecklistItem[]> {
    const res = await jsonFetch<{readonly items: readonly ChecklistItem[]}>(
      '/api/checklist',
    );
    return res.items;
  },

  async toggleChecklistItem(itemId: string): Promise<ChecklistItem> {
    const res = await jsonFetch<{readonly item: ChecklistItem}>(
      `/api/checklist/${encodeURIComponent(itemId)}/toggle`,
      {method: 'POST'},
    );
    return res.item;
  },

  async addChecklistItem(
    label: string,
    category: ChecklistCategory,
    tip: string,
  ): Promise<ChecklistItem> {
    const res = await jsonFetch<{readonly item: ChecklistItem}>(
      '/api/checklist',
      {
        method: 'POST',
        body: JSON.stringify({label, category, tip}),
      },
    );
    return res.item;
  },

  async deleteChecklistItem(itemId: string): Promise<void> {
    await jsonFetch<void>(`/api/checklist/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    });
  },

  async sendAgentChat(request: AgentChatRequest): Promise<AgentChatResponse> {
    return jsonFetch<AgentChatResponse>('/api/agent/chat', {
      method: 'POST',
      body: JSON.stringify(request),
    });
  },

  async resolveApproval(
    approvalId: string,
    decision: 'approved' | 'rejected',
  ): Promise<{
    readonly approval: PendingApproval;
    readonly plan: TripPlan;
    readonly checklist: readonly ChecklistItem[];
    readonly stops: readonly BabyStop[];
  }> {
    return jsonFetch(`/api/approvals/${encodeURIComponent(approvalId)}/decision`, {
      method: 'POST',
      body: JSON.stringify({decision}),
    });
  },

  async getObservabilitySummary(): Promise<ObservabilitySummary> {
    return jsonFetch('/api/observability/summary');
  },
};
