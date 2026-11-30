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
import type {
  CombinedBusRouteData,
  CombinedPickupStop,
  CombinedPickupStudent,
  ExcludedPickupStudent,
  GpsConnectionStatus,
  TripStatus,
} from '../types/fleet.ts';

export interface TripPickupProgress {
  text?: string;
  startLat?: number;
  startLng?: number;
  pickedUp?: Record<string, { pickedUpAt: string; confirmedBy?: string }>;
  droppedOff?: Record<string, { droppedOffAt: string; confirmedBy?: string }>;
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

export function isValidCoordinate(lat: unknown, lng: unknown): lat is number {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  return true;
}

function sanitizeOsrmBaseUrl(rawUrl: string | null | undefined): string {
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

interface RawStopGroup {
  stopKey: string;
  label: string;
  lat: number;
  lng: number;
  stopId: number | null;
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

function buildCombinedStops(
  orderedGroups: RawStopGroup[],
  legs?: Array<{ distance?: number; duration?: number }>
): CombinedPickupStop[] {
  return orderedGroups.map((grp, idx) => {
    const pickedUpCount = grp.students.filter((s) => s.pickedUp).length;
    const droppedOffCount = grp.students.filter((s) => s.droppedOff).length;
    const leg = legs?.[idx];
    return {
      order: idx + 1,
      stopKey: grp.stopKey,
      label: grp.label,
      lat: grp.lat,
      lng: grp.lng,
      stopId: grp.stopId,
      pickupTime: grp.pickupTime ?? null,
      dropOffTime: grp.dropOffTime ?? null,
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

  const scopedNextPickup = scopedStops.find((s) => !s.allPickedUp) || null;
  const scopedNextDropOff = scopedStops.find((s) => !s.allDroppedOff) || null;
  const scopedNext = isDropOffMode ? scopedNextDropOff : scopedNextPickup;
  const scopedExcluded = fullData.excludedStudents.filter((ex) => ownStudentIds.has(ex.studentId));

  return {
    ...fullData,
    orderedStops: scopedStops,
    nextStop: scopedNext,
    nextDropOffStop: scopedNextDropOff,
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
  };
  user: SessionUser;
  modeOverride?: 'pickup' | 'dropoff';
}): Promise<{ ok: boolean; statusCode?: number; error?: string; route?: CombinedBusRouteData }> {
  const { busId, school, user, modeOverride } = params;

  const [bus] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
  if (!bus) {
    return { ok: false, statusCode: 404, error: 'Bus not found.' };
  }

  const assignedStudents = await db
    .select()
    .from(students)
    .where(eq(students.busId, busId));

  const ownStudentIds = new Set<number>();
  if (user.role === 'parent') {
    if (!user.parentId) {
      return { ok: false, statusCode: 403, error: 'Parent account not linked.' };
    }
    const ownOnBus = assignedStudents.filter((s) => s.parentId === user.parentId);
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
        allStudentsCollected: false,
        allStudentsDroppedOff: false,
        totalAssignedStudents: assignedStudents.length,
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

  const allBusStops = await db.select().from(busStops);
  const stopMap = new Map(allBusStops.map((s) => [s.id, s]));

  // Active or latest trip for this bus
  const busTrips = await db
    .select()
    .from(trips)
    .where(eq(trips.busId, busId))
    .orderBy(desc(trips.id));
  const activeTrip = busTrips.find((t) => t.status === 'ACTIVE') || busTrips[0] || null;
  const tripProgress = parseTripProgressNotes(activeTrip?.notes);
  const pickedUpMap = tripProgress.pickedUp || {};
  const droppedOffMap = tripProgress.droppedOff || {};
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

  // Validate student pickup/drop-off coordinates & group stops within 15m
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
        pickupTime: stop?.pickupTime ?? null,
        dropOffTime: stop?.dropOffTime ?? null,
        students: [studentEntry],
      });
    }
  }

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
    const fallbackStops = buildCombinedStops(orderedSeedGroups);
    const nextPickupStop = fallbackStops.find((s) => !s.allPickedUp) || null;
    const nextDropOffStop = fallbackStops.find((s) => !s.allDroppedOff) || null;
    const nextStop = isDropOffMode ? nextDropOffStop : nextPickupStop;
    const fullResult: CombinedBusRouteData = {
      busId: bus.id,
      busReg: bus.reg,
      busName: bus.name,
      tripId: activeTrip?.id ?? null,
      tripCode: activeTrip?.tripCode ?? null,
      tripStatus: (activeTrip?.status as TripStatus) ?? null,
      tripMode,
      busStartLocation: null,
      liveBusLocation: null,
      schoolDestination,
      orderedStops: fallbackStops,
      nextStop,
      nextDropOffStop,
      allStudentsCollected: fallbackStops.length > 0 && !nextPickupStop,
      allStudentsDroppedOff: fallbackStops.length > 0 && !nextDropOffStop,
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

  // Check short-lived cache keyed by bus + mode + origin + stops + pickup/dropoff state + school
  const activeOrigin = liveBusLocation ?? busStartLocation;
  const cacheKey = [
    busId,
    tripMode,
    `${busStartLocation.lat.toFixed(4)},${busStartLocation.lng.toFixed(4)}`,
    `${activeOrigin.lat.toFixed(4)},${activeOrigin.lng.toFixed(4)}`,
    `${school.lat.toFixed(4)},${school.lng.toFixed(4)}`,
    groups
      .map(
        (g) =>
          `${g.stopKey}:${g.students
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

  if (groups.length === 1) {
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

  const orderedStops = buildCombinedStops(orderedGroups, tripLegs);
  const nextPickupStop = orderedStops.find((s) => !s.allPickedUp) || null;
  const nextDropOffStop = orderedStops.find((s) => !s.allDroppedOff) || null;
  const nextStop = isDropOffMode ? nextDropOffStop : nextPickupStop;
  const allStudentsCollected = orderedStops.length > 0 && !nextPickupStop;
  const allStudentsDroppedOff = orderedStops.length > 0 && !nextDropOffStop;

  // Compute the single continuous blue road route
  const remainingStops = orderedStops.filter((s) =>
    isDropOffMode ? !s.allDroppedOff : !s.allPickedUp
  );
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
                  typeof leg.distance === 'number' ? Math.round(leg.distance) : st.distanceFromPrevMeters;
                st.durationFromPrevSec =
                  typeof leg.duration === 'number' ? Math.round(leg.duration) : st.durationFromPrevSec;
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

  const fullResult: CombinedBusRouteData = {
    busId: bus.id,
    busReg: bus.reg,
    busName: bus.name,
    tripId: activeTrip?.id ?? null,
    tripCode: activeTrip?.tripCode ?? null,
    tripStatus: (activeTrip?.status as TripStatus) ?? null,
    tripMode,
    busStartLocation,
    liveBusLocation,
    schoolDestination,
    orderedStops,
    nextStop,
    nextDropOffStop,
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
    generatedAt: new Date().toISOString(),
  };

  routeCache.set(cacheKey, { expiresAt: Date.now() + 15_000, data: fullResult });

  return {
    ok: true,
    route: scopeCombinedRouteForUser(fullResult, user, ownStudentIds),
  };
}

// Keep unused routes import avoided warning clean if needed
void and;
void routes;
