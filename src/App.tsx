import {
  Baby,
  ClipboardCheck,
  Compass,
  Heart,
  PlusCircle,
  Route,
} from 'lucide-react';
import {useState} from 'react';
import {AddStopView} from './components/AddStopView';
import {ChecklistView} from './components/ChecklistView';
import {ExploreView} from './components/ExploreView';
import {PlannerView} from './components/PlannerView';
import {useBabyStopsStore} from './hooks/useBabyStopsStore';
import {AppTab} from './types';

export function App() {
  const store = useBabyStopsStore();
  const [activeTab, setActiveTab] = useState<AppTab>('explore');

  const handleUrgentCare = () => {
    store.activateUrgentCare(!store.urgentCareOnly);
    setActiveTab('explore');
  };

  const navItems: ReadonlyArray<{
    readonly id: AppTab;
    readonly label: string;
    readonly shortLabel: string;
    readonly badge?: string;
    readonly icon: typeof Compass;
  }> = [
    {id: 'explore', label: 'Explore Stops', shortLabel: 'Explore', icon: Compass},
    {
      id: 'planner',
      label: 'Trip Planner',
      shortLabel: 'Plan',
      badge:
        store.tripPlan.stops.length > 0
          ? String(store.tripPlan.stops.length)
          : undefined,
      icon: Route,
    },
    {
      id: 'checklist',
      label: 'Packing List',
      shortLabel: 'Pack',
      badge: `${store.checklistProgress.packed}/${store.checklistProgress.total}`,
      icon: ClipboardCheck,
    },
    {id: 'add', label: 'Share a Stop', shortLabel: 'Add', icon: PlusCircle},
  ];

  return (
    <div className="min-h-full flex flex-col bg-[#faf8f4] text-[#1b2421]">
      {/* Sticky mobile-first top bar */}
      <header className="sticky top-0 z-30 h-16 px-4 bg-white/95 backdrop-blur-xs border-b border-[#d8d2c6] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('explore')}
          className="inline-flex items-center gap-2.5 text-left cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#2a6b62] text-white flex items-center justify-center shrink-0">
            <Baby className="w-5 h-5" />
          </span>
          <span className="leading-tight">
            <span className="block text-base font-semibold tracking-tight">
              Family Travel App
            </span>
            <span className="hidden sm:block text-[11px] font-medium text-[#4f5c57]">
              Calm travel with baby
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={handleUrgentCare}
          aria-pressed={store.urgentCareOnly}
          className={`h-10 px-3.5 sm:px-4 rounded-full border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
            store.urgentCareOnly
              ? 'bg-[#c05632] text-white border-[#c05632] ring-4 ring-[#c05632]/25'
              : 'bg-[#fce6df] text-[#8c3518] border-[#c05632] hover:bg-[#c05632] hover:text-white'
          }`}
        >
          <Heart className="w-4 h-4 shrink-0" />
          <span className="sm:hidden">Care Now</span>
          <span className="hidden sm:inline">Need a Mother Room Now</span>
        </button>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Desktop left rail */}
        <aside className="hidden md:flex md:flex-col md:justify-between w-60 shrink-0 p-3 bg-[#f4f0e8] border-r border-[#d8d2c6]">
          <nav aria-label="Main navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full h-11 px-3.5 rounded-xl text-sm font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#d2efe9] text-[#0c3b35] font-semibold'
                      : 'text-[#1b2421] hover:bg-[#eee9de]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </span>
                  {item.badge && (
                    <span className="px-2 py-0.5 rounded-full bg-white text-[#4f5c57] font-mono-code text-[11px] font-semibold">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-3.5 rounded-2xl bg-white border border-[#d8d2c6] text-xs text-[#4f5c57] space-y-1">
            <p className="font-semibold text-[#2a6b62]">First-trip gentle pace</p>
            <p className="leading-relaxed">
              Plan 1-2 stroller-smooth sights a day and bookmark a Mother Room
              or high-chair cafe nearby before heading out.
            </p>
          </div>
        </aside>

        {/* Scrollable main content with generous bottom padding for mobile thumb bar */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 pt-5 pb-28 md:pb-12 max-w-6xl mx-auto w-full">
          {activeTab === 'explore' && (
            <ExploreView
              availableCities={store.availableCities}
              selectedCity={store.selectedCity}
              onSelectCity={store.setSelectedCity}
              selectedCategory={store.selectedCategory}
              onSelectCategory={store.setSelectedCategory}
              searchQuery={store.searchQuery}
              onSearchChange={store.setSearchQuery}
              requiredAmenities={store.requiredAmenities}
              onToggleAmenity={store.toggleAmenityFilter}
              urgentCareOnly={store.urgentCareOnly}
              onExitUrgentCare={() => store.activateUrgentCare(false)}
              onClearFilters={store.clearFilters}
              cityCategoryCounts={store.cityCategoryCounts}
              filteredStops={store.filteredStops}
              selectedStop={store.selectedStop}
              selectedStopId={store.selectedStopId}
              onSelectStop={store.setSelectedStopId}
              plannedStopOrderMap={store.plannedStopOrderMap}
              onToggleTripStop={store.toggleStopInTrip}
              onAddParentTip={store.addParentTip}
              onApprovalApplied={store.applyApprovalSnapshot}
            />
          )}

          {activeTab === 'planner' && (
            <PlannerView
              tripPlan={store.tripPlan}
              availableCities={store.availableCities}
              allStops={store.stops}
              stopsById={store.stopsById}
              plannedStopIds={store.plannedStopIds}
              onUpdatePlan={store.updateTripPlan}
              onToggleTripStop={store.toggleStopInTrip}
              onInsertStopAt={store.insertStopAt}
            />
          )}

          {activeTab === 'checklist' && (
            <ChecklistView
              items={store.checklist}
              progress={store.checklistProgress}
              onToggleItem={store.toggleChecklistItem}
              onAddItem={store.addChecklistItem}
              onDeleteItem={store.deleteChecklistItem}
            />
          )}

          {activeTab === 'add' && (
            <AddStopView
              availableCities={store.availableCities}
              defaultCity={store.selectedCity}
              onCreateStop={store.createStop}
              onDone={() => setActiveTab('explore')}
            />
          )}
        </main>
      </div>

      {/* Mobile-first one-handed bottom thumb navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/96 backdrop-blur-xs border-t border-[#d8d2c6] px-2 pt-2 pb-safe grid grid-cols-4 gap-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl transition-colors cursor-pointer ${
                active
                  ? 'bg-[#d2efe9] text-[#0c3b35] font-semibold'
                  : 'text-[#4f5c57]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px]">{item.shortLabel}</span>
              {item.badge && (
                <span className="absolute top-1 right-2.5 px-1.5 py-0.5 rounded-full bg-[#1b2421] text-white font-mono-code text-[9px] font-semibold leading-none">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
