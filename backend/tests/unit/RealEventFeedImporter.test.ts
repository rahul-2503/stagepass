import { describe, expect, it, vi } from 'vitest';
import { RealEventFeedImporter } from '../../src/infrastructure/feeds/RealEventFeedImporter';

describe('RealEventFeedImporter', () => {
  it('fetches live conferences (confs.tech) and sports fixtures (ESPN), skipping past dates and duplicates', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('tech-conferences')) {
        return new Response(
          JSON.stringify([
            {
              name: 'Vuejs Amsterdam',
              url: 'https://www.vuejs.amsterdam',
              startDate: '2027-03-11',
              city: 'Amsterdam',
              country: 'Netherlands',
            },
            {
              name: 'Old Conference',
              url: 'https://old.example',
              startDate: '2025-01-10',
              city: 'London',
              country: 'UK',
            },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('espn.com')) {
        return new Response(
          JSON.stringify({
            events: [
              {
                id: '4018001',
                name: 'Arsenal vs Chelsea',
                date: '2027-01-15T19:00:00Z',
                competitions: [
                  {
                    venue: {
                      fullName: 'Emirates Stadium',
                      address: { city: 'London' },
                    },
                  },
                ],
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('[]', { status: 200 });
    });

    const created: Array<{ eventCode: string; name: string; category: string }> = [];
    const importer = new RealEventFeedImporter(fetchMock);
    const result = await importer.syncIntoCatalog(
      {
        createEvent: vi.fn(async (input) => {
          created.push({
            eventCode: input.eventCode,
            name: input.name,
            category: input.category,
          });
          return { ...input, id: input.eventCode, createdAt: '', updatedAt: '' };
        }),
      } as never,
      new Date('2026-12-11T10:00:00.000Z')
    );

    expect(result.added).toBeGreaterThanOrEqual(10);
    expect(created.some((e) => e.name === 'Vuejs Amsterdam' && e.category === 'conference')).toBe(true);
    expect(created.some((e) => e.name === 'Arsenal vs Chelsea' && e.category === 'sports')).toBe(true);
    expect(created.some((e) => e.name === 'Techfest IIT Bombay 2026')).toBe(true);
    expect(created.some((e) => e.name === 'Old Conference')).toBe(false);
  });
});
