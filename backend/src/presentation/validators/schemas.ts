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
  category: z.string(),
  dateTime: z.string(),
  ticketPrice: z.number(),
  seatsAvailable: z.number(),
});

export const updateEventSchema = createEventSchema.partial();

export const addSeatsSchema = z.object({
  seats: z.number(),
});

export const bookTicketsSchema = z.object({
  tickets: z.number(),
});

export const searchEventsQuerySchema = z.object({
  name: z.string().optional(),
  venue: z.string().optional(),
  category: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  minPrice: optionalFiniteNumberFromQuery,
  maxPrice: optionalFiniteNumberFromQuery,
  includePast: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
});
