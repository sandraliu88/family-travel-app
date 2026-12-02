import {CheckCircle2} from 'lucide-react';
import {FormEvent, useState} from 'react';
import {
  ALL_AMENITIES,
  Amenity,
  AMENITY_META,
  CALM_LABELS,
  CalmLevel,
  CATEGORY_META,
  CreateStopInput,
  STOP_CATEGORIES,
  StopCategory,
} from '../types';
import {AmenityIcon, CategoryIcon} from './CategoryIcon';

export function AddStopView({
  availableCities,
  defaultCity,
  onCreateStop,
  onDone,
}: {
  readonly availableCities: readonly string[];
  readonly defaultCity: string;
  readonly onCreateStop: (input: CreateStopInput) => void;
  readonly onDone: () => void;
}) {
  const [category, setCategory] = useState<StopCategory>('mother_room');
  const [name, setName] = useState('');
  const [city, setCity] = useState(defaultCity || 'San Francisco');
  const [neighborhood, setNeighborhood] = useState('');
  const [hours, setHours] = useState('Daily 9:00 AM - 6:00 PM');
  const [ageRange, setAgeRange] = useState('0-24 months');
  const [calmLevel, setCalmLevel] = useState<CalmLevel>('quiet');
  const [summary, setSummary] = useState('');
  const [accessNotes, setAccessNotes] = useState('');
  const [initialTip, setInitialTip] = useState('');
  const [amenities, setAmenities] = useState<readonly Amenity[]>([
    'stroller_accessible',
    'changing_table',
    'high_chair',
  ]);

  const toggleAmenity = (amenity: Amenity) => {
    setAmenities((prev) =>
      prev.includes(amenity)
        ? prev.filter((item) => item !== amenity)
        : [...prev, amenity],
    );
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !city.trim()) {
      return;
    }
    onCreateStop({
      name,
      city,
      neighborhood,
      category,
      summary,
      accessNotes,
      hours,
      ageRange,
      calmLevel,
      amenities,
      initialTip,
    });
    onDone();
  };

  return (
    <div className="max-w-3xl space-y-4">
      <header>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1b2421]">
          Share a Baby Stop
        </h1>
        <p className="mt-1 text-sm text-[#4f5c57]">
          Save a spotless mother room, high-chair cafe, or stroller-smooth sight
          in any starter or custom city.
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="p-5 rounded-2xl bg-white border border-[#d8d2c6] space-y-5"
      >
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold text-[#1b2421]">
            1. Category
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {STOP_CATEGORIES.map((cat) => {
              const meta = CATEGORY_META[cat];
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  aria-pressed={selected}
                  className={`p-3.5 rounded-2xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#d2efe9] border-[#2a6b62] text-[#0c3b35]'
                      : 'bg-[#faf8f4] border-[#d8d2c6] text-[#1b2421]'
                  }`}
                >
                  <CategoryIcon category={cat} className="w-5 h-5 mb-1.5" />
                  <strong className="block text-sm">{meta.shortLabel}</strong>
                  <span className="block text-xs text-[#4f5c57] mt-0.5">
                    {meta.description}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-[#1b2421]">
            2. Location &amp; basics
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="add-stop-name"
                className="block text-xs font-semibold text-[#4f5c57] mb-1"
              >
                Stop Name *
              </label>
              <input
                id="add-stop-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Shibuya Hikarie 9F Baby Suite"
                className="w-full h-11 px-3.5 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="add-stop-city"
                className="block text-xs font-semibold text-[#4f5c57] mb-1"
              >
                City (pick or type any city) *
              </label>
              <input
                id="add-stop-city"
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="San Francisco, Tokyo, Paris..."
                className="w-full h-11 px-3.5 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {availableCities.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCity(preset)}
                    className={`px-2.5 py-1 rounded-full text-xs border cursor-pointer ${
                      city === preset
                        ? 'bg-[#d2efe9] border-[#2a6b62] text-[#0c3b35] font-semibold'
                        : 'bg-[#f4f0e8] border-[#d8d2c6] text-[#4f5c57]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="add-stop-hood"
                className="block text-xs font-semibold text-[#4f5c57] mb-1"
              >
                Neighborhood / Terminal
              </label>
              <input
                id="add-stop-hood"
                type="text"
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder="e.g. Golden Gate Park, Shinjuku"
                className="w-full h-11 px-3.5 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="add-stop-hours"
                className="block text-xs font-semibold text-[#4f5c57] mb-1"
              >
                Opening Hours
              </label>
              <input
                id="add-stop-hours"
                type="text"
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="add-stop-age"
                className="block text-xs font-semibold text-[#4f5c57] mb-1"
              >
                Best Age Range
              </label>
              <input
                id="add-stop-age"
                type="text"
                value={ageRange}
                onChange={(e) => setAgeRange(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {(['quiet', 'moderate', 'lively'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setCalmLevel(level)}
                className={`h-9 px-3.5 rounded-full text-xs font-medium border cursor-pointer ${
                  calmLevel === level
                    ? 'bg-[#d2efe9] border-[#2a6b62] text-[#0c3b35] font-semibold'
                    : 'bg-[#faf8f4] border-[#d8d2c6] text-[#4f5c57]'
                }`}
              >
                {CALM_LABELS[level]}
              </button>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-[#1b2421]">
            3. Stroller, elevator &amp; snack details
          </h2>
          <textarea
            rows={2}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Why parents love it (smooth paths, high chairs, calm seating)..."
            className="w-full p-3 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
          />
          <textarea
            rows={2}
            value={accessNotes}
            onChange={(e) => setAccessNotes(e.target.value)}
            placeholder="Exact floor, elevator entrance, or stroller parking tips..."
            className="w-full p-3 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
          />
          <input
            type="text"
            value={initialTip}
            onChange={(e) => setInitialTip(e.target.value)}
            placeholder="First-timer parent tip (optional)"
            className="w-full h-11 px-3.5 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-sm"
          />
        </section>

        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold text-[#1b2421]">
            4. Verified baby amenities
          </h2>
          <div className="flex flex-wrap gap-2">
            {ALL_AMENITIES.map((amenity) => {
              const selected = amenities.includes(amenity);
              return (
                <button
                  key={amenity}
                  type="button"
                  onClick={() => toggleAmenity(amenity)}
                  aria-pressed={selected}
                  className={`h-9 px-3 rounded-full text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer ${
                    selected
                      ? 'bg-[#d2efe9] border-[#2a6b62] text-[#0c3b35] font-semibold'
                      : 'bg-[#faf8f4] border-[#d8d2c6] text-[#4f5c57]'
                  }`}
                >
                  <AmenityIcon amenity={amenity} className="w-3.5 h-3.5" />
                  {AMENITY_META[amenity].label}
                </button>
              );
            })}
          </div>
        </section>

        <div className="flex justify-end gap-2 pt-3 border-t border-[#eee9de]">
          <button
            type="button"
            onClick={onDone}
            className="h-11 px-5 rounded-full border border-[#d8d2c6] text-sm font-semibold text-[#4f5c57] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim() || !city.trim()}
            className="h-11 px-6 rounded-full bg-[#2a6b62] text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Save Baby Stop
          </button>
        </div>
      </form>
    </div>
  );
}
