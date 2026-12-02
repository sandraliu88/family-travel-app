import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Info,
  Lightbulb,
  Plus,
  PlusCircle,
  Trash2,
} from 'lucide-react';
import {useMemo} from 'react';
import {
  BabyStop,
  buildGoogleMapsUrl,
  CATEGORY_META,
  TripPlan,
} from '../types';
import {CategoryIcon} from './CategoryIcon';

const FEEDING_INTERVALS = [2, 2.5, 3, 3.5, 4] as const;

export function PlannerView({
  tripPlan,
  availableCities,
  allStops,
  stopsById,
  plannedStopIds,
  onUpdatePlan,
  onToggleTripStop,
  onInsertStopAt,
}: {
  readonly tripPlan: TripPlan;
  readonly availableCities: readonly string[];
  readonly allStops: readonly BabyStop[];
  readonly stopsById: ReadonlyMap<string, BabyStop>;
  readonly plannedStopIds: ReadonlySet<string>;
  readonly onUpdatePlan: (next: TripPlan) => void;
  readonly onToggleTripStop: (stop: BabyStop) => void;
  readonly onInsertStopAt: (stop: BabyStop, index: number) => void;
}) {
  const rows = useMemo(() => {
    const resolved: Array<{
      readonly index: number;
      readonly stop: BabyStop;
      readonly timeSlot: string;
      readonly parentNote: string;
      readonly visited: boolean;
    }> = [];
    for (const item of tripPlan.stops) {
      const stop = stopsById.get(item.stopId);
      if (stop) {
        resolved.push({
          index: resolved.length,
          stop,
          timeSlot: item.timeSlot,
          parentNote: item.parentNote,
          visited: item.visited,
        });
      }
    }
    return resolved;
  }, [tripPlan.stops, stopsById]);

  const quickAddStops = useMemo(
    () =>
      allStops.filter(
        (stop) => stop.city === tripPlan.city && !plannedStopIds.has(stop.id),
      ),
    [allStops, tripPlan.city, plannedStopIds],
  );

  const counts = useMemo(() => {
    let motherRooms = 0;
    let restStops = 0;
    let sights = 0;
    for (const row of rows) {
      if (row.stop.category === 'mother_room') {
        motherRooms++;
      } else if (row.stop.category === 'rest_stop') {
        restStops++;
      } else {
        sights++;
      }
    }
    return {motherRooms, restStops, sights};
  }, [rows]);

  const coach = useMemo(() => {
    const careOptions = quickAddStops.filter(
      (stop) =>
        stop.category === 'mother_room' || stop.category === 'rest_stop',
    );
    const preferredCare =
      careOptions.find((stop) => stop.category === 'mother_room') ??
      careOptions[0] ??
      null;

    if (rows.length === 0) {
      return {
        balanced: false,
        headline: 'Start with 1 stroller-smooth sight + 1 care stop',
        detail: `For a ${tripPlan.babyAgeMonths}-month-old feeding or snacking every ~${tripPlan.feedingIntervalHours} hrs, pairing each sight with a Mother Room or high-chair rest stop keeps outings relaxed.`,
        recommended: preferredCare,
        insertIndex: 0,
      };
    }

    for (let i = 0; i < rows.length - 1; i++) {
      if (
        rows[i].stop.category === 'baby_sight' &&
        rows[i + 1].stop.category === 'baby_sight'
      ) {
        return {
          balanced: false,
          headline: 'Two sights in a row—add a calm snack or nursing break',
          detail: `Slipping a Mother Room or high-chair Rest Stop between "${rows[i].stop.name}" and "${rows[i + 1].stop.name}" matches your ${tripPlan.feedingIntervalHours}-hour rhythm.`,
          recommended: preferredCare,
          insertIndex: i + 1,
        };
      }
    }

    if (counts.motherRooms === 0 && preferredCare) {
      return {
        balanced: false,
        headline: 'Bookmark a verified Mother Room in your day plan',
        detail: `Having a quiet nursing & changing stop lined up in ${tripPlan.city} takes the pressure off if baby gets hungry early.`,
        recommended: preferredCare,
        insertIndex: Math.min(1, rows.length),
      };
    }

    return {
      balanced: true,
      headline: 'Calm, baby-paced rhythm!',
      detail: `Your ${tripPlan.city} plan weaves verified mother rooms and snack/rest breaks around your sights.`,
      recommended: null,
      insertIndex: rows.length,
    };
  }, [rows, quickAddStops, counts.motherRooms, tripPlan]);

  const moveStop = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= tripPlan.stops.length) {
      return;
    }
    const next = [...tripPlan.stops];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onUpdatePlan({...tripPlan, stops: next});
  };

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1b2421]">
          Baby-Paced Day Plan
        </h1>
        <p className="mt-1 text-sm text-[#4f5c57]">
          Weave mother rooms, high-chair snack breaks, and smooth sights at a
          gentle pace.
        </p>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-2xl bg-white border border-[#d8d2c6]">
        <div className="col-span-2 lg:col-span-1">
          <label
            htmlFor="plan-title"
            className="block text-xs font-semibold text-[#4f5c57] mb-1"
          >
            Day Plan Name
          </label>
          <input
            id="plan-title"
            type="text"
            value={tripPlan.tripTitle}
            onChange={(e) =>
              onUpdatePlan({...tripPlan, tripTitle: e.target.value})
            }
            className="w-full h-10 px-3 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="plan-city"
            className="block text-xs font-semibold text-[#4f5c57] mb-1"
          >
            City
          </label>
          <select
            id="plan-city"
            value={tripPlan.city}
            onChange={(e) =>
              onUpdatePlan({
                ...tripPlan,
                city: e.target.value,
                tripTitle: `Baby-Paced Day in ${e.target.value}`,
              })
            }
            className="w-full h-10 px-3 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
          >
            {availableCities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="plan-age"
            className="block text-xs font-semibold text-[#4f5c57] mb-1"
          >
            Baby Age (mo)
          </label>
          <input
            id="plan-age"
            type="number"
            min={0}
            max={36}
            value={tripPlan.babyAgeMonths}
            onChange={(e) =>
              onUpdatePlan({
                ...tripPlan,
                babyAgeMonths: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className="w-full h-10 px-3 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="plan-rhythm"
            className="block text-xs font-semibold text-[#4f5c57] mb-1"
          >
            Feed / Snack Rhythm
          </label>
          <select
            id="plan-rhythm"
            value={tripPlan.feedingIntervalHours}
            onChange={(e) =>
              onUpdatePlan({
                ...tripPlan,
                feedingIntervalHours: Number(e.target.value) || 3,
              })
            }
            className="w-full h-10 px-3 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
          >
            {FEEDING_INTERVALS.map((hrs) => (
              <option key={hrs} value={hrs}>
                Every {hrs} hrs
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Rhythm Coach Banner */}
      <section
        className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-4 ${
          coach.balanced
            ? 'bg-[#d2efe9] border-[#2a6b62] text-[#0c3b35]'
            : 'bg-[#fce6df] border-[#c05632] text-[#8c3518]'
        }`}
      >
        <div className="flex-1 min-w-[240px] space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-base">
            {coach.balanced ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <Lightbulb className="w-5 h-5 shrink-0" />
            )}
            <h2>{coach.headline}</h2>
          </div>
          <p className="text-sm leading-relaxed">{coach.detail}</p>
          <div className="flex flex-wrap gap-1.5 pt-1 text-xs font-semibold">
            <span className="px-2.5 py-1 rounded-full bg-white/75 text-[#1b2421]">
              {counts.motherRooms} Mother Rooms
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/75 text-[#1b2421]">
              {counts.restStops} Rest Stops
            </span>
            <span className="px-2.5 py-1 rounded-full bg-white/75 text-[#1b2421]">
              {counts.sights} Sights
            </span>
          </div>
        </div>

        {coach.recommended && (
          <div className="w-full sm:w-auto min-w-[220px] p-3.5 rounded-xl bg-white/92 text-[#1b2421] space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#4f5c57]">
              Suggested pit stop
            </span>
            <p className="text-sm font-semibold">{coach.recommended.name}</p>
            <p className="text-xs text-[#4f5c57] pb-1">
              {coach.recommended.neighborhood}
            </p>
            <button
              type="button"
              onClick={() =>
                onInsertStopAt(coach.recommended!, coach.insertIndex)
              }
              className="w-full h-10 px-3.5 rounded-full bg-[#2a6b62] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              Insert Pit Stop
            </button>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[#4f5c57]">
            Today&apos;s Stops ({rows.length})
          </h2>

          {rows.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-[#d8d2c6] bg-[#f4f0e8] text-center text-sm text-[#4f5c57]">
              Tap <strong>+ Add</strong> on any stop below to build your day.
            </div>
          ) : (
            <ol className="space-y-3">
              {rows.map((row) => {
                const meta = CATEGORY_META[row.stop.category];
                return (
                  <li
                    key={row.stop.id}
                    className={`p-4 rounded-2xl border border-[#d8d2c6] transition-opacity ${
                      row.visited ? 'bg-[#f4f0e8] opacity-75' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-full bg-[#2a6b62] text-white font-mono-code text-xs font-semibold flex items-center justify-center">
                          {row.index + 1}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${meta.bgClass} ${meta.textClass}`}
                        >
                          <CategoryIcon
                            category={row.stop.category}
                            className="w-3 h-3"
                          />
                          {meta.shortLabel}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={row.index === 0}
                          onClick={() => moveStop(row.index, -1)}
                          aria-label="Move stop earlier"
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#4f5c57] hover:bg-[#f4f0e8] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={row.index === rows.length - 1}
                          onClick={() => moveStop(row.index, 1)}
                          aria-label="Move stop later"
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#4f5c57] hover:bg-[#f4f0e8] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <a
                          href={buildGoogleMapsUrl(row.stop)}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open in Google Maps"
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#2a6b62] hover:bg-[#f4f0e8]"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onToggleTripStop(row.stop)}
                          aria-label="Remove stop from plan"
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#4f5c57] hover:bg-[#fce6df] hover:text-[#8c3518] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 cursor-pointer mb-1">
                      <input
                        type="checkbox"
                        checked={row.visited}
                        onChange={(e) => {
                          const stops = tripPlan.stops.map((s, idx) =>
                            idx === row.index
                              ? {...s, visited: e.target.checked}
                              : s,
                          );
                          onUpdatePlan({...tripPlan, stops});
                        }}
                        className="w-4 h-4 accent-[#2a6b62]"
                      />
                      <span
                        className={`text-base font-semibold ${
                          row.visited
                            ? 'line-through text-[#4f5c57]'
                            : 'text-[#1b2421]'
                        }`}
                      >
                        {row.stop.name}
                      </span>
                    </label>

                    <p className="text-xs text-[#4f5c57] mb-2">
                      {row.stop.neighborhood} · {row.stop.hours}
                    </p>

                    <div className="flex items-start gap-1.5 p-2.5 rounded-xl bg-[#f4f0e8] text-xs text-[#1b2421] mb-2.5">
                      <Info className="w-3.5 h-3.5 shrink-0 text-[#2a6b62] mt-0.5" />
                      <span>{row.stop.accessNotes}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={row.timeSlot}
                        onChange={(e) => {
                          const stops = tripPlan.stops.map((s, idx) =>
                            idx === row.index
                              ? {...s, timeSlot: e.target.value}
                              : s,
                          );
                          onUpdatePlan({...tripPlan, stops});
                        }}
                        placeholder="Time window (e.g. 10:30 AM · Snack)"
                        className="h-9 px-3 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-xs"
                      />
                      <input
                        type="text"
                        value={row.parentNote}
                        onChange={(e) => {
                          const stops = tripPlan.stops.map((s, idx) =>
                            idx === row.index
                              ? {...s, parentNote: e.target.value}
                              : s,
                          );
                          onUpdatePlan({...tripPlan, stops});
                        }}
                        placeholder="Note (e.g. bring silicone bib)"
                        className="h-9 px-3 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-xs"
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <aside className="lg:col-span-5 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[#4f5c57]">
            More Stops in {tripPlan.city}
          </h2>
          {quickAddStops.length === 0 ? (
            <div className="p-6 rounded-2xl border border-dashed border-[#d8d2c6] bg-[#f4f0e8] text-center text-sm text-[#4f5c57]">
              Every curated stop in {tripPlan.city} is already in your day plan!
            </div>
          ) : (
            <div className="space-y-2.5">
              {quickAddStops.map((stop) => {
                const meta = CATEGORY_META[stop.category];
                return (
                  <div
                    key={stop.id}
                    className="p-3.5 rounded-2xl bg-white border border-[#d8d2c6] space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${meta.bgClass} ${meta.textClass}`}
                      >
                        <CategoryIcon
                          category={stop.category}
                          className="w-3 h-3"
                        />
                        {meta.shortLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => onToggleTripStop(stop)}
                        className="h-8 px-3 rounded-full border border-[#2a6b62] text-[#2a6b62] text-xs font-semibold inline-flex items-center gap-1 hover:bg-[#d2efe9] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    </div>
                    <h3 className="text-sm font-semibold text-[#1b2421]">
                      {stop.name}
                    </h3>
                    <p className="text-xs text-[#4f5c57] line-clamp-2">
                      {stop.neighborhood} · {stop.summary}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
