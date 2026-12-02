import {GoogleGenAI} from '@google/genai';
import type {BabyStop, FamilyMemory} from '../../shared/types.js';
import type {FamilyTravelDatabase} from '../db/database.js';
import {createLogger} from '../observability/logger.js';
import {withSpan} from '../observability/telemetry.js';

const logger = createLogger('vector_store');
const FALLBACK_DIMS = 64;

/**
 * Deterministic normalized feature-hashing vector used when GEMINI_API_KEY is
 * absent or offline tests run, preserving real cosine-similarity semantics.
 */
export function computeLocalEmbedding(text: string): number[] {
  const vec = new Array<number>(FALLBACK_DIMS).fill(0);
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 2);

  for (const token of tokens) {
    // Hash whole token + 3-char trigrams for resilient fuzzy matching.
    const features = [token];
    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 3; i++) {
        features.push(token.slice(i, i + 3));
      }
    }
    for (const feature of features) {
      let hash = 2166136261;
      for (let i = 0; i < feature.length; i++) {
        hash ^= feature.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      const index = Math.abs(hash) % FALLBACK_DIMS;
      vec[index] += 1;
    }
  }

  const norm = Math.hypot(...vec);
  if (norm === 0) {
    return vec;
  }
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

/** Computes cosine similarity in [-1, 1] between two equal-length vectors. */
export function cosineSimilarity(
  a: readonly number[],
  b: readonly number[],
): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Persistent semantic vector memory store backed by SQLite + Gemini embeddings
 * (`text-embedding-004`) with graceful deterministic fallback for offline/CI runs.
 */
export class VectorMemoryStore {
  private readonly embeddingModel =
    process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004';

  constructor(
    private readonly db: FamilyTravelDatabase,
    private readonly getGenAiClient: () => GoogleGenAI | null,
  ) {}

  async embedText(text: string): Promise<readonly number[]> {
    const client = this.getGenAiClient();
    if (!client) {
      return computeLocalEmbedding(text);
    }

    return withSpan(
      'memory.embed_text',
      {'gen_ai.request.model': this.embeddingModel},
      async () => {
        try {
          const response = await client.models.embedContent({
            model: this.embeddingModel,
            contents: text,
            config: {outputDimensionality: 256},
          });
          const values = response.embeddings?.[0]?.values;
          if (values && values.length > 0) {
            return values;
          }
        } catch (err) {
          logger.warn('embedding_api_fallback', {
            metadata: {
              reason: err instanceof Error ? err.message : String(err),
            },
          });
        }
        return computeLocalEmbedding(text);
      },
    );
  }

  async rememberFact(params: {
    readonly sessionId: string;
    readonly category: FamilyMemory['category'];
    readonly fact: string;
  }): Promise<FamilyMemory> {
    const embedding = await this.embedText(
      `${params.category}: ${params.fact}`,
    );
    return this.db.saveVectorMemory({
      sessionId: params.sessionId,
      category: params.category,
      fact: params.fact,
      embedding,
    });
  }

  async recallRelevantMemories(
    query: string,
    topK = 4,
    minScore = 0.12,
  ): Promise<readonly FamilyMemory[]> {
    return withSpan('memory.vector_recall', {'memory.top_k': topK}, async (span) => {
      const rows = this.db.listVectorMemories();
      if (rows.length === 0) {
        span.setAttribute('memory.recalled_count', 0);
        return [];
      }

      const queryEmbedding = await this.embedText(query);
      const scored = rows.map((row) => {
        // Align vector dimensions if historical row used local fallback vs Gemini dims.
        const rowVec =
          row.embedding.length === queryEmbedding.length
            ? row.embedding
            : computeLocalEmbedding(`${row.category}: ${row.fact}`);
        const cmpQuery =
          row.embedding.length === queryEmbedding.length
            ? queryEmbedding
            : computeLocalEmbedding(query);
        return {
          row,
          score: cosineSimilarity(cmpQuery, rowVec),
        };
      });

      const results = scored
        .filter((entry) => entry.score >= minScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK)
        .map(
          ({row}): FamilyMemory => ({
            id: row.id,
            sessionId: row.sessionId,
            category: row.category,
            fact: row.fact,
            createdAt: row.createdAt,
          }),
        );

      span.setAttribute('memory.recalled_count', results.length);
      return results;
    });
  }

  /** Ranks stops semantically against a natural-language query for soft search. */
  semanticRankStops(
    query: string,
    stops: readonly BabyStop[],
  ): readonly BabyStop[] {
    const clean = query.trim();
    if (!clean) {
      return stops;
    }
    const queryVec = computeLocalEmbedding(clean);
    return [...stops].sort((a, b) => {
      const aText = `${a.name} ${a.neighborhood} ${a.summary} ${a.accessNotes} ${a.amenities.join(' ')}`;
      const bText = `${b.name} ${b.neighborhood} ${b.summary} ${b.accessNotes} ${b.amenities.join(' ')}`;
      const scoreA = cosineSimilarity(queryVec, computeLocalEmbedding(aText));
      const scoreB = cosineSimilarity(queryVec, computeLocalEmbedding(bText));
      return scoreB - scoreA;
    });
  }
}
