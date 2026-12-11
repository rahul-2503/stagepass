import { Request, Response } from 'express';
import { EventService } from '../../application/EventService';
import { InventoryChangeEvent } from '../../domain/entities/InventoryChangeEvent';
import { ValidationError } from '../../domain/errors/DomainError';
import { IInventoryOutbox } from '../../domain/ports/IInventoryOutbox';
import { RealEventFeedImporter } from '../../infrastructure/feeds/RealEventFeedImporter';
import { LiveAvailabilityHub } from '../../infrastructure/live/LiveAvailabilityHub';
import { AuthenticatedRequest } from '../types/AuthenticatedRequest';
import {
  addSeatsSchema,
  createEventSchema,
  searchEventsQuerySchema,
  updateEventSchema,
} from '../validators/schemas';

function toPublicSsePayload(change: InventoryChangeEvent): Record<string, unknown> {
  return {
    id: change.id,
    eventId: change.eventId,
    version: change.version,
    seatsAvailable: change.seatsAvailable,
    ticketPrice: change.ticketPrice,
    scheduleRevision: change.scheduleRevision,
    status: change.status,
    dateTime: change.dateTime,
    venue: change.venue,
    venueTimeZone: change.venueTimeZone,
    name: change.name,
    occurredAt: change.occurredAt,
  };
}

/**
 * HTTP controller for event management, discovery, seat capacity updates, and live availability streams.
 */
export class EventController {
  constructor(
    private readonly eventService: EventService,
    private readonly inventoryOutbox?: IInventoryOutbox,
    private readonly liveHub?: LiveAvailabilityHub,
    private readonly feedImporter?: RealEventFeedImporter
  ) {}

  syncLiveEvents = async (_req: Request, res: Response): Promise<void> => {
    const importer = this.feedImporter ?? new RealEventFeedImporter();
    const summary = await importer.syncIntoCatalog(this.eventService);
    const events = await this.eventService.getUpcomingEvents();
    res.status(200).json({ ...summary, events });
  };

  createEvent = async (req: Request, res: Response): Promise<void> => {
    const input = createEventSchema.parse(req.body);
    const event = await this.eventService.createEvent(input);
    res.status(201).json({ event });
  };

  getUpcomingEvents = async (_req: Request, res: Response): Promise<void> => {
    const events = await this.eventService.getUpcomingEvents();
    res.status(200).json({ events });
  };

  searchEvents = async (req: Request, res: Response): Promise<void> => {
    const criteria = searchEventsQuerySchema.parse(req.query);
    const events = await this.eventService.searchEvents(criteria);
    res.status(200).json({ events });
  };

  getEventById = async (req: Request, res: Response): Promise<void> => {
    const event = await this.eventService.getEventById(String(req.params.id));
    res.status(200).json({ event });
  };

  updateEvent = async (req: Request, res: Response): Promise<void> => {
    const input = updateEventSchema.parse(req.body);
    const event = await this.eventService.updateEvent(String(req.params.id), input);
    res.status(200).json({ event });
  };

  deleteEvent = async (req: Request, res: Response): Promise<void> => {
    await this.eventService.deleteEvent(String(req.params.id));
    res.status(200).json({ message: 'Event deleted successfully' });
  };

  addSeats = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { seats, requestKey } = addSeatsSchema.parse(req.body);
    const headerKey = req.header('idempotency-key')?.trim() || undefined;
    const event = await this.eventService.addSeats(String(req.params.id), seats, {
      requestKey: requestKey?.trim() || headerKey,
      actorId: req.user?.id,
    });
    res.status(200).json({ event });
  };

  getChangesSince = async (req: Request, res: Response): Promise<void> => {
    const rawSince = req.query.sinceVersion;
    const sinceVersion = rawSince === undefined ? 0 : Number(rawSince);
    if (!Number.isFinite(sinceVersion) || sinceVersion < 0 || !Number.isInteger(sinceVersion)) {
      throw new ValidationError('sinceVersion must be a non-negative integer');
    }
    const changes = this.inventoryOutbox
      ? await this.inventoryOutbox.findChangesSince(String(req.params.id), sinceVersion)
      : [];
    res.status(200).json({ changes: changes.map(toPublicSsePayload) });
  };

  streamAll = async (req: Request, res: Response): Promise<void> => {
    this.openSseStream(req, res, (send) =>
      this.liveHub ? this.liveHub.subscribeAll(send) : () => undefined
    );
  };

  streamByEventId = async (req: Request, res: Response): Promise<void> => {
    const eventId = String(req.params.id);
    this.openSseStream(req, res, (send) =>
      this.liveHub ? this.liveHub.subscribeEvent(eventId, send) : () => undefined
    );
  };

  private openSseStream(
    req: Request,
    res: Response,
    subscribe: (send: (change: InventoryChangeEvent) => void) => () => void
  ): void {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    const unsubscribe = subscribe((change) => {
      if (res.writableEnded) return;
      res.write(`id: ${change.version}\nevent: inventory\ndata: ${JSON.stringify(toPublicSsePayload(change))}\n\n`);
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': heartbeat\n\n');
      }
    }, 25_000);
    heartbeat.unref();

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      if (!res.writableEnded) {
        res.end();
      }
    });
  }
}
