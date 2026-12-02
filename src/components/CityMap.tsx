import {MapPin} from 'lucide-react';
import {useMemo} from 'react';
import {BabyStop, CATEGORY_META} from '../types';
import {CategoryIcon} from './CategoryIcon';

interface MapPinPosition {
  readonly stop: BabyStop;
  readonly leftPercent: number;
  readonly topPercent: number;
  readonly tripIndex: number | null;
}

const MIN_X = 14;
const MAX_X = 86;
const MIN_Y = 20;
const MAX_Y = 76;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function CityMap({
  stops,
  selectedStopId,
  cityLabel,
  plannedOrder,
  onSelectStop,
}: {
  readonly stops: readonly BabyStop[];
  readonly selectedStopId: string | null;
  readonly cityLabel: string;
  readonly plannedOrder: ReadonlyMap<string, number>;
  readonly onSelectStop: (stopId: string) => void;
}) {
  const pins = useMemo<readonly MapPinPosition[]>(() => {
    if (stops.length === 0) {
      return [];
    }
    let minLat = stops[0].latitude;
    let maxLat = stops[0].latitude;
    let minLng = stops[0].longitude;
    let maxLng = stops[0].longitude;

    for (const stop of stops) {
      minLat = Math.min(minLat, stop.latitude);
      maxLat = Math.max(maxLat, stop.latitude);
      minLng = Math.min(minLng, stop.longitude);
      maxLng = Math.max(maxLng, stop.longitude);
    }

    const latSpan = Math.max(maxLat - minLat, 0.008);
    const lngSpan = Math.max(maxLng - minLng, 0.008);
    const placed: Array<{x: number; y: number}> = [];

    return stops.map((stop) => {
      let x =
        stops.length === 1
          ? 50
          : MIN_X + ((stop.longitude - minLng) / lngSpan) * (MAX_X - MIN_X);
      let y =
        stops.length === 1
          ? 48
          : MAX_Y - ((stop.latitude - minLat) / latSpan) * (MAX_Y - MIN_Y);

      for (const prev of placed) {
        if (Math.hypot(x - prev.x, y - prev.y) < 10) {
          x = clamp(x + 8, MIN_X, MAX_X);
          y = clamp(y + (y >= prev.y ? 6 : -6), MIN_Y, MAX_Y);
        }
      }
      placed.push({x, y});

      return {
        stop,
        leftPercent: Number(x.toFixed(1)),
        topPercent: Number(y.toFixed(1)),
        tripIndex: plannedOrder.get(stop.id) ?? null,
      };
    });
  }, [stops, plannedOrder]);

  return (
    <section
      aria-label="Interactive baby stops map"
      className="relative w-full h-56 sm:h-64 rounded-2xl border border-[#d8d2c6] bg-[#f3efe6] overflow-hidden shadow-xs"
    >
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox="0 0 800 320"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <rect width="800" height="320" fill="#f3efe6" />
        <path
          d="M-20,245 C120,200 240,285 395,235 C545,188 660,255 820,205 L820,330 L-20,330 Z"
          fill="#dfecea"
        />
        <ellipse cx="185" cy="108" rx="110" ry="52" fill="#e4eedf" />
        <ellipse cx="605" cy="122" rx="125" ry="58" fill="#e4eedf" />
        <path
          d="M0,145 Q210,115 420,158 T800,132"
          fill="none"
          stroke="rgba(124,137,131,0.28)"
          strokeWidth="2"
          strokeDasharray="6 6"
        />
        <path
          d="M175,0 Q235,160 205,320"
          fill="none"
          stroke="rgba(124,137,131,0.22)"
          strokeWidth="2"
          strokeDasharray="6 6"
        />
        <path
          d="M525,0 Q495,145 565,320"
          fill="none"
          stroke="rgba(124,137,131,0.22)"
          strokeWidth="2"
          strokeDasharray="6 6"
        />
      </svg>

      <div className="absolute top-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/92 backdrop-blur-xs border border-[#d8d2c6] text-xs font-medium text-[#1b2421]">
        <MapPin className="w-3.5 h-3.5 text-[#2a6b62]" />
        <span>{cityLabel || 'All Cities'}</span>
        <span className="pl-1.5 border-l border-[#d8d2c6] text-[#4f5c57]">
          {stops.length} stops
        </span>
      </div>

      {pins.length === 0 ? (
        <div className="relative z-10 h-full flex items-center justify-center text-sm text-[#4f5c57] px-4 text-center">
          No stops match your active filters.
        </div>
      ) : (
        <div className="absolute inset-0 z-10">
          {pins.map(({stop, leftPercent, topPercent, tripIndex}) => {
            const meta = CATEGORY_META[stop.category];
            const isSelected = stop.id === selectedStopId;
            return (
              <button
                key={stop.id}
                type="button"
                onClick={() => onSelectStop(stop.id)}
                aria-pressed={isSelected}
                aria-label={`${stop.name} (${meta.shortLabel})`}
                style={{
                  left: `${leftPercent}%`,
                  top: `${topPercent}%`,
                  backgroundColor: meta.accentHex,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full border-2 border-white text-white flex items-center justify-center shadow-md transition-transform cursor-pointer ${
                  isSelected
                    ? 'z-30 scale-[1.15] ring-4 ring-[#2a6b62]/25'
                    : 'z-10 hover:scale-110'
                }`}
              >
                <CategoryIcon category={stop.category} className="w-4 h-4" />
                {tripIndex !== null && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#1b2421] text-white border border-white font-mono-code text-[10px] font-semibold flex items-center justify-center">
                    {tripIndex}
                  </span>
                )}
                {isSelected && (
                  <span className="absolute top-[calc(100%+6px)] left-1/2 -translate-x-1/2 max-w-[180px] truncate px-2.5 py-1 rounded-lg bg-white/95 border border-[#d8d2c6] text-[#1b2421] text-[11px] font-semibold shadow-sm pointer-events-none">
                    {stop.name}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="absolute bottom-2.5 left-2.5 z-10 inline-flex flex-wrap items-center gap-2.5 px-3 py-1 rounded-full bg-white/92 backdrop-blur-xs border border-[#d8d2c6] text-[11px] font-medium text-[#4f5c57]">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#c05632]" />
          Mother Room
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#2a6b62]" />
          Rest Stop
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-[#a67417]" />
          Baby Sight
        </span>
      </div>
    </section>
  );
}
