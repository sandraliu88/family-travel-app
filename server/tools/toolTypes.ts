import type {FunctionDeclaration} from '@google/genai';
import type {ZodTypeAny} from 'zod';
import type {PendingApproval} from '../../shared/types.js';
import type {FamilyTravelDatabase} from '../db/database.js';
import type {VectorMemoryStore} from '../memory/vectorStore.js';

export type ToolErrorCode =
  | 'INVALID_ARGUMENTS'
  | 'NOT_FOUND'
  | 'NO_MATCHING_RESULTS'
  | 'UNKNOWN_TOOL'
  | 'INTERNAL_ERROR';

export type ToolResult<T = unknown> =
  | {
      readonly ok: true;
      readonly data: T;
    }
  | {
      readonly ok: false;
      readonly errorCode: ToolErrorCode;
      readonly message: string;
      readonly recoveryHint: string;
      readonly validOptions?: readonly string[];
    };

export interface ToolExecutionContext {
  readonly sessionId: string;
  readonly traceId: string;
  readonly db: FamilyTravelDatabase;
  readonly vectorStore: VectorMemoryStore;
  readonly proposedApprovals: PendingApproval[];
}

export interface RegisteredTool {
  readonly name: string;
  readonly declaration: FunctionDeclaration;
  readonly inputSchema: ZodTypeAny;
  readonly execute: (
    args: unknown,
    ctx: ToolExecutionContext,
  ) => Promise<ToolResult>;
}
