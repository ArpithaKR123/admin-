import { desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  buses,
  busStops,
  drivers,
  gpsDevices,
  gpsLocationHistory,
  routes,
  students,
  trips,
} from '../db/schema.ts';
import {
  invalidateCombinedRouteCache,
  isValidCoordinate,
  parsePersistedVrpOrder,
  parseTripProgressNotes,
  sanitizeOsrmBaseUrl,
  serializeTripProgressNotes,
  stopStateMapKey,
  type PersistedVrpOrder,
} from './combinedRoute.ts';
import { haversineMeters } from './geofence.ts';
import { formatSchoolTime, resolveSchoolTimeZone } from './time.ts';
import type {
  ExcludedPickupStudent,
  GpsConnectionStatus,
  StopGeofenceStatus,
  TripStatus,
  VrpBusPlan,
  VrpOptimizationResult,
  VrpRouteMetrics,
  VrpStopNode,
} from '../types/fleet.ts';

interface SchoolRef {
  name: string;
  address: string;
  lat: number;
  lng: number;
  osrmUrl: string;
}

interface StopCluster {
  stopKey: string;
  label: string;
  lat: number;
  lng: number;
  stopId: number | null;
  stopOrderHint: number;
  minStudentId: number;
  students: Array<{
    id: number;
    name: string;
    pickupAddress: string;
    currentBusId: number | null;
    stopId: number | null;
  }>;
  demand: number;
  lockedToBusId: number | null;
}

interface BusRuntimeInfo {
  bus: typeof buses.$inferSelect;
  driverName: string | null;
  liveBusLocation: {
    lat: number;
    lng: number;
    source: 'live_gps' | 'trip_start' | 'history';
    lastUpdate: string;
  } | null;
  gpsStatus: GpsConnectionStatus;
  activeOrLatestTrip: typeof trips.$inferSelect | null;
  tripProgress: ReturnType<typeof parseTripProgressNotes>;
  pickedUpSet: Set<string>;
  persistedVrp: PersistedVrpOrder | null;
  routeRowId: number | null;
}

interface RoadMatrix {
  source: 'osrm_table' | 'osrm_fallback_haversine';
  durations: number[][]; // seconds
  distances: number[][]; // meters
}

interface OsrmTableResponse {
  code?: string;
  durations?: Array<Array<number | null>>;
  distances?: Array<Array<number | null>>;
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

function estimateFallbackRoadSeconds(lat1: number, lng1: number, lat2: number, lng2: number): {
  meters: number;
  seconds: number;
} {
  const straight = haversineMeters(lat1, lng1, lat2, lng2);
  const roadMeters = Math.round(straight * 1.32);
  const seconds = Math.round(roadMeters / 8.33); // ~30 km/h urban bus speed
  return { meters: roadMeters, seconds };
}

async function fetchOsrmRoadMatrix(
  coords: Array<{ lat: number; lng: number }>,
  osrmBase: string
): Promise<RoadMatrix> {
  const n = coords.length;
  const fallbackDurations = Array.from({ length: n }, () => Array(n).fill(0));
  const fallbackDistances = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const est = estimateFallbackRoadSeconds(
        coords[i].lat,
        coords[i].lng,
        coords[j].lat,
        coords[j].lng
      );
      fallbackDurations[i][j] = est.seconds;
      fallbackDistances[i][j] = est.meters;
    }
  }

  if (n < 2 || n > 95) {
    return {
      source: 'osrm_fallback_haversine',
      durations: fallbackDurations,
      distances: fallbackDistances,
    };
  }

  try {
    const coordStr = coords.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const url = `${osrmBase}/table/v1/driving/${coordStr}?annotations=duration,distance`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      return {
        source: 'osrm_fallback_haversine',
        durations: fallbackDurations,
        distances: fallbackDistances,
      };
    }
    const data = (await res.json()) as OsrmTableResponse;
    if (
      data?.code !== 'Ok' ||
      !Array.isArray(data.durations) ||
      data.durations.length !== n ||
      !Array.isArray(data.distances) ||
      data.distances.length !== n
    ) {
      return {
        source: 'osrm_fallback_haversine',
        durations: fallbackDurations,
        distances: fallbackDistances,
      };
    }

    const durations = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (__, j) => {
        const val = data.durations?.[i]?.[j];
        return typeof val === 'number' && Number.isFinite(val) ? val : fallbackDurations[i][j];
      })
    );
    const distances = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (__, j) => {
        const val = data.distances?.[i]?.[j];
        return typeof val === 'number' && Number.isFinite(val) ? val : fallbackDistances[i][j];
      })
    );

    return { source: 'osrm_table', durations, distances };
  } catch {
    return {
      source: 'osrm_fallback_haversine',
      durations: fallbackDurations,
      distances: fallbackDistances,
    };
  }
}

async function fetchOsrmDetailedRoute(
  waypoints: Array<{ lat: number; lng: number }>,
  osrmBase: string
): Promise<{
  geometryStatus: 'ok' | 'unavailable';
  coordinates: Array<[number, number]>;
  totalDistanceMeters: number | null;
  totalDurationSec: number | null;
  legs: Array<{ distance: number; duration: number }>;
}> {
  if (waypoints.length < 2) {
    return {
      geometryStatus: 'unavailable',
      coordinates: [],
      totalDistanceMeters: null,
      totalDurationSec: null,
      legs: [],
    };
  }

  const coordStr = waypoints.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const url = `${osrmBase}/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      return {
        geometryStatus: 'unavailable',
        coordinates: [],
        totalDistanceMeters: null,
        totalDurationSec: null,
        legs: [],
      };
    }
    const data = (await res.json()) as OsrmRouteResponse;
    const route0 = data?.routes?.[0];
    const coords = route0?.geometry?.coordinates;
    if (data?.code !== 'Ok' || !Array.isArray(coords) || coords.length < 2) {
      return {
        geometryStatus: 'unavailable',
        coordinates: [],
        totalDistanceMeters: null,
        totalDurationSec: null,
        legs: [],
      };
    }
    return {
      geometryStatus: 'ok',
      coordinates: coords.map(([lng, lat]) => [lat, lng]),
      totalDistanceMeters:
        typeof route0?.distance === 'number' ? Math.round(route0.distance) : null,
      totalDurationSec:
        typeof route0?.duration === 'number' ? Math.round(route0.duration) : null,
      legs: Array.isArray(route0?.legs)
        ? route0.legs.map((l) => ({
            distance: typeof l.distance === 'number' ? Math.round(l.distance) : 0,
            duration: typeof l.duration === 'number' ? Math.round(l.duration) : 0,
          }))
        : [],
    };
  } catch {
    return {
      geometryStatus: 'unavailable',
      coordinates: [],
      totalDistanceMeters: null,
      totalDurationSec: null,
      legs: [],
    };
  }
}

function routeDurationCost(
  originIdx: number,
  stopIndices: number[],
  schoolIdx: number,
  durations: number[][]
): number {
  if (stopIndices.length === 0) return durations[originIdx][schoolIdx];
  let cost = durations[originIdx][stopIndices[0]];
  for (let i = 0; i < stopIndices.length - 1; i++) {
    cost += durations[stopIndices[i]][stopIndices[i + 1]];
  }
  cost += durations[stopIndices[stopIndices.length - 1]][schoolIdx];
  return cost;
}

/**
 * Open-ended TSP / Single-Vehicle VRP:
 * Fixed origin = bus GPS, Fixed end = school, visits every stop once.
 * Uses Cheapest Insertion + Exhaustive 2-Opt local search over OSRM road durations.
 * Keeps `lockedPrefixCount` completed stops locked at the beginning.
 */
function optimizeSingleBusStopSequence(params: {
  originIdx: number;
  schoolIdx: number;
  stopNodeIndices: number[];
  lockedPrefixCount: number;
  durations: number[][];
}): number[] {
  const { originIdx, schoolIdx, stopNodeIndices, lockedPrefixCount, durations } = params;
  if (stopNodeIndices.length <= 1) return [...stopNodeIndices];

  const lockedPrefix = stopNodeIndices.slice(0, lockedPrefixCount);
  const freeStops = stopNodeIndices.slice(lockedPrefixCount);
  if (freeStops.length <= 1) return [...lockedPrefix, ...freeStops];

  // Anchor node right before the free stops
  const startAnchor =
    lockedPrefix.length > 0 ? lockedPrefix[lockedPrefix.length - 1] : originIdx;

  // 1. Cheapest Insertion seed
  const seq: number[] = [];
  const remaining = [...freeStops];

  // Pick initial stop with minimal total detour startAnchor -> s -> schoolIdx
  let bestFirstPos = 0;
  let bestFirstCost = Number.POSITIVE_INFINITY;
  for (let i = 0; i < remaining.length; i++) {
    const c = durations[startAnchor][remaining[i]] + durations[remaining[i]][schoolIdx];
    if (c < bestFirstCost) {
      bestFirstCost = c;
      bestFirstPos = i;
    }
  }
  seq.push(remaining.splice(bestFirstPos, 1)[0]);

  while (remaining.length > 0) {
    let bestStopPos = 0;
    let bestInsertPos = 0;
    let bestDelta = Number.POSITIVE_INFINITY;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      for (let pos = 0; pos <= seq.length; pos++) {
        const prev = pos === 0 ? startAnchor : seq[pos - 1];
        const next = pos === seq.length ? schoolIdx : seq[pos];
        const delta =
          durations[prev][candidate] + durations[candidate][next] - durations[prev][next];
        if (delta < bestDelta) {
          bestDelta = delta;
          bestStopPos = i;
          bestInsertPos = pos;
        }
      }
    }
    const [chosen] = remaining.splice(bestStopPos, 1);
    seq.splice(bestInsertPos, 0, chosen);
  }

  // 2. Exhaustive 2-Opt Local Improvement (open path startAnchor -> seq -> schoolIdx)
  let improved = true;
  let passes = 0;
  while (improved && passes < 40) {
    improved = false;
    passes++;
    for (let i = 0; i < seq.length - 1; i++) {
      const prevI = i === 0 ? startAnchor : seq[i - 1];
      for (let j = i + 1; j < seq.length; j++) {
        const nextJ = j === seq.length - 1 ? schoolIdx : seq[j + 1];
        const currentCost =
          durations[prevI][seq[i]] +
          sumPathCost(seq, i, j, durations) +
          durations[seq[j]][nextJ];
        const reversed = seq.slice(i, j + 1).reverse();
        const swappedCost =
          durations[prevI][reversed[0]] +
          sumPathCost(reversed, 0, reversed.length - 1, durations) +
          durations[reversed[reversed.length - 1]][nextJ];

        if (swappedCost + 0.05 < currentCost) {
          seq.splice(i, j - i + 1, ...reversed);
          improved = true;
        }
      }
    }
  }

  // 3. Or-Opt single-node relocation pass for additional polish
  let relocImproved = true;
  let relocPasses = 0;
  while (relocImproved && relocPasses < 20 && seq.length >= 3) {
    relocImproved = false;
    relocPasses++;
    for (let i = 0; i < seq.length; i++) {
      const node = seq[i];
      const prev = i === 0 ? startAnchor : seq[i - 1];
      const next = i === seq.length - 1 ? schoolIdx : seq[i + 1];
      const removeSaving =
        durations[prev][node] + durations[node][next] - durations[prev][next];

      const without = seq.filter((_, idx) => idx !== i);
      let bestInsert = i;
      let bestDelta = 0;

      for (let pos = 0; pos <= without.length; pos++) {
        const insPrev = pos === 0 ? startAnchor : without[pos - 1];
        const insNext = pos === without.length ? schoolIdx : without[pos];
        const insertCost =
          durations[insPrev][node] + durations[node][insNext] - durations[insPrev][insNext];
        const netDelta = insertCost - removeSaving;
        if (netDelta < bestDelta - 0.05) {
          bestDelta = netDelta;
          bestInsert = pos;
        }
      }

      if (bestDelta < -0.05) {
        without.splice(bestInsert, 0, node);
        seq.splice(0, seq.length, ...without);
        relocImproved = true;
        break;
      }
    }
  }

  return [...lockedPrefix, ...seq];
}

function sumPathCost(arr: number[], start: number, end: number, durations: number[][]): number {
  let s = 0;
  for (let k = start; k < end; k++) {
    s += durations[arr[k]][arr[k + 1]];
  }
  return s;
}

function buildRouteMetricsObject(params: {
  orderedClusters: StopCluster[];
  busOrigin: { lat: number; lng: number } | null;
  school: SchoolRef;
  detailedRoute: Awaited<ReturnType<typeof fetchOsrmDetailedRoute>>;
  stopStates: Record<string, { status: StopGeofenceStatus } | undefined>;
  tripMode: 'pickup';
  tz: string;
  nowMs: number;
}): VrpRouteMetrics {
  const { orderedClusters, busOrigin, school, detailedRoute, stopStates, tripMode, tz, nowMs } =
    params;

  let cumDist = 0;
  let cumDur = 0;
  const fallbackAnchorList = busOrigin
    ? [{ lat: busOrigin.lat, lng: busOrigin.lng }, ...orderedClusters, school]
    : [...orderedClusters, school];

  const stops: VrpStopNode[] = orderedClusters.map((cluster, idx) => {
    const leg = detailedRoute.legs[idx];
    let legDist: number | null = leg ? leg.distance : null;
    let legDur: number | null = leg ? leg.duration : null;

    if (legDist === null && busOrigin) {
      const prevPt = fallbackAnchorList[idx];
      const est = estimateFallbackRoadSeconds(prevPt.lat, prevPt.lng, cluster.lat, cluster.lng);
      legDist = est.meters;
      legDur = est.seconds;
    }

    if (legDist !== null) cumDist += legDist;
    if (legDur !== null) cumDur += legDur;

    const record = stopStates[stopStateMapKey(tripMode, cluster.stopKey)];
    const stopStatus: StopGeofenceStatus = record?.status ?? 'UPCOMING';

    return {
      order: idx + 1,
      stopKey: cluster.stopKey,
      label: cluster.label,
      lat: cluster.lat,
      lng: cluster.lng,
      stopId: cluster.stopId,
      studentCount: cluster.students.length,
      studentIds: cluster.students.map((s) => s.id),
      studentNames: cluster.students.map((s) => s.name),
      legDistanceMeters: legDist,
      legDurationSec: legDur,
      cumulativeDistanceMeters: busOrigin ? cumDist : null,
      cumulativeDurationSec: busOrigin ? cumDur : null,
      estimatedArrivalTime:
        busOrigin && cumDur >= 0 ? formatSchoolTime(nowMs + cumDur * 1000, tz) : null,
      stopStatus,
    };
  });

  const allStudentIds = orderedClusters.flatMap((c) => c.students.map((s) => s.id));
  const totalDistanceMeters = detailedRoute.totalDistanceMeters;
  const totalDurationSec = detailedRoute.totalDurationSec;
  const estimatedArrivalTime =
    totalDurationSec !== null && Number.isFinite(totalDurationSec)
      ? formatSchoolTime(nowMs + totalDurationSec * 1000, tz)
      : null;

  return {
    stopOrderKeys: orderedClusters.map((c) => c.stopKey),
    stops,
    studentIds: allStudentIds,
    studentCount: allStudentIds.length,
    totalDistanceMeters,
    totalDurationSec,
    estimatedArrivalTime,
    geometryStatus: detailedRoute.geometryStatus,
    coordinates: detailedRoute.coordinates,
  };
}

export async function runSmartPickupVrpOptimization(params: {
  school: SchoolRef;
  scope: 'bus' | 'fleet';
  targetBusId?: number | null;
}): Promise<{ ok: boolean; error?: string; result?: VrpOptimizationResult }> {
  const { school, scope, targetBusId } = params;
  if (!isValidCoordinate(school.lat, school.lng)) {
    return { ok: false, error: 'Valid school coordinates are required before route optimization.' };
  }

  const osrmBase = sanitizeOsrmBaseUrl(school.osrmUrl);
  const tz = resolveSchoolTimeZone(school.lat, school.lng);
  const nowMs = Date.now();

  const [allBuses, allDrivers, allDevices, allRoutes, allStops, allStudents, allTrips] =
    await Promise.all([
      db.select().from(buses),
      db.select().from(drivers),
      db.select().from(gpsDevices),
      db.select().from(routes),
      db.select().from(busStops),
      db.select().from(students),
      db.select().from(trips).orderBy(desc(trips.id)),
    ]);

  if (allBuses.length === 0) {
    return { ok: false, error: 'No buses registered in the fleet yet.' };
  }

  const selectedBuses =
    scope === 'bus' && targetBusId
      ? allBuses.filter((b) => b.id === targetBusId)
      : allBuses;

  if (selectedBuses.length === 0) {
    return { ok: false, error: 'Target bus not found.' };
  }

  const driverById = new Map(allDrivers.map((d) => [d.id, d]));
  const stopById = new Map(allStops.map((s) => [s.id, s]));

  // Build runtime info per bus including genuine GPS coordinates (never fabricated)
  const busRuntimes = new Map<number, BusRuntimeInfo>();
  for (const bus of allBuses) {
    const dev =
      allDevices.find((d) => d.busId === bus.id) ||
      (bus.gpsDeviceId ? allDevices.find((d) => d.id === bus.gpsDeviceId) : undefined) ||
      null;
    const busTrips = allTrips.filter((t) => t.busId === bus.id);
    const activeOrLatestTrip = busTrips.find((t) => t.status === 'ACTIVE') || busTrips[0] || null;
    const tripProgress = parseTripProgressNotes(activeOrLatestTrip?.notes);
    const pickedUpSet = new Set(Object.keys(tripProgress.pickedUp || {}));

    let liveBusLocation: BusRuntimeInfo['liveBusLocation'] = null;
    if (
      dev &&
      typeof dev.lat === 'number' &&
      typeof dev.lng === 'number' &&
      isValidCoordinate(dev.lat, dev.lng)
    ) {
      liveBusLocation = {
        lat: dev.lat,
        lng: dev.lng,
        source: 'live_gps',
        lastUpdate: dev.lastUpdate,
      };
    } else if (
      activeOrLatestTrip?.status === 'ACTIVE' &&
      typeof tripProgress.startLat === 'number' &&
      typeof tripProgress.startLng === 'number' &&
      isValidCoordinate(tripProgress.startLat, tripProgress.startLng)
    ) {
      liveBusLocation = {
        lat: tripProgress.startLat,
        lng: tripProgress.startLng,
        source: 'trip_start',
        lastUpdate: activeOrLatestTrip.startedAt,
      };
    } else {
      const [latestHist] = await db
        .select()
        .from(gpsLocationHistory)
        .where(eq(gpsLocationHistory.busId, bus.id))
        .orderBy(desc(gpsLocationHistory.id))
        .limit(1);
      if (latestHist && isValidCoordinate(latestHist.lat, latestHist.lng)) {
        liveBusLocation = {
          lat: latestHist.lat,
          lng: latestHist.lng,
          source: 'history',
          lastUpdate: latestHist.recordedAt,
        };
      }
    }

    const driver = bus.driverId ? driverById.get(bus.driverId) : undefined;
    const routeRow = allRoutes.find((r) => r.busId === bus.id) || null;
    const persistedVrp = parsePersistedVrpOrder(routeRow?.optimizedOrderJson);

    busRuntimes.set(bus.id, {
      bus,
      driverName: driver?.name ?? null,
      liveBusLocation,
      gpsStatus: (dev?.status as GpsConnectionStatus) || 'OFFLINE',
      activeOrLatestTrip,
      tripProgress,
      pickedUpSet,
      persistedVrp,
      routeRowId: routeRow?.id ?? null,
    });
  }

  // Filter candidate students depending on scope
  const targetStudents =
    scope === 'bus' && targetBusId
      ? allStudents.filter((s) => s.busId === targetBusId)
      : allStudents;

  const excludedStudents: ExcludedPickupStudent[] = [];
  const clusters: StopCluster[] = [];

  for (const stu of targetStudents) {
    const linkedStop = stu.stopId ? stopById.get(stu.stopId) : undefined;
    const lat = isValidCoordinate(stu.pickupLat, stu.pickupLng)
      ? stu.pickupLat
      : linkedStop && isValidCoordinate(linkedStop.lat, linkedStop.lng)
      ? linkedStop.lat
      : null;
    const lng = isValidCoordinate(stu.pickupLat, stu.pickupLng)
      ? stu.pickupLng
      : linkedStop && isValidCoordinate(linkedStop.lat, linkedStop.lng)
      ? linkedStop.lng
      : null;

    if (lat === null || lng === null || !isValidCoordinate(lat, lng)) {
      excludedStudents.push({
        studentId: stu.id,
        name: stu.name,
        admissionNo: stu.admissionNo,
        reason: 'Missing valid pickup GPS coordinates.',
      });
      continue;
    }

    const label = linkedStop?.name || stu.pickupAddress || stu.homeAddress || 'Pickup Stop';
    const currentRuntime = stu.busId ? busRuntimes.get(stu.busId) : undefined;
    const isPickedUpAlready = Boolean(
      currentRuntime?.activeOrLatestTrip?.status === 'ACTIVE' &&
        currentRuntime.pickedUpSet.has(String(stu.id))
    );

    // Group stops within 15m (in fleet mode, only merge students if not locked to different buses)
    const existing = clusters.find(
      (c) =>
        haversineMeters(c.lat, c.lng, lat, lng) <= 15 &&
        (!isPickedUpAlready || !c.lockedToBusId || c.lockedToBusId === stu.busId)
    );

    if (existing) {
      existing.students.push({
        id: stu.id,
        name: stu.name,
        pickupAddress: label,
        currentBusId: stu.busId ?? null,
        stopId: stu.stopId ?? null,
      });
      existing.demand = existing.students.length;
      if (!existing.label.toLowerCase().includes(label.toLowerCase())) {
        existing.label = `${existing.label} / ${label}`;
      }
      if (!existing.stopId && stu.stopId) existing.stopId = stu.stopId;
      if (linkedStop?.stopOrder && linkedStop.stopOrder < existing.stopOrderHint) {
        existing.stopOrderHint = linkedStop.stopOrder;
      }
      if (stu.id < existing.minStudentId) existing.minStudentId = stu.id;
      if (isPickedUpAlready && stu.busId) {
        existing.lockedToBusId = stu.busId;
      }
    } else {
      clusters.push({
        stopKey: `${lat.toFixed(5)},${lng.toFixed(5)}`,
        label,
        lat,
        lng,
        stopId: stu.stopId ?? null,
        stopOrderHint: linkedStop?.stopOrder ?? 999,
        minStudentId: stu.id,
        students: [
          {
            id: stu.id,
            name: stu.name,
            pickupAddress: label,
            currentBusId: stu.busId ?? null,
            stopId: stu.stopId ?? null,
          },
        ],
        demand: 1,
        lockedToBusId: isPickedUpAlready && stu.busId ? stu.busId : null,
      });
    }
  }

  // Build unified OSRM matrix coordinates:
  // [0..busCount-1] = bus origins (only buses with valid GPS), then clusters, then schoolNode
  const gpsBusRuntimes = selectedBuses
    .map((b) => busRuntimes.get(b.id)!)
    .filter((rt) => rt.liveBusLocation !== null);

  const busOriginIdxMap = new Map<number, number>();
  const matrixCoords: Array<{ lat: number; lng: number }> = [];

  for (const rt of gpsBusRuntimes) {
    busOriginIdxMap.set(rt.bus.id, matrixCoords.length);
    matrixCoords.push({ lat: rt.liveBusLocation!.lat, lng: rt.liveBusLocation!.lng });
  }

  const clusterIdxOffset = matrixCoords.length;
  clusters.forEach((c) => matrixCoords.push({ lat: c.lat, lng: c.lng }));

  const schoolIdx = matrixCoords.length;
  matrixCoords.push({ lat: school.lat, lng: school.lng });

  const matrix = await fetchOsrmRoadMatrix(matrixCoords, osrmBase);

  // Determine ORIGINAL assignments per bus (sorted by current stopOrderHint -> minStudentId)
  const originalClustersByBus = new Map<number, StopCluster[]>();
  for (const b of selectedBuses) {
    originalClustersByBus.set(b.id, []);
  }
  for (const c of clusters) {
    // A cluster could contain students from >1 bus in fleet mode if siblings share coordinates
    const byBus = new Map<number, typeof c.students>();
    for (const st of c.students) {
      if (st.currentBusId && originalClustersByBus.has(st.currentBusId)) {
        const list = byBus.get(st.currentBusId) || [];
        list.push(st);
        byBus.set(st.currentBusId, list);
      }
    }
    for (const [bId, stuList] of byBus.entries()) {
      originalClustersByBus.get(bId)!.push({
        ...c,
        students: stuList,
        demand: stuList.length,
      });
    }
  }
  for (const list of originalClustersByBus.values()) {
    list.sort((a, b) => a.stopOrderHint - b.stopOrderHint || a.minStudentId - b.minStudentId);
  }

  // Determine OPTIMIZED Capacitated VRP Assignments + Sequences
  const optimizedClustersByBus = new Map<number, number[]>(); // busId -> cluster indices into `clusters`
  const overflowStudents: VrpOptimizationResult['overflowStudents'] = [];

  for (const b of selectedBuses) {
    optimizedClustersByBus.set(b.id, []);
  }

  const routableBuses = gpsBusRuntimes.filter((rt) => rt.bus.capacity > 0);
  const usedSeatsByBus = new Map<number, number>(routableBuses.map((rt) => [rt.bus.id, 0]));

  if (scope === 'bus' && targetBusId) {
    const rt = busRuntimes.get(targetBusId)!;
    const assignedIndices = clusters.map((_, idx) => idx);
    optimizedClustersByBus.set(targetBusId, assignedIndices);
    const totalDemand = clusters.reduce((s, c) => s + c.demand, 0);
    if (totalDemand > rt.bus.capacity) {
      let running = 0;
      for (const c of clusters) {
        if (running + c.demand > rt.bus.capacity) {
          for (const st of c.students) {
            overflowStudents.push({
              studentId: st.id,
              name: st.name,
              pickupAddress: st.pickupAddress,
              reason: `Exceeds ${rt.bus.reg} capacity (${rt.bus.capacity} seats).`,
            });
          }
        }
        running += c.demand;
      }
    }
  } else if (routableBuses.length > 0) {
    // Fleet-wide Capacitated VRP (Regret-2 Insertion + Inter-Bus Swap/Relocate + 2-Opt)
    const unassignedIndices: number[] = [];

    // Step 1: Assign locked stops first (students already boarded on an active trip)
    clusters.forEach((c, idx) => {
      if (c.lockedToBusId && usedSeatsByBus.has(c.lockedToBusId)) {
        optimizedClustersByBus.get(c.lockedToBusId)!.push(idx);
        usedSeatsByBus.set(
          c.lockedToBusId,
          (usedSeatsByBus.get(c.lockedToBusId) || 0) + c.demand
        );
      } else {
        unassignedIndices.push(idx);
      }
    });

    // Step 2: Regret-2 Capacitated Insertion across buses
    const pending = [...unassignedIndices];
    while (pending.length > 0) {
      let chosenPendingPos = -1;
      let chosenBusId: number | null = null;
      let chosenInsertPos = 0;
      let highestRegret = -1;
      let bestTieCost = Number.POSITIVE_INFINITY;

      for (let p = 0; p < pending.length; p++) {
        const cIdx = pending[p];
        const cluster = clusters[cIdx];
        const nodeIdx = clusterIdxOffset + cIdx;

        const busOptions: Array<{ busId: number; insertPos: number; deltaCost: number }> = [];
        for (const rt of routableBuses) {
          const bId = rt.bus.id;
          const used = usedSeatsByBus.get(bId) || 0;
          if (used + cluster.demand > rt.bus.capacity) continue;

          const currentSeq = optimizedClustersByBus.get(bId)!;
          const originIdx = busOriginIdxMap.get(bId)!;

          let minDelta = Number.POSITIVE_INFINITY;
          let minPos = 0;
          for (let pos = 0; pos <= currentSeq.length; pos++) {
            const prev = pos === 0 ? originIdx : clusterIdxOffset + currentSeq[pos - 1];
            const next =
              pos === currentSeq.length ? schoolIdx : clusterIdxOffset + currentSeq[pos];
            const delta =
              matrix.durations[prev][nodeIdx] +
              matrix.durations[nodeIdx][next] -
              matrix.durations[prev][next];
            if (delta < minDelta) {
              minDelta = delta;
              minPos = pos;
            }
          }
          busOptions.push({ busId: bId, insertPos: minPos, deltaCost: minDelta });
        }

        if (busOptions.length === 0) continue;
        busOptions.sort((a, b) => a.deltaCost - b.deltaCost);

        const regret =
          busOptions.length >= 2
            ? busOptions[1].deltaCost - busOptions[0].deltaCost
            : busOptions[0].deltaCost;

        if (
          regret > highestRegret + 0.01 ||
          (Math.abs(regret - highestRegret) <= 0.01 && busOptions[0].deltaCost < bestTieCost)
        ) {
          highestRegret = regret;
          bestTieCost = busOptions[0].deltaCost;
          chosenPendingPos = p;
          chosenBusId = busOptions[0].busId;
          chosenInsertPos = busOptions[0].insertPos;
        }
      }

      if (chosenPendingPos === -1 || chosenBusId === null) {
        // Remaining stops exceed total available bus capacity
        for (const cIdx of pending) {
          const cluster = clusters[cIdx];
          for (const st of cluster.students) {
            overflowStudents.push({
              studentId: st.id,
              name: st.name,
              pickupAddress: st.pickupAddress,
              reason: 'Exceeds total remaining capacity across GPS-enabled buses.',
            });
          }
        }
        break;
      }

      const [cIdx] = pending.splice(chosenPendingPos, 1);
      const seq = optimizedClustersByBus.get(chosenBusId)!;
      seq.splice(chosenInsertPos, 0, cIdx);
      usedSeatsByBus.set(
        chosenBusId,
        (usedSeatsByBus.get(chosenBusId) || 0) + clusters[cIdx].demand
      );
    }

    // Step 3: Inter-Bus Relocation Local Search (reduces crossing routes across fleet)
    if (routableBuses.length >= 2) {
      let improvedFleet = true;
      let iter = 0;
      while (improvedFleet && iter < 15) {
        improvedFleet = false;
        iter++;
        for (const rtA of routableBuses) {
          const seqA = optimizedClustersByBus.get(rtA.bus.id)!;
          const originA = busOriginIdxMap.get(rtA.bus.id)!;
          for (let posA = 0; posA < seqA.length; posA++) {
            const cIdx = seqA[posA];
            const cluster = clusters[cIdx];
            if (cluster.lockedToBusId) continue;

            const costABefore = routeDurationCost(
              originA,
              seqA.map((id) => clusterIdxOffset + id),
              schoolIdx,
              matrix.durations
            );
            const seqAWithout = seqA.filter((_, idx) => idx !== posA);
            const costAAfter = routeDurationCost(
              originA,
              seqAWithout.map((id) => clusterIdxOffset + id),
              schoolIdx,
              matrix.durations
            );
            const savingOnA = costABefore - costAAfter;

            for (const rtB of routableBuses) {
              if (rtB.bus.id === rtA.bus.id) continue;
              const usedB = usedSeatsByBus.get(rtB.bus.id) || 0;
              if (usedB + cluster.demand > rtB.bus.capacity) continue;

              const seqB = optimizedClustersByBus.get(rtB.bus.id)!;
              const originB = busOriginIdxMap.get(rtB.bus.id)!;
              const costBBefore = routeDurationCost(
                originB,
                seqB.map((id) => clusterIdxOffset + id),
                schoolIdx,
                matrix.durations
              );

              let bestPosB = -1;
              let bestAddCostB = Number.POSITIVE_INFINITY;
              for (let posB = 0; posB <= seqB.length; posB++) {
                const candSeq = [...seqB.slice(0, posB), cIdx, ...seqB.slice(posB)];
                const costBAfter = routeDurationCost(
                  originB,
                  candSeq.map((id) => clusterIdxOffset + id),
                  schoolIdx,
                  matrix.durations
                );
                const addCost = costBAfter - costBBefore;
                if (addCost < bestAddCostB) {
                  bestAddCostB = addCost;
                  bestPosB = posB;
                }
              }

              if (bestPosB !== -1 && bestAddCostB + 1 < savingOnA) {
                seqA.splice(posA, 1);
                seqB.splice(bestPosB, 0, cIdx);
                usedSeatsByBus.set(rtA.bus.id, (usedSeatsByBus.get(rtA.bus.id) || 0) - cluster.demand);
                usedSeatsByBus.set(rtB.bus.id, usedB + cluster.demand);
                improvedFleet = true;
                break;
              }
            }
            if (improvedFleet) break;
          }
          if (improvedFleet) break;
        }
      }
    }
  } else {
    // No routable buses have GPS
    for (const b of selectedBuses) {
      const orig = originalClustersByBus.get(b.id) || [];
      optimizedClustersByBus.set(
        b.id,
        orig
          .map((oc) => clusters.findIndex((c) => c.stopKey === oc.stopKey))
          .filter((idx) => idx >= 0)
      );
    }
  }

  // Per-bus Intra-Route 2-Opt Polish & Full OSRM Road Geometry Evaluation (Original vs Optimized)
  const busPlans: VrpBusPlan[] = [];
  for (const bus of selectedBuses) {
    const rt = busRuntimes.get(bus.id)!;
    const stopStates = rt.tripProgress.stopStates || {};
    const origClusters = originalClustersByBus.get(bus.id) || [];
    const optClusterIndices = optimizedClustersByBus.get(bus.id) || [];
    const warnings: string[] = [];

    if (!rt.liveBusLocation) {
      warnings.push(
        `No real GPS location recorded yet for ${bus.reg}. Connect or sync a REAL TRACKER GPS device to compute its road route.`
      );
    }

    let finalOptClusters: StopCluster[] = optClusterIndices.map((idx) => clusters[idx]);

    if (rt.liveBusLocation && finalOptClusters.length >= 2) {
      const originIdx = busOriginIdxMap.get(bus.id)!;
      // Keep any COMPLETED stops on an active trip locked at prefix
      const isActiveTrip = rt.activeOrLatestTrip?.status === 'ACTIVE';
      const completedFirst = isActiveTrip
        ? finalOptClusters.filter(
            (c) => stopStates[stopStateMapKey('pickup', c.stopKey)]?.status === 'COMPLETED'
          )
        : [];
      const remainingFree = finalOptClusters.filter((c) => !completedFirst.includes(c));
      const seeded = [...completedFirst, ...remainingFree];
      const seededNodeIndices = seeded.map(
        (c) => clusterIdxOffset + clusters.findIndex((allC) => allC.stopKey === c.stopKey)
      );
      const optimizedNodeIndices = optimizeSingleBusStopSequence({
        originIdx,
        schoolIdx,
        stopNodeIndices: seededNodeIndices,
        lockedPrefixCount: completedFirst.length,
        durations: matrix.durations,
      });
      finalOptClusters = optimizedNodeIndices.map((nodeIdx) => clusters[nodeIdx - clusterIdxOffset]);
    }

    const assignedStudentCount = finalOptClusters.reduce((s, c) => s + c.students.length, 0);
    if (assignedStudentCount > bus.capacity) {
      warnings.push(
        `Assigned ${assignedStudentCount} students exceeds ${bus.reg} capacity of ${bus.capacity} seats.`
      );
    }

    // Fetch genuine road geometries from OSRM for BOTH Original and Optimized routes
    const origWaypoints = rt.liveBusLocation
      ? [
          { lat: rt.liveBusLocation.lat, lng: rt.liveBusLocation.lng },
          ...origClusters.map((c) => ({ lat: c.lat, lng: c.lng })),
          { lat: school.lat, lng: school.lng },
        ]
      : [];

    const optWaypoints = rt.liveBusLocation
      ? [
          { lat: rt.liveBusLocation.lat, lng: rt.liveBusLocation.lng },
          ...finalOptClusters.map((c) => ({ lat: c.lat, lng: c.lng })),
          { lat: school.lat, lng: school.lng },
        ]
      : [];

    const sameStopSequence =
      origClusters.length === finalOptClusters.length &&
      origClusters.every(
        (c, idx) =>
          c.stopKey === finalOptClusters[idx]?.stopKey &&
          c.students.length === finalOptClusters[idx]?.students.length
      );

    const originalDetailed = await fetchOsrmDetailedRoute(origWaypoints, osrmBase);
    const optimizedDetailed = sameStopSequence
      ? originalDetailed
      : await fetchOsrmDetailedRoute(optWaypoints, osrmBase);

    const originalRoute = buildRouteMetricsObject({
      orderedClusters: origClusters,
      busOrigin: rt.liveBusLocation,
      school,
      detailedRoute: originalDetailed,
      stopStates,
      tripMode: 'pickup',
      tz,
      nowMs,
    });

    const optimizedRoute = buildRouteMetricsObject({
      orderedClusters: finalOptClusters,
      busOrigin: rt.liveBusLocation,
      school,
      detailedRoute: optimizedDetailed,
      stopStates,
      tripMode: 'pickup',
      tz,
      nowMs,
    });

    const distanceSavedMeters =
      originalRoute.totalDistanceMeters !== null && optimizedRoute.totalDistanceMeters !== null
        ? originalRoute.totalDistanceMeters - optimizedRoute.totalDistanceMeters
        : null;
    const timeSavedSec =
      originalRoute.totalDurationSec !== null && optimizedRoute.totalDurationSec !== null
        ? originalRoute.totalDurationSec - optimizedRoute.totalDurationSec
        : null;
    const distanceReductionPct =
      distanceSavedMeters !== null &&
      originalRoute.totalDistanceMeters &&
      originalRoute.totalDistanceMeters > 0
        ? Math.round((distanceSavedMeters / originalRoute.totalDistanceMeters) * 1000) / 10
        : null;

    const origStuIds = new Set(originalRoute.studentIds);
    const optStuIds = new Set(optimizedRoute.studentIds);
    const reassignedInCount = optimizedRoute.studentIds.filter((id) => !origStuIds.has(id)).length;
    const reassignedOutCount = originalRoute.studentIds.filter((id) => !optStuIds.has(id)).length;

    const completedStopsCount = optimizedRoute.stops.filter(
      (s) => s.stopStatus === 'COMPLETED'
    ).length;
    const totalStopsCount = optimizedRoute.stops.length;
    const pickedUpCount = optimizedRoute.studentIds.filter((id) =>
      rt.pickedUpSet.has(String(id))
    ).length;

    const completionStatus =
      rt.activeOrLatestTrip?.status === 'COMPLETED'
        ? 'Trip Completed'
        : rt.activeOrLatestTrip?.status === 'ACTIVE'
        ? totalStopsCount > 0
          ? `${completedStopsCount}/${totalStopsCount} Stops · ${pickedUpCount}/${assignedStudentCount} Boarded`
          : 'En Route to School'
        : rt.activeOrLatestTrip?.status === 'SCHEDULED'
        ? 'Scheduled — Ready to Dispatch'
        : 'Ready (No Active Trip)';

    const alreadyApplied = Boolean(
      rt.persistedVrp &&
        rt.persistedVrp.mode === 'pickup' &&
        rt.persistedVrp.stopOrderKeys.length === optimizedRoute.stopOrderKeys.length &&
        rt.persistedVrp.stopOrderKeys.every((k, i) => k === optimizedRoute.stopOrderKeys[i]) &&
        reassignedInCount === 0 &&
        reassignedOutCount === 0
    );

    busPlans.push({
      busId: bus.id,
      busReg: bus.reg,
      busName: bus.name,
      driverName: rt.driverName,
      capacity: bus.capacity,
      assignedStudentCount,
      capacityUtilizationPct:
        bus.capacity > 0 ? Math.min(999, Math.round((assignedStudentCount / bus.capacity) * 100)) : 0,
      hasGps: rt.liveBusLocation !== null,
      gpsStatus: rt.gpsStatus,
      liveBusLocation: rt.liveBusLocation,
      tripId: rt.activeOrLatestTrip?.id ?? null,
      tripCode: rt.activeOrLatestTrip?.tripCode ?? null,
      tripStatus: (rt.activeOrLatestTrip?.status as TripStatus) ?? null,
      completionStatus,
      completedStopsCount,
      totalStopsCount,
      pickedUpCount,
      originalRoute,
      optimizedRoute,
      distanceSavedMeters,
      timeSavedSec,
      distanceReductionPct,
      reassignedInCount,
      reassignedOutCount,
      alreadyApplied,
      warnings,
    });
  }

  const originalTotalDistanceMeters = busPlans.reduce(
    (sum, p) => sum + (p.originalRoute.totalDistanceMeters ?? 0),
    0
  );
  const optimizedTotalDistanceMeters = busPlans.reduce(
    (sum, p) => sum + (p.optimizedRoute.totalDistanceMeters ?? 0),
    0
  );
  const originalTotalDurationSec = busPlans.reduce(
    (sum, p) => sum + (p.originalRoute.totalDurationSec ?? 0),
    0
  );
  const optimizedTotalDurationSec = busPlans.reduce(
    (sum, p) => sum + (p.optimizedRoute.totalDurationSec ?? 0),
    0
  );
  const distanceSavedMeters = originalTotalDistanceMeters - optimizedTotalDistanceMeters;
  const timeSavedSec = originalTotalDurationSec - optimizedTotalDurationSec;
  const distanceReductionPct =
    originalTotalDistanceMeters > 0
      ? Math.round((distanceSavedMeters / originalTotalDistanceMeters) * 1000) / 10
      : 0;

  return {
    ok: true,
    result: {
      scope,
      targetBusId: targetBusId ?? null,
      algorithm:
        scope === 'fleet'
          ? 'Capacitated Regret-2 VRP + Inter-Bus Relocation + 2-Opt (OSRM Road Matrix)'
          : 'Fixed-Destination TSP Cheapest Insertion + 2-Opt + Or-Opt (OSRM Road Matrix)',
      distanceMatrixSource: matrix.source,
      schoolDestination: {
        name: school.name,
        address: school.address,
        lat: school.lat,
        lng: school.lng,
      },
      generatedAt: new Date(nowMs).toISOString(),
      totalRegisteredStudents: targetStudents.length,
      routableStudentsCount: targetStudents.length - excludedStudents.length,
      excludedStudents,
      overflowStudents,
      summary: {
        busesAnalyzed: busPlans.length,
        busesWithGps: busPlans.filter((b) => b.hasGps).length,
        originalTotalDistanceMeters,
        optimizedTotalDistanceMeters,
        distanceSavedMeters,
        originalTotalDurationSec,
        optimizedTotalDurationSec,
        timeSavedSec,
        distanceReductionPct,
        totalAssignedStudents: busPlans.reduce((s, p) => s + p.assignedStudentCount, 0),
        totalFleetCapacity: busPlans.reduce((s, p) => s + p.capacity, 0),
      },
      busPlans,
    },
  };
}

export async function applySmartPickupVrpPlan(params: {
  plans: Array<{
    busId: number;
    stopOrderKeys: string[];
    studentIds: number[];
    baselineStopOrderKeys?: string[];
    originalDistanceMeters?: number | null;
    originalDurationSec?: number | null;
    optimizedDistanceMeters?: number | null;
    optimizedDurationSec?: number | null;
    originalCoordinates?: Array<[number, number]>;
  }>;
}): Promise<{
  ok: boolean;
  error?: string;
  appliedBusIds: number[];
  affectedParentIds: number[];
}> {
  const { plans } = params;
  if (!Array.isArray(plans) || plans.length === 0) {
    return { ok: false, error: 'No route optimization plan provided.', appliedBusIds: [], affectedParentIds: [] };
  }

  const allBusIds = plans.map((p) => p.busId);
  const existingBuses = await db.select().from(buses).where(inArray(buses.id, allBusIds));
  const busMap = new Map(existingBuses.map((b) => [b.id, b]));

  for (const plan of plans) {
    const bus = busMap.get(plan.busId);
    if (!bus) {
      return {
        ok: false,
        error: `Bus #${plan.busId} no longer exists.`,
        appliedBusIds: [],
        affectedParentIds: [],
      };
    }
    if (plan.studentIds.length > bus.capacity) {
      return {
        ok: false,
        error: `Cannot assign ${plan.studentIds.length} students to ${bus.reg} (capacity ${bus.capacity}).`,
        appliedBusIds: [],
        affectedParentIds: [],
      };
    }
  }

  const nowIso = new Date().toISOString();
  const appliedBusIds: number[] = [];
  const affectedParentIds = new Set<number>();

  for (const plan of plans) {
    const bus = busMap.get(plan.busId)!;
    appliedBusIds.push(bus.id);

    // Ensure a route record exists for this bus so optimizedOrderJson persists across sessions/restarts
    let [busRoute] = await db.select().from(routes).where(eq(routes.busId, bus.id)).limit(1);
    const persistedPayload: PersistedVrpOrder = {
      mode: 'pickup',
      stopOrderKeys: plan.stopOrderKeys,
      baselineStopOrderKeys: plan.baselineStopOrderKeys,
      originalDistanceMeters: plan.originalDistanceMeters ?? null,
      originalDurationSec: plan.originalDurationSec ?? null,
      optimizedDistanceMeters: plan.optimizedDistanceMeters ?? null,
      optimizedDurationSec: plan.optimizedDurationSec ?? null,
      originalCoordinates: plan.originalCoordinates,
      appliedAt: nowIso,
    };

    if (!busRoute) {
      const [createdRoute] = await db
        .insert(routes)
        .values({
          shortName: bus.reg,
          name: `${bus.reg} Smart Optimized Route`,
          busId: bus.id,
          optimizedOrderJson: JSON.stringify(persistedPayload),
        })
        .returning();
      busRoute = createdRoute;
      await db.update(buses).set({ routeId: busRoute.id }).where(eq(buses.id, bus.id));
    } else {
      await db
        .update(routes)
        .set({ optimizedOrderJson: JSON.stringify(persistedPayload) })
        .where(eq(routes.id, busRoute.id));
    }

    // Reassign students included in this bus plan (fleet rebalancing) & collect parent IDs
    if (plan.studentIds.length > 0) {
      const targetStudents = await db
        .select()
        .from(students)
        .where(inArray(students.id, plan.studentIds));
      for (const stu of targetStudents) {
        affectedParentIds.add(stu.parentId);
        if (stu.busId !== bus.id || stu.routeId !== busRoute.id) {
          await db
            .update(students)
            .set({ busId: bus.id, routeId: busRoute.id })
            .where(eq(students.id, stu.id));
        }
      }
    }

    // Also include parents of any students previously on this bus so their UI refreshes
    const prevBusStudents = await db
      .select({ parentId: students.parentId })
      .from(students)
      .where(eq(students.busId, bus.id));
    prevBusStudents.forEach((s) => affectedParentIds.add(s.parentId));

    // Update busStops stopOrder for stops on this route matching stopOrderKeys
    const routeStops = await db
      .select()
      .from(busStops)
      .where(eq(busStops.routeId, busRoute.id));
    const rankMap = new Map(plan.stopOrderKeys.map((k, idx) => [k, idx + 1]));
    for (const bs of routeStops) {
      const key = `${bs.lat.toFixed(5)},${bs.lng.toFixed(5)}`;
      const newOrder = rankMap.get(key);
      if (newOrder && newOrder !== bs.stopOrder) {
        await db.update(busStops).set({ stopOrder: newOrder }).where(eq(busStops.id, bs.id));
      }
    }

    // Sync active or scheduled trips on this bus
    const busTrips = await db
      .select()
      .from(trips)
      .where(eq(trips.busId, bus.id))
      .orderBy(desc(trips.id));
    for (const tr of busTrips) {
      if (tr.status === 'ACTIVE' || tr.status === 'SCHEDULED') {
        const progress = parseTripProgressNotes(tr.notes);
        progress.optimizedStopOrder = plan.stopOrderKeys;
        progress.optimizedAppliedAt = nowIso;
        await db
          .update(trips)
          .set({
            routeId: busRoute.id,
            notes: serializeTripProgressNotes(progress),
          })
          .where(eq(trips.id, tr.id));
      }
    }

    invalidateCombinedRouteCache(bus.id);
  }

  return {
    ok: true,
    appliedBusIds,
    affectedParentIds: Array.from(affectedParentIds),
  };
}
