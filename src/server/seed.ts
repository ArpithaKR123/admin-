import { count } from 'drizzle-orm';
import { db, ensureDbReady } from '../db/index.ts';
import {
  buses,
  busStops,
  drivers,
  gpsDevices,
  gpsLocationHistory,
  notifications,
  parents,
  routes,
  schoolConfig,
  students,
  trips,
  tripStopAlerts,
  users,
} from '../db/schema.ts';

let seedPromise: Promise<void> | null = null;

/**
 * Ensures only the singleton school configuration and Admin user record exist.
 * Never inserts demo, sample, or default operational fleet/student/GPS records.
 */
export async function clearOperationalData(): Promise<void> {
  await ensureDbReady();
  await db.delete(notifications);
  await db.delete(tripStopAlerts);
  await db.delete(trips);
  await db.delete(students);
  await db.delete(parents);
  await db.delete(busStops);
  await db.delete(routes);
  await db.delete(gpsLocationHistory);
  await db.delete(gpsDevices);
  await db.delete(buses);
  await db.delete(drivers);
}

export async function seedSingleSchoolDatabase(forceClearOperational = false): Promise<void> {
  await ensureDbReady();

  if (forceClearOperational) {
    await clearOperationalData();
  }

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@school.edu').trim().toLowerCase();
  const [{ value: existingSchoolCount }] = await db
    .select({ value: count() })
    .from(schoolConfig);

  if (existingSchoolCount === 0) {
    await db
      .insert(schoolConfig)
      .values({
        singletonKey: 'primary',
        code: 'SCH-001',
        name: 'My School',
        address: 'Configure school address in School Settings',
        phone: '',
        email: adminEmail,
        lat: 12.9716,
        lng: 77.5946,
        alertRadiusMeters: 500,
        stopGeofenceRadiusMeters: 50,
        pollingIntervalSec: 10,
        osrmUrl: 'https://router.project-osrm.org',
        livePollingEnabled: true,
        callsEnabled: false,
        authorizedCallNumbers: '',
      })
      .onConflictDoNothing();
  }

  await db
    .insert(users)
    .values({
      uid: 'admin-primary',
      email: adminEmail,
      name: 'School Administrator',
      role: 'admin',
    })
    .onConflictDoNothing();
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = (async () => {
      await ensureDbReady();
      await seedSingleSchoolDatabase(false);
    })().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}
