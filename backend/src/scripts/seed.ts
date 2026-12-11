import { loadConfig } from '../config/env';
import { buildContainer } from '../container';
import { ConflictError } from '../domain/errors/DomainError';
import { CloudJwtAuthAdapter } from '../infrastructure/auth/CloudJwtAuthAdapter';
import { RealEventFeedImporter } from '../infrastructure/feeds/RealEventFeedImporter';

const LEGACY_PLACEHOLDER_CODES = new Set([
  'CON-2027-01',
  'CNF-2027-02',
  'SPT-2027-03',
  'THR-2027-04',
]);

async function seed(): Promise<void> {
  const config = loadConfig();
  const { authService, eventService, authAdapter, outboxDispatcher } = await buildContainer(config);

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
  if (authAdapter instanceof CloudJwtAuthAdapter) {
    await authAdapter.ensureCredentialForExistingUser({
      name: 'StagePass Admin',
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
    });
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
  if (authAdapter instanceof CloudJwtAuthAdapter) {
    await authAdapter.ensureCredentialForExistingUser({
      name: 'Demo Attendee',
      email: demoUserEmail,
      password: demoUserPassword,
      role: 'user',
    });
  }

  // Retire legacy fictional starter codes cleanly (archives if historical bookings exist).
  const activeEvents = await eventService.getUpcomingEvents();
  for (const evt of activeEvents) {
    if (LEGACY_PLACEHOLDER_CODES.has(evt.eventCode)) {
      await eventService.deleteEvent(evt.id);
      console.log(`Retired sample placeholder show: ${evt.eventCode} — ${evt.name}`);
    }
  }

  // Import real upcoming conferences (confs.tech), live sports (ESPN), and verified seasonal concerts/theatre.
  const importer = new RealEventFeedImporter();
  const summary = await importer.syncIntoCatalog(eventService);
  console.log(
    `Synced real upcoming events -> added: ${summary.added}, existing skipped: ${summary.skipped}, sources: ${summary.sources.join(', ')}`
  );

  outboxDispatcher.stopPolling();
  process.exit(0);
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
