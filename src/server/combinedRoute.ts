import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  buses,
  busStops,
  gpsDevices,
  gpsLocationHistory,
  routes,
  students,
  trips,
} from '../db/schema.ts';
import type { SessionUser } from './auth.ts';
import { haversineMeters } from './geofence.ts';
import { formatSchoolTime, resolveSchoolTimeZone } from './time.ts';
import type {
  CombinedBusRouteData,
  CombinedPickupStop,
  CombinedPickupStudent,
  ExcludedPickupStudent,
  GpsConnectionStatus,
  StopGeofenceStatus,
  StopProgressRecord,
  TripStatus,
} from '../types/fleet.ts';

export interface PersistedVrpOrder {
  mode: 'pickup' | 'dropoff';
  stopOrderKeys: string[];
  baselineStopOrderKeys?: string[];
  originalDistanceMeters?: number | null;
  originalDurationSec?: number | null;
  optimizedDistanceMeters?: number | null;
  optimizedDurationSec?: number | null;
  originalCoordinates?: Array<[number, number]>;
  appliedAt: string;
}

export interface TripPickupProgress {
  text?: string;
  startLat?: number;
  startLng?: number;
  pickedUp?: Record<string, { pickedUpAt: string; confirmedBy?: string }>;
  droppedOff?: Record<string, { droppedOffAt: string; confirmedBy?: string }>;
  stopStates?: Record<string, StopProgressRecord>;
  destinationArrivedAt?: string | null;
  destinationArrivedAtIso?: string | null;
  optimizedStopOrder?: string[];
  optimizedAppliedAt?: string | null;
  lastEvaluatedGps?: {
    lat: number;
    lng: number;
    timestampIso?: string | null;
  };
}

function sanitizeStopProgressRecord(
  key: string,
  raw: unknown
): StopProgressRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const mode = r.mode === 'dropoff' ? 'dropoff' : 'pickup';
  const rawStatus = r.status;
  const status: StopGeofenceStatus =
    rawStatus === 'ARRIVED' ||
    rawStatus === 'COMPLETED' ||
    rawStatus === 'APPROACHING' ||
    rawStatus === 'UPCOMING'
      ? rawStatus
      : 'UPCOMING';
  const stopKey =
    typeof r.stopKey === 'string' && r.stopKey.trim()
      ? r.stopKey.trim()
      : key.replace(/^(pickup|dropoff):/, '');
  return {
    stopKey,
    mode,
    status,
    approachedAt: typeof r.approachedAt === 'string' ? r.approachedAt : null,
    arrivedAt: typeof r.arrivedAt === 'string' ? r.arrivedAt : null,
    arrivedAtIso: typeof r.arrivedAtIso === 'string' ? r.arrivedAtIso : null,
    arrivedLat:
      typeof r.arrivedLat === 'number' && Number.isFinite(r.arrivedLat)
        ? r.arrivedLat
        : null,
    arrivedLng:
      typeof r.arrivedLng === 'number' && Number.isFinite(r.arrivedLng)
        ? r.arrivedLng
        : null,
    completedAt: typeof r.completedAt === 'string' ? r.completedAt : null,
    completedAtIso: typeof r.completedAtIso === 'string' ? r.completedAtIso : null,
    completedLat:
      typeof r.completedLat === 'number' && Number.isFinite(r.completedLat)
        ? r.completedLat
        : null,
    completedLng:
      typeof r.completedLng === 'number' && Number.isFinite(r.completedLng)
        ? r.completedLng
        : null,
    lastDistanceMeters:
      typeof r.lastDistanceMeters === 'number' && Number.isFinite(r.lastDistanceMeters)
        ? r.lastDistanceMeters
        : null,
  };
}

export function parseTripProgressNotes(notes: string | null | undefined): TripPickupProgress {
  if (!notes || typeof notes !== 'string') return {};
  const trimmed = notes.trim();
  if (!trimmed.startsWith('{')) {
    return { text: trimmed };
  }
  try {
    const parsed = JSON.parse(trimmed) as TripPickupProgress;
    if (parsed && typeof parsed === 'object') {
      let stopStates: Record<string, StopProgressRecord> | undefined;
      if (parsed.stopStates && typeof parsed.stopStates === 'object') {
        stopStates = {};
        for (const [k, v] of Object.entries(parsed.stopStates)) {
          const clean = sanitizeStopProgressRecord(k, v);
          if (clean) {
            stopStates[k] = clean;
          }
        }
      }
      const lastGps =
        parsed.lastEvaluatedGps &&
        typeof parsed.lastEvaluatedGps === 'object' &&
        typeof parsed.lastEvaluatedGps.lat === 'number' &&
        typeof parsed.lastEvaluatedGps.lng === 'number' &&
        Number.isFinite(parsed.lastEvaluatedGps.lat) &&
        Number.isFinite(parsed.lastEvaluatedGps.lng)
          ? {
              lat: parsed.lastEvaluatedGps.lat,
              lng: parsed.lastEvaluatedGps.lng,
              timestampIso:
                typeof parsed.lastEvaluatedGps.timestampIso === 'string'
                  ? parsed.lastEvaluatedGps.timestampIso
                  : null,
            }
          : undefined;

      return {
        text: typeof parsed.text === 'string' ? parsed.text : undefined,
        startLat:
          typeof parsed.startLat === 'number' && Number.isFinite(parsed.startLat)
            ? parsed.startLat
            : undefined,
        startLng:
          typeof parsed.startLng === 'number' && Number.isFinite(parsed.startLng)
            ? parsed.startLng
            : undefined,
        pickedUp:
          parsed.pickedUp && typeof parsed.pickedUp === 'object' ? parsed.pickedUp : undefined,
        droppedOff:
          parsed.droppedOff && typeof parsed.droppedOff === 'object'
            ? parsed.droppedOff
            : undefined,
        stopStates,
        destinationArrivedAt:
          typeof parsed.destinationArrivedAt === 'string' ? parsed.destinationArrivedAt : null,
        destinationArrivedAtIso:
          typeof parsed.destinationArrivedAtIso === 'string'
            ? parsed.destinationArrivedAtIso
            : null,
        optimizedStopOrder: Array.isArray(parsed.optimizedStopOrder)
          ? parsed.optimizedStopOrder.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
          : undefined,
        optimizedAppliedAt:
          typeof parsed.optimizedAppliedAt === 'string' ? parsed.optimizedAppliedAt : null,
        lastEvaluatedGps: lastGps,
      };
    }
  } catch {
    return { text: trimmed };
  }
  return {};
}

export function serializeTripProgressNotes(progress: TripPickupProgress): string {
  return JSON.stringify(progress);
}

export function parsePersistedVrpOrder(raw: string | null | undefined): PersistedVrpOrder | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as PersistedVrpOrder;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.stopOrderKeys)) {
      return null;
    }
    return {
      mode: parsed.mode === 'dropoff' ? 'dropoff' : 'pickup',
      stopOrderKeys: parsed.stopOrderKeys.filter((k): k is string => typeof k === 'string' && k.length > 0),
      baselineStopOrderKeys: Array.isArray(parsed.baselineStopOrderKeys)
        ? parsed.baselineStopOrderKeys.filter((k): k is string => typeof k === 'string' && k.length > 0)
        : undefined,
      originalDistanceMeters:
        typeof parsed.originalDistanceMeters === 'number' ? parsed.originalDistanceMeters : null,
      originalDurationSec:
        typeof parsed.originalDurationSec === 'number' ? parsed.originalDurationSec : null,
      optimizedDistanceMeters:
        typeof parsed.optimizedDistanceMeters === 'number' ? parsed.optimizedDistanceMeters : null,
      optimizedDurationSec:
        typeof parsed.optimizedDurationSec === 'number' ? parsed.optimizedDurationSec : null,
      originalCoordinates: Array.isArray(parsed.originalCoordinates)
        ? parsed.originalCoordinates.filter(
            (pt): pt is [number, number] =>
              Array.isArray(pt) &&
              pt.length === 2 &&
              typeof pt[0] === 'number' &&
              typeof pt[1] === 'number'
          )
        : undefined,
      appliedAt: typeof parsed.appliedAt === 'string' ? parsed.appliedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function isValidCoordinate(lat: unknown, lng: unknown): lat is number {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  return true;
}

export function sanitizeOsrmBaseUrl(rawUrl: string | null | undefined): string {
  const fallback = 'https://router.project-osrm.org';
  if (!rawUrl || typeof rawUrl !== 'string') return fallback;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return fallback;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

export interface RawStopGroup {
  stopKey: string;
  label: string;
  lat: number;
  lng: number;
  stopId: number | null;
  stopOrderHint: number;
  pickupTime?: string | null;
  dropOffTime?: string | null;
  students: CombinedPickupStudent[];
}

interface OsrmTripResponse {
  code?: string;
  waypoints?: Array<{
    waypoint_index?: number;
    trips_index?: number;
    location?: [number, number];
  }>;
  trips?: Array<{
    distance?: number;
    duration?: number;
    legs?: Array<{ distance?: number; duration?: number }>;
    geometry?: { coordinates?: Array<[number, number]> };
  }>;
}

interface OsrmRouteResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    legs?: Array<{ distance?: number; duration?: number }>;
    geometry?: { coordinates?: Array<[number, number]> };
  }>;
}

const routeCache = new Map<string, { expiresAt: number; data: CombinedBusRouteData }>();

export function invalidateCombinedRouteCache(busId?: number) {
  if (!busId) {
    routeCache.clear();
    return;
  }
  const prefix = `${busId}|`;
  for (const key of routeCache.keys()) {
    if (key.startsWith(prefix)) routeCache.delete(key);
  }
}

export function stopStateMapKey(mode: 'pickup' | 'dropoff', stopKey: string): string {
  return `${mode}:${stopKey}`;
}

export async function collectBusGroupedStops(params: {
  busId: number;
  mode: 'pickup' | 'dropoff';
  tripProgress?: TripPickupProgress;
}): Promise<{
  assignedStudents: Array<typeof students.$inferSelect>;
  groups: RawStopGroup[];
  excludedStudents: ExcludedPickupStudent[];
}> {
  const { busId, mode, tripProgress } = params;
  const isDropOffMode = mode === 'dropoff';

  const assignedStudents = await db
    .select()
    .from(students)
    .where(eq(students.busId, busId));

  const allBusStops = await db.select().from(busStops);
  const stopMap = new Map(allBusStops.map((s) => [s.id, s]));

  const pickedUpMap = tripProgress?.pickedUp || {};
  const droppedOffMap = tripProgress?.droppedOff || {};

  const excludedStudents: ExcludedPickupStudent[] = [];
  const groups: RawStopGroup[] = [];

  for (const stu of assignedStudents) {
    const stop = stu.stopId ? stopMap.get(stu.stopId) : undefined;
    const pickupLat = isValidCoordinate(stu.pickupLat, stu.pickupLng)
      ? stu.pickupLat
      : stop?.lat;
    const pickupLng = isValidCoordinate(stu.pickupLat, stu.pickupLng)
      ? stu.pickupLng
      : stop?.lng;
    const dropOffLat = isValidCoordinate(stu.homeLat, stu.homeLng)
      ? stu.homeLat
      : pickupLat;
    const dropOffLng = isValidCoordinate(stu.homeLat, stu.homeLng)
      ? stu.homeLng
      : pickupLng;

    const targetLat = isDropOffMode ? dropOffLat : pickupLat;
    const targetLng = isDropOffMode ? dropOffLng : pickupLng;

    if (targetLat == null || targetLng == null || !isValidCoordinate(targetLat, targetLng)) {
      excludedStudents.push({
        studentId: stu.id,
        name: stu.name,
        admissionNo: stu.admissionNo,
        reason: isDropOffMode
          ? 'Missing or invalid drop-off coordinates (latitude/longitude).'
          : 'Missing or invalid pickup coordinates (latitude/longitude).',
      });
      continue;
    }

    const pickupRecord = pickedUpMap[String(stu.id)];
    const dropOffRecord = droppedOffMap[String(stu.id)];
    const pickupLabel = stop?.name || stu.pickupAddress || stu.homeAddress || 'Pickup Location';
    const dropOffLabel = stu.homeAddress || stop?.name || stu.pickupAddress || 'Drop-Off Location';
    const hasDropOffCoords =
      dropOffLat != null && dropOffLng != null && isValidCoordinate(dropOffLat, dropOffLng);
    const studentEntry: CombinedPickupStudent = {
      id: stu.id,
      name: stu.name,
      admissionNo: stu.admissionNo,
      className: stu.className,
      pickupAddress: pickupLabel,
      dropOffAddress: dropOffLabel,
      lat: targetLat,
      lng: targetLng,
      dropOffLat: hasDropOffCoords ? dropOffLat : targetLat,
      dropOffLng: hasDropOffCoords ? dropOffLng : targetLng,
      stopId: stu.stopId ?? null,
      pickedUp: Boolean(pickupRecord?.pickedUpAt),
      pickedUpAt: pickupRecord?.pickedUpAt ?? null,
      droppedOff: Boolean(dropOffRecord?.droppedOffAt),
      droppedOffAt: dropOffRecord?.droppedOffAt ?? null,
    };

    const stopDisplayLabel = isDropOffMode ? dropOffLabel : pickupLabel;
    const existingGroup = groups.find(
      (g) => haversineMeters(g.lat, g.lng, targetLat, targetLng) <= 15
    );
    if (existingGroup) {
      existingGroup.students.push(studentEntry);
      if (
        stopDisplayLabel &&
        !existingGroup.label.toLowerCase().includes(stopDisplayLabel.toLowerCase())
      ) {
        existingGroup.label = `${existingGroup.label} / ${stopDisplayLabel}`;
      }
      if (!existingGroup.stopId && studentEntry.stopId) {
        existingGroup.stopId = studentEntry.stopId;
      }
      if (stop?.stopOrder && stop.stopOrder < existingGroup.stopOrderHint) {
        existingGroup.stopOrderHint = stop.stopOrder;
      }
      if (!existingGroup.pickupTime && stop?.pickupTime) {
        existingGroup.pickupTime = stop.pickupTime;
      }
      if (!existingGroup.dropOffTime && stop?.dropOffTime) {
        existingGroup.dropOffTime = stop.dropOffTime;
      }
    } else {
      groups.push({
        stopKey: `${targetLat.toFixed(5)},${targetLng.toFixed(5)}`,
        label: stopDisplayLabel,
        lat: targetLat,
        lng: targetLng,
        stopId: studentEntry.stopId,
        stopOrderHint: stop?.stopOrder ?? 999,
        pickupTime: stop?.pickupTime ?? null,
        dropOffTime: stop?.dropOffTime ?? null,
        students: [studentEntry],
      });
    }
  }

  return { assignedStudents, groups, excludedStudents };
}

function nearestNeighborOrder(
  origin: { lat: number; lng: number },
  groups: RawStopGroup[]
): RawStopGroup[] {
  const remaining = [...groups];
  const ordered: RawStopGroup[] = [];
  let curLat = origin.lat;
  let curLng = origin.lng;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineMeters(curLat, curLng, remaining[i].lat, remaining[i].lng);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    ordered.push(picked);
    curLat = picked.lat;
    curLng = picked.lng;
  }
  return ordered;
}

function buildCombinedStops(params: {
  orderedGroups: RawStopGroup[];
  tripMode: 'pickup' | 'dropoff';
  stopStates?: Record<string, StopProgressRecord>;
  liveBusLocation: { lat: number; lng: number; status: GpsConnectionStatus } | null;
  stopRadiusMeters: number;
  legs?: Array<{ distance?: number; duration?: number }>;
}): CombinedPickupStop[] {
  const { orderedGroups, tripMode, stopStates, liveBusLocation, stopRadiusMeters, legs } = params;
  const approachRadius = Math.max(stopRadiusMeters * 7, 350);

  return orderedGroups.map((grp, idx) => {
    const pickedUpCount = grp.students.filter((s) => s.pickedUp).length;
    const droppedOffCount = grp.students.filter((s) => s.droppedOff).length;
    const leg = legs?.[idx];

    const record = stopStates?.[stopStateMapKey(tripMode, grp.stopKey)];
    const distanceFromBusMeters = liveBusLocation
      ? haversineMeters(liveBusLocation.lat, liveBusLocation.lng, grp.lat, grp.lng)
      : null;

    let stopStatus: StopGeofenceStatus = 'UPCOMING';
    if (record?.status === 'COMPLETED') {
      stopStatus = 'COMPLETED';
    } else if (record?.status === 'ARRIVED') {
      stopStatus = 'ARRIVED';
    } else if (record?.status === 'APPROACHING') {
      stopStatus = 'APPROACHING';
    } else if (
      liveBusLocation?.status === 'ONLINE' &&
      distanceFromBusMeters !== null &&
      distanceFromBusMeters <= approachRadius
    ) {
      stopStatus = 'APPROACHING';
    }

    return {
      order: idx + 1,
      stopKey: grp.stopKey,
      label: grp.label,
      lat: grp.lat,
      lng: grp.lng,
      stopId: grp.stopId,
      pickupTime: grp.pickupTime ?? null,
      dropOffTime: grp.dropOffTime ?? null,
      stopStatus,
      arrivedAt: record?.arrivedAt ?? null,
      arrivedLat: record?.arrivedLat ?? null,
      arrivedLng: record?.arrivedLng ?? null,
      completedAt: record?.completedAt ?? null,
      distanceFromBusMeters,
      allPickedUp: grp.students.length > 0 && pickedUpCount === grp.students.length,
      pickedUpCount,
      allDroppedOff: grp.students.length > 0 && droppedOffCount === grp.students.length,
      droppedOffCount,
      totalStudents: grp.students.length,
      distanceFromPrevMeters:
        leg && typeof leg.distance === 'number' ? Math.round(leg.distance) : null,
      durationFromPrevSec:
        leg && typeof leg.duration === 'number' ? Math.round(leg.duration) : null,
      students: grp.students,
    };
  });
}

function resolveActiveNextStop(orderedStops: CombinedPickupStop[]): CombinedPickupStop | null {
  return (
    orderedStops.find((s) => s.stopStatus === 'ARRIVED') ||
    orderedStops.find((s) => s.stopStatus === 'APPROACHING') ||
    orderedStops.find((s) => s.stopStatus !== 'COMPLETED') ||
    null
  );
}

function scopeCombinedRouteForUser(
  fullData: CombinedBusRouteData,
  user: SessionUser,
  ownStudentIds: Set<number>
): CombinedBusRouteData {
  if (user.role === 'admin') {
    return fullData;
  }

  const isDropOffMode = fullData.tripMode === 'dropoff';
  const scopedStops: CombinedPickupStop[] = fullData.orderedStops.map((st) => {
    const ownStudents = st.students.filter((stu) => ownStudentIds.has(stu.id));
    const hasOwnChild = ownStudents.length > 0;
    return {
      ...st,
      label: hasOwnChild
        ? st.label
        : isDropOffMode
        ? `Drop-Off Stop #${st.order}`
        : `Pickup Stop #${st.order}`,
      students: st.students.map((stu, idx) =>
        ownStudentIds.has(stu.id)
          ? { ...stu, isOwnChild: true }
          : {
              id: stu.id,
              name: `Student ${idx + 1}`,
              pickupAddress: `Pickup Stop #${st.order}`,
              dropOffAddress: `Drop-Off Stop #${st.order}`,
              lat: stu.lat,
              lng: stu.lng,
              dropOffLat: stu.dropOffLat,
              dropOffLng: stu.dropOffLng,
              stopId: stu.stopId,
              pickedUp: stu.pickedUp,
              pickedUpAt: stu.pickedUpAt,
              droppedOff: stu.droppedOff,
              droppedOffAt: stu.droppedOffAt,
              isOwnChild: false,
            }
      ),
    };
  });

  const scopedNext = resolveActiveNextStop(scopedStops);
  const scopedExcluded = fullData.excludedStudents.filter((ex) => ownStudentIds.has(ex.studentId));

  return {
    ...fullData,
    orderedStops: scopedStops,
    nextStop: scopedNext,
    nextDropOffStop: isDropOffMode ? scopedNext : fullData.nextDropOffStop,
    excludedStudents: scopedExcluded,
  };
}

export async function buildCombinedBusRoute(params: {
  busId: number;
  school: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    osrmUrl: string;
    stopGeofenceRadiusMeters?: number;
  };
  user: SessionUser;
  modeOverride?: 'pickup' | 'dropoff';
}): Promise<{ ok: boolean; statusCode?: number; error?: string; route?: CombinedBusRouteData }> {
  const { busId, school, user, modeOverride } = params;
  const stopRadiusMeters = Math.max(
    20,
    Math.min(1000, Math.round(school.stopGeofenceRadiusMeters || 50))
  );

  const [bus] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
  if (!bus) {
    return { ok: false, statusCode: 404, error: 'Bus not found.' };
  }

  const ownStudentIds = new Set<number>();
  if (user.role === 'parent') {
    if (!user.parentId) {
      return { ok: false, statusCode: 403, error: 'Parent account not linked.' };
    }
    const assigned = await db.select().from(students).where(eq(students.busId, busId));
    const ownOnBus = assigned.filter((s) => s.parentId === user.parentId);
    if (ownOnBus.length === 0) {
      return {
        ok: false,
        statusCode: 403,
        error: 'Access denied: none of your children are assigned to this bus.',
      };
    }
    ownOnBus.forEach((s) => ownStudentIds.add(s.id));
  }

  if (!isValidCoordinate(school.lat, school.lng)) {
    const assignedCount = (await db.select().from(students).where(eq(students.busId, busId)))
      .length;
    return {
      ok: true,
      route: {
        busId: bus.id,
        busReg: bus.reg,
        busName: bus.name,
        tripId: null,
        tripCode: null,
        tripStatus: null,
        tripMode: modeOverride || 'pickup',
        stopGeofenceRadiusMeters: stopRadiusMeters,
        busStartLocation: null,
        liveBusLocation: null,
        schoolDestination: {
          name: school.name,
          address: school.address,
          lat: school.lat,
          lng: school.lng,
        },
        orderedStops: [],
        nextStop: null,
        nextDropOffStop: null,
        allStopsCompleted: false,
        completedStopsCount: 0,
        destinationArrivedAt: null,
        allStudentsCollected: false,
        allStudentsDroppedOff: false,
        totalAssignedStudents: assignedCount,
        validAssignedStudents: 0,
        pickedUpStudentCount: 0,
        droppedOffStudentCount: 0,
        excludedStudents: [],
        optimizationStatus: 'invalid_school',
        optimizationMessage: 'School destination coordinates are missing or invalid.',
        geometryStatus: 'unavailable',
        coordinates: [],
        totalDistanceMeters: null,
        totalDurationSec: null,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  // Active or latest trip for this bus
  const busTrips = await db
    .select()
    .from(trips)
    .where(eq(trips.busId, busId))
    .orderBy(desc(trips.id));
  const activeTrip = busTrips.find((t) => t.status === 'ACTIVE') || busTrips[0] || null;
  const tripProgress = parseTripProgressNotes(activeTrip?.notes);
  const stopStates = tripProgress.stopStates || {};
  const tripMode: 'pickup' | 'dropoff' =
    modeOverride || (activeTrip?.shift === 'Afternoon' ? 'dropoff' : 'pickup');
  const isDropOffMode = tripMode === 'dropoff';

  // Bus GPS device & location history
  const deviceRows = await db
    .select()
    .from(gpsDevices)
    .where(eq(gpsDevices.busId, busId))
    .limit(1);
  let device = deviceRows[0] || null;
  if (!device && bus.gpsDeviceId) {
    const byId = await db
      .select()
      .from(gpsDevices)
      .where(eq(gpsDevices.id, bus.gpsDeviceId))
      .limit(1);
    device = byId[0] || null;
  }

  const liveBusLocation =
    device &&
    typeof device.lat === 'number' &&
    typeof device.lng === 'number' &&
    isValidCoordinate(device.lat, device.lng)
      ? {
          lat: device.lat,
          lng: device.lng,
          status: (device.status as GpsConnectionStatus) || 'OFFLINE',
          lastUpdate: device.lastUpdate,
        }
      : null;

  let busStartLocation: CombinedBusRouteData['busStartLocation'] = null;
  if (
    activeTrip &&
    activeTrip.status === 'ACTIVE' &&
    typeof tripProgress.startLat === 'number' &&
    typeof tripProgress.startLng === 'number' &&
    isValidCoordinate(tripProgress.startLat, tripProgress.startLng)
  ) {
    busStartLocation = {
      lat: tripProgress.startLat,
      lng: tripProgress.startLng,
      source: 'trip_start',
    };
  } else if (liveBusLocation) {
    busStartLocation = {
      lat: liveBusLocation.lat,
      lng: liveBusLocation.lng,
      source: 'live_gps',
    };
  } else {
    const [latestHist] = await db
      .select()
      .from(gpsLocationHistory)
      .where(eq(gpsLocationHistory.busId, busId))
      .orderBy(desc(gpsLocationHistory.id))
      .limit(1);
    if (
      latestHist &&
      typeof latestHist.lat === 'number' &&
      typeof latestHist.lng === 'number' &&
      isValidCoordinate(latestHist.lat, latestHist.lng)
    ) {
      busStartLocation = {
        lat: latestHist.lat,
        lng: latestHist.lng,
        source: 'history',
      };
    }
  }

  const { assignedStudents, groups, excludedStudents } = await collectBusGroupedStops({
    busId,
    mode: tripMode,
    tripProgress,
  });

  const validAssignedStudents = assignedStudents.length - excludedStudents.length;
  const pickedUpStudentCount = groups.reduce(
    (sum, g) => sum + g.students.filter((s) => s.pickedUp).length,
    0
  );
  const droppedOffStudentCount = groups.reduce(
    (sum, g) => sum + g.students.filter((s) => s.droppedOff).length,
    0
  );

  const osrmBase = sanitizeOsrmBaseUrl(school.osrmUrl);
  const schoolDestination = {
    name: school.name,
    address: school.address,
    lat: school.lat,
    lng: school.lng,
  };

  if (!busStartLocation) {
    const orderedSeedGroups = isDropOffMode
      ? nearestNeighborOrder({ lat: school.lat, lng: school.lng }, groups)
      : nearestNeighborOrder({ lat: school.lat, lng: school.lng }, groups).reverse();
    const fallbackStops = buildCombinedStops({
      orderedGroups: orderedSeedGroups,
      tripMode,
      stopStates,
      liveBusLocation: null,
      stopRadiusMeters,
    });
    const nextStop = resolveActiveNextStop(fallbackStops);
    const completedStopsCount = fallbackStops.filter((s) => s.stopStatus === 'COMPLETED').length;
    const allStopsCompleted =
      fallbackStops.length > 0 && completedStopsCount === fallbackStops.length;
    const fullResult: CombinedBusRouteData = {
      busId: bus.id,
      busReg: bus.reg,
      busName: bus.name,
      tripId: activeTrip?.id ?? null,
      tripCode: activeTrip?.tripCode ?? null,
      tripStatus: (activeTrip?.status as TripStatus) ?? null,
      tripMode,
      stopGeofenceRadiusMeters: stopRadiusMeters,
      busStartLocation: null,
      liveBusLocation: null,
      schoolDestination,
      orderedStops: fallbackStops,
      nextStop,
      nextDropOffStop: isDropOffMode ? nextStop : null,
      allStopsCompleted,
      completedStopsCount,
      destinationArrivedAt: tripProgress.destinationArrivedAt ?? null,
      allStudentsCollected:
        fallbackStops.length > 0 && fallbackStops.every((s) => s.allPickedUp),
      allStudentsDroppedOff:
        fallbackStops.length > 0 && fallbackStops.every((s) => s.allDroppedOff),
      totalAssignedStudents: assignedStudents.length,
      validAssignedStudents,
      pickedUpStudentCount,
      droppedOffStudentCount,
      excludedStudents,
      optimizationStatus: 'no_bus_gps',
      optimizationMessage:
        'Live bus GPS coordinates are not available yet. Verify and sync a REAL TRACKER GPS device to generate the combined road route.',
      geometryStatus: 'unavailable',
      coordinates: [],
      totalDistanceMeters: null,
      totalDurationSec: null,
      generatedAt: new Date().toISOString(),
    };
    return { ok: true, route: scopeCombinedRouteForUser(fullResult, user, ownStudentIds) };
  }

  const [busRouteRow] = await db
    .select()
    .from(routes)
    .where(eq(routes.busId, busId))
    .limit(1);
  const persistedVrp = parsePersistedVrpOrder(busRouteRow?.optimizedOrderJson);
  const appliedStopOrderKeys =
    persistedVrp && persistedVrp.mode === tripMode
      ? persistedVrp.stopOrderKeys
      : tripMode === 'pickup' && tripProgress.optimizedStopOrder?.length
      ? tripProgress.optimizedStopOrder
      : null;

  // Check short-lived cache keyed by bus + mode + radius + origin + stops + applied VRP + pickup/dropoff + stopStates + school
  const activeOrigin = liveBusLocation ?? busStartLocation;
  const cacheKey = [
    busId,
    tripMode,
    stopRadiusMeters,
    activeTrip?.id ?? 'no-trip',
    activeTrip?.status ?? 'none',
    `${busStartLocation.lat.toFixed(4)},${busStartLocation.lng.toFixed(4)}`,
    `${activeOrigin.lat.toFixed(4)},${activeOrigin.lng.toFixed(4)}`,
    liveBusLocation?.status ?? 'NONE',
    `${school.lat.toFixed(4)},${school.lng.toFixed(4)}`,
    appliedStopOrderKeys ? appliedStopOrderKeys.join(',') : 'auto',
    groups
      .map(
        (g) =>
          `${g.stopKey}:${stopStates[stopStateMapKey(tripMode, g.stopKey)]?.status ?? 'UPCOMING'}:${g.students
            .map((s) => `${s.id}=${s.pickedUp ? 1 : 0}:${s.droppedOff ? 1 : 0}`)
            .join(',')}`
      )
      .join(';'),
    osrmBase,
  ].join('|');

  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ok: true, route: scopeCombinedRouteForUser(cached.data, user, ownStudentIds) };
  }

  let orderedGroups: RawStopGroup[] = [...groups];
  let optimizationStatus: CombinedBusRouteData['optimizationStatus'] = 'direct_to_school';
  let optimizationMessage: string | null = null;
  let tripLegs: Array<{ distance?: number; duration?: number }> | undefined;
  let tripGeometryCoords: Array<[number, number]> | null = null;
  let tripDistanceMeters: number | null = null;
  let tripDurationSec: number | null = null;

  if (appliedStopOrderKeys && appliedStopOrderKeys.length > 0 && groups.length > 0) {
    const rankMap = new Map(appliedStopOrderKeys.map((k, idx) => [k, idx]));
    const matched = groups
      .filter((g) => rankMap.has(g.stopKey))
      .sort((a, b) => (rankMap.get(a.stopKey) ?? 0) - (rankMap.get(b.stopKey) ?? 0));
    const unmatched = groups.filter((g) => !rankMap.has(g.stopKey));
    const tailAnchor =
      matched.length > 0
        ? { lat: matched[matched.length - 1].lat, lng: matched[matched.length - 1].lng }
        : busStartLocation;
    orderedGroups =
      unmatched.length > 0
        ? [...matched, ...nearestNeighborOrder(tailAnchor, unmatched)]
        : matched;
    optimizationStatus = groups.length === 1 ? 'single_stop' : 'vrp_applied';
  } else if (groups.length === 1) {
    optimizationStatus = 'single_stop';
  } else if (groups.length >= 2) {
    const tripWaypoints = isDropOffMode
      ? [busStartLocation, ...groups.map((g) => ({ lat: g.lat, lng: g.lng }))]
      : [
          busStartLocation,
          ...groups.map((g) => ({ lat: g.lat, lng: g.lng })),
          schoolDestination,
        ];
    const coordStr = tripWaypoints
      .map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`)
      .join(';');
    const tripUrl = isDropOffMode
      ? `${osrmBase}/trip/v1/driving/${coordStr}?source=first&roundtrip=false&overview=full&geometries=geojson`
      : `${osrmBase}/trip/v1/driving/${coordStr}?source=first&destination=last&roundtrip=false&overview=full&geometries=geojson`;

    try {
      const res = await fetch(tripUrl, { signal: AbortSignal.timeout(9000) });
      if (res.ok) {
        const data = (await res.json()) as OsrmTripResponse;
        if (
          data?.code === 'Ok' &&
          Array.isArray(data.waypoints) &&
          data.waypoints.length === tripWaypoints.length &&
          Array.isArray(data.trips) &&
          data.trips[0]
        ) {
          const indexedStops = groups.map((g, idx) => ({
            group: g,
            wpOrder: data.waypoints![idx + 1]?.waypoint_index ?? idx + 1,
          }));
          indexedStops.sort((a, b) => a.wpOrder - b.wpOrder);
          orderedGroups = indexedStops.map((x) => x.group);
          optimizationStatus = 'osrm_trip';
          tripLegs = data.trips[0].legs;
          const coords = data.trips[0].geometry?.coordinates;
          if (Array.isArray(coords) && coords.length >= 2) {
            tripGeometryCoords = coords.map(([lng, lat]) => [lat, lng]);
            tripDistanceMeters =
              typeof data.trips[0].distance === 'number'
                ? Math.round(data.trips[0].distance)
                : null;
            tripDurationSec =
              typeof data.trips[0].duration === 'number'
                ? Math.round(data.trips[0].duration)
                : null;
          }
        } else {
          orderedGroups = nearestNeighborOrder(busStartLocation, groups);
          optimizationStatus = 'fallback_nearest_neighbor';
          optimizationMessage =
            'OSRM trip optimization was unavailable; using nearest-neighbor fallback stop order.';
        }
      } else {
        orderedGroups = nearestNeighborOrder(busStartLocation, groups);
        optimizationStatus = 'fallback_nearest_neighbor';
        optimizationMessage =
          'OSRM trip optimization service returned an error; using nearest-neighbor fallback stop order.';
      }
    } catch {
      orderedGroups = nearestNeighborOrder(busStartLocation, groups);
      optimizationStatus = 'fallback_nearest_neighbor';
      optimizationMessage =
        'OSRM trip optimization was unreachable; using nearest-neighbor fallback stop order.';
    }
  }

  const orderedStops = buildCombinedStops({
    orderedGroups,
    tripMode,
    stopStates,
    liveBusLocation,
    stopRadiusMeters,
    legs: tripLegs,
  });

  const nextStop = resolveActiveNextStop(orderedStops);
  const completedStopsCount = orderedStops.filter((s) => s.stopStatus === 'COMPLETED').length;
  const allStopsCompleted =
    orderedStops.length > 0 && completedStopsCount === orderedStops.length;
  const allStudentsCollected =
    orderedStops.length > 0 && orderedStops.every((s) => s.allPickedUp);
  const allStudentsDroppedOff =
    orderedStops.length > 0 && orderedStops.every((s) => s.allDroppedOff);

  // Compute the single continuous blue road route along uncompleted stops
  const remainingStops = orderedStops.filter((s) => s.stopStatus !== 'COMPLETED');
  const originMoved =
    haversineMeters(
      busStartLocation.lat,
      busStartLocation.lng,
      activeOrigin.lat,
      activeOrigin.lng
    ) >= 60;

  let coordinates: Array<[number, number]> = [];
  let geometryStatus: 'ok' | 'unavailable' = 'unavailable';
  let totalDistanceMeters: number | null = null;
  let totalDurationSec: number | null = null;

  if (
    tripGeometryCoords &&
    tripGeometryCoords.length >= 2 &&
    remainingStops.length === orderedStops.length &&
    !originMoved
  ) {
    coordinates = tripGeometryCoords;
    geometryStatus = 'ok';
    totalDistanceMeters = tripDistanceMeters;
    totalDurationSec = tripDurationSec;
  } else {
    const activeWaypoints = isDropOffMode
      ? remainingStops.length > 0
        ? [
            { lat: activeOrigin.lat, lng: activeOrigin.lng },
            ...remainingStops.map((s) => ({ lat: s.lat, lng: s.lng })),
          ]
        : [
            { lat: activeOrigin.lat, lng: activeOrigin.lng },
            { lat: schoolDestination.lat, lng: schoolDestination.lng },
          ]
      : [
          { lat: activeOrigin.lat, lng: activeOrigin.lng },
          ...remainingStops.map((s) => ({ lat: s.lat, lng: s.lng })),
          { lat: schoolDestination.lat, lng: schoolDestination.lng },
        ];
    const routeCoordStr = activeWaypoints
      .map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`)
      .join(';');
    const routeUrl = `${osrmBase}/route/v1/driving/${routeCoordStr}?overview=full&geometries=geojson`;

    try {
      const res = await fetch(routeUrl, { signal: AbortSignal.timeout(9000) });
      if (res.ok) {
        const data = (await res.json()) as OsrmRouteResponse;
        const route0 = data?.routes?.[0];
        const coords = route0?.geometry?.coordinates;
        if (data?.code === 'Ok' && Array.isArray(coords) && coords.length >= 2) {
          coordinates = coords.map(([lng, lat]) => [lat, lng]);
          geometryStatus = 'ok';
          totalDistanceMeters =
            typeof route0?.distance === 'number' ? Math.round(route0.distance) : null;
          totalDurationSec =
            typeof route0?.duration === 'number' ? Math.round(route0.duration) : null;

          if (Array.isArray(route0?.legs)) {
            remainingStops.forEach((st, idx) => {
              const leg = route0.legs?.[idx];
              if (leg) {
                st.distanceFromPrevMeters =
                  typeof leg.distance === 'number'
                    ? Math.round(leg.distance)
                    : st.distanceFromPrevMeters;
                st.durationFromPrevSec =
                  typeof leg.duration === 'number'
                    ? Math.round(leg.duration)
                    : st.durationFromPrevSec;
              }
            });
          }
        }
      }
    } catch {
      geometryStatus = 'unavailable';
      coordinates = [];
    }
  }

  if (optimizationStatus === 'direct_to_school' && orderedStops.length === 0) {
    optimizationMessage =
      assignedStudents.length === 0
        ? 'No students assigned to this bus yet; showing direct route from bus to school.'
        : isDropOffMode
        ? 'No assigned students have valid drop-off coordinates; showing direct route from bus to school.'
        : 'No assigned students have valid pickup coordinates; showing direct route from bus to school.';
  }

  const tz = resolveSchoolTimeZone(school.lat, school.lng);
  const estimatedArrivalTime =
    totalDurationSec !== null && Number.isFinite(totalDurationSec)
      ? formatSchoolTime(Date.now() + totalDurationSec * 1000, tz)
      : null;

  const vrpSummary =
    persistedVrp && persistedVrp.mode === tripMode
      ? {
          applied: true,
          appliedAt: persistedVrp.appliedAt,
          originalDistanceMeters: persistedVrp.originalDistanceMeters ?? null,
          originalDurationSec: persistedVrp.originalDurationSec ?? null,
          distanceSavedMeters:
            persistedVrp.originalDistanceMeters != null && totalDistanceMeters != null
              ? persistedVrp.originalDistanceMeters - totalDistanceMeters
              : persistedVrp.originalDistanceMeters != null &&
                persistedVrp.optimizedDistanceMeters != null
              ? persistedVrp.originalDistanceMeters - persistedVrp.optimizedDistanceMeters
              : null,
          timeSavedSec:
            persistedVrp.originalDurationSec != null && totalDurationSec != null
              ? persistedVrp.originalDurationSec - totalDurationSec
              : persistedVrp.originalDurationSec != null &&
                persistedVrp.optimizedDurationSec != null
              ? persistedVrp.originalDurationSec - persistedVrp.optimizedDurationSec
              : null,
          originalCoordinates:
            user.role === 'admin' ? persistedVrp.originalCoordinates : undefined,
        }
      : null;

  const fullResult: CombinedBusRouteData = {
    busId: bus.id,
    busReg: bus.reg,
    busName: bus.name,
    tripId: activeTrip?.id ?? null,
    tripCode: activeTrip?.tripCode ?? null,
    tripStatus: (activeTrip?.status as TripStatus) ?? null,
    tripMode,
    stopGeofenceRadiusMeters: stopRadiusMeters,
    busStartLocation,
    liveBusLocation,
    schoolDestination,
    orderedStops,
    nextStop,
    nextDropOffStop: isDropOffMode ? nextStop : null,
    allStopsCompleted,
    completedStopsCount,
    destinationArrivedAt: tripProgress.destinationArrivedAt ?? null,
    allStudentsCollected,
    allStudentsDroppedOff,
    totalAssignedStudents: assignedStudents.length,
    validAssignedStudents,
    pickedUpStudentCount,
    droppedOffStudentCount,
    excludedStudents,
    optimizationStatus,
    optimizationMessage,
    geometryStatus,
    coordinates,
    totalDistanceMeters,
    totalDurationSec,
    estimatedArrivalTime,
    vrpSummary,
    generatedAt: new Date().toISOString(),
  };

  routeCache.set(cacheKey, { expiresAt: Date.now() + 15_000, data: fullResult });

  return {
    ok: true,
    route: scopeCombinedRouteForUser(fullResult, user, ownStudentIds),
  };
}

// Keep unused imports clean if needed
void and;
