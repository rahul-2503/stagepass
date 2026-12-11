import { InventoryChangeEvent } from '../../domain/entities/InventoryChangeEvent';
import { IInventoryOutbox } from '../../domain/ports/IInventoryOutbox';

export type AvailabilitySubscriber = (event: InventoryChangeEvent) => void;

/**
 * In-process SSE/pub-sub hub distributing committed public inventory updates per eventId and globally.
 */
export class LiveAvailabilityHub {
  private readonly eventSubscribers = new Map<string, Set<AvailabilitySubscriber>>();
  private readonly globalSubscribers = new Set<AvailabilitySubscriber>();
  private readonly latestPublishedVersion = new Map<string, number>();

  subscribeEvent(eventId: string, subscriber: AvailabilitySubscriber): () => void {
    let subs = this.eventSubscribers.get(eventId);
    if (!subs) {
      subs = new Set();
      this.eventSubscribers.set(eventId, subs);
    }
    subs.add(subscriber);
    return () => {
      subs?.delete(subscriber);
      if (subs && subs.size === 0) {
        this.eventSubscribers.delete(eventId);
      }
    };
  }

  subscribeAll(subscriber: AvailabilitySubscriber): () => void {
    this.globalSubscribers.add(subscriber);
    return () => {
      this.globalSubscribers.delete(subscriber);
    };
  }

  publish(change: InventoryChangeEvent): void {
    const lastVersion = this.latestPublishedVersion.get(change.eventId) ?? 0;
    if (change.version <= lastVersion) {
      return;
    }
    this.latestPublishedVersion.set(change.eventId, change.version);

    const publicPayload: InventoryChangeEvent = {
      ...change,
      deliveryStatus: 'delivered',
    };

    const eventSubs = this.eventSubscribers.get(change.eventId);
    if (eventSubs) {
      for (const sub of eventSubs) {
        sub(publicPayload);
      }
    }
    for (const sub of this.globalSubscribers) {
      sub(publicPayload);
    }
  }

  subscriberCount(eventId?: string): number {
    if (eventId) {
      return this.eventSubscribers.get(eventId)?.size ?? 0;
    }
    return this.globalSubscribers.size;
  }
}

/**
 * Outbox dispatcher delivering pending committed inventory change events after commit or restart recovery.
 */
export class OutboxDispatcher {
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly outbox: IInventoryOutbox,
    private readonly hub: LiveAvailabilityHub
  ) {}

  async dispatchNow(change: InventoryChangeEvent): Promise<void> {
    this.hub.publish(change);
    await this.outbox.markDelivered(change.eventId, change.id);
  }

  async flushPending(): Promise<number> {
    const pending = await this.outbox.findPendingDeliveries();
    const sorted = [...pending].sort((a, b) => a.version - b.version);
    for (const change of sorted) {
      this.hub.publish(change);
      await this.outbox.markDelivered(change.eventId, change.id);
    }
    return sorted.length;
  }

  startPolling(intervalMs = 2000): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.flushPending().catch(() => undefined);
    }, intervalMs);
    this.timer.unref();
  }

  stopPolling(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }
}
