import {Luggage, Plus, Trash2} from 'lucide-react';
import {FormEvent, useState} from 'react';
import {
  CHECKLIST_CATEGORIES,
  CHECKLIST_CATEGORY_META,
  ChecklistCategory,
  ChecklistItem,
} from '../types';

type FilterMode = 'all' | 'remaining' | 'packed';

export function ChecklistView({
  items,
  progress,
  onToggleItem,
  onAddItem,
  onDeleteItem,
}: {
  readonly items: readonly ChecklistItem[];
  readonly progress: {
    readonly packed: number;
    readonly total: number;
    readonly percent: number;
  };
  readonly onToggleItem: (itemId: string) => void;
  readonly onAddItem: (
    label: string,
    category: ChecklistCategory,
    tip: string,
  ) => void;
  readonly onDeleteItem: (itemId: string) => void;
}) {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [label, setLabel] = useState('');
  const [category, setCategory] =
    useState<ChecklistCategory>('solids_feeding');
  const [tip, setTip] = useState('');

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!label.trim()) {
      return;
    }
    onAddItem(label, category, tip);
    setLabel('');
    setTip('');
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1b2421]">
            Solids &amp; Stroller Packing List
          </h1>
          <p className="mt-1 text-sm text-[#4f5c57]">
            Tailored for starting solids, snack breaks, smooth stroller rolls,
            and stress-free changes.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-full bg-[#f4f0e8] border border-[#d8d2c6]">
          {(
            [
              ['all', 'All'],
              ['remaining', 'To pack'],
              ['packed', 'Packed'],
            ] as const
          ).map(([mode, text]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilter(mode)}
              className={`h-9 px-3.5 rounded-full text-xs font-semibold cursor-pointer ${
                filter === mode
                  ? 'bg-white text-[#1b2421] shadow-xs'
                  : 'text-[#4f5c57]'
              }`}
            >
              {text}
            </button>
          ))}
        </div>
      </header>

      <section className="p-4 rounded-2xl bg-white border border-[#d8d2c6] space-y-2.5">
        <div className="flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-2 font-semibold text-[#1b2421]">
            <Luggage className="w-4 h-4 text-[#2a6b62]" />
            {progress.packed} of {progress.total} essentials packed
          </span>
          <span className="font-mono-code font-semibold text-[#2a6b62]">
            {progress.percent}%
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-[#eee9de] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#2a6b62] transition-all duration-300"
            style={{width: `${progress.percent}%`}}
          />
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        className="p-3.5 rounded-2xl bg-[#f4f0e8] border border-[#d8d2c6] grid grid-cols-1 sm:grid-cols-12 gap-2"
      >
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Add custom item (e.g. favorite puffs, stroller fan)..."
          aria-label="New checklist item"
          className="sm:col-span-5 h-10 px-3 rounded-xl bg-white border border-[#d8d2c6] text-sm"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as ChecklistCategory)}
          aria-label="Checklist category"
          className="sm:col-span-3 h-10 px-3 rounded-xl bg-white border border-[#d8d2c6] text-sm"
        >
          {CHECKLIST_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {CHECKLIST_CATEGORY_META[cat].label}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={tip}
          onChange={(e) => setTip(e.target.value)}
          placeholder="Optional note..."
          aria-label="Optional packing tip"
          className="sm:col-span-2 h-10 px-3 rounded-xl bg-white border border-[#d8d2c6] text-sm"
        />
        <button
          type="submit"
          disabled={!label.trim()}
          className="sm:col-span-2 h-10 px-4 rounded-full bg-[#2a6b62] text-white text-xs font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-45 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {CHECKLIST_CATEGORIES.map((cat) => {
          const meta = CHECKLIST_CATEGORY_META[cat];
          const groupItems = items.filter((item) => item.category === cat);
          const visible = groupItems.filter((item) => {
            if (filter === 'remaining') {
              return !item.checked;
            }
            if (filter === 'packed') {
              return item.checked;
            }
            return true;
          });
          const packedCount = groupItems.filter((item) => item.checked).length;

          return (
            <section
              key={cat}
              className="p-4 rounded-2xl bg-white border border-[#d8d2c6] space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#1b2421]">
                    {meta.label}
                  </h2>
                  <p className="text-xs text-[#4f5c57]">{meta.subtitle}</p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#eee9de] text-[#4f5c57] font-mono-code text-xs font-semibold">
                  {packedCount}/{groupItems.length}
                </span>
              </div>

              {visible.length === 0 ? (
                <p className="text-xs text-[#4f5c57]">No items in this view.</p>
              ) : (
                <ul className="space-y-2">
                  {visible.map((item) => (
                    <li
                      key={item.id}
                      className={`flex items-start justify-between gap-2 p-2.5 rounded-xl transition-colors ${
                        item.checked ? 'bg-[#f4f0e8]' : 'bg-[#faf8f4]'
                      }`}
                    >
                      <label className="flex items-start gap-2.5 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => onToggleItem(item.id)}
                          className="mt-0.5 w-4 h-4 accent-[#2a6b62]"
                        />
                        <div>
                          <span
                            className={`block text-sm font-medium ${
                              item.checked
                                ? 'line-through text-[#4f5c57]'
                                : 'text-[#1b2421]'
                            }`}
                          >
                            {item.label}
                          </span>
                          {item.tip && (
                            <span className="block text-xs text-[#4f5c57] mt-0.5">
                              {item.tip}
                            </span>
                          )}
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        aria-label={`Delete ${item.label}`}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-[#4f5c57] hover:bg-[#fce6df] hover:text-[#8c3518] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
