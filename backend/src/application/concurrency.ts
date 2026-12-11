import { ConcurrencyRetryError, ConflictError } from '../domain/errors/DomainError';

/**
 * Retries an operation when an optimistic concurrency (ETag 412) collision occurs,
 * re-evaluating authoritative state on each attempt.
 */
export async function retryOnConcurrency<T>(
  operation: () => Promise<T>,
  exhaustedMessage: string,
  maxAttempts = 20
): Promise<T> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof ConcurrencyRetryError && attempt < maxAttempts - 1) {
        const jitterMs = Math.floor(Math.random() * Math.min(25, 4 * (attempt + 1)));
        if (jitterMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, jitterMs));
        }
        continue;
      }
      if (error instanceof ConcurrencyRetryError) {
        throw new ConflictError(exhaustedMessage);
      }
      throw error;
    }
  }
  throw new ConflictError(exhaustedMessage);
}
