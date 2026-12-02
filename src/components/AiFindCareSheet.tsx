import {
  Check,
  ExternalLink,
  LocateFixed,
  MapPin,
  Send,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {FormEvent, useEffect, useState} from 'react';
import {apiClient} from '../services/apiClient';
import type {
  AgentChatResponse,
  BabyStop,
  ChecklistItem,
  PendingApproval,
  TripPlan,
} from '../types';

const QUICK_PROMPTS: readonly string[] = [
  'I need a quiet mother room right now',
  'Balance my day plan rhythm & suggest a pit stop',
  'Check my packing checklist for baby solids & stroller',
  'Find stroller-smooth cafes with high chairs near Shibuya',
];

interface ChatTurn {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly meta?: AgentChatResponse;
}

function getOrCreateSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem('family_travel_session_id');
    if (existing) {
      return existing;
    }
    const created = `sess-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    window.sessionStorage.setItem('family_travel_session_id', created);
    return created;
  } catch {
    return 'default-session';
  }
}

export function AiFindCareSheet({
  open,
  defaultCity,
  onClose,
  onApprovalApplied,
}: {
  readonly open: boolean;
  readonly defaultCity: string;
  readonly onClose: () => void;
  readonly onApprovalApplied: (snapshot: {
    readonly stops: readonly BabyStop[];
    readonly plan: TripPlan;
    readonly checklist: readonly ChecklistItem[];
  }) => void;
}) {
  const [sessionId] = useState<string>(() => getOrCreateSessionId());
  const [cityInput, setCityInput] = useState(defaultCity || 'San Francisco');
  const [messageInput, setMessageInput] = useState('');
  const [useGps, setUseGps] = useState(false);
  const [coords, setCoords] = useState<{
    readonly latitude: number;
    readonly longitude: number;
  } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<readonly ChatTurn[]>([]);
  const [approvalStates, setApprovalStates] = useState<
    Readonly<Record<string, PendingApproval['status']>>
  >({});

  useEffect(() => {
    if (open && defaultCity) {
      setCityInput(defaultCity);
    }
  }, [open, defaultCity]);

  if (!open) {
    return null;
  }

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Location is unavailable in this browser.');
      return;
    }
    setGpsStatus('Finding your position...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setUseGps(true);
        setGpsStatus('GPS ready for live Maps discovery');
      },
      () => {
        setUseGps(false);
        setGpsStatus('Location declined—using city field instead.');
      },
      {timeout: 8000},
    );
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? messageInput).trim();
    if (!text || loading) {
      return;
    }
    setMessageInput('');
    setError(null);
    setLoading(true);
    setTurns((prev) => [
      ...prev,
      {id: `u-${Date.now()}`, role: 'user', text},
    ]);

    try {
      const response = await apiClient.sendAgentChat({
        sessionId,
        message: text,
        cityHint: useGps ? undefined : cityInput.trim() || undefined,
        coordinates: useGps && coords ? coords : undefined,
      });

      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: response.reply,
          meta: response,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach the backend AI concierge.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDecision = async (
    approvalId: string,
    decision: 'approved' | 'rejected',
  ) => {
    try {
      const res = await apiClient.resolveApproval(approvalId, decision);
      setApprovalStates((prev) => ({...prev, [approvalId]: res.approval.status}));
      onApprovalApplied({
        stops: res.stops,
        plan: res.plan,
        checklist: res.checklist,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save approval decision.',
      );
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void sendMessage();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1b2421]/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Multi-Agent AI Care Concierge"
    >
      <div className="w-full sm:max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#faf8f4] border border-[#d8d2c6] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-white border-b border-[#d8d2c6]">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#d2efe9] text-[#0c3b35] flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#1b2421] leading-tight">
                AI Care Concierge
              </h2>
              <p className="text-xs text-[#4f5c57]">
                Multi-agent router · Custom tools · Memory · Human-in-the-loop
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Concierge"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#4f5c57] hover:bg-[#f4f0e8] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* City + GPS Context Strip */}
        <div className="px-5 py-3 bg-[#f4f0e8] border-b border-[#d8d2c6] flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={cityInput}
            onChange={(e) => {
              setCityInput(e.target.value);
              setUseGps(false);
            }}
            aria-label="City or neighborhood context"
            placeholder="City / terminal (e.g. San Francisco, Shibuya)"
            className="flex-1 min-w-[180px] h-9 px-3 rounded-full bg-white border border-[#d8d2c6] text-xs text-[#1b2421]"
          />
          <button
            type="button"
            onClick={requestLocation}
            className={`h-9 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
              useGps
                ? 'bg-[#2a6b62] text-white border-[#2a6b62]'
                : 'bg-white text-[#1b2421] border-[#d8d2c6]'
            }`}
          >
            <LocateFixed className="w-3.5 h-3.5" />
            Near me
          </button>
          {gpsStatus && (
            <span className="text-[11px] text-[#2a6b62] font-medium">
              {gpsStatus}
            </span>
          )}
        </div>

        {/* Conversation Feed */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {turns.length === 0 && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-white border border-[#d8d2c6] text-sm text-[#4f5c57] leading-relaxed">
                Ask for an urgent mother room, check if your itinerary has
                enough rest breaks, audit your solids &amp; stroller packing
                list, or discover live places on Google Maps. Any suggested
                change to your plan asks for your approval first.
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_PROMPTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => void sendMessage(preset)}
                    className="px-3.5 py-2 rounded-full bg-white border border-[#d8d2c6] text-xs font-medium text-[#1b2421] hover:border-[#2a6b62] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex flex-col gap-2 ${
                turn.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[92%] p-3.5 rounded-2xl text-sm whitespace-pre-line leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-[#2a6b62] text-white rounded-br-md'
                    : 'bg-white border border-[#d8d2c6] text-[#1b2421] rounded-bl-md'
                }`}
              >
                {turn.text}
              </div>

              {turn.meta && (
                <div className="w-full space-y-2.5">
                  {/* Agent & Observability Badges */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#4f5c57]">
                    <span className="px-2 py-0.5 rounded-full bg-[#eee9de] font-medium">
                      {turn.meta.routedAgent}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#eee9de] font-mono-code">
                      {turn.meta.modelUsed}
                    </span>
                    {turn.meta.toolsInvoked.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#d9efe9] text-[#134a41] font-medium">
                        <Wrench className="w-3 h-3" />
                        {Array.from(new Set(turn.meta.toolsInvoked)).join(', ')}
                      </span>
                    )}
                    <span className="font-mono-code text-[10px] text-[#4f5c57]">
                      trace:{turn.meta.traceId.slice(0, 8)} ·{' '}
                      {turn.meta.latencyMs}ms
                    </span>
                  </div>

                  {/* Human-in-the-Loop Pending Approval Cards */}
                  {turn.meta.pendingApprovals.map((approval) => {
                    const currentStatus =
                      approvalStates[approval.id] ?? approval.status;
                    return (
                      <div
                        key={approval.id}
                        className="p-3.5 rounded-2xl bg-[#f6ebd1]/60 border border-[#a67417]/40 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#6b490c]">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Needs Your Approval
                            </span>
                            <p className="text-sm font-semibold text-[#1b2421] mt-0.5">
                              {approval.title}
                            </p>
                            <p className="text-xs text-[#4f5c57]">
                              {approval.rationale}
                            </p>
                          </div>
                        </div>

                        {currentStatus === 'pending' ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleDecision(approval.id, 'approved')
                              }
                              className="h-9 px-4 rounded-full bg-[#2a6b62] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDecision(approval.id, 'rejected')
                              }
                              className="h-9 px-4 rounded-full bg-white border border-[#d8d2c6] text-xs font-semibold text-[#4f5c57] cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs font-semibold text-[#2a6b62]">
                            {currentStatus === 'approved'
                              ? 'Approved & applied to your travel plan.'
                              : 'Dismissed—no changes made.'}
                          </p>
                        )}
                      </div>
                    );
                  })}

                  {/* Grounded Google Maps Places */}
                  {turn.meta.groundedPlaces.length > 0 && (
                    <div className="space-y-1.5">
                      {turn.meta.groundedPlaces.map((place) => (
                        <div
                          key={place.uri}
                          className="px-3.5 py-2.5 rounded-xl bg-white border border-[#d8d2c6] flex items-center justify-between gap-2"
                        >
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1b2421] truncate">
                            <MapPin className="w-3.5 h-3.5 text-[#c05632] shrink-0" />
                            {place.title}
                          </span>
                          <a
                            href={place.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 h-8 px-3 rounded-full border border-[#d8d2c6] text-xs font-semibold text-[#2a6b62] inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Maps
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="p-3.5 rounded-2xl bg-white border border-[#d8d2c6] text-xs text-[#4f5c57]">
              Routing your request &amp; checking verified baby stops...
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-[#fce6df] text-[#8c3518] text-xs"
            >
              {error}
            </div>
          )}
        </div>

        {/* Bottom Thumb Input Bar */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 bg-white border-t border-[#d8d2c6] flex items-center gap-2"
        >
          <input
            type="text"
            value={messageInput}
            onChange={(e) => setMessageInput(e.target.value)}
            placeholder="Ask for mother rooms, rhythm check, or packing tips..."
            aria-label="Message AI Care Concierge"
            className="flex-1 h-11 px-4 rounded-full bg-[#faf8f4] border border-[#d8d2c6] text-sm text-[#1b2421] focus:outline-none focus:border-[#2a6b62]"
          />
          <button
            type="submit"
            disabled={loading || !messageInput.trim()}
            aria-label="Send message"
            className="w-11 h-11 rounded-full bg-[#2a6b62] text-white flex items-center justify-center disabled:opacity-45 cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
