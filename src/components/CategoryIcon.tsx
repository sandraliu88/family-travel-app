import {
  Accessibility,
  Baby,
  Building2,
  CheckCircle2,
  Coffee,
  Droplets,
  Flame,
  Heart,
  Lock,
  ShieldCheck,
  Trees,
  Users,
  Utensils,
  VolumeX,
} from 'lucide-react';
import {Amenity, StopCategory} from '../types';

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
}: {
  readonly category: StopCategory;
  readonly className?: string;
}) {
  switch (category) {
    case 'mother_room':
      return <Heart className={className} />;
    case 'rest_stop':
      return <Baby className={className} />;
    case 'baby_sight':
      return <Trees className={className} />;
  }
}

export function AmenityIcon({
  amenity,
  className = 'w-3.5 h-3.5',
}: {
  readonly amenity: Amenity;
  readonly className?: string;
}) {
  switch (amenity) {
    case 'stroller_accessible':
      return <Accessibility className={className} />;
    case 'elevator':
      return <Building2 className={className} />;
    case 'high_chair':
      return <Utensils className={className} />;
    case 'baby_cafe':
      return <Coffee className={className} />;
    case 'nursing_room':
      return <Heart className={className} />;
    case 'changing_table':
      return <Baby className={className} />;
    case 'hot_water':
    case 'sink':
      return <Droplets className={className} />;
    case 'bottle_warmer':
      return <Flame className={className} />;
    case 'quiet_space':
      return <VolumeX className={className} />;
    case 'comfy_seating':
      return <Coffee className={className} />;
    case 'privacy_lock':
      return <Lock className={className} />;
    case 'partner_friendly':
      return <Users className={className} />;
    case 'free_entry':
      return <CheckCircle2 className={className} />;
  }
}

export function VerifiedIcon({className = 'w-3.5 h-3.5'}: {readonly className?: string}) {
  return <ShieldCheck className={className} />;
}
