import fs from 'node:fs';
import path from 'node:path';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import * as schema from './schema.ts';

type AppDatabase = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>;

declare global {
  var _postgresPool: Pool | undefined;
  var _pgliteClient: PGlite | undefined;
  var _activeDb: AppDatabase | undefined;
  var _dbInitPromise: Promise<void> | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const PGLITE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  role TEXT NOT NULL DEFAULT 'parent',
  password_hash TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id SERIAL PRIMARY KEY,
  jti TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  parent_id INTEGER,
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_config (
  id SERIAL PRIMARY KEY,
  singleton_key TEXT NOT NULL UNIQUE DEFAULT 'primary',
  code TEXT NOT NULL DEFAULT 'SCH-001',
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT 'transport@school.edu',
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  alert_radius_meters INTEGER NOT NULL DEFAULT 500,
  stop_geofence_radius_meters INTEGER NOT NULL DEFAULT 50,
  polling_interval_sec INTEGER NOT NULL DEFAULT 10,
  osrm_url TEXT NOT NULL DEFAULT 'https://router.project-osrm.org',
  live_polling_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  calls_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  authorized_call_numbers TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS drivers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  licence_no TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  assigned_bus_id INTEGER,
  history_json TEXT NOT NULL DEFAULT '[]',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buses (
  id SERIAL PRIMARY KEY,
  reg TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 36,
  driver_id INTEGER,
  route_id INTEGER,
  gps_device_id INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gps_devices (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  android_id TEXT NOT NULL,
  tracker_link TEXT NOT NULL,
  pin TEXT NOT NULL,
  bus_id INTEGER,
  driver_id INTEGER,
  status TEXT NOT NULL DEFAULT 'OFFLINE',
  last_update TEXT NOT NULL DEFAULT 'Not synced yet',
  last_gps_timestamp TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  battery TEXT,
  is_charging BOOLEAN,
  accuracy TEXT,
  accuracy_meters DOUBLE PRECISION,
  is_real_tracker_live BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gps_location_history (
  id SERIAL PRIMARY KEY,
  gps_device_id INTEGER NOT NULL,
  bus_id INTEGER,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy_meters DOUBLE PRECISION,
  battery TEXT,
  recorded_at TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS routes (
  id SERIAL PRIMARY KEY,
  short_name TEXT NOT NULL,
  name TEXT NOT NULL,
  bus_id INTEGER,
  optimized_order_json TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bus_stops (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  route_id INTEGER NOT NULL,
  pickup_time TEXT NOT NULL,
  drop_off_time TEXT,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  stop_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parents (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  uid TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  in_app_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  push_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  call_consent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS students (
  id SERIAL PRIMARY KEY,
  admission_no TEXT NOT NULL,
  name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  home_address TEXT NOT NULL,
  home_lat DOUBLE PRECISION NOT NULL,
  home_lng DOUBLE PRECISION NOT NULL,
  pickup_address TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  parent_id INTEGER NOT NULL,
  bus_id INTEGER,
  route_id INTEGER,
  stop_id INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trips (
  id SERIAL PRIMARY KEY,
  trip_code TEXT NOT NULL UNIQUE,
  shift TEXT NOT NULL,
  bus_id INTEGER NOT NULL,
  driver_id INTEGER,
  route_id INTEGER,
  status TEXT NOT NULL DEFAULT 'SCHEDULED',
  started_at TEXT NOT NULL,
  ended_at TEXT,
  arrival_alert_sent BOOLEAN NOT NULL DEFAULT FALSE,
  last_proximity_status TEXT NOT NULL DEFAULT 'FAR FROM SCHOOL',
  last_distance_meters INTEGER,
  notes TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trip_stop_alerts (
  id SERIAL PRIMARY KEY,
  trip_id INTEGER NOT NULL,
  bus_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  parent_id INTEGER NOT NULL,
  stop_id INTEGER,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  alert_radius_meters INTEGER NOT NULL,
  distance_meters DOUBLE PRECISION NOT NULL,
  eta_minutes INTEGER,
  triggered_at TIMESTAMP DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS trip_student_alert_idx ON trip_stop_alerts (trip_id, student_id);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  audience TEXT NOT NULL DEFAULT 'admin',
  parent_id INTEGER,
  student_id INTEGER,
  trip_id INTEGER,
  bus_id INTEGER,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  bus_reg TEXT,
  bus_location_text TEXT,
  distance_meters INTEGER,
  eta_minutes INTEGER,
  channel_in_app BOOLEAN NOT NULL DEFAULT TRUE,
  channel_push BOOLEAN NOT NULL DEFAULT FALSE,
  channel_call BOOLEAN NOT NULL DEFAULT FALSE,
  call_status TEXT,
  timestamp TEXT NOT NULL,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW()
);
`;

async function canReachCloudSql(): Promise<boolean> {
  const host = process.env.SQL_HOST;
  if (!host || !process.env.SQL_USER || !process.env.SQL_PASSWORD || !process.env.SQL_DB_NAME) {
    return false;
  }
  if (host.startsWith('/')) {
    const socketPath = path.join(host, '.s.PGSQL.5432');
    if (!fs.existsSync(socketPath)) return false;
  }
  try {
    const pool = createPool();
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

async function initDatabase(): Promise<void> {
  if (global._activeDb) return;

  if (await canReachCloudSql()) {
    const pool = createPool();
    await pool
      .query('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT')
      .catch(() => {});
    await pool
      .query(`CREATE TABLE IF NOT EXISTS refresh_tokens (
        id SERIAL PRIMARY KEY,
        jti TEXT NOT NULL UNIQUE,
        token_hash TEXT NOT NULL,
        user_uid TEXT NOT NULL,
        email TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        parent_id INTEGER,
        expires_at TIMESTAMP NOT NULL,
        revoked_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT NOW()
      )`)
      .catch(() => {});
    await pool
      .query('ALTER TABLE bus_stops ADD COLUMN IF NOT EXISTS drop_off_time TEXT')
      .catch(() => {});
    await pool
      .query('ALTER TABLE school_config ADD COLUMN IF NOT EXISTS stop_geofence_radius_meters INTEGER NOT NULL DEFAULT 50')
      .catch(() => {});
    await pool
      .query('ALTER TABLE routes ADD COLUMN IF NOT EXISTS optimized_order_json TEXT')
      .catch(() => {});
    global._activeDb = drizzle(pool, { schema });
    return;
  }

  // Local PostgreSQL engine when external Cloud SQL socket is unavailable; self-heals if directory is corrupted
  const dataDir = path.resolve(process.cwd(), '.nexvia-pgdata');
  let pglite = global._pgliteClient;
  if (!pglite) {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      pglite = new PGlite(dataDir);
      await pglite.waitReady;
    } catch (err) {
      console.warn('Resetting corrupted local PGlite cache directory:', err);
      try {
        fs.rmSync(dataDir, { recursive: true, force: true });
        fs.mkdirSync(dataDir, { recursive: true });
        pglite = new PGlite(dataDir);
        await pglite.waitReady;
      } catch (retryErr) {
        console.warn('Falling back to in-memory PGlite after filesystem init failure:', retryErr);
        pglite = new PGlite();
        await pglite.waitReady;
      }
    }
    global._pgliteClient = pglite;
  } else {
    await pglite.waitReady;
  }

  await pglite.exec(PGLITE_SCHEMA_SQL);
  await pglite
    .exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT')
    .catch(() => {});
  await pglite
    .exec('ALTER TABLE bus_stops ADD COLUMN IF NOT EXISTS drop_off_time TEXT')
    .catch(() => {});
  await pglite
    .exec('ALTER TABLE school_config ADD COLUMN IF NOT EXISTS stop_geofence_radius_meters INTEGER NOT NULL DEFAULT 50')
    .catch(() => {});
  await pglite
    .exec('ALTER TABLE routes ADD COLUMN IF NOT EXISTS optimized_order_json TEXT')
    .catch(() => {});
  global._activeDb = drizzlePglite(pglite, { schema });
}

export async function ensureDbReady(): Promise<void> {
  if (global._activeDb) return;
  if (!global._dbInitPromise) {
    global._dbInitPromise = initDatabase().catch((err) => {
      global._dbInitPromise = undefined;
      throw err;
    });
  }
  return global._dbInitPromise;
}

export async function closeDb(): Promise<void> {
  if (global._pgliteClient) {
    try {
      await global._pgliteClient.close();
    } catch {
      // Ignore close errors
    }
    global._pgliteClient = undefined;
  }
  if (global._postgresPool) {
    try {
      await global._postgresPool.end();
    } catch {
      // Ignore close errors
    }
    global._postgresPool = undefined;
  }
  global._activeDb = undefined;
  global._dbInitPromise = undefined;
}

const defaultPool = createPool();
const fallbackInitialDb: NodePgDatabase<typeof schema> = drizzle(defaultPool, { schema });

export const db: NodePgDatabase<typeof schema> = new Proxy(fallbackInitialDb, {
  get(_target, prop, receiver) {
    const active = (global._activeDb ?? fallbackInitialDb) as unknown as Record<PropertyKey, unknown>;
    const value = Reflect.get(active, prop, receiver);
    return typeof value === 'function' ? value.bind(active) : value;
  },
});
