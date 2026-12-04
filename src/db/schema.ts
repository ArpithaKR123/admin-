import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name'),
  role: text('role').notNull().default('parent'), // 'admin' | 'parent'
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const refreshTokens = pgTable('refresh_tokens', {
  id: serial('id').primaryKey(),
  jti: text('jti').notNull().unique(),
  tokenHash: text('token_hash').notNull(),
  userUid: text('user_uid').notNull(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  parentId: integer('parent_id'),
  expiresAt: timestamp('expires_at').notNull(),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const schoolConfig = pgTable('school_config', {
  id: serial('id').primaryKey(),
  singletonKey: text('singleton_key').notNull().unique().default('primary'),
  code: text('code').notNull().default('SCH-001'),
  name: text('name').notNull(),
  address: text('address').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull().default('transport@school.edu'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  alertRadiusMeters: integer('alert_radius_meters').notNull().default(500),
  stopGeofenceRadiusMeters: integer('stop_geofence_radius_meters').notNull().default(50),
  pollingIntervalSec: integer('polling_interval_sec').notNull().default(10),
  osrmUrl: text('osrm_url').notNull().default('https://router.project-osrm.org'),
  livePollingEnabled: boolean('live_polling_enabled').notNull().default(true),
  callsEnabled: boolean('calls_enabled').notNull().default(false),
  authorizedCallNumbers: text('authorized_call_numbers').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const drivers = pgTable('drivers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  licenceNo: text('licence_no').notNull(),
  expiryDate: text('expiry_date').notNull(),
  assignedBusId: integer('assigned_bus_id'),
  historyJson: text('history_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const buses = pgTable('buses', {
  id: serial('id').primaryKey(),
  reg: text('reg').notNull().unique(),
  name: text('name').notNull(),
  capacity: integer('capacity').notNull().default(36),
  driverId: integer('driver_id'),
  routeId: integer('route_id'),
  gpsDeviceId: integer('gps_device_id'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const gpsDevices = pgTable('gps_devices', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  androidId: text('android_id').notNull(),
  trackerLink: text('tracker_link').notNull(),
  pin: text('pin').notNull(),
  busId: integer('bus_id'),
  driverId: integer('driver_id'),
  status: text('status').notNull().default('OFFLINE'), // 'ONLINE' | 'OFFLINE' | 'GPS UNAVAILABLE'
  lastUpdate: text('last_update').notNull().default('Not synced yet'),
  lastGpsTimestamp: text('last_gps_timestamp'),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  battery: text('battery'),
  isCharging: boolean('is_charging'),
  accuracy: text('accuracy'),
  accuracyMeters: doublePrecision('accuracy_meters'),
  isRealTrackerLive: boolean('is_real_tracker_live').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const gpsLocationHistory = pgTable('gps_location_history', {
  id: serial('id').primaryKey(),
  gpsDeviceId: integer('gps_device_id').notNull(),
  busId: integer('bus_id'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  accuracyMeters: doublePrecision('accuracy_meters'),
  battery: text('battery'),
  recordedAt: text('recorded_at').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const routes = pgTable('routes', {
  id: serial('id').primaryKey(),
  shortName: text('short_name').notNull(),
  name: text('name').notNull(),
  busId: integer('bus_id'),
  optimizedOrderJson: text('optimized_order_json'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const busStops = pgTable('bus_stops', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  routeId: integer('route_id').notNull(),
  pickupTime: text('pickup_time').notNull(),
  dropOffTime: text('drop_off_time'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  stopOrder: integer('stop_order').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow(),
});

export const parents = pgTable('parents', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  uid: text('uid'),
  active: boolean('active').notNull().default(true),
  inAppAlertsEnabled: boolean('in_app_alerts_enabled').notNull().default(true),
  pushAlertsEnabled: boolean('push_alerts_enabled').notNull().default(true),
  callConsent: boolean('call_consent').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const students = pgTable('students', {
  id: serial('id').primaryKey(),
  admissionNo: text('admission_no').notNull(),
  name: text('name').notNull(),
  className: text('class_name').notNull(),
  homeAddress: text('home_address').notNull(),
  homeLat: doublePrecision('home_lat').notNull(),
  homeLng: doublePrecision('home_lng').notNull(),
  pickupAddress: text('pickup_address').notNull(),
  pickupLat: doublePrecision('pickup_lat').notNull(),
  pickupLng: doublePrecision('pickup_lng').notNull(),
  parentId: integer('parent_id').notNull(),
  busId: integer('bus_id'),
  routeId: integer('route_id'),
  stopId: integer('stop_id'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const trips = pgTable('trips', {
  id: serial('id').primaryKey(),
  tripCode: text('trip_code').notNull().unique(),
  shift: text('shift').notNull(), // 'Morning' | 'Afternoon'
  busId: integer('bus_id').notNull(),
  driverId: integer('driver_id'),
  routeId: integer('route_id'),
  status: text('status').notNull().default('SCHEDULED'), // 'ACTIVE' | 'SCHEDULED' | 'COMPLETED' | 'CANCELLED'
  startedAt: text('started_at').notNull(),
  endedAt: text('ended_at'),
  arrivalAlertSent: boolean('arrival_alert_sent').notNull().default(false),
  lastProximityStatus: text('last_proximity_status').notNull().default('FAR FROM SCHOOL'),
  lastDistanceMeters: integer('last_distance_meters'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const tripStopAlerts = pgTable(
  'trip_stop_alerts',
  {
    id: serial('id').primaryKey(),
    tripId: integer('trip_id').notNull(),
    busId: integer('bus_id').notNull(),
    studentId: integer('student_id').notNull(),
    parentId: integer('parent_id').notNull(),
    stopId: integer('stop_id'),
    pickupLat: doublePrecision('pickup_lat').notNull(),
    pickupLng: doublePrecision('pickup_lng').notNull(),
    alertRadiusMeters: integer('alert_radius_meters').notNull(),
    distanceMeters: doublePrecision('distance_meters').notNull(),
    etaMinutes: integer('eta_minutes'),
    triggeredAt: timestamp('triggered_at').defaultNow(),
  },
  (table) => [
    uniqueIndex('trip_student_alert_idx').on(table.tripId, table.studentId),
  ]
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  audience: text('audience').notNull().default('admin'), // 'admin' | 'parent'
  parentId: integer('parent_id'),
  studentId: integer('student_id'),
  tripId: integer('trip_id'),
  busId: integer('bus_id'),
  type: text('type').notNull(), // 'approaching' | 'gps_off' | 'licence' | 'trip' | 'stop'
  title: text('title').notNull(),
  message: text('message').notNull(),
  busReg: text('bus_reg'),
  busLocationText: text('bus_location_text'),
  distanceMeters: integer('distance_meters'),
  etaMinutes: integer('eta_minutes'),
  channelInApp: boolean('channel_in_app').notNull().default(true),
  channelPush: boolean('channel_push').notNull().default(false),
  channelCall: boolean('channel_call').notNull().default(false),
  callStatus: text('call_status'),
  timestamp: text('timestamp').notNull(),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});
