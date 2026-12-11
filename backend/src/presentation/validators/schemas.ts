import { z } from 'zod';

const optionalFiniteNumberFromQuery = z
  .string()
  .optional()
  .transform((val, ctx) => {
    if (val === undefined || val.trim() === '') return undefined;
    const parsed = Number(val);
    if (!Number.isFinite(parsed)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expected a valid finite number',
      });
      return z.NEVER;
    }
    return parsed;
  });

export const registerSchema = z.object({
  name: z.string(),
  email: z.string(),
  password: z.string(),
  adminSecret: z.string().optional(),
});

export const loginSchema = z.object({
  email: z.string(),
  password: z.string(),
});

export const createEventSchema = z.object({
  eventCode: z.string(),
  name: z.string(),
  venue: z.string(),
  venueTimeZone: z.string().optional(),
  category: z.string(),
  dateTime: z.string(),
  ticketPrice: z.number(),
  seatsAvailable: z.number(),
  sourceUrl: z.string().optional(),
});

export const updateEventSchema = createEventSchema.partial().extend({
  expectedMetadataVersion: z.number().optional(),
  expectedVersion: z.number().optional(),
});

export const addSeatsSchema = z.object({
  seats: z.number(),
  requestKey: z.string().optional(),
});

export const bookTicketsSchema = z.object({
  tickets: z.number(),
  requestKey: z.string().optional(),
  expectedPrice: z.number().optional(),
  expectedScheduleRevision: z.number().optional(),
});

export const createHoldSchema = z.object({
  tickets: z.number(),
  expectedPrice: z.number().optional(),
  expectedScheduleRevision: z.number().optional(),
});

export const completeGatewaySchema = z.object({
  holdId: z.string().min(1),
  method: z.enum(['card', 'upi', 'netbanking']),
  instrumentLabel: z.string().min(1),
  outcome: z.enum(['captured', 'failed']),
  gatewayEventId: z.string().optional(),
});

export const searchEventsQuerySchema = z.object({
  name: z.string().optional(),
  venue: z.string().optional(),
  category: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  timeZone: z.string().optional(),
  minPrice: optionalFiniteNumberFromQuery,
  maxPrice: optionalFiniteNumberFromQuery,
  includePast: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
});
