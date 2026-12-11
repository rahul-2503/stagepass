export type EventStatus = 'active' | 'archived';

export interface Event {
  id: string;
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  venueTimeZone?: string;
  ticketPrice: number;
  seatsAvailable: number;
  sourceUrl?: string;
  version?: number;
  metadataVersion?: number;
  scheduleRevision?: number;
  status?: EventStatus;
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
  etag?: string;
}

export interface EventSearchCriteria {
  name?: string;
  venue?: string;
  category?: string;
  startDate?: string;
  endDate?: string;
  timeZone?: string;
  minPrice?: number;
  maxPrice?: number;
  includePast?: boolean;
}
