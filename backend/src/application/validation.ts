import { ValidationError } from '../domain/errors/DomainError';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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

/**
 * Ensures a number is finite and non-negative, rounded to 2 decimal places for currency values.
 */
export function requireNonNegativePrice(value: number, fieldName: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ValidationError(`${fieldName} must be a non-negative number`);
  }
  return Math.round(value * 100) / 100;
}

/**
 * Parses a date string and returns its canonical ISO 8601 timestamp and epoch milliseconds.
 * When endOfDay is true, date-only YYYY-MM-DD inputs resolve to 23:59:59.999Z for inclusive range filtering.
 */
export function parseIsoDate(
  raw: string,
  fieldName: string,
  endOfDay = false
): { iso: string; ms: number } {
  const trimmed = raw.trim();
  const normalized =
    endOfDay && DATE_ONLY_PATTERN.test(trimmed) ? `${trimmed}T23:59:59.999Z` : trimmed;
  const ms = Date.parse(normalized);
  if (!trimmed || Number.isNaN(ms)) {
    throw new ValidationError(`Invalid date format for ${fieldName}`);
  }
  return { iso: new Date(ms).toISOString(), ms };
}
