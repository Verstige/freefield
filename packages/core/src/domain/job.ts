import type { GenerationOperation } from './capability.js';
import type { ArtifactRef } from './artifact.js';
import type { FreeFieldError } from './errors.js';
import type { GenerationRequest } from './request.js';

export type JobState =
  | 'queued'
  | 'submitting'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

export const TERMINAL_JOB_STATES: readonly JobState[] = ['succeeded', 'failed', 'cancelled'];

export interface JobAttempt {
  readonly attempt: number;
  readonly provider: string;
  readonly model: string;
  readonly providerJobId?: string;
  readonly startedAt: string;
  readonly finishedAt?: string;
  readonly outcome: 'pending' | 'succeeded' | 'failed';
  readonly error?: FreeFieldError;
}

export interface Job {
  readonly id: string;
  readonly state: JobState;
  readonly operation: GenerationOperation;
  readonly request: GenerationRequest;
  readonly provider: string;
  readonly model: string;
  readonly attempts: readonly JobAttempt[];
  readonly artifacts: readonly ArtifactRef[];
  readonly progress?: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly error?: FreeFieldError;
  readonly costUsd?: number;
  readonly label?: string;
  readonly projectId?: string;
}

export function isTerminal(state: JobState): boolean {
  return TERMINAL_JOB_STATES.includes(state);
}
