import type { ZodSchema } from 'zod';
import type { AppResult } from '@shared/types';
import type { Logger } from '../services/logger.service';

export function ok<T>(data: T): AppResult<T> {
  return { ok: true, data };
}

export function fail<T = never>(
  code: string,
  message: string,
  recoverable = true
): AppResult<T> {
  return {
    ok: false,
    error: { code, message, recoverable }
  };
}

export function validateInput<T>(
  schema: ZodSchema<T>,
  payload: unknown
): AppResult<T> {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return fail('VALIDATION_ERROR', first?.message ?? 'Invalid request input.', true);
  }
  return ok(parsed.data);
}

export function handleUnexpectedError<T>(
  logger: Logger,
  context: string,
  err: unknown
): AppResult<T> {
  if (err instanceof Error) {
    if (err.message === 'DUPLICATE_YOUTUBE_VIDEO') {
      return fail(
        'DUPLICATE_VIDEO',
        'A video with this YouTube ID is already in your library.',
        true
      );
    }
    logger.error(`${context}: ${err.message}`);
    return fail('INTERNAL_ERROR', err.message || 'An unexpected error occurred.', true);
  }
  logger.error(`${context}: Unknown error`);
  return fail('INTERNAL_ERROR', 'An unexpected error occurred.', true);
}
