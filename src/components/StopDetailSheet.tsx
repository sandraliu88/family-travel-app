import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  MapPin,
  PlusCircle,
  Star,
  X,
} from 'lucide-react';
import {FormEvent, useEffect, useState} from 'react';
import {
  AMENITY_META,
  BabyStop,
  buildGoogleMapsUrl,
  CALM_LABELS,
  CATEGORY_META,
} from '../types';
import {AmenityIcon, CategoryIcon, VerifiedIcon} from './CategoryIcon';

export function StopDetailSheet({
  stop,
  tripOrder,
  onClose,
  onToggleTrip,
  onAddTip,
}: {
  readonly stop: BabyStop | null;
  readonly tripOrder: number | null;
  readonly onClose: () => void;
  readonly onToggleTrip: (stop: BabyStop) => void;
  readonly onAddTip: (
    stopId: string,
    author: string,
    note: string,
    verifiedClean: boolean,
  ) => void;
}) {
  const [author, setAuthor] = useState('');
  const [note, setNote] = useState('');
  const [verifiedClean, setVerifiedClean] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setFeedback(null);
    setNote('');
  }, [stop?.id]);

  if (!stop) {
    return null;
  }

  const meta = CATEGORY_META[stop.category];
  const mapsUrl = buildGoogleMapsUrl(stop);

  const handleTipSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!note.trim()) {
      return;
    }
    onAddTip(stop.id, author, note, verifiedClean);
    setNote('');
    setFeedback('Tip added—thank you for helping fellow parents!');
  };

  return (
    <div
      className="fixed inset-0 z-40 lg:static lg:inset-auto bg-[#1b2421]/40 lg:bg-transparent backdrop-blur-xs lg:backdrop-blur-none flex items-end lg:block"
      role="dialog"
      aria-label={`${stop.name} details`}
    >
      <div className="w-full max-h-[86vh] lg:max-h-none flex flex-col rounded-t-3xl lg:rounded-2xl bg-white border border-[#d8d2c6] shadow-xl lg:shadow-sm overflow-hidden">
        {/* Mobile thumb-friendly sheet handle + header */}
        <div className="lg:hidden flex justify-center pt-2.5 pb-1">
          <span className="w-10 h-1 rounded-full bg-[#d8d2c6]" />
        </div>

        <div className="flex items-start justify-between gap-2 px-5 pt-3 lg:pt-5 pb-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${meta.bgClass} ${meta.textClass}`}
            >
              <CategoryIcon category={stop.category} className="w-3.5 h-3.5" />
              {meta.shortLabel}
            </span>
            {stop.communityVerified && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#d2efe9] text-[#0c3b35] text-xs font-medium">
                <VerifiedIcon className="w-3.5 h-3.5" />
                Verified
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-[#eee9de] text-[#4f5c57] text-xs font-medium">
              {CALM_LABELS[stop.calmLevel]}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close stop details"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#4f5c57] hover:bg-[#f4f0e8] shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-6 space-y-4">
          <div>
            <h2 className="text-xl font-semibold text-[#1b2421] leading-snug">
              {stop.name}
            </h2>
            <p className="mt-1 inline-flex items-center gap-1 text-sm text-[#4f5c57]">
              <MapPin className="w-4 h-4 text-[#2a6b62]" />
              {stop.neighborhood}, {stop.city}
            </p>
          </div>

          <div className="flex flex-wrap gap-3 px-3.5 py-2.5 rounded-xl bg-[#f4f0e8] text-xs font-medium text-[#1b2421]">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#2a6b62]" />
              {stop.hours}
            </span>
            <span className="inline-flex items-center gap-1">
              <Star className="w-3.5 h-3.5 text-[#c58a18] fill-[#c58a18]" />
              {stop.rating.toFixed(1)} ease &amp; clean
            </span>
            <span>Ages {stop.ageRange}</span>
          </div>

          <p className="text-sm text-[#1b2421] leading-relaxed">
            {stop.summary}
          </p>

          {/* Big one-handed thumb action buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onToggleTrip(stop)}
              className={`h-11 px-4 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                tripOrder !== null
                  ? 'bg-[#d2efe9] text-[#0c3b35] border border-[#2a6b62]'
                  : 'bg-[#2a6b62] text-white'
              }`}
            >
              {tripOrder !== null ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Stop #{tripOrder}
                </>
              ) : (
                <>
                  <PlusCircle className="w-4 h-4" />
                  Add to Plan
                </>
              )}
            </button>

            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-11 px-4 rounded-full border border-[#d8d2c6] bg-[#faf8f4] text-[#1b2421] text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#eee9de]"
            >
              <ExternalLink className="w-4 h-4 text-[#2a6b62]" />
              Open Maps
            </a>
          </div>

          <section className="p-3.5 rounded-2xl bg-[#ddebe6] border-l-4 border-[#2a6b62] text-[#1b312c]">
            <div className="flex items-center gap-1.5 text-xs font-semibold mb-1">
              <Info className="w-4 h-4" />
              Exact Floor, Elevator &amp; Stroller Guide
            </div>
            <p className="text-sm leading-relaxed">{stop.accessNotes}</p>
          </section>

          <section className="pt-2 border-t border-[#eee9de]">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4f5c57] mb-2.5">
              Verified Baby Amenities
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {stop.amenities.map((amenity) => (
                <span
                  key={amenity}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#faf8f4] border border-[#d8d2c6] text-xs font-medium text-[#1b2421]"
                >
                  <AmenityIcon
                    amenity={amenity}
                    className="w-3.5 h-3.5 text-[#2a6b62]"
                  />
                  {AMENITY_META[amenity].label}
                </span>
              ))}
            </div>
          </section>

          <section className="pt-2 border-t border-[#eee9de] space-y-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#4f5c57]">
              Parent Tips ({stop.tips.length})
            </h3>

            {stop.tips.length === 0 ? (
              <p className="text-xs text-[#4f5c57]">
                No parent notes yet—add an elevator or high-chair tip after your
                visit!
              </p>
            ) : (
              <ul className="space-y-2">
                {stop.tips.map((tip) => (
                  <li
                    key={tip.id}
                    className="p-3 rounded-xl bg-[#f4f0e8] text-sm text-[#1b2421]"
                  >
                    <div className="flex items-center gap-2 text-xs mb-1">
                      <strong className="font-semibold">{tip.author}</strong>
                      <span className="font-mono-code text-[11px] text-[#4f5c57]">
                        {tip.createdDate}
                      </span>
                      {tip.verifiedClean && (
                        <span className="inline-flex items-center gap-0.5 text-[#2a6b62] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Clean
                        </span>
                      )}
                    </div>
                    <p className="leading-snug">{tip.note}</p>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={handleTipSubmit}
              className="p-3.5 rounded-2xl border border-dashed border-[#d8d2c6] bg-[#faf8f4] space-y-2"
            >
              <p className="text-xs font-semibold text-[#1b2421]">
                Share a quick parent note
              </p>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Your first name (optional)"
                className="w-full h-10 px-3 rounded-xl bg-white border border-[#d8d2c6] text-sm focus:outline-none focus:border-[#2a6b62]"
              />
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Stroller lift tip, high-chair wait, or quietest hour..."
                className="w-full p-3 rounded-xl bg-white border border-[#d8d2c6] text-sm focus:outline-none focus:border-[#2a6b62]"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs text-[#4f5c57] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedClean}
                    onChange={(e) => setVerifiedClean(e.target.checked)}
                    className="w-4 h-4 accent-[#2a6b62]"
                  />
                  Clean &amp; stocked
                </label>
                <button
                  type="submit"
                  disabled={!note.trim()}
                  className="h-9 px-4 rounded-full bg-[#2a6b62] text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
                >
                  Post Tip
                </button>
              </div>
              {feedback && (
                <p className="text-xs font-medium text-[#2a6b62]">{feedback}</p>
              )}
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
