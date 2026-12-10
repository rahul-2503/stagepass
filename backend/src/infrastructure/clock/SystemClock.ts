import { IClock } from '../../domain/ports/IClock';

/**
 * Production clock backed by the system UTC clock.
 */
export class SystemClock implements IClock {
  now(): Date {
    return new Date();
  }
}
