import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  DEFAULT_CITY_COORDINATES,
  INITIAL_CHECKLIST,
  INITIAL_STOPS,
  INITIAL_TRIP_PLAN,
} from '../data/seedData';
import {apiClient} from '../services/apiClient';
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

const URGENT_CARE_AMENITIES: ReadonlySet<Amenity> = new Set([
  'nursing_room',
  'changing_table',
]);

function makeLocalId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

/**
 * Backend-synced React store communicating with the persistent SQLite Express
 * API (with graceful local fallback if the API server is temporarily offline).
 */
export function useBabyStopsStore() {
  const [stops, setStops] = useState<readonly BabyStop[]>(INITIAL_STOPS);
  const [tripPlan, setTripPlan] = useState<TripPlan>(INITIAL_TRIP_PLAN);
  const [checklist, setChecklist] =
    useState<readonly ChecklistItem[]>(INITIAL_CHECKLIST);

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

  const syncAllFromBackend = useCallback(async () => {
    try {
      const [stopsRes, planRes, checklistRes] = await Promise.all([
        apiClient.listStops(),
        apiClient.getTripPlan(),
        apiClient.listChecklist(),
      ]);
      setStops(stopsRes.stops);
      setTripPlan(planRes);
      setChecklist(checklistRes);
    } catch {
      // Keep curated defaults if backend is not yet started.
    }
  }, []);

  useEffect(() => {
    void syncAllFromBackend();
  }, [syncAllFromBackend]);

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
        return aRank !== bRank ? aRank - bRank : b.rating - a.rating;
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

  const createStop = useCallback((input: CreateStopInput): void => {
    const city = input.city.trim() || 'My Trip';
    const fallbackCoords = DEFAULT_CITY_COORDINATES[city] ?? [
      37.7749, -122.4194,
    ];
    const optimistic: BabyStop = {
      id: makeLocalId('stop'),
      name: input.name.trim(),
      city,
      neighborhood: input.neighborhood.trim() || 'Central',
      category: input.category,
      summary: input.summary.trim() || 'Parent-recommended baby stop.',
      accessNotes:
        input.accessNotes.trim() ||
        'Check main entrance signage for step-free stroller access.',
      hours: input.hours.trim() || 'Check venue hours',
      ageRange: input.ageRange.trim() || '0-24 months',
      latitude: input.latitude ?? fallbackCoords[0],
      longitude: input.longitude ?? fallbackCoords[1],
      rating: 4.8,
      calmLevel: input.calmLevel,
      amenities: [...input.amenities],
      tips: [],
      communityVerified: true,
      mapsUri: input.mapsUri,
    };

    setStops((prev) => [optimistic, ...prev]);
    setSelectedCity(city);
    setSelectedCategory('all');
    setSearchQuery('');
    setRequiredAmenities([]);
    setUrgentCareOnly(false);
    setSelectedStopId(optimistic.id);

    void apiClient
      .createStop(input)
      .then((saved) => {
        setStops((prev) =>
          prev.map((s) => (s.id === optimistic.id ? saved : s)),
        );
        setSelectedStopId(saved.id);
      })
      .catch(() => {
        // Optimistic entry remains visible in offline mode.
      });
  }, []);

  const addParentTip = useCallback(
    (stopId: string, author: string, note: string, verifiedClean: boolean) => {
      if (!note.trim()) {
        return;
      }
      const optimisticTip = {
        id: makeLocalId('tip'),
        author: author.trim() || 'Fellow Parent',
        note: note.trim(),
        createdDate: new Date().toISOString().slice(0, 10),
        verifiedClean,
      };
      setStops((prev) =>
        prev.map((stop) =>
          stop.id === stopId
            ? {
                ...stop,
                communityVerified: stop.communityVerified || verifiedClean,
                tips: [optimisticTip, ...stop.tips],
              }
            : stop,
        ),
      );

      void apiClient
        .addParentTip(stopId, author, note, verifiedClean)
        .then((updated) => {
          setStops((prev) =>
            prev.map((stop) => (stop.id === updated.id ? updated : stop)),
          );
        })
        .catch(() => {
          // Keep optimistic tip.
        });
    },
    [],
  );

  const persistPlan = useCallback((next: TripPlan) => {
    setTripPlan(next);
    void apiClient
      .updateTripPlan(next)
      .then((saved) => setTripPlan(saved))
      .catch(() => {
        // Keep optimistic plan.
      });
  }, []);

  const toggleStopInTrip = useCallback(
    (stop: BabyStop) => {
      const exists = tripPlan.stops.some((item) => item.stopId === stop.id);
      const nextStops: readonly PlannedStop[] = exists
        ? tripPlan.stops.filter((item) => item.stopId !== stop.id)
        : [
            ...tripPlan.stops,
            {
              stopId: stop.id,
              timeSlot:
                stop.category === 'mother_room'
                  ? 'Feeding & quiet break'
                  : stop.category === 'rest_stop'
                    ? 'Snack, high chair & change break'
                    : 'Stroller-smooth wake window',
              parentNote: '',
              visited: false,
            },
          ];

      persistPlan({
        ...tripPlan,
        city: tripPlan.stops.length === 0 ? stop.city : tripPlan.city,
        stops: nextStops,
      });
    },
    [tripPlan, persistPlan],
  );

  const insertStopAt = useCallback(
    (stop: BabyStop, insertIndex: number) => {
      if (tripPlan.stops.some((item) => item.stopId === stop.id)) {
        return;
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
      persistPlan({
        ...tripPlan,
        stops: [
          ...tripPlan.stops.slice(0, insertIndex),
          item,
          ...tripPlan.stops.slice(insertIndex),
        ],
      });
    },
    [tripPlan, persistPlan],
  );

  const toggleChecklistItem = useCallback((itemId: string) => {
    setChecklist((prev) =>
      prev.map((item) =>
        item.id === itemId ? {...item, checked: !item.checked} : item,
      ),
    );
    void apiClient
      .toggleChecklistItem(itemId)
      .then((updated) => {
        setChecklist((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
      })
      .catch(() => {
        // Keep optimistic state.
      });
  }, []);

  const addChecklistItem = useCallback(
    (label: string, category: ChecklistCategory, tip: string) => {
      if (!label.trim()) {
        return;
      }
      const optimistic: ChecklistItem = {
        id: makeLocalId('chk'),
        label: label.trim(),
        category,
        checked: false,
        tip: tip.trim(),
      };
      setChecklist((prev) => [...prev, optimistic]);
      void apiClient
        .addChecklistItem(label, category, tip)
        .then((saved) => {
          setChecklist((prev) =>
            prev.map((item) => (item.id === optimistic.id ? saved : item)),
          );
        })
        .catch(() => {
          // Keep optimistic item.
        });
    },
    [],
  );

  const deleteChecklistItem = useCallback((itemId: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== itemId));
    void apiClient.deleteChecklistItem(itemId).catch(() => {
      // Ignore offline delete error.
    });
  }, []);

  const applyApprovalSnapshot = useCallback(
    (snapshot: {
      readonly stops: readonly BabyStop[];
      readonly plan: TripPlan;
      readonly checklist: readonly ChecklistItem[];
    }) => {
      setStops(snapshot.stops);
      setTripPlan(snapshot.plan);
      setChecklist(snapshot.checklist);
    },
    [],
  );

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
    updateTripPlan: persistPlan,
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
    applyApprovalSnapshot,
  };
}
