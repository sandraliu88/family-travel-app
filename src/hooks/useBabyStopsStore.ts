import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  DEFAULT_CITY_COORDINATES,
  INITIAL_CHECKLIST,
  INITIAL_STOPS,
  INITIAL_TRIP_PLAN,
} from '../data/seedData';
import {
  Amenity,
  BabyStop,
  ChecklistCategory,
  ChecklistItem,
  CreateStopInput,
  PlannedStop,
  StopCategory,
  TripPlan,
} from '../types';

const STORAGE_KEY = 'baby_stops_aistudio_v1';

interface PersistedState {
  readonly stops: readonly BabyStop[];
  readonly tripPlan: TripPlan;
  readonly checklist: readonly ChecklistItem[];
}

function loadInitialState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        stops: INITIAL_STOPS,
        tripPlan: INITIAL_TRIP_PLAN,
        checklist: INITIAL_CHECKLIST,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      stops:
        Array.isArray(parsed.stops) && parsed.stops.length > 0
          ? parsed.stops
          : INITIAL_STOPS,
      tripPlan: parsed.tripPlan ?? INITIAL_TRIP_PLAN,
      checklist:
        Array.isArray(parsed.checklist) && parsed.checklist.length > 0
          ? parsed.checklist
          : INITIAL_CHECKLIST,
    };
  } catch {
    return {
      stops: INITIAL_STOPS,
      tripPlan: INITIAL_TRIP_PLAN,
      checklist: INITIAL_CHECKLIST,
    };
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

const URGENT_CARE_AMENITIES: ReadonlySet<Amenity> = new Set([
  'nursing_room',
  'changing_table',
]);

export function useBabyStopsStore() {
  const [initial] = useState<PersistedState>(() => loadInitialState());

  const [stops, setStops] = useState<readonly BabyStop[]>(initial.stops);
  const [tripPlan, setTripPlan] = useState<TripPlan>(initial.tripPlan);
  const [checklist, setChecklist] = useState<readonly ChecklistItem[]>(
    initial.checklist,
  );

  const [selectedCity, setSelectedCity] = useState<string>('San Francisco');
  const [selectedCategory, setSelectedCategory] = useState<
    StopCategory | 'all'
  >('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [requiredAmenities, setRequiredAmenities] = useState<
    readonly Amenity[]
  >([]);
  const [urgentCareOnly, setUrgentCareOnly] = useState<boolean>(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const payload: PersistedState = {stops, tripPlan, checklist};
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors in restricted browsing modes.
    }
  }, [stops, tripPlan, checklist]);

  const availableCities = useMemo(() => {
    return Array.from(new Set(stops.map((stop) => stop.city))).sort();
  }, [stops]);

  const cityStops = useMemo(() => {
    if (!selectedCity) {
      return stops;
    }
    return stops.filter((stop) => stop.city === selectedCity);
  }, [stops, selectedCity]);

  const cityCategoryCounts = useMemo(() => {
    let motherRoom = 0;
    let restStop = 0;
    let babySight = 0;
    for (const stop of cityStops) {
      if (stop.category === 'mother_room') {
        motherRoom++;
      } else if (stop.category === 'rest_stop') {
        restStop++;
      } else {
        babySight++;
      }
    }
    return {total: cityStops.length, motherRoom, restStop, babySight};
  }, [cityStops]);

  const filteredStops = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const matched = cityStops.filter((stop) => {
      if (selectedCategory !== 'all' && stop.category !== selectedCategory) {
        return false;
      }
      if (
        urgentCareOnly &&
        stop.category !== 'mother_room' &&
        !stop.amenities.some((amenity) => URGENT_CARE_AMENITIES.has(amenity))
      ) {
        return false;
      }
      if (
        requiredAmenities.length > 0 &&
        !requiredAmenities.every((amenity) => stop.amenities.includes(amenity))
      ) {
        return false;
      }
      if (query) {
        const tipText = stop.tips.map((tip) => tip.note).join(' ');
        const haystack =
          `${stop.name} ${stop.city} ${stop.neighborhood} ${stop.summary} ${stop.accessNotes} ${tipText}`.toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }
      return true;
    });

    if (urgentCareOnly) {
      return [...matched].sort((a, b) => {
        const aRank = a.category === 'mother_room' ? 0 : 1;
        const bRank = b.category === 'mother_room' ? 0 : 1;
        if (aRank !== bRank) {
          return aRank - bRank;
        }
        return b.rating - a.rating;
      });
    }
    return matched;
  }, [
    cityStops,
    selectedCategory,
    searchQuery,
    requiredAmenities,
    urgentCareOnly,
  ]);

  const stopsById = useMemo(() => {
    const map = new Map<string, BabyStop>();
    for (const stop of stops) {
      map.set(stop.id, stop);
    }
    return map;
  }, [stops]);

  const selectedStop = useMemo(() => {
    if (!selectedStopId) {
      return null;
    }
    return stopsById.get(selectedStopId) ?? null;
  }, [selectedStopId, stopsById]);

  const plannedStopIds = useMemo(() => {
    return new Set(tripPlan.stops.map((item) => item.stopId));
  }, [tripPlan.stops]);

  const plannedStopOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    tripPlan.stops.forEach((item, index) => {
      map.set(item.stopId, index + 1);
    });
    return map;
  }, [tripPlan.stops]);

  const checklistProgress = useMemo(() => {
    const total = checklist.length;
    const packed = checklist.filter((item) => item.checked).length;
    const percent = total > 0 ? Math.round((packed / total) * 100) : 0;
    return {packed, total, percent};
  }, [checklist]);

  const toggleAmenityFilter = useCallback((amenity: Amenity) => {
    setRequiredAmenities((current) =>
      current.includes(amenity)
        ? current.filter((item) => item !== amenity)
        : [...current, amenity],
    );
  }, []);

  const clearFilters = useCallback(() => {
    setSelectedCategory('all');
    setSearchQuery('');
    setRequiredAmenities([]);
    setUrgentCareOnly(false);
  }, []);

  const activateUrgentCare = useCallback((enabled: boolean) => {
    setUrgentCareOnly(enabled);
    if (enabled) {
      setSelectedCategory('all');
      setRequiredAmenities([]);
    }
  }, []);

  const createStop = useCallback((input: CreateStopInput): BabyStop => {
    const city = input.city.trim() || 'My Trip';
    const fallbackCoords = DEFAULT_CITY_COORDINATES[city] ?? [
      37.7749, -122.4194,
    ];
    const jitter = () => (Math.random() - 0.5) * 0.018;
    const latitude =
      input.latitude != null && input.latitude !== 0
        ? input.latitude
        : fallbackCoords[0] + jitter();
    const longitude =
      input.longitude != null && input.longitude !== 0
        ? input.longitude
        : fallbackCoords[1] + jitter();

    const today = new Date().toISOString().slice(0, 10);
    const created: BabyStop = {
      id: makeId('stop'),
      name: input.name.trim(),
      city,
      neighborhood: input.neighborhood.trim() || 'Central',
      category: input.category,
      summary: input.summary.trim() || 'Parent-recommended baby stop.',
      accessNotes:
        input.accessNotes.trim() ||
        'Check main entrance signage for step-free and stroller access.',
      hours: input.hours.trim() || 'Check venue hours',
      ageRange: input.ageRange.trim() || '0-24 months',
      latitude,
      longitude,
      rating: 4.8,
      calmLevel: input.calmLevel,
      amenities: [...input.amenities],
      tips: input.initialTip?.trim()
        ? [
            {
              id: makeId('tip'),
              author: 'You',
              note: input.initialTip.trim(),
              createdDate: today,
              verifiedClean: true,
            },
          ]
        : [],
      communityVerified: true,
      mapsUri: input.mapsUri,
    };

    setStops((prev) => [created, ...prev]);
    setSelectedCity(city);
    setSelectedCategory('all');
    setSearchQuery('');
    setRequiredAmenities([]);
    setUrgentCareOnly(false);
    setSelectedStopId(created.id);
    return created;
  }, []);

  const addParentTip = useCallback(
    (stopId: string, author: string, note: string, verifiedClean: boolean) => {
      const cleanNote = note.trim();
      if (!cleanNote) {
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      const newTip = {
        id: makeId('tip'),
        author: author.trim() || 'Fellow Parent',
        note: cleanNote,
        createdDate: today,
        verifiedClean,
      };
      setStops((prev) =>
        prev.map((stop) =>
          stop.id === stopId
            ? {
                ...stop,
                communityVerified: stop.communityVerified || verifiedClean,
                tips: [newTip, ...stop.tips],
              }
            : stop,
        ),
      );
    },
    [],
  );

  const toggleStopInTrip = useCallback((stop: BabyStop) => {
    setTripPlan((current) => {
      const exists = current.stops.some((item) => item.stopId === stop.id);
      if (exists) {
        return {
          ...current,
          stops: current.stops.filter((item) => item.stopId !== stop.id),
        };
      }
      const defaultSlot =
        stop.category === 'mother_room'
          ? 'Feeding & quiet break'
          : stop.category === 'rest_stop'
            ? 'Snack, high chair & change break'
            : 'Stroller-smooth wake window';
      const nextStop: PlannedStop = {
        stopId: stop.id,
        timeSlot: defaultSlot,
        parentNote: '',
        visited: false,
      };
      return {
        ...current,
        city: current.stops.length === 0 ? stop.city : current.city,
        stops: [...current.stops, nextStop],
      };
    });
  }, []);

  const insertStopAt = useCallback((stop: BabyStop, insertIndex: number) => {
    setTripPlan((current) => {
      if (current.stops.some((item) => item.stopId === stop.id)) {
        return current;
      }
      const item: PlannedStop = {
        stopId: stop.id,
        timeSlot:
          stop.category === 'mother_room'
            ? 'Recommended nursing & recharge break'
            : 'Recommended snack & changing break',
        parentNote: stop.accessNotes,
        visited: false,
      };
      return {
        ...current,
        stops: [
          ...current.stops.slice(0, insertIndex),
          item,
          ...current.stops.slice(insertIndex),
        ],
      };
    });
  }, []);

  const updateTripPlan = useCallback((next: TripPlan) => {
    setTripPlan(next);
  }, []);

  const toggleChecklistItem = useCallback((itemId: string) => {
    setChecklist((prev) =>
      prev.map((item) =>
        item.id === itemId ? {...item, checked: !item.checked} : item,
      ),
    );
  }, []);

  const addChecklistItem = useCallback(
    (label: string, category: ChecklistCategory, tip: string) => {
      const cleanLabel = label.trim();
      if (!cleanLabel) {
        return;
      }
      const created: ChecklistItem = {
        id: makeId('chk'),
        label: cleanLabel,
        category,
        checked: false,
        tip: tip.trim(),
      };
      setChecklist((prev) => [...prev, created]);
    },
    [],
  );

  const deleteChecklistItem = useCallback((itemId: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== itemId));
  }, []);

  return {
    stops,
    availableCities,
    selectedCity,
    setSelectedCity,
    selectedCategory,
    setSelectedCategory,
    searchQuery,
    setSearchQuery,
    requiredAmenities,
    toggleAmenityFilter,
    urgentCareOnly,
    activateUrgentCare,
    clearFilters,
    cityCategoryCounts,
    filteredStops,
    stopsById,
    selectedStopId,
    setSelectedStopId,
    selectedStop,
    tripPlan,
    updateTripPlan,
    plannedStopIds,
    plannedStopOrderMap,
    toggleStopInTrip,
    insertStopAt,
    createStop,
    addParentTip,
    checklist,
    checklistProgress,
    toggleChecklistItem,
    addChecklistItem,
    deleteChecklistItem,
  };
}
