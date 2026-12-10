import { Request, Response } from 'express';
import { EventService } from '../../application/EventService';
import {
  addSeatsSchema,
  createEventSchema,
  searchEventsQuerySchema,
  updateEventSchema,
} from '../validators/schemas';

/**
 * HTTP controller for event management, discovery, and seat capacity updates.
 */
export class EventController {
  constructor(private readonly eventService: EventService) {}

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

  addSeats = async (req: Request, res: Response): Promise<void> => {
    const { seats } = addSeatsSchema.parse(req.body);
    const event = await this.eventService.addSeats(String(req.params.id), seats);
    res.status(200).json({ event });
  };
}
