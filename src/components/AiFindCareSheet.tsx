import {
  Check,
  ExternalLink,
  LocateFixed,
  MapPin,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {FormEvent, useEffect, useState} from 'react';
import {
  buildStopFromGroundedPlace,
  GeminiCareSearchResult,
  GroundedMapPlace,
  hasGeminiApiKey,
  searchCareWithGeminiMaps,
} from '../services/geminiCareSearch';
import {BabyStop, CreateStopInput} from '../types';

const QUICK_PROMPTS: readonly string[] = [
  'Quiet mother room & clean changing table',
  'Stroller-smooth cafe with high chairs & baby snacks',
  'Step-free park or indoor baby sight with nursing room',
];

export function AiFindCareSheet({
  open,
  defaultCity,
  onClose,
  onSavePlace,
}: {
  readonly open: boolean;
  readonly defaultCity: string;
  readonly onClose: () => void;
  readonly onSavePlace: (input: CreateStopInput) => BabyStop;
}) {
  const [cityInput, setCityInput] = useState(defaultCity || 'San Francisco');
  const [query, setQuery] = useState(QUICK_PROMPTS[0]);
  const [useGps, setUseGps] = useState(false);
  const [coords, setCoords] = useState<{
    readonly latitude: number;
    readonly longitude: number;
  } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GeminiCareSearchResult | null>(null);
  const [savedUris, setSavedUris] = useState<ReadonlySet<string>>(new Set());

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
        setGpsStatus('Using your current GPS area');
      },
      () => {
        setUseGps(false);
        setGpsStatus('Location permission declined—searching by city name.');
      },
      {timeout: 8000},
    );
  };

  const runSearch = async (customQuery?: string) => {
    const activeQuery = (customQuery ?? query).trim();
    if (!activeQuery || loading) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await searchCareWithGeminiMaps({
        query: activeQuery,
        cityHint: useGps ? '' : cityInput,
        coordinates: useGps && coords ? coords : undefined,
      });
      setResult(response);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach Gemini Maps search right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runSearch();
  };

  const handleSavePlace = (place: GroundedMapPlace) => {
    const draft = buildStopFromGroundedPlace(
      place,
      query,
      cityInput.trim() || defaultCity || 'My Trip',
    );
    onSavePlace(draft);
    setSavedUris((prev) => new Set([...prev, place.uri]));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1b2421]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Find baby care anywhere with Gemini and Google Maps"
    >
      <div className="w-full sm:max-w-xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#faf8f4] border border-[#d8d2c6] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-white border-b border-[#d8d2c6]">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#d2efe9] text-[#0c3b35] flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-[#1b2421] leading-tight">
                Find Care Anywhere
              </h2>
              <p className="text-xs text-[#4f5c57]">
                Powered by Gemini + Google Maps grounding
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Gemini search"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#4f5c57] hover:bg-[#f4f0e8] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!hasGeminiApiKey() && (
            <div className="p-3.5 rounded-2xl bg-[#f6ebd1] text-[#6b490c] text-xs leading-relaxed">
              <strong>AI Studio Ready:</strong> When you open this project in{' '}
              <strong>Google AI Studio Build</strong>, your{' '}
              <code className="font-mono-code">GEMINI_API_KEY</code> is wired
              automatically. Locally, add it to{' '}
              <code className="font-mono-code">.env.local</code>.
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex gap-2">
              <div className="flex-1">
                <label
                  htmlFor="ai-city-input"
                  className="block text-xs font-semibold text-[#4f5c57] mb-1"
                >
                  City, neighborhood, or terminal
                </label>
                <input
                  id="ai-city-input"
                  type="text"
                  value={cityInput}
                  onChange={(e) => {
                    setCityInput(e.target.value);
                    setUseGps(false);
                  }}
                  placeholder="e.g. Shibuya Station, Paris Marais, LAX..."
                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-[#d8d2c6] text-sm text-[#1b2421] focus:outline-none focus:border-[#2a6b62]"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  onClick={requestLocation}
                  className={`h-11 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    useGps
                      ? 'bg-[#2a6b62] text-white border-[#2a6b62]'
                      : 'bg-white text-[#1b2421] border-[#d8d2c6] hover:bg-[#f4f0e8]'
                  }`}
                >
                  <LocateFixed className="w-4 h-4" />
                  Near me
                </button>
              </div>
            </div>

            {gpsStatus && (
              <p className="text-xs text-[#2a6b62] font-medium">{gpsStatus}</p>
            )}

            <div>
              <label
                htmlFor="ai-query-input"
                className="block text-xs font-semibold text-[#4f5c57] mb-1"
              >
                What does your baby need right now?
              </label>
              <div className="flex gap-2">
                <input
                  id="ai-query-input"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. Quiet nursing room or high-chair cafe..."
                  className="flex-1 h-11 px-3.5 rounded-xl bg-white border border-[#d8d2c6] text-sm text-[#1b2421] focus:outline-none focus:border-[#2a6b62]"
                />
                <button
                  type="submit"
                  disabled={loading || !query.trim()}
                  className="h-11 px-4 rounded-xl bg-[#2a6b62] text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  {loading ? 'Finding...' : 'Find'}
                </button>
              </div>
            </div>

            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {QUICK_PROMPTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setQuery(preset);
                    void runSearch(preset);
                  }}
                  className="shrink-0 px-3 py-2 rounded-full bg-white border border-[#d8d2c6] text-xs font-medium text-[#4f5c57] hover:border-[#2a6b62] hover:text-[#1b2421] cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </form>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-[#fce6df] text-[#8c3518] text-sm"
            >
              {error}
            </div>
          )}

          {loading && (
            <div className="p-6 rounded-2xl bg-white border border-[#d8d2c6] text-center text-sm text-[#4f5c57]">
              Checking Google Maps for calm mother rooms, high chairs &amp;
              step-free access...
            </div>
          )}

          {result && !loading && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-white border border-[#d8d2c6] text-sm text-[#1b2421] whitespace-pre-line leading-relaxed">
                {result.summary}
              </div>

              {result.places.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4f5c57]">
                    Google Maps Places ({result.places.length})
                  </h3>
                  {result.places.map((place) => {
                    const isSaved = savedUris.has(place.uri);
                    return (
                      <div
                        key={place.uri}
                        className="p-3.5 rounded-2xl bg-white border border-[#d8d2c6] flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <MapPin className="w-4 h-4 shrink-0 text-[#c05632]" />
                          <span className="text-sm font-semibold text-[#1b2421] truncate">
                            {place.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <a
                            href={place.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-9 px-3 rounded-full border border-[#d8d2c6] text-xs font-semibold text-[#1b2421] inline-flex items-center gap-1 hover:bg-[#f4f0e8]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Maps
                          </a>
                          <button
                            type="button"
                            disabled={isSaved}
                            onClick={() => handleSavePlace(place)}
                            className={`h-9 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              isSaved
                                ? 'bg-[#d2efe9] text-[#0c3b35]'
                                : 'bg-[#2a6b62] text-white'
                            }`}
                          >
                            {isSaved ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                Saved
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                Save Stop
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
