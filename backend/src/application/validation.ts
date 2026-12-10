import { ValidationError } from '../domain/errors/DomainError';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalizes and validates an email address.
 */
export function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    throw new ValidationError('A valid email address is required');
  }
  return email;
}

/**
 * Ensures a text field is non-empty after trimming.
 */
export function requireNonEmptyString(raw: string, fieldName: string, minLength = 1): string {
  const trimmed = raw.trim();
  if (trimmed.length < minLength) {
    throw new ValidationError(
      minLength === 1
        ? `${fieldName} is required`
        : `${fieldName} must be at least ${minLength} characters long`
    );
  }
  return trimmed;
}

/**
 * Ensures a numeric quantity is a whole integer at or above a minimum threshold.
 */
export function requireWholeNumber(value: number, fieldName: string, min = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || value < min) {
    throw new ValidationError(`${fieldName} must be a whole number of at least ${min}`);
  }
  return value;
}
