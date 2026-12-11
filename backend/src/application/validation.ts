import { ValidationError } from '../domain/errors/DomainError';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const DEFAULT_VENUE_TIME_ZONE = 'Asia/Kolkata';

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
 * Validates an IANA time zone identifier, falling back to DEFAULT_VENUE_TIME_ZONE when omitted.
 */
export function validateTimeZone(raw?: string, fallback = DEFAULT_VENUE_TIME_ZONE): string {
  if (raw === undefined) {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ValidationError('Time zone cannot be empty');
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return trimmed;
  } catch {
    throw new ValidationError(`Invalid IANA time zone: '${trimmed}'`);
  }
}

function zonedWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string
): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const getOffsetMs = (epochMs: number): number => {
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(epochMs)).map((part) => [part.type, part.value])
    );
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
      ms
    );
    return asUtc - epochMs;
  };
  const firstOffset = getOffsetMs(utcGuess);
  const candidate = utcGuess - firstOffset;
  const secondOffset = getOffsetMs(candidate);
  return utcGuess - secondOffset;
}

/**
 * Parses a date string and returns its canonical ISO 8601 timestamp and epoch milliseconds.
 * When endOfDay is true, date-only YYYY-MM-DD inputs resolve to end of day (in timeZone if given, else UTC).
 */
export function parseIsoDate(
  raw: string,
  fieldName: string,
  endOfDay = false,
  timeZone?: string
): { iso: string; ms: number } {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ValidationError(`Invalid date format for ${fieldName}`);
  }

  if (DATE_ONLY_PATTERN.test(trimmed) && timeZone) {
    const validZone = validateTimeZone(timeZone);
    const [year, month, day] = trimmed.split('-').map(Number);
    const checkDate = new Date(Date.UTC(year, month - 1, day));
    if (
      checkDate.getUTCFullYear() !== year ||
      checkDate.getUTCMonth() !== month - 1 ||
      checkDate.getUTCDate() !== day
    ) {
      throw new ValidationError(`Invalid date format for ${fieldName}`);
    }
    const ms = zonedWallClockToUtcMs(
      year,
      month,
      day,
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 999 : 0,
      validZone
    );
    return { iso: new Date(ms).toISOString(), ms };
  }

  const normalized =
    endOfDay && DATE_ONLY_PATTERN.test(trimmed) ? `${trimmed}T23:59:59.999Z` : trimmed;
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) {
    throw new ValidationError(`Invalid date format for ${fieldName}`);
  }
  return { iso: new Date(ms).toISOString(), ms };
}
