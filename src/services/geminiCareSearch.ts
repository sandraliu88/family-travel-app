import {GoogleGenAI} from '@google/genai';
import {Amenity, CreateStopInput, StopCategory} from '../types';

export interface GroundedMapPlace {
  readonly title: string;
  readonly uri: string;
  readonly placeId?: string;
}

export interface GeminiCareSearchResult {
  readonly summary: string;
  readonly places: readonly GroundedMapPlace[];
}

interface RawGroundingChunk {
  readonly maps?: {
    readonly title?: string;
    readonly uri?: string;
    readonly placeId?: string;
  };
}

function getApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.API_KEY ||
    ''
  ).trim();
}

export function hasGeminiApiKey(): boolean {
  return getApiKey().length > 0;
}

export async function searchCareWithGeminiMaps(params: {
  readonly query: string;
  readonly cityHint?: string;
  readonly coordinates?: {readonly latitude: number; readonly longitude: number};
}): Promise<GeminiCareSearchResult> {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured yet. Inside Google AI Studio Build it is provided automatically; locally, add GEMINI_API_KEY to .env.local.',
    );
  }

  const ai = new GoogleGenAI({apiKey});
  const locationContext = params.cityHint?.trim()
    ? `in or near ${params.cityHint.trim()}`
    : 'near the requested area';

  const prompt = [
    `You are a calm, practical travel helper for a first-time parent traveling with a baby who is starting solids and using a stroller.`,
    `Find real, specific places ${locationContext} matching: "${params.query.trim()}".`,
    `Prioritize:`,
    `1. Mother rooms / nursing suites & clean changing stations (mention floor or elevator tips if known).`,
    `2. Stroller-smooth, step-free sights and rest stops.`,
    `3. Baby-welcoming cafes with high chairs and snack/solids-friendly space.`,
    `Keep the answer concise, warm, and scannable on a phone screen (3-5 bullet points max).`,
  ].join('\n');

  const config: {
    tools: Array<{googleMaps: Record<string, never>}>;
    toolConfig?: {
      retrievalConfig: {
        latLng: {latitude: number; longitude: number};
      };
    };
  } = {
    tools: [{googleMaps: {}}],
  };

  if (params.coordinates) {
    config.toolConfig = {
      retrievalConfig: {
        latLng: {
          latitude: params.coordinates.latitude,
          longitude: params.coordinates.longitude,
        },
      },
    };
  }

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: prompt,
    config,
  });

  const chunks =
    (response.candidates?.[0]?.groundingMetadata
      ?.groundingChunks as readonly RawGroundingChunk[] | undefined) ?? [];

  const seenUris = new Set<string>();
  const places: GroundedMapPlace[] = [];

  for (const chunk of chunks) {
    const mapEntry = chunk.maps;
    if (!mapEntry?.title || !mapEntry.uri || seenUris.has(mapEntry.uri)) {
      continue;
    }
    seenUris.add(mapEntry.uri);
    places.push({
      title: mapEntry.title,
      uri: mapEntry.uri,
      placeId: mapEntry.placeId,
    });
  }

  return {
    summary:
      response.text?.trim() ||
      'Here are verified baby-friendly places found on Google Maps.',
    places,
  };
}

/** Converts a grounded Google Maps place into a savable Baby Stop draft. */
export function buildStopFromGroundedPlace(
  place: GroundedMapPlace,
  query: string,
  cityHint: string,
): CreateStopInput {
  const lower = `${place.title} ${query}`.toLowerCase();
  let category: StopCategory = 'rest_stop';
  const amenities: Amenity[] = ['stroller_accessible'];

  if (
    lower.includes('nursing') ||
    lower.includes('mother') ||
    lower.includes('lactation') ||
    lower.includes('baby room') ||
    lower.includes('nursery')
  ) {
    category = 'mother_room';
    amenities.push('nursing_room', 'changing_table', 'quiet_space');
  } else if (
    lower.includes('park') ||
    lower.includes('garden') ||
    lower.includes('aquarium') ||
    lower.includes('museum') ||
    lower.includes('zoo')
  ) {
    category = 'baby_sight';
    amenities.push('changing_table', 'elevator');
  } else {
    category = 'rest_stop';
    amenities.push('changing_table');
  }

  if (
    lower.includes('cafe') ||
    lower.includes('coffee') ||
    lower.includes('restaurant') ||
    lower.includes('high chair') ||
    lower.includes('snack') ||
    lower.includes('food')
  ) {
    amenities.push('baby_cafe', 'high_chair');
  }

  return {
    name: place.title,
    city: cityHint.trim() || 'My Trip',
    neighborhood: 'Discovered via Google Maps',
    category,
    summary: `Found via Gemini + Google Maps for "${query.trim()}". Tap Open in Maps for live hours & walking route.`,
    accessNotes:
      'Open in Google Maps for live step-free directions and entrance details, then add your own parent tip after visiting!',
    hours: 'Check Google Maps hours',
    ageRange: '0-24 months',
    calmLevel: 'moderate',
    amenities: Array.from(new Set(amenities)),
    mapsUri: place.uri,
  };
}
