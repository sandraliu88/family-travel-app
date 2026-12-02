export type StopCategory = 'mother_room' | 'rest_stop' | 'baby_sight';

export type Amenity =
  | 'nursing_room'
  | 'changing_table'
  | 'stroller_accessible'
  | 'elevator'
  | 'high_chair'
  | 'baby_cafe'
  | 'hot_water'
  | 'bottle_warmer'
  | 'quiet_space'
  | 'comfy_seating'
  | 'sink'
  | 'privacy_lock'
  | 'partner_friendly'
  | 'free_entry';

export type CalmLevel = 'quiet' | 'moderate' | 'lively';

export type ChecklistCategory =
  | 'diaper_bag'
  | 'solids_feeding'
  | 'stroller_sleep'
  | 'transit';

export type AppTab = 'explore' | 'planner' | 'checklist' | 'add';

export interface ParentTip {
  readonly id: string;
  readonly author: string;
  readonly note: string;
  readonly createdDate: string;
  readonly verifiedClean: boolean;
}

export interface BabyStop {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly neighborhood: string;
  readonly category: StopCategory;
  readonly summary: string;
  readonly accessNotes: string;
  readonly hours: string;
  readonly ageRange: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly rating: number;
  readonly calmLevel: CalmLevel;
  readonly amenities: readonly Amenity[];
  readonly tips: readonly ParentTip[];
  readonly communityVerified: boolean;
  readonly mapsUri?: string;
}

export interface CreateStopInput {
  readonly name: string;
  readonly city: string;
  readonly neighborhood: string;
  readonly category: StopCategory;
  readonly summary: string;
  readonly accessNotes: string;
  readonly hours: string;
  readonly ageRange: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly calmLevel: CalmLevel;
  readonly amenities: readonly Amenity[];
  readonly initialTip?: string;
  readonly mapsUri?: string;
}

export interface PlannedStop {
  readonly stopId: string;
  readonly timeSlot: string;
  readonly parentNote: string;
  readonly visited: boolean;
}

export interface TripPlan {
  readonly city: string;
  readonly tripTitle: string;
  readonly babyAgeMonths: number;
  readonly feedingIntervalHours: number;
  readonly stops: readonly PlannedStop[];
}

export interface ChecklistItem {
  readonly id: string;
  readonly label: string;
  readonly category: ChecklistCategory;
  readonly checked: boolean;
  readonly tip: string;
}

export interface CategoryMeta {
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly bgClass: string;
  readonly textClass: string;
  readonly accentHex: string;
}

export interface AmenityMeta {
  readonly label: string;
  readonly shortLabel: string;
  readonly isQuickFilter: boolean;
}

export const STOP_CATEGORIES: readonly StopCategory[] = [
  'mother_room',
  'rest_stop',
  'baby_sight',
];

export const CATEGORY_META: Record<StopCategory, CategoryMeta> = {
  mother_room: {
    label: 'Mother Rooms',
    shortLabel: 'Mother Room',
    description: 'Private nursing suites, changing tables & warm water prep',
    bgClass: 'bg-[#fce6df]',
    textClass: 'text-[#8c3518]',
    accentHex: '#c05632',
  },
  rest_stop: {
    label: 'Rest & Snack Stops',
    shortLabel: 'Rest Stop',
    description: 'Clean changing tables, high-chair cafes & shady breaks',
    bgClass: 'bg-[#d9efe9]',
    textClass: 'text-[#134a41]',
    accentHex: '#2a6b62',
  },
  baby_sight: {
    label: 'Baby Sights',
    shortLabel: 'Baby Sight',
    description: 'Stroller-smooth parks, step-free museums & calm sensory spots',
    bgClass: 'bg-[#f6ebd1]',
    textClass: 'text-[#6b490c]',
    accentHex: '#a67417',
  },
};

export const ALL_AMENITIES: readonly Amenity[] = [
  'stroller_accessible',
  'elevator',
  'high_chair',
  'baby_cafe',
  'nursing_room',
  'changing_table',
  'hot_water',
  'bottle_warmer',
  'quiet_space',
  'comfy_seating',
  'sink',
  'privacy_lock',
  'partner_friendly',
  'free_entry',
];

export const AMENITY_META: Record<Amenity, AmenityMeta> = {
  stroller_accessible: {
    label: 'Stroller-smooth paths',
    shortLabel: 'Stroller-smooth',
    isQuickFilter: true,
  },
  elevator: {
    label: 'Step-free / elevator',
    shortLabel: 'Step-free',
    isQuickFilter: true,
  },
  high_chair: {
    label: 'High chairs available',
    shortLabel: 'High chair',
    isQuickFilter: true,
  },
  baby_cafe: {
    label: 'Baby-welcoming cafe / snacks',
    shortLabel: 'Snack cafe',
    isQuickFilter: true,
  },
  nursing_room: {
    label: 'Private nursing room',
    shortLabel: 'Nursing room',
    isQuickFilter: true,
  },
  changing_table: {
    label: 'Changing table',
    shortLabel: 'Changing table',
    isQuickFilter: true,
  },
  hot_water: {
    label: 'Hot water / pouch warming',
    shortLabel: 'Hot water',
    isQuickFilter: true,
  },
  bottle_warmer: {
    label: 'Bottle warmer / microwave',
    shortLabel: 'Warmer',
    isQuickFilter: false,
  },
  quiet_space: {
    label: 'Quiet / nap-friendly',
    shortLabel: 'Nap-friendly',
    isQuickFilter: true,
  },
  comfy_seating: {
    label: 'Comfy seating',
    shortLabel: 'Seating',
    isQuickFilter: false,
  },
  sink: {
    label: 'Dedicated sink',
    shortLabel: 'Sink',
    isQuickFilter: false,
  },
  privacy_lock: {
    label: 'Privacy lock',
    shortLabel: 'Privacy lock',
    isQuickFilter: false,
  },
  partner_friendly: {
    label: 'Partner / family room',
    shortLabel: 'Family room',
    isQuickFilter: false,
  },
  free_entry: {
    label: 'Free entry',
    shortLabel: 'Free',
    isQuickFilter: false,
  },
};

export const QUICK_FILTER_AMENITIES: readonly Amenity[] = ALL_AMENITIES.filter(
  (amenity) => AMENITY_META[amenity].isQuickFilter,
);

export const CALM_LABELS: Record<CalmLevel, string> = {
  quiet: 'Quiet & soothing',
  moderate: 'Gentle hum',
  lively: 'Lively atmosphere',
};

export const CHECKLIST_CATEGORIES: readonly ChecklistCategory[] = [
  'solids_feeding',
  'stroller_sleep',
  'diaper_bag',
  'transit',
];

export const CHECKLIST_CATEGORY_META: Record<
  ChecklistCategory,
  {readonly label: string; readonly subtitle: string}
> = {
  solids_feeding: {
    label: 'Solids, Snacks & Feeding',
    subtitle: 'Mess-free bites, high-chair wipes & milk/water prep',
  },
  stroller_sleep: {
    label: 'Stroller & Nap Essentials',
    subtitle: 'Smooth rolls, sun/wind cocoons & calm on-the-go naps',
  },
  diaper_bag: {
    label: 'Diaper Bag & Changes',
    subtitle: 'One-handed grab items for fast rest-stop changes',
  },
  transit: {
    label: 'Airport & Transit Ease',
    subtitle: 'Documents, stroller gate-check & calm waiting toys',
  },
};

export function buildGoogleMapsUrl(stop: BabyStop): string {
  if (stop.mapsUri) {
    return stop.mapsUri;
  }
  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  if (stop.latitude !== 0 || stop.longitude !== 0) {
    url.searchParams.set('query', `${stop.latitude},${stop.longitude}`);
  } else {
    url.searchParams.set('query', `${stop.name}, ${stop.city}`);
  }
  return url.toString();
}
