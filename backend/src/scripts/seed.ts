import { loadConfig } from '../config/env';
import { buildContainer } from '../container';
import { ConflictError } from '../domain/errors/DomainError';

async function seed(): Promise<void> {
  const config = loadConfig();
  const { authService, eventService } = await buildContainer(config);

  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@stagepass.dev';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@1234';

  try {
    await authService.register({
      name: 'StagePass Admin',
      email: adminEmail,
      password: adminPassword,
      adminSecret: config.adminRegistrationSecret,
    });
    console.log(`Seeded admin account: ${adminEmail}`);
  } catch (error) {
    if (error instanceof ConflictError) {
      console.log(`Admin account already exists: ${adminEmail}`);
    } else {
      throw error;
    }
  }

  const demoUserEmail = process.env.SEED_USER_EMAIL ?? 'user@stagepass.dev';
  const demoUserPassword = process.env.SEED_USER_PASSWORD ?? 'User@1234';

  try {
    await authService.register({
      name: 'Demo Attendee',
      email: demoUserEmail,
      password: demoUserPassword,
    });
    console.log(`Seeded user account: ${demoUserEmail}`);
  } catch (error) {
    if (error instanceof ConflictError) {
      console.log(`User account already exists: ${demoUserEmail}`);
    } else {
      throw error;
    }
  }

  const futureDate = (daysAhead: number, hourUtc: number): string => {
    const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
    date.setUTCHours(hourUtc, 30, 0, 0);
    return date.toISOString();
  };

  const sampleEvents = [
    {
      eventCode: 'CON-2027-01',
      name: 'Arijit Singh: One Night Only',
      venue: 'DY Patil Stadium, Navi Mumbai',
      category: 'concert',
      dateTime: futureDate(14, 13),
      ticketPrice: 2499,
      seatsAvailable: 150,
    },
    {
      eventCode: 'CNF-2027-02',
      name: 'India Cloud & AI Summit',
      venue: 'BIEC Convention Centre, Bengaluru',
      category: 'conference',
      dateTime: futureDate(21, 4),
      ticketPrice: 1499,
      seatsAvailable: 200,
    },
    {
      eventCode: 'SPT-2027-03',
      name: 'Mumbai vs Bengaluru T20 Clash',
      venue: 'Wankhede Stadium, Mumbai',
      category: 'sports',
      dateTime: futureDate(10, 14),
      ticketPrice: 1999,
      seatsAvailable: 12,
    },
    {
      eventCode: 'THR-2027-04',
      name: 'The Midnight Stage: A Modern Drama',
      venue: 'Prithvi Theatre, Juhu',
      category: 'theatre',
      dateTime: futureDate(7, 13),
      ticketPrice: 650,
      seatsAvailable: 45,
    },
  ];

  for (const eventInput of sampleEvents) {
    try {
      await eventService.createEvent(eventInput);
      console.log(`Seeded event: ${eventInput.eventCode} — ${eventInput.name}`);
    } catch (error) {
      if (error instanceof ConflictError) {
        console.log(`Event already exists: ${eventInput.eventCode}`);
      } else {
        throw error;
      }
    }
  }
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
