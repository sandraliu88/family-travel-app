import {
  Heart,
  MapPin,
  Route,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {useState} from 'react';
import {
  Amenity,
  AMENITY_META,
  BabyStop,
  CALM_LABELS,
  CATEGORY_META,
  ChecklistItem,
  QUICK_FILTER_AMENITIES,
  STOP_CATEGORIES,
  StopCategory,
  TripPlan,
} from '../types';
import {AiFindCareSheet} from './AiFindCareSheet';
import {AmenityIcon, CategoryIcon} from './CategoryIcon';
import {CityMap} from './CityMap';
import {StopDetailSheet} from './StopDetailSheet';

export function ExploreView({
  availableCities,
  selectedCity,
  onSelectCity,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  requiredAmenities,
  onToggleAmenity,
  urgentCareOnly,
  onExitUrgentCare,
  onClearFilters,
  cityCategoryCounts,
  filteredStops,
  selectedStop,
  selectedStopId,
  onSelectStop,
  plannedStopOrderMap,
  onToggleTripStop,
  onAddParentTip,
  onApprovalApplied,
}: {
  readonly availableCities: readonly string[];
  readonly selectedCity: string;
  readonly onSelectCity: (city: string) => void;
  readonly selectedCategory: StopCategory | 'all';
  readonly onSelectCategory: (cat: StopCategory | 'all') => void;
  readonly searchQuery: string;
  readonly onSearchChange: (q: string) => void;
  readonly requiredAmenities: readonly Amenity[];
  readonly onToggleAmenity: (amenity: Amenity) => void;
  readonly urgentCareOnly: boolean;
  readonly onExitUrgentCare: () => void;
  readonly onClearFilters: () => void;
  readonly cityCategoryCounts: {
    readonly total: number;
    readonly motherRoom: number;
    readonly restStop: number;
    readonly babySight: number;
  };
  readonly filteredStops: readonly BabyStop[];
  readonly selectedStop: BabyStop | null;
  readonly selectedStopId: string | null;
  readonly onSelectStop: (stopId: string | null) => void;
  readonly plannedStopOrderMap: ReadonlyMap<string, number>;
  readonly onToggleTripStop: (stop: BabyStop) => void;
  readonly onAddParentTip: (
    stopId: string,
    author: string,
    note: string,
    verifiedClean: boolean,
  ) => void;
  readonly onApprovalApplied: (snapshot: {
    readonly stops: readonly BabyStop[];
    readonly plan: TripPlan;
    readonly checklist: readonly ChecklistItem[];
  }) => void;
}) {
  const [aiOpen, setAiOpen] = useState(false);

  const hasFilters =
    selectedCategory !== 'all' ||
    searchQuery.trim().length > 0 ||
    requiredAmenities.length > 0 ||
    urgentCareOnly;

  // On desktop, default the right inspector to the first filtered stop so it's never blank.
  const desktopStop = selectedStop ?? filteredStops[0] ?? null;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1b2421]">
            Travel at ease with baby
          </h1>
          <p className="mt-1 text-sm text-[#4f5c57]">
            Mother rooms, stroller-smooth sights &amp; high-chair rest stops—one
            thumb away.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAiOpen(true)}
          className="h-11 px-4 rounded-full bg-[#2a6b62] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-xs hover:bg-[#225850] cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          AI Care Concierge
        </button>
      </header>

      {/* Thumb-scrollable city selector rail */}
      <section
        aria-label="Destination cities"
        className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-2xl bg-white border border-[#d8d2c6]"
      >
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          {availableCities.map((city) => {
            const active = selectedCity === city;
            return (
              <button
                key={city}
                type="button"
                onClick={() => {
                  onSelectCity(city);
                  onSelectStop(null);
                }}
                aria-pressed={active}
                className={`shrink-0 h-10 px-3.5 rounded-full text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#2a6b62] text-white'
                    : 'bg-[#faf8f4] text-[#1b2421] border border-[#d8d2c6] hover:bg-[#eee9de]'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                {city}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              onSelectCity('');
              onSelectStop(null);
            }}
            aria-pressed={selectedCity === ''}
            className={`shrink-0 h-10 px-3.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
              selectedCity === ''
                ? 'bg-[#2a6b62] text-white'
                : 'bg-[#faf8f4] text-[#1b2421] border border-[#d8d2c6] hover:bg-[#eee9de]'
            }`}
          >
            All Cities
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold">
          <span className="px-2.5 py-1 rounded-full bg-[#fce6df] text-[#8c3518]">
            {cityCategoryCounts.motherRoom} Mother Rooms
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#d9efe9] text-[#134a41]">
            {cityCategoryCounts.restStop} Rest Stops
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#f6ebd1] text-[#6b490c]">
            {cityCategoryCounts.babySight} Baby Sights
          </span>
        </div>
      </section>

      {urgentCareOnly && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#fce6df] border border-[#c05632] text-[#8c3518]"
        >
          <div className="flex items-center gap-2.5 text-sm">
            <Heart className="w-5 h-5 shrink-0 text-[#c05632]" />
            <div>
              <strong className="block">Immediate Care Mode</strong>
              <span className="text-xs sm:text-sm">
                Showing verified Mother Rooms &amp; changing stations first.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onExitUrgentCare}
            className="h-9 px-3.5 rounded-full bg-white text-[#8c3518] border border-[#c05632] text-xs font-semibold cursor-pointer"
          >
            Show all stops
          </button>
        </div>
      )}

      {/* Search + category tabs + quick stroller/solids amenity rail */}
      <section aria-label="Filter baby stops" className="space-y-2.5">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#4f5c57] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search mother rooms, high chairs, elevators..."
              aria-label="Search baby stops"
              className="w-full h-11 pl-10 pr-9 rounded-full bg-white border border-[#d8d2c6] text-sm text-[#1b2421] focus:outline-none focus:border-[#2a6b62]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#4f5c57] absolute right-1.5 top-1/2 -translate-y-1/2 hover:bg-[#eee9de] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter by category"
            className="flex items-center gap-1 p-1 rounded-full bg-[#f4f0e8] border border-[#d8d2c6] overflow-x-auto no-scrollbar"
          >
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              aria-pressed={selectedCategory === 'all'}
              className={`shrink-0 h-9 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-white text-[#1b2421] shadow-xs'
                  : 'text-[#4f5c57]'
              }`}
            >
              All
            </button>
            {STOP_CATEGORIES.map((category) => {
              const meta = CATEGORY_META[category];
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => onSelectCategory(category)}
                  aria-pressed={active}
                  className={`shrink-0 h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-[#1b2421] shadow-xs'
                      : 'text-[#4f5c57]'
                  }`}
                >
                  <CategoryIcon category={category} className="w-3.5 h-3.5" />
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="group"
          aria-label="Filter by amenities"
          className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
        >
          {QUICK_FILTER_AMENITIES.map((amenity) => {
            const active = requiredAmenities.includes(amenity);
            return (
              <button
                key={amenity}
                type="button"
                onClick={() => onToggleAmenity(amenity)}
                aria-pressed={active}
                className={`shrink-0 h-9 px-3 rounded-full text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#d2efe9] text-[#0c3b35] border-[#2a6b62] font-semibold'
                    : 'bg-white text-[#4f5c57] border-[#d8d2c6] hover:border-[#2a6b62]'
                }`}
              >
                <AmenityIcon amenity={amenity} className="w-3.5 h-3.5" />
                {AMENITY_META[amenity].shortLabel}
              </button>
            );
          })}

          {hasFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="shrink-0 h-9 px-3 rounded-full text-xs font-semibold text-[#a84e2c] hover:bg-[#fce1d5] cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </section>

      {/* Main split layout: single-column mobile + bottom sheet; 2-column desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          <CityMap
            stops={filteredStops}
            selectedStopId={selectedStopId ?? desktopStop?.id ?? null}
            cityLabel={selectedCity}
            plannedOrder={plannedStopOrderMap}
            onSelectStop={(id) => onSelectStop(id)}
          />

          {filteredStops.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-[#d8d2c6] bg-[#f4f0e8] text-center space-y-3">
              <p className="text-base font-semibold text-[#1b2421]">
                No stops match those exact filters
              </p>
              <p className="text-sm text-[#4f5c57]">
                Try resetting filters, or use Gemini + Google Maps to search any
                new neighborhood live.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={onClearFilters}
                  className="h-10 px-4 rounded-full bg-white border border-[#d8d2c6] text-sm font-semibold text-[#1b2421] cursor-pointer"
                >
                  Reset filters
                </button>
                <button
                  type="button"
                  onClick={() => setAiOpen(true)}
                  className="h-10 px-4 rounded-full bg-[#2a6b62] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  Ask Gemini + Maps
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredStops.map((stop) => {
                const meta = CATEGORY_META[stop.category];
                const tripOrder = plannedStopOrderMap.get(stop.id) ?? null;
                const isSelected = stop.id === (selectedStopId ?? desktopStop?.id);
                return (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => onSelectStop(stop.id)}
                    className={`w-full text-left p-4 rounded-2xl bg-white border transition-all flex flex-col gap-2 cursor-pointer ${
                      isSelected
                        ? 'border-[#2a6b62] ring-2 ring-[#2a6b62]/15 shadow-md'
                        : 'border-[#d8d2c6] hover:border-[#2a6b62] shadow-xs'
                    }`}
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

                      <div className="flex items-center gap-1.5">
                        {tripOrder !== null && (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#d2efe9] text-[#0c3b35] text-[11px] font-semibold">
                            <Route className="w-3 h-3" />#{tripOrder}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5 font-mono-code text-xs text-[#4f5c57]">
                          <Star className="w-3.5 h-3.5 text-[#c58a18] fill-[#c58a18]" />
                          {stop.rating.toFixed(1)}
                        </span>
                      </div>
                    </div>

                    <h3 className="text-[15px] font-semibold text-[#1b2421] leading-snug">
                      {stop.name}
                    </h3>
                    <p className="text-xs text-[#4f5c57]">
                      {stop.neighborhood} · {CALM_LABELS[stop.calmLevel]}
                    </p>
                    <p className="text-xs text-[#1b2421] leading-relaxed line-clamp-2">
                      {stop.summary}
                    </p>

                    <div className="flex flex-wrap gap-1 mt-auto pt-1">
                      {stop.amenities.slice(0, 3).map((amenity) => (
                        <span
                          key={amenity}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#f4f0e8] text-[11px] font-medium text-[#4f5c57]"
                        >
                          <AmenityIcon amenity={amenity} className="w-3 h-3" />
                          {AMENITY_META[amenity].shortLabel}
                        </span>
                      ))}
                      {stop.amenities.length > 3 && (
                        <span className="px-2 py-0.5 rounded-lg bg-[#f4f0e8] text-[11px] font-semibold text-[#2a6b62]">
                          +{stop.amenities.length - 3}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Desktop sticky inspector */}
        <aside className="hidden lg:block lg:col-span-5 sticky top-20">
          {desktopStop ? (
            <StopDetailSheet
              stop={desktopStop}
              tripOrder={plannedStopOrderMap.get(desktopStop.id) ?? null}
              onClose={() => onSelectStop(null)}
              onToggleTrip={onToggleTripStop}
              onAddTip={onAddParentTip}
            />
          ) : null}
        </aside>
      </div>

      {/* Mobile slide-up detail sheet (only when user taps a stop on mobile) */}
      {selectedStop && (
        <div className="lg:hidden">
          <StopDetailSheet
            stop={selectedStop}
            tripOrder={plannedStopOrderMap.get(selectedStop.id) ?? null}
            onClose={() => onSelectStop(null)}
            onToggleTrip={onToggleTripStop}
            onAddTip={onAddParentTip}
          />
        </div>
      )}

      <AiFindCareSheet
        open={aiOpen}
        defaultCity={selectedCity || availableCities[0] || 'San Francisco'}
        onClose={() => setAiOpen(false)}
        onApprovalApplied={onApprovalApplied}
      />
    </div>
  );
}
