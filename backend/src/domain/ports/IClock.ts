/**
 * Abstraction over system time to enable deterministic testing of time-sensitive business rules.
 */
export interface IClock {
  now(): Date;
}
