import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Server as SocketIOServer } from 'socket.io';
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
} from '../db/schema.ts';
import type { SessionUser } from './auth.ts';
import {
  classifyProximity,
  estimateEtaMinutes,
  haversineMeters,
  isFreshGpsTimestamp,
  type ProximityStatus,
} from './geofence.ts';
import { resolveRealTracker } from './tracker.ts';
import { getCallServiceStatus, initiateVoiceCall } from './twilio.ts';
import {
  collectBusGroupedStops,
  invalidateCombinedRouteCache,
  isValidCoordinate,
  parseTripProgressNotes,
  serializeTripProgressNotes,
  stopStateMapKey,
} from './combinedRoute.ts';
import type { StopGeofenceStatus, StopProgressRecord } from '../types/fleet.ts';
import {
  formatSchoolDateTime,
  formatSchoolTime,
  resolveSchoolTimeZone,
} from './time.ts';

let ioInstance: SocketIOServer | null = null;
let pollingTimer: NodeJS.Timeout | null = null;
let pollingIntervalCurrentSec = 0;

const OFFLINE_ALERT_THRESHOLD_MS = Math.max(
  30 * 1000,
  Math.min(600 * 1000, (Number(process.env.GPS_OFFLINE_TIMEOUT_SEC) || 60) * 1000)
); // Default 1 minute for offline / disconnect detection
const REAL_GPS_FRESH_MS = Math.max(OFFLINE_ALERT_THRESHOLD_MS + 30 * 1000, 90 * 1000); // 90s freshness window for live fixes

interface DeviceOfflineState {
  offlineSinceMs: number | null;
  alertSent: boolean;
}

interface DeviceRemoteObservation {
  lastDatetime: string | null;
  lastLat: number | null;
  lastLng: number | null;
  lastBattery: string | null;
  lastAccuracy: string | null;
  lastChangedAtMs: number;
  wasUpstreamError: boolean;
  markedStaleOffline?: boolean;
}

const deviceOfflineTracker = new Map<number, DeviceOfflineState>();
const deviceRemoteObservations = new Map<number, DeviceRemoteObservation>();
const deviceOnlineNotified = new Set<number>();

export function markDeviceRemoteObserved(
  deviceId: number,
  obs: {
    datetime?: string | null;
    lat: number;
    lng: number;
    battery?: string | null;
    accuracy?: string | null;
  }
) {
  deviceRemoteObservations.set(deviceId, {
    lastDatetime: obs.datetime?.trim() || null,
    lastLat: obs.lat,
    lastLng: obs.lng,
    lastBattery: obs.battery ?? null,
    lastAccuracy: obs.accuracy ?? null,
    lastChangedAtMs: Date.now(),
    wasUpstreamError: false,
    markedStaleOffline: false,
  });
}

export function recordDeviceStatusChange(
  deviceId: number,
  status: string,
  _lastGpsTimestamp?: string | null
) {
  if (status === 'ONLINE') {
    deviceOfflineTracker.set(deviceId, { offlineSinceMs: null, alertSent: false });
    return;
  }
  deviceOnlineNotified.delete(deviceId);
  const existing = deviceOfflineTracker.get(deviceId);
  if (!existing || existing.offlineSinceMs === null) {
    deviceOfflineTracker.set(deviceId, { offlineSinceMs: Date.now(), alertSent: false });
  }
}

export function clearDeviceOfflineTracker(deviceId?: number) {
  if (typeof deviceId === 'number') {
    deviceOfflineTracker.delete(deviceId);
    deviceRemoteObservations.delete(deviceId);
    deviceOnlineNotified.delete(deviceId);
  } else {
    deviceOfflineTracker.clear();
    deviceRemoteObservations.clear();
    deviceOnlineNotified.clear();
  }
}

export function setSocketIO(io: SocketIOServer) {
  ioInstance = io;
}

export async function getSingletonSchool() {
  const rows = await db
    .select()
    .from(schoolConfig)
    .where(eq(schoolConfig.singletonKey, 'primary'))
    .limit(1);
  return rows[0] || null;
}

async function getSchoolTimeZone(): Promise<string> {
  const school = await getSingletonSchool();
  return resolveSchoolTimeZone(school?.lat, school?.lng);
}

async function nowTimeStr(dateInput: Date | string | number = new Date()): Promise<string> {
  const tz = await getSchoolTimeZone();
  return formatSchoolTime(dateInput, tz);
}

export interface ProximitySummary {
  busId: number;
  distanceMeters: number | null;
  proximityStatus: ProximityStatus;
  etaMinutes: number | null;
}

export async function evaluateBusGeofenceAndAlert(params: {
  busId: number;
  lat: number | null;
  lng: number | null;
  gpsStatus: string;
  lastGpsTimestamp: string | null;
  accuracyMeters?: number | null;
}): Promise<ProximitySummary> {
  const { busId, lat, lng, gpsStatus, lastGpsTimestamp, accuracyMeters } = params;
  const school = await getSingletonSchool();
  if (!school || lat === null || lng === null || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      busId,
      distanceMeters: null,
      proximityStatus: 'FAR FROM SCHOOL',
      etaMinutes: null,
    };
  }

  const distanceMeters = haversineMeters(lat, lng, school.lat, school.lng);
  const proximityStatus = classifyProximity(distanceMeters, school.alertRadiusMeters);
  const etaMinutes = estimateEtaMinutes(distanceMeters);

  // Never trigger alerts on offline, unavailable, or stale GPS coordinates
  const validLiveGps = gpsStatus === 'ONLINE' && isFreshGpsTimestamp(lastGpsTimestamp);

  const activeTripsForBus = await db
    .select()
    .from(trips)
    .where(and(eq(trips.busId, busId), eq(trips.status, 'ACTIVE')));

  const activeTrip = activeTripsForBus[0];
  if (!activeTrip) {
    return { busId, distanceMeters, proximityStatus, etaMinutes };
  }

  // Update trip live proximity tracking
  await db
    .update(trips)
    .set({
      lastProximityStatus: proximityStatus,
      lastDistanceMeters: distanceMeters,
    })
    .where(eq(trips.id, activeTrip.id));

  if (ioInstance) {
    const payload = {
      busId,
      tripId: activeTrip.id,
      distanceMeters,
      proximityStatus,
      etaMinutes,
      validLiveGps,
    };
    ioInstance.to('admin').emit('bus:proximity_update', payload);
    ioInstance.to(`bus:${busId}`).emit('bus:proximity_update', payload);
  }

  if (!validLiveGps) {
    return { busId, distanceMeters, proximityStatus, etaMinutes };
  }

  const [bus] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
  if (!bus) {
    return { busId, distanceMeters, proximityStatus, etaMinutes };
  }

  const driverRows = bus.driverId
    ? await db.select().from(drivers).where(eq(drivers.id, bus.driverId)).limit(1)
    : [];
  const driverName = driverRows[0]?.name || 'Assigned Driver';
  const busStudents = await db.select().from(students).where(eq(students.busId, bus.id));
  const callService = getCallServiceStatus();
  const locText = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

  // 1. Automatic 5-minute pre-arrival alerts before reaching each student's stop
  const tripMode: 'pickup' | 'dropoff' = activeTrip.shift === 'Afternoon' ? 'dropoff' : 'pickup';
  const PICKUP_ALERT_MINUTES = 5;
  const PICKUP_ALERT_RADIUS_METERS = 2000;
  if (busStudents.length > 0) {
    const progress = parseTripProgressNotes(activeTrip.notes);
    const pickedUpMap = progress.pickedUp || {};
    const droppedOffMap = progress.droppedOff || {};

    const stopIds = Array.from(
      new Set(busStudents.map((s) => s.stopId).filter((id): id is number => id !== null))
    );
    const stopRows =
      stopIds.length > 0 ? await db.select().from(busStops).where(inArray(busStops.id, stopIds)) : [];
    const stopById = new Map(stopRows.map((st) => [st.id, st]));

    const parentIds = Array.from(new Set(busStudents.map((s) => s.parentId)));
    const targetParents =
      parentIds.length > 0
        ? await db
            .select()
            .from(parents)
            .where(and(inArray(parents.id, parentIds), eq(parents.active, true)))
        : [];
    const parentById = new Map(targetParents.map((p) => [p.id, p]));

    interface ClaimedStudentAlert {
      student: typeof busStudents[number];
      stopLabel: string;
      distanceMeters: number;
      etaMinutes: number;
    }
    const newlyTriggeredByParent = new Map<number, ClaimedStudentAlert[]>();

    for (const stu of busStudents) {
      // Do not alert parents for children already boarded or dropped off on this trip
      if (tripMode === 'dropoff' ? droppedOffMap[String(stu.id)] : pickedUpMap[String(stu.id)]) {
        continue;
      }

      const assignedStop = stu.stopId ? stopById.get(stu.stopId) : undefined;
      let targetLat: number | null = null;
      let targetLng: number | null = null;
      if (tripMode === 'dropoff') {
        if (isValidCoordinate(stu.homeLat, stu.homeLng)) {
          targetLat = stu.homeLat;
          targetLng = stu.homeLng;
        } else if (isValidCoordinate(stu.pickupLat, stu.pickupLng)) {
          targetLat = stu.pickupLat;
          targetLng = stu.pickupLng;
        } else if (assignedStop && isValidCoordinate(assignedStop.lat, assignedStop.lng)) {
          targetLat = assignedStop.lat;
          targetLng = assignedStop.lng;
        }
      } else if (isValidCoordinate(stu.pickupLat, stu.pickupLng)) {
        targetLat = stu.pickupLat;
        targetLng = stu.pickupLng;
      } else if (assignedStop && isValidCoordinate(assignedStop.lat, assignedStop.lng)) {
        targetLat = assignedStop.lat;
        targetLng = assignedStop.lng;
      } else if (isValidCoordinate(stu.homeLat, stu.homeLng)) {
        targetLat = stu.homeLat;
        targetLng = stu.homeLng;
      }
      if (targetLat === null || targetLng === null) continue;

      const pickupDistanceMeters = haversineMeters(lat, lng, targetLat, targetLng);
      const pickupEtaMinutes = estimateEtaMinutes(pickupDistanceMeters);

      if (pickupEtaMinutes > PICKUP_ALERT_MINUTES) continue;

      // Atomic deduplication per (tripId, studentId) so each parent is alerted once per trip
      const claimedStopAlert = await db
        .insert(tripStopAlerts)
        .values({
          tripId: activeTrip.id,
          busId: bus.id,
          studentId: stu.id,
          parentId: stu.parentId,
          stopId: stu.stopId,
          pickupLat: targetLat,
          pickupLng: targetLng,
          alertRadiusMeters: PICKUP_ALERT_RADIUS_METERS,
          distanceMeters: pickupDistanceMeters,
          etaMinutes: pickupEtaMinutes,
        })
        .onConflictDoNothing()
        .returning({ id: tripStopAlerts.id });

      if (claimedStopAlert.length === 0) continue;

      const stopLabel =
        stu.pickupAddress?.trim() ||
        assignedStop?.name?.trim() ||
        stu.homeAddress?.trim() ||
        'Assigned Pickup Location';

      const list = newlyTriggeredByParent.get(stu.parentId) || [];
      list.push({
        student: stu,
        stopLabel,
        distanceMeters: pickupDistanceMeters,
        etaMinutes: pickupEtaMinutes,
      });
      newlyTriggeredByParent.set(stu.parentId, list);
    }

    const pickupAlertTime = await nowTimeStr();
    for (const [parentId, items] of newlyTriggeredByParent.entries()) {
      const parent = parentById.get(parentId);
      if (!parent) continue;
      if (!parent.inAppAlertsEnabled && !parent.pushAlertsEnabled && !parent.callConsent) {
        continue;
      }

      items.sort((a, b) => a.distanceMeters - b.distanceMeters);
      const nearest = items[0];
      const studentNames = items.map((i) => i.student.name).join(', ');
      const etaMin = nearest.etaMinutes;
      const distM = nearest.distanceMeters;
      const titleSuffix = etaMin === 0 ? 'Arriving Now' : `Arriving in ~${etaMin} min`;
      const etaPhrase =
        etaMin === 0
          ? 'arriving now at'
          : etaMin === 1
          ? 'about 1 minute away from'
          : `within ${etaMin} minutes (${distM}m) of`;

      const title = `Bus ${bus.reg} ${titleSuffix}`;
      const locationNoun = tripMode === 'dropoff' ? 'drop-off stop' : 'pickup location';
      const message = `NEXVIA ALERT: Bus ${bus.reg} (${driverName}) is ${etaPhrase} ${studentNames}'s ${locationNoun} (${nearest.stopLabel}). Trip: ${activeTrip.tripCode}.`;
      const voiceMsg = `NEXVIA Bus Arrival Alert. Bus ${bus.reg} driven by ${driverName} will arrive at ${studentNames}'s stop ${nearest.stopLabel} in approximately ${Math.max(1, etaMin)} minutes.`;

      let parentCallStatus: string = 'disabled';
      if (school.callsEnabled && parent.callConsent) {
        if (!callService.configured) {
          parentCallStatus = 'not_configured';
        } else {
          const res = await initiateVoiceCall(parent.phone, voiceMsg);
          parentCallStatus = res.callStatus;
        }
      }

      const [parentNotif] = await db
        .insert(notifications)
        .values({
          audience: 'parent',
          parentId: parent.id,
          studentId: nearest.student.id,
          tripId: activeTrip.id,
          busId: bus.id,
          type: 'approaching',
          title,
          message,
          busReg: bus.reg,
          busLocationText: locText,
          distanceMeters: distM,
          etaMinutes: etaMin,
          channelInApp: parent.inAppAlertsEnabled,
          channelPush: parent.pushAlertsEnabled,
          channelCall: Boolean(school.callsEnabled && parent.callConsent),
          callStatus: parentCallStatus,
          timestamp: pickupAlertTime,
          read: false,
        })
        .returning();

      if (ioInstance && parentNotif && (parent.inAppAlertsEnabled || parent.pushAlertsEnabled)) {
        ioInstance.to(`parent:${parent.id}`).emit('notification:new', parentNotif);
      }
    }
  }

  // 2. School campus geofence arrival alert (deduplicated via trips.arrivalAlertSent)
  const radius = Math.max(100, school.alertRadiusMeters || 500);
  const exitThreshold = Math.round(radius * 1.3);

  // Hysteresis reset if bus exited school geofence
  if (activeTrip.arrivalAlertSent && distanceMeters > exitThreshold) {
    await db
      .update(trips)
      .set({ arrivalAlertSent: false })
      .where(eq(trips.id, activeTrip.id));
  } else if (!activeTrip.arrivalAlertSent && distanceMeters <= radius) {
    // Initial entry into school arrival alert radius -> atomic deduplication claim
    const claimed = await db
      .update(trips)
      .set({ arrivalAlertSent: true })
      .where(and(eq(trips.id, activeTrip.id), eq(trips.arrivalAlertSent, false)))
      .returning({ id: trips.id });

    if (claimed.length > 0) {

    const alertTime = await nowTimeStr();
    const title = `Bus Near School — ${bus.reg}`;
    const alertMsg = `NEXVIA ALERT: Bus ${bus.reg} is near your school. Current distance: ${distanceMeters} meters. Driver: ${driverName}.`;
    const voiceMsg = `NEXVIA School Bus Alert. Bus ${bus.reg} driven by ${driverName} is near ${school.name}, approximately ${distanceMeters} meters away.`;

    let adminCallStatus: string = 'disabled';
    if (school.callsEnabled) {
      if (!callService.configured) {
        adminCallStatus = 'not_configured';
      } else {
        const adminNumbers = (school.authorizedCallNumbers || '')
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean);
        if (adminNumbers.length === 0) {
          adminCallStatus = 'no_recipients';
        } else {
          const results = await Promise.all(
            adminNumbers.map((num) => initiateVoiceCall(num, voiceMsg))
          );
          adminCallStatus = results.some((r) => r.ok) ? 'queued' : results[0].callStatus;
        }
      }
    }

    // 2a. Insert Admin Notification
    const [adminNotif] = await db
      .insert(notifications)
      .values({
        audience: 'admin',
        tripId: activeTrip.id,
        busId: bus.id,
        type: 'approaching',
        title,
        message: `${alertMsg} Trip: ${activeTrip.tripCode} (${activeTrip.shift}). Location: ${locText}.`,
        busReg: bus.reg,
        busLocationText: locText,
        distanceMeters,
        etaMinutes,
        channelInApp: true,
        channelPush: true,
        channelCall: Boolean(school.callsEnabled),
        callStatus: adminCallStatus,
        timestamp: alertTime,
        read: false,
      })
      .returning();

    if (ioInstance && adminNotif) {
      ioInstance.to('admin').emit('notification:new', adminNotif);
    }

    // 2b. Notify ONLY parents whose children are assigned to THIS bus
    if (busStudents.length > 0) {
      const parentIds = Array.from(new Set(busStudents.map((s) => s.parentId)));
      const targetParents = await db
        .select()
        .from(parents)
        .where(and(inArray(parents.id, parentIds), eq(parents.active, true)));

      for (const parent of targetParents) {
        if (!parent.inAppAlertsEnabled && !parent.pushAlertsEnabled && !parent.callConsent) {
          continue;
        }

        let parentCallStatus: string = 'disabled';
        if (school.callsEnabled && parent.callConsent) {
          if (!callService.configured) {
            parentCallStatus = 'not_configured';
          } else {
            const res = await initiateVoiceCall(parent.phone, voiceMsg);
            parentCallStatus = res.callStatus;
          }
        }

        const childrenNames = busStudents
          .filter((s) => s.parentId === parent.id)
          .map((s) => s.name)
          .join(', ');

        const [parentNotif] = await db
          .insert(notifications)
          .values({
            audience: 'parent',
            parentId: parent.id,
            studentId: busStudents.find((s) => s.parentId === parent.id)?.id ?? null,
            tripId: activeTrip.id,
            busId: bus.id,
            type: 'approaching',
            title: `Bus ${bus.reg} Near ${school.name}`,
            message: `${alertMsg} Student(s): ${childrenNames}. ETA: ${etaMinutes} min.`,
            busReg: bus.reg,
            busLocationText: locText,
            distanceMeters,
            etaMinutes,
            channelInApp: parent.inAppAlertsEnabled,
            channelPush: parent.pushAlertsEnabled,
            channelCall: Boolean(school.callsEnabled && parent.callConsent),
            callStatus: parentCallStatus,
            timestamp: alertTime,
            read: false,
          })
          .returning();

        if (ioInstance && parentNotif && (parent.inAppAlertsEnabled || parent.pushAlertsEnabled)) {
          ioInstance.to(`parent:${parent.id}`).emit('notification:new', parentNotif);
        }
      }
    }
    }
  }

  // 3. Automatic GPS-based Stop Arrival & Completion Geofence Engine (Pickup & Drop-Off)
  // Reload latest trip notes to preserve concurrent student boarding/drop-off updates cleanly
  const [freshTripRow] = await db
    .select()
    .from(trips)
    .where(eq(trips.id, activeTrip.id))
    .limit(1);
  if (freshTripRow && freshTripRow.status === 'ACTIVE') {
    const tripProgress = parseTripProgressNotes(freshTripRow.notes);
    const prevGps = tripProgress.lastEvaluatedGps;
    const isDuplicateCoord = Boolean(
      prevGps &&
        Math.abs(prevGps.lat - lat) <= 1e-6 &&
        Math.abs(prevGps.lng - lng) <= 1e-6 &&
        tripProgress.stopStates &&
        Object.keys(tripProgress.stopStates).length > 0
    );

    const stopRadius = Math.max(
      20,
      Math.min(1000, Math.round(school.stopGeofenceRadiusMeters || 50))
    );
    const exitRadius = Math.max(stopRadius + 25, Math.round(stopRadius * 1.5));
    const approachRadius = Math.max(stopRadius * 7, 350);
    const maxReliableAccuracy = Math.max(stopRadius * 2, 120);
    const hasReliableAccuracy =
      accuracyMeters === null ||
      accuracyMeters === undefined ||
      !Number.isFinite(accuracyMeters) ||
      accuracyMeters <= maxReliableAccuracy;

    if (!isDuplicateCoord && hasReliableAccuracy) {
      const { groups } = await collectBusGroupedStops({
        busId: bus.id,
        mode: tripMode,
        tripProgress,
      });

      const nowIso = new Date().toISOString();
      const nowTime = await nowTimeStr(nowIso);
      const nextStopStates: Record<string, StopProgressRecord> = {
        ...(tripProgress.stopStates || {}),
      };
      let progressDirty = false;
      const changedStops: Array<{
        stopKey: string;
        label: string;
        previousStatus: StopGeofenceStatus;
        nextStatus: StopGeofenceStatus;
        studentIds: number[];
      }> = [];

      for (const grp of groups) {
        const key = stopStateMapKey(tripMode, grp.stopKey);
        const existing = nextStopStates[key];
        const prevStatus: StopGeofenceStatus = existing?.status ?? 'UPCOMING';
        const distM = haversineMeters(lat, lng, grp.lat, grp.lng);

        if (prevStatus === 'COMPLETED') {
          // Completed stops remain completed for this trip (never re-trigger)
          continue;
        }

        if (prevStatus === 'ARRIVED') {
          // Only mark COMPLETED once the bus departs outside the stop exit hysteresis radius
          if (hasReliableAccuracy && distM > exitRadius) {
            nextStopStates[key] = {
              ...existing,
              stopKey: grp.stopKey,
              mode: tripMode,
              status: 'COMPLETED',
              completedAt: nowTime,
              completedAtIso: nowIso,
              completedLat: lat,
              completedLng: lng,
              lastDistanceMeters: distM,
            };
            progressDirty = true;
            changedStops.push({
              stopKey: grp.stopKey,
              label: grp.label,
              previousStatus: prevStatus,
              nextStatus: 'COMPLETED',
              studentIds: grp.students.map((s) => s.id),
            });
          } else if (existing?.lastDistanceMeters !== distM) {
            nextStopStates[key] = {
              ...existing,
              stopKey: grp.stopKey,
              mode: tripMode,
              status: 'ARRIVED',
              lastDistanceMeters: distM,
            };
            progressDirty = true;
          }
          continue;
        }

        // prevStatus is 'UPCOMING' or 'APPROACHING'
        if (hasReliableAccuracy && distM <= stopRadius) {
          nextStopStates[key] = {
            ...(existing || { stopKey: grp.stopKey, mode: tripMode }),
            stopKey: grp.stopKey,
            mode: tripMode,
            status: 'ARRIVED',
            approachedAt: existing?.approachedAt || nowTime,
            arrivedAt: existing?.arrivedAt || nowTime,
            arrivedAtIso: existing?.arrivedAtIso || nowIso,
            arrivedLat: existing?.arrivedLat ?? lat,
            arrivedLng: existing?.arrivedLng ?? lng,
            lastDistanceMeters: distM,
          };
          progressDirty = true;
          changedStops.push({
            stopKey: grp.stopKey,
            label: grp.label,
            previousStatus: prevStatus,
            nextStatus: 'ARRIVED',
            studentIds: grp.students.map((s) => s.id),
          });
        } else if (distM <= approachRadius) {
          if (prevStatus !== 'APPROACHING') {
            nextStopStates[key] = {
              ...(existing || { stopKey: grp.stopKey, mode: tripMode }),
              stopKey: grp.stopKey,
              mode: tripMode,
              status: 'APPROACHING',
              approachedAt: existing?.approachedAt || nowTime,
              lastDistanceMeters: distM,
            };
            progressDirty = true;
            changedStops.push({
              stopKey: grp.stopKey,
              label: grp.label,
              previousStatus: prevStatus,
              nextStatus: 'APPROACHING',
              studentIds: grp.students.map((s) => s.id),
            });
          }
        } else if (prevStatus === 'APPROACHING') {
          // Bus moved out of approaching zone without entering 50m ARRIVED -> revert to UPCOMING (NEVER COMPLETED)
          nextStopStates[key] = {
            ...(existing || { stopKey: grp.stopKey, mode: tripMode }),
            stopKey: grp.stopKey,
            mode: tripMode,
            status: 'UPCOMING',
            lastDistanceMeters: distM,
          };
          progressDirty = true;
          changedStops.push({
            stopKey: grp.stopKey,
            label: grp.label,
            previousStatus: prevStatus,
            nextStatus: 'UPCOMING',
            studentIds: grp.students.map((s) => s.id),
          });
        }
      }

      // Check final destination completion
      const allModeStopsCompleted =
        groups.length > 0 &&
        groups.every(
          (g) => nextStopStates[stopStateMapKey(tripMode, g.stopKey)]?.status === 'COMPLETED'
        );

      let nextTripStatus = freshTripRow.status;
      let nextEndedAt = freshTripRow.endedAt;
      let destinationArrivedAt = tripProgress.destinationArrivedAt ?? null;
      let destinationArrivedAtIso = tripProgress.destinationArrivedAtIso ?? null;

      if (tripMode === 'dropoff') {
        if (allModeStopsCompleted) {
          nextTripStatus = 'COMPLETED';
          nextEndedAt = nowTime;
          if (!destinationArrivedAt) {
            destinationArrivedAt = nowTime;
            destinationArrivedAtIso = nowIso;
          }
          progressDirty = true;
        }
      } else {
        // Morning Pickup Mode: final destination is the school campus
        const campusArrivalMeters = Math.min(radius, 150);
        if (distanceMeters <= campusArrivalMeters && !destinationArrivedAt) {
          destinationArrivedAt = nowTime;
          destinationArrivedAtIso = nowIso;
          progressDirty = true;
          if (allModeStopsCompleted) {
            nextTripStatus = 'COMPLETED';
            nextEndedAt = nowTime;
          }
        } else if (destinationArrivedAt && allModeStopsCompleted && nextTripStatus === 'ACTIVE') {
          nextTripStatus = 'COMPLETED';
          nextEndedAt = nowTime;
          progressDirty = true;
        }
      }

      tripProgress.stopStates = nextStopStates;
      tripProgress.destinationArrivedAt = destinationArrivedAt;
      tripProgress.destinationArrivedAtIso = destinationArrivedAtIso;
      tripProgress.lastEvaluatedGps = {
        lat,
        lng,
        timestampIso: lastGpsTimestamp || nowIso,
      };

      if (progressDirty || !prevGps) {
        await db
          .update(trips)
          .set({
            notes: serializeTripProgressNotes(tripProgress),
            status: nextTripStatus,
            endedAt: nextEndedAt,
          })
          .where(eq(trips.id, freshTripRow.id));

        invalidateCombinedRouteCache(bus.id);
      }

      // Broadcast real-time stop & trip progression updates
      if (ioInstance && (changedStops.length > 0 || nextTripStatus !== freshTripRow.status || progressDirty)) {
        const stopUpdatePayload = {
          tripId: freshTripRow.id,
          busId: bus.id,
          mode: tripMode,
          tripStatus: nextTripStatus,
          endedAt: nextEndedAt,
          destinationArrivedAt,
          stopStates: nextStopStates,
          changedStops: changedStops.map((c) => {
            const rec = nextStopStates[stopStateMapKey(tripMode, c.stopKey)];
            return {
              stopKey: c.stopKey,
              label: c.label,
              status: c.nextStatus,
              arrivedAt: rec?.arrivedAt ?? null,
              completedAt: rec?.completedAt ?? null,
            };
          }),
        };
        ioInstance.to('admin').emit('trip:stop_status_updated', stopUpdatePayload);
        ioInstance.to(`bus:${bus.id}`).emit('trip:stop_status_updated', stopUpdatePayload);

        if (nextTripStatus !== freshTripRow.status) {
          const tripSyncPayload = { reason: 'trip_auto_completed', busIds: [bus.id] };
          ioInstance.to('admin').emit('fleet:updated', tripSyncPayload);
          ioInstance.to(`bus:${bus.id}`).emit('fleet:updated', tripSyncPayload);
        }
      }

      // Send deduplicated real-time arrival notifications when a stop first transitions to ARRIVED
      const newlyArrived = changedStops.filter((c) => c.nextStatus === 'ARRIVED');
      if (newlyArrived.length > 0) {
        const stopParentIds = Array.from(
          new Set(
            busStudents
              .filter((s) => newlyArrived.some((c) => c.studentIds.includes(s.id)))
              .map((s) => s.parentId)
          )
        );
        const stopParents =
          stopParentIds.length > 0
            ? await db
                .select()
                .from(parents)
                .where(and(inArray(parents.id, stopParentIds), eq(parents.active, true)))
            : [];
        const stopParentMap = new Map(stopParents.map((p) => [p.id, p]));

        for (const arrivedStop of newlyArrived) {
          const modeLabel = tripMode === 'dropoff' ? 'drop-off' : 'pickup';
          const [adminStopNotif] = await db
            .insert(notifications)
            .values({
              audience: 'admin',
              tripId: freshTripRow.id,
              busId: bus.id,
              type: 'stop',
              title: `Bus Arrived at Stop — ${bus.reg}`,
              message: `NEXVIA AUTO-GEOFENCE: ${bus.reg} arrived at ${modeLabel} stop "${arrivedStop.label}" at ${nowTime} (${locText}).`,
              busReg: bus.reg,
              busLocationText: locText,
              distanceMeters: Math.round(
                nextStopStates[stopStateMapKey(tripMode, arrivedStop.stopKey)]?.lastDistanceMeters ??
                  0
              ),
              channelInApp: true,
              channelPush: true,
              channelCall: false,
              callStatus: 'disabled',
              timestamp: nowTime,
              read: false,
            })
            .returning();

          if (ioInstance && adminStopNotif) {
            ioInstance.to('admin').emit('notification:new', adminStopNotif);
          }

          const studentsAtStop = busStudents.filter((s) => arrivedStop.studentIds.includes(s.id));
          const byParent = new Map<number, typeof studentsAtStop>();
          for (const st of studentsAtStop) {
            const arr = byParent.get(st.parentId) || [];
            arr.push(st);
            byParent.set(st.parentId, arr);
          }

          for (const [pId, kids] of byParent.entries()) {
            const pRow = stopParentMap.get(pId);
            if (!pRow || (!pRow.inAppAlertsEnabled && !pRow.pushAlertsEnabled)) continue;
            const kidsNames = kids.map((k) => k.name).join(', ');
            const [pNotif] = await db
              .insert(notifications)
              .values({
                audience: 'parent',
                parentId: pId,
                studentId: kids[0]?.id ?? null,
                tripId: freshTripRow.id,
                busId: bus.id,
                type: 'stop',
                title: `Bus Arrived at ${tripMode === 'dropoff' ? 'Drop-Off' : 'Pickup'} Stop — ${bus.reg}`,
                message: `NEXVIA STOP ALERT: Bus ${bus.reg} has arrived at ${arrivedStop.label} at ${nowTime} for ${kidsNames}.`,
                busReg: bus.reg,
                busLocationText: locText,
                distanceMeters: Math.round(
                  nextStopStates[stopStateMapKey(tripMode, arrivedStop.stopKey)]
                    ?.lastDistanceMeters ?? 0
                ),
                channelInApp: pRow.inAppAlertsEnabled,
                channelPush: pRow.pushAlertsEnabled,
                channelCall: false,
                callStatus: 'disabled',
                timestamp: nowTime,
                read: false,
              })
              .returning();

            if (ioInstance && pNotif) {
              ioInstance.to(`parent:${pId}`).emit('notification:new', pNotif);
            }
          }
        }
      }
    }
  }

  return { busId, distanceMeters, proximityStatus, etaMinutes };
}

export async function triggerAdminGpsOnlineNotification(
  dev: typeof gpsDevices.$inferSelect,
  options?: { force?: boolean }
): Promise<void> {
  if (dev.status !== 'ONLINE') return;
  if (!options?.force && deviceOnlineNotified.has(dev.id)) return;

  if (!options?.force) {
    const recentAdminNotifs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.audience, 'admin'))
      .orderBy(desc(notifications.id))
      .limit(20);
    const lastStatusNotifForDevice = recentAdminNotifs.find((n) => {
      const sameBus = dev.busId !== null ? n.busId === dev.busId : n.title.includes(dev.name);
      return (
        sameBus &&
        (n.type === 'gps_off' || n.title.startsWith('GPS Location Online'))
      );
    });
    if (
      lastStatusNotifForDevice &&
      lastStatusNotifForDevice.title.startsWith('GPS Location Online')
    ) {
      deviceOnlineNotified.add(dev.id);
      return;
    }
  }

  deviceOnlineNotified.add(dev.id);

  const [bus] = dev.busId
    ? await db.select().from(buses).where(eq(buses.id, dev.busId)).limit(1)
    : [];
  const driverId = dev.driverId ?? bus?.driverId ?? null;
  const [driver] = driverId
    ? await db.select().from(drivers).where(eq(drivers.id, driverId)).limit(1)
    : [];

  const targetLabel = bus ? `${bus.reg} (${bus.name})` : dev.name;
  const title = `GPS Location Online — ${bus ? bus.reg : dev.name}`;
  const locText =
    isValidCoordinate(dev.lat, dev.lng) && dev.lat !== null && dev.lng !== null
      ? `${dev.lat.toFixed(5)}, ${dev.lng.toFixed(5)}`
      : 'Connected';
  const driverPart = driver ? ` · Driver: ${driver.name}` : '';
  const message = `NEXVIA GPS ONLINE: ${targetLabel}${driverPart} is now ONLINE and streaming live location (${locText}).`;

  const [adminNotif] = await db
    .insert(notifications)
    .values({
      audience: 'admin',
      busId: dev.busId ?? null,
      type: 'trip',
      title,
      message,
      busReg: bus?.reg ?? null,
      busLocationText: locText,
      channelInApp: true,
      channelPush: true,
      channelCall: false,
      callStatus: 'disabled',
      timestamp: await nowTimeStr(),
      read: false,
    })
    .returning();

  if (ioInstance && adminNotif) {
    ioInstance.to('admin').emit('notification:new', adminNotif);
  }
}

async function triggerAdminOfflineAlert(
  dev: typeof gpsDevices.$inferSelect,
  offlineDurationMs: number,
  targetStatus: 'OFFLINE' | 'GPS UNAVAILABLE' = 'OFFLINE'
): Promise<void> {
  const trackerState = deviceOfflineTracker.get(dev.id);
  if (trackerState?.alertSent) return;
  deviceOfflineTracker.set(dev.id, {
    offlineSinceMs: trackerState?.offlineSinceMs ?? Date.now() - offlineDurationMs,
    alertSent: true,
  });

  const [bus] = dev.busId
    ? await db.select().from(buses).where(eq(buses.id, dev.busId)).limit(1)
    : [];
  const driverId = dev.driverId ?? bus?.driverId ?? null;
  const [driver] = driverId
    ? await db.select().from(drivers).where(eq(drivers.id, driverId)).limit(1)
    : [];

  const targetLabel = bus ? `${bus.reg} (${bus.name})` : dev.name;
  const title =
    targetStatus === 'GPS UNAVAILABLE'
      ? `GPS Disabled / Unavailable — ${bus ? bus.reg : dev.name}`
      : `GPS Location Offline — ${bus ? bus.reg : dev.name}`;
  const mins = Math.max(1, Math.round(offlineDurationMs / 60000));
  const locText =
    isValidCoordinate(dev.lat, dev.lng) && dev.lat !== null && dev.lng !== null
      ? `${dev.lat.toFixed(5)}, ${dev.lng.toFixed(5)}`
      : 'Location Unavailable';
  const driverPart = driver ? ` · Driver: ${driver.name}` : '';
  const statusNoun = targetStatus === 'GPS UNAVAILABLE' ? 'unavailable/disabled' : 'offline';
  const message = `NEXVIA ALERT: Location for ${targetLabel}${driverPart} has been ${statusNoun} for over ${mins} minute${
    mins === 1 ? '' : 's'
  } (Last update: ${dev.lastUpdate}).`;

  const [adminNotif] = await db
    .insert(notifications)
    .values({
      audience: 'admin',
      busId: dev.busId ?? null,
      type: 'gps_off',
      title,
      message,
      busReg: bus?.reg ?? null,
      busLocationText: locText,
      channelInApp: true,
      channelPush: true,
      channelCall: false,
      callStatus: 'disabled',
      timestamp: await nowTimeStr(),
      read: false,
    })
    .returning();

  if (ioInstance && adminNotif) {
    ioInstance.to('admin').emit('notification:new', adminNotif);
  }
}

async function markDeviceOfflineAndCheckAlert(
  dev: typeof gpsDevices.$inferSelect,
  reasonLabel: string,
  initialOfflineSinceMs?: number,
  targetStatus: 'OFFLINE' | 'GPS UNAVAILABLE' = 'OFFLINE'
): Promise<void> {
  deviceOnlineNotified.delete(dev.id);
  let updated = dev;
  if (dev.status !== targetStatus || dev.lastUpdate !== reasonLabel) {
    const [row] = await db
      .update(gpsDevices)
      .set({
        status: targetStatus,
        lastUpdate: reasonLabel,
      })
      .where(eq(gpsDevices.id, dev.id))
      .returning();
    if (row) {
      updated = row;
    }

    if (ioInstance) {
      const gpsPayload = {
        deviceId: updated.id,
        busId: updated.busId,
        lat: updated.lat,
        lng: updated.lng,
        battery: updated.battery,
        isCharging: updated.isCharging,
        accuracy: updated.accuracy,
        status: updated.status,
        lastUpdate: updated.lastUpdate,
        lastGpsTimestamp: updated.lastGpsTimestamp,
      };
      ioInstance.to('admin').emit('fleet:gps_update', gpsPayload);
      if (updated.busId) {
        ioInstance.to(`bus:${updated.busId}`).emit('fleet:gps_update', gpsPayload);
      }
    }
  }

  let tracker = deviceOfflineTracker.get(dev.id);
  if (!tracker || tracker.offlineSinceMs === null) {
    const since = initialOfflineSinceMs ?? Date.now();
    tracker = { offlineSinceMs: since, alertSent: false };
    deviceOfflineTracker.set(dev.id, tracker);
  }

  const elapsedMs = Date.now() - (tracker.offlineSinceMs ?? Date.now());
  if (!tracker.alertSent && elapsedMs >= OFFLINE_ALERT_THRESHOLD_MS) {
    await triggerAdminOfflineAlert(updated, elapsedMs, targetStatus);
  }
}

export async function syncDeviceAndEvaluate(
  deviceId: number,
  options?: { fromPoller?: boolean }
): Promise<{
  ok: boolean;
  error?: string;
  device?: typeof gpsDevices.$inferSelect;
  proximity?: ProximitySummary;
}> {
  const [dev] = await db.select().from(gpsDevices).where(eq(gpsDevices.id, deviceId)).limit(1);
  if (!dev) return { ok: false, error: 'GPS device not found.' };
  if (!dev.trackerLink || dev.trackerLink.includes('sample-rt')) {
    return { ok: false, error: 'No verified REAL TRACKER link configured for this device.' };
  }

  const res = await resolveRealTracker(dev.trackerLink, dev.pin);
  if (!res.ok || res.lat === undefined || res.lng === undefined) {
    const prevObs = deviceRemoteObservations.get(dev.id);
    if (prevObs) {
      deviceRemoteObservations.set(dev.id, { ...prevObs, wasUpstreamError: true });
    }
    let tracker = deviceOfflineTracker.get(dev.id);
    if (!tracker || tracker.offlineSinceMs === null) {
      tracker = { offlineSinceMs: Date.now(), alertSent: false };
      deviceOfflineTracker.set(dev.id, tracker);
    }
    const elapsedMs = Date.now() - (tracker.offlineSinceMs ?? Date.now());
    const targetStatus: 'OFFLINE' | 'GPS UNAVAILABLE' = res.gpsUnavailable
      ? 'GPS UNAVAILABLE'
      : 'OFFLINE';

    // Handle temporary network interruptions without immediately marking ONLINE devices OFFLINE
    if (options?.fromPoller && dev.status === 'ONLINE' && elapsedMs < OFFLINE_ALERT_THRESHOLD_MS) {
      return {
        ok: false,
        error: res.error || 'Temporary connection interruption — retrying automatically.',
      };
    }

    const reasonLabel = res.gpsUnavailable
      ? 'GPS Unavailable (Disabled on Phone)'
      : 'Offline (No GPS signal)';
    await markDeviceOfflineAndCheckAlert(
      dev,
      reasonLabel,
      tracker.offlineSinceMs ?? Date.now(),
      targetStatus
    );
    return { ok: false, error: res.error || 'Could not retrieve live GPS location.' };
  }

  const nowMs = Date.now();
  const tz = await getSchoolTimeZone();
  const remoteDatetime = res.datetime?.trim() || null;
  const remoteFixMs = res.isoTimestamp ? Date.parse(res.isoTimestamp) : NaN;
  const fixAgeMs = !Number.isNaN(remoteFixMs) ? Math.max(0, nowMs - remoteFixMs) : null;
  const realFixIso = !Number.isNaN(remoteFixMs)
    ? new Date(remoteFixMs).toISOString()
    : new Date(nowMs).toISOString();
  const formattedFixTime = !Number.isNaN(remoteFixMs)
    ? formatSchoolDateTime(remoteFixMs, tz)
    : remoteDatetime || formatSchoolTime(nowMs, tz);

  const prevObs = deviceRemoteObservations.get(dev.id);
  const datetimeChanged = Boolean(prevObs && remoteDatetime && prevObs.lastDatetime !== remoteDatetime);
  const coordsChanged = Boolean(
    prevObs &&
      prevObs.lastLat !== null &&
      prevObs.lastLng !== null &&
      (Math.abs(res.lat - prevObs.lastLat) > 1e-6 || Math.abs(res.lng - prevObs.lastLng) > 1e-6)
  );
  const telemetryChanged = Boolean(
    prevObs &&
      ((res.battery && prevObs.lastBattery !== res.battery) ||
        (res.accuracy && prevObs.lastAccuracy !== res.accuracy))
  );

  // Verify real-world GPS freshness: niksviks.in returns cached historical coordinates with HTTP 200 even when the phone is OFFLINE.
  const isUpstreamFixFresh = fixAgeMs !== null ? fixAgeMs <= REAL_GPS_FRESH_MS : false;
  const activeSignalChanged = datetimeChanged || coordsChanged || telemetryChanged;
  const hasGenuineLiveFix = prevObs
    ? isUpstreamFixFresh || (activeSignalChanged && (fixAgeMs === null || fixAgeMs <= 5 * 60 * 1000))
    : isUpstreamFixFresh;

  if (!hasGenuineLiveFix) {
    const staleSinceMs = !Number.isNaN(remoteFixMs)
      ? remoteFixMs
      : prevObs?.lastChangedAtMs ?? nowMs - REAL_GPS_FRESH_MS;
    deviceRemoteObservations.set(dev.id, {
      lastDatetime: remoteDatetime,
      lastLat: res.lat,
      lastLng: res.lng,
      lastBattery: res.battery ?? null,
      lastAccuracy: res.accuracy ?? null,
      lastChangedAtMs: prevObs?.lastChangedAtMs ?? staleSinceMs,
      wasUpstreamError: false,
      markedStaleOffline: true,
    });
    const staleUpdateLabel = `Offline (Last fix: ${formattedFixTime})`;
    const [staleRow] = await db
      .update(gpsDevices)
      .set({
        androidId: res.androidId || dev.androidId,
        lat: res.lat,
        lng: res.lng,
        battery: res.battery ?? dev.battery,
        isCharging: res.isCharging ?? dev.isCharging,
        accuracy: res.accuracy ?? dev.accuracy,
        accuracyMeters: res.accuracyMeters ?? dev.accuracyMeters,
        isRealTrackerLive: true,
        lastGpsTimestamp: !Number.isNaN(remoteFixMs) ? realFixIso : dev.lastGpsTimestamp,
      })
      .where(eq(gpsDevices.id, dev.id))
      .returning();

    await markDeviceOfflineAndCheckAlert(
      staleRow || dev,
      staleUpdateLabel,
      staleSinceMs,
      'OFFLINE'
    );
    return { ok: false, error: 'Phone GPS is offline (no recent live signal).' };
  }

  const lastUpdate = `${formattedFixTime} (${res.accuracy || '±GPS'})`;
  const wasOffline = dev.status !== 'ONLINE';
  const recoveredFromError = Boolean(prevObs?.wasUpstreamError);
  const isManualSync = !options?.fromPoller;
  const shouldPersistNewFix =
    isManualSync ||
    !prevObs ||
    activeSignalChanged ||
    recoveredFromError ||
    wasOffline;

  if (!shouldPersistNewFix && prevObs) {
    // Device is already ONLINE with a fresh fix; update observation timestamp only if upstream timestamp is newer
    if (isUpstreamFixFresh && !Number.isNaN(remoteFixMs)) {
      deviceRemoteObservations.set(dev.id, {
        ...prevObs,
        lastChangedAtMs: Math.max(prevObs.lastChangedAtMs, remoteFixMs),
        wasUpstreamError: false,
        markedStaleOffline: false,
      });
    }
    return { ok: true, device: dev };
  }

  markDeviceRemoteObserved(dev.id, {
    datetime: remoteDatetime,
    lat: res.lat,
    lng: res.lng,
    battery: res.battery,
    accuracy: res.accuracy,
  });
  recordDeviceStatusChange(dev.id, 'ONLINE', realFixIso);

  const [updated] = await db
    .update(gpsDevices)
    .set({
      androidId: res.androidId || dev.androidId,
      lat: res.lat,
      lng: res.lng,
      battery: res.battery ?? dev.battery,
      isCharging: res.isCharging ?? dev.isCharging,
      accuracy: res.accuracy ?? dev.accuracy,
      accuracyMeters: res.accuracyMeters ?? dev.accuracyMeters,
      status: 'ONLINE',
      isRealTrackerLive: true,
      lastGpsTimestamp: realFixIso,
      lastUpdate,
    })
    .where(eq(gpsDevices.id, dev.id))
    .returning();

  await db.insert(gpsLocationHistory).values({
    gpsDeviceId: dev.id,
    busId: dev.busId,
    lat: res.lat,
    lng: res.lng,
    accuracyMeters: res.accuracyMeters ?? null,
    battery: res.battery ?? null,
    recordedAt: realFixIso,
  });

  let proximity: ProximitySummary | undefined;
  if (dev.busId) {
    invalidateCombinedRouteCache(dev.busId);
    proximity = await evaluateBusGeofenceAndAlert({
      busId: dev.busId,
      lat: res.lat,
      lng: res.lng,
      gpsStatus: 'ONLINE',
      lastGpsTimestamp: realFixIso,
      accuracyMeters: res.accuracyMeters ?? dev.accuracyMeters,
    });
  }

  if (ioInstance && updated) {
    const gpsPayload = {
      deviceId: updated.id,
      busId: updated.busId,
      lat: updated.lat,
      lng: updated.lng,
      battery: updated.battery,
      isCharging: updated.isCharging,
      accuracy: updated.accuracy,
      status: updated.status,
      lastUpdate: updated.lastUpdate,
      lastGpsTimestamp: updated.lastGpsTimestamp,
      proximityStatus: proximity?.proximityStatus ?? 'FAR FROM SCHOOL',
      distanceMeters: proximity?.distanceMeters ?? null,
      etaMinutes: proximity?.etaMinutes ?? null,
    };
    ioInstance.to('admin').emit('fleet:gps_update', gpsPayload);
    if (updated.busId) {
      ioInstance.to(`bus:${updated.busId}`).emit('fleet:gps_update', gpsPayload);
    }
  }

  if (updated && wasOffline) {
    await triggerAdminGpsOnlineNotification(updated);
  }

  return { ok: true, device: updated, proximity };
}

export async function ingestDeviceTelemetry(params: {
  deviceId: number;
  lat?: number | null;
  lng?: number | null;
  speedKmh?: number | null;
  heading?: number | null;
  accuracyMeters?: number | null;
  battery?: string | null;
  isCharging?: boolean | null;
  heartbeatOnly?: boolean;
}): Promise<{
  ok: boolean;
  error?: string;
  device?: typeof gpsDevices.$inferSelect;
  proximity?: ProximitySummary;
}> {
  const [dev] = await db
    .select()
    .from(gpsDevices)
    .where(eq(gpsDevices.id, params.deviceId))
    .limit(1);
  if (!dev) return { ok: false, error: 'GPS device not found.' };

  const wasOffline = dev.status !== 'ONLINE';
  const serverNowIso = new Date().toISOString();
  const tz = await getSchoolTimeZone();
  const localTimeLabel = formatSchoolTime(serverNowIso, tz);
  const hasCoords =
    !params.heartbeatOnly &&
    typeof params.lat === 'number' &&
    typeof params.lng === 'number' &&
    isValidCoordinate(params.lat, params.lng);

  const accText =
    typeof params.accuracyMeters === 'number' && Number.isFinite(params.accuracyMeters)
      ? `±${Math.round(params.accuracyMeters)}m`
      : dev.accuracy || '±GPS';
  const speedPart =
    typeof params.speedKmh === 'number' && Number.isFinite(params.speedKmh)
      ? ` · ${Math.round(params.speedKmh)} km/h`
      : '';
  const lastUpdateText = hasCoords
    ? `${localTimeLabel} (${accText}${speedPart})`
    : `${localTimeLabel} (Heartbeat)`;

  const nextLat = hasCoords ? params.lat! : dev.lat;
  const nextLng = hasCoords ? params.lng! : dev.lng;

  recordDeviceStatusChange(dev.id, 'ONLINE', serverNowIso);
  if (nextLat !== null && nextLng !== null && isValidCoordinate(nextLat, nextLng)) {
    markDeviceRemoteObserved(dev.id, {
      datetime: serverNowIso,
      lat: nextLat,
      lng: nextLng,
      battery: params.battery ?? dev.battery,
      accuracy: accText,
    });
  }

  const [updated] = await db
    .update(gpsDevices)
    .set({
      status: 'ONLINE',
      lastGpsTimestamp: serverNowIso,
      lastUpdate: lastUpdateText,
      lat: nextLat,
      lng: nextLng,
      battery: params.battery ?? dev.battery,
      isCharging: params.isCharging ?? dev.isCharging,
      accuracy: accText,
      accuracyMeters: params.accuracyMeters ?? dev.accuracyMeters,
      isRealTrackerLive: hasCoords ? true : dev.isRealTrackerLive,
    })
    .where(eq(gpsDevices.id, dev.id))
    .returning();

  if (hasCoords) {
    await db.insert(gpsLocationHistory).values({
      gpsDeviceId: dev.id,
      busId: dev.busId,
      lat: params.lat!,
      lng: params.lng!,
      accuracyMeters: params.accuracyMeters ?? null,
      battery: params.battery ?? dev.battery ?? null,
      recordedAt: serverNowIso,
    });
  }

  let proximity: ProximitySummary | undefined;
  if (dev.busId && nextLat !== null && nextLng !== null && isValidCoordinate(nextLat, nextLng)) {
    if (hasCoords) invalidateCombinedRouteCache(dev.busId);
    proximity = await evaluateBusGeofenceAndAlert({
      busId: dev.busId,
      lat: nextLat,
      lng: nextLng,
      gpsStatus: 'ONLINE',
      lastGpsTimestamp: serverNowIso,
      accuracyMeters: params.accuracyMeters ?? dev.accuracyMeters,
    });
  }

  if (ioInstance && updated) {
    const gpsPayload = {
      deviceId: updated.id,
      busId: updated.busId,
      lat: updated.lat,
      lng: updated.lng,
      battery: updated.battery,
      isCharging: updated.isCharging,
      accuracy: updated.accuracy,
      status: updated.status,
      lastUpdate: updated.lastUpdate,
      lastGpsTimestamp: updated.lastGpsTimestamp,
      speedKmh: params.speedKmh ?? null,
      heading: params.heading ?? null,
      proximityStatus: proximity?.proximityStatus ?? 'FAR FROM SCHOOL',
      distanceMeters: proximity?.distanceMeters ?? null,
      etaMinutes: proximity?.etaMinutes ?? null,
    };
    ioInstance.to('admin').emit('fleet:gps_update', gpsPayload);
    if (updated.busId) {
      ioInstance.to(`bus:${updated.busId}`).emit('fleet:gps_update', gpsPayload);
    }
  }

  if (updated && wasOffline) {
    await triggerAdminGpsOnlineNotification(updated);
  }

  return { ok: true, device: updated, proximity };
}

async function runTrackerPollCycle(): Promise<void> {
  try {
    await ensureDbReady();
    const currentSchool = await getSingletonSchool();
    if (!currentSchool) return;

    const allDevices = await db.select().from(gpsDevices);

    if (currentSchool.livePollingEnabled) {
      const liveDevices = allDevices.filter((d) => d.isRealTrackerLive);
      for (const dev of liveDevices) {
        await syncDeviceAndEvaluate(dev.id, { fromPoller: true });
      }
    }

    // Check all devices for >1 minute offline outages (including manual OFFLINE or telemetry timeout)
    for (const dev of allDevices) {
      if (dev.status !== 'ONLINE') {
        const tracker = deviceOfflineTracker.get(dev.id);
        if (
          tracker &&
          tracker.offlineSinceMs !== null &&
          !tracker.alertSent &&
          Date.now() - tracker.offlineSinceMs >= OFFLINE_ALERT_THRESHOLD_MS
        ) {
          await triggerAdminOfflineAlert(dev, Date.now() - tracker.offlineSinceMs);
        }
      } else if (!dev.isRealTrackerLive && dev.lastGpsTimestamp) {
        const parsedMs = Date.parse(dev.lastGpsTimestamp);
        if (
          !Number.isNaN(parsedMs) &&
          Date.now() - parsedMs > OFFLINE_ALERT_THRESHOLD_MS &&
          Date.now() - parsedMs <= 15 * 60 * 1000
        ) {
          await markDeviceOfflineAndCheckAlert(
            dev,
            'Offline (Location timeout > 1m)',
            parsedMs
          );
        }
      }
    }
  } catch (err) {
    console.error('Background REAL TRACKER poll error:', err);
  }
}

export async function triggerImmediateTrackerSync(): Promise<void> {
  await runTrackerPollCycle();
}

export async function ensureTrackerPollingLoop(): Promise<void> {
  try {
    await ensureDbReady();
    const school = await getSingletonSchool();
    if (!school) return;
    const sec = Math.max(5, Math.min(120, school.pollingIntervalSec || 10));
    if (pollingTimer && pollingIntervalCurrentSec === sec) return;

    const isFirstSchedule = !pollingTimer;
    if (pollingTimer) {
      clearInterval(pollingTimer);
      pollingTimer = null;
    }

    pollingIntervalCurrentSec = sec;
    pollingTimer = setInterval(() => {
      void runTrackerPollCycle();
    }, sec * 1000);

    if (isFirstSchedule) {
      setTimeout(() => {
        void runTrackerPollCycle();
      }, 1500);
    }
  } catch (err) {
    console.error('Failed to schedule tracker polling loop:', err);
  }
}

export async function buildScopedFleetState(user: SessionUser) {
  const school = await getSingletonSchool();
  if (!school) {
    throw new Error('School configuration not initialized.');
  }

  const allBuses = await db.select().from(buses);
  const allDrivers = await db.select().from(drivers);
  const allDevices = await db.select().from(gpsDevices);
  const allRoutes = await db.select().from(routes);
  const allStops = await db.select().from(busStops);
  const rawTrips = await db.select().from(trips).orderBy(desc(trips.id));
  const allTrips = rawTrips.map((t) => {
    const progress = parseTripProgressNotes(t.notes);
    return {
      ...t,
      startLocation:
        progress.startLat !== undefined && progress.startLng !== undefined
          ? { lat: progress.startLat, lng: progress.startLng }
          : null,
      pickedUpStudentIds: progress.pickedUp
        ? Object.keys(progress.pickedUp)
            .map((id) => Number(id))
            .filter((n) => Number.isInteger(n) && n > 0)
        : [],
      droppedOffStudentIds: progress.droppedOff
        ? Object.keys(progress.droppedOff)
            .map((id) => Number(id))
            .filter((n) => Number.isInteger(n) && n > 0)
        : [],
      stopStates: progress.stopStates || {},
      destinationArrivedAt: progress.destinationArrivedAt ?? null,
    };
  });

  const computeBusMetrics = (busId: number) => {
    const dev = allDevices.find((d) => d.busId === busId && d.isRealTrackerLive);
    const lat = dev?.lat ?? null;
    const lng = dev?.lng ?? null;
    if (lat === null || lng === null) {
      return {
        distanceMeters: null,
        proximityStatus: 'FAR FROM SCHOOL' as ProximityStatus,
        etaMinutes: null,
      };
    }
    const distanceMeters = haversineMeters(lat, lng, school.lat, school.lng);
    return {
      distanceMeters,
      proximityStatus: classifyProximity(distanceMeters, school.alertRadiusMeters),
      etaMinutes: estimateEtaMinutes(distanceMeters),
    };
  };

  if (user.role === 'parent') {
    if (!user.parentId) {
      throw new Error('Parent account not linked.');
    }
    const [parentRow] = await db
      .select()
      .from(parents)
      .where(eq(parents.id, user.parentId))
      .limit(1);

    const myStudents = await db
      .select()
      .from(students)
      .where(eq(students.parentId, user.parentId));

    const myBusIds = new Set(myStudents.map((s) => s.busId).filter((id): id is number => id !== null));
    const myRouteIds = new Set(
      myStudents.map((s) => s.routeId).filter((id): id is number => id !== null)
    );

    const myBuses = allBuses
      .filter((b) => myBusIds.has(b.id))
      .map((b) => {
        const linkedDriver =
          (b.driverId ? allDrivers.find((d) => d.id === b.driverId) : undefined) ||
          allDrivers.find((d) => d.assignedBusId === b.id);
        return {
          ...b,
          driverId: linkedDriver?.id ?? b.driverId ?? null,
          ...computeBusMetrics(b.id),
        };
      });

    const myDriverIds = new Set(
      myBuses.map((b) => b.driverId).filter((id): id is number => id !== null)
    );
    const myDrivers = allDrivers
      .filter((d) => myDriverIds.has(d.id))
      .map((d) => ({
        id: d.id,
        name: d.name,
        phone: d.phone,
        assignedBusId:
          d.assignedBusId ?? myBuses.find((b) => b.driverId === d.id)?.id ?? null,
      }));

    // Strictly sanitize GPS devices for parent view (NEVER send trackerLink, pin, or androidId; only verified live GPS)
    const myDevices = allDevices
      .filter((d) => d.busId !== null && myBusIds.has(d.busId) && d.isRealTrackerLive)
      .map((d) => ({
        id: d.id,
        name: d.name,
        busId: d.busId,
        driverId: d.driverId,
        status: d.status,
        lastUpdate: d.lastUpdate,
        lastGpsTimestamp: d.lastGpsTimestamp,
        lat: d.lat,
        lng: d.lng,
        battery: d.battery,
        isCharging: d.isCharging,
        accuracy: d.accuracy,
        accuracyMeters: d.accuracyMeters,
      }));

    const myRoutes = allRoutes.filter((r) => myRouteIds.has(r.id) || (r.busId && myBusIds.has(r.busId)));
    const myStops = allStops.filter((st) => myRoutes.some((r) => r.id === st.routeId));
    const myTrips = allTrips.filter((t) => myBusIds.has(t.busId));

    const myNotifications = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.audience, 'parent'), eq(notifications.parentId, user.parentId)))
      .orderBy(desc(notifications.id));

    return {
      role: 'parent' as const,
      school: {
        id: school.id,
        code: school.code,
        name: school.name,
        address: school.address,
        phone: school.phone,
        email: school.email,
        lat: school.lat,
        lng: school.lng,
        alertRadiusMeters: school.alertRadiusMeters,
        stopGeofenceRadiusMeters: school.stopGeofenceRadiusMeters,
        osrmUrl: school.osrmUrl,
      },
      parent: parentRow || null,
      students: myStudents,
      buses: myBuses,
      drivers: myDrivers,
      gpsDevices: myDevices,
      routes: myRoutes,
      busStops: myStops,
      trips: myTrips,
      notifications: myNotifications,
    };
  }

  // Admin View (full single-school state)
  const allParents = await db.select().from(parents);
  const allStudents = await db.select().from(students);
  const adminNotifications = await db
    .select()
    .from(notifications)
    .where(eq(notifications.audience, 'admin'))
    .orderBy(desc(notifications.id));

  const normalizedBuses = allBuses.map((b) => {
    const linkedDriver =
      (b.driverId ? allDrivers.find((d) => d.id === b.driverId) : undefined) ||
      allDrivers.find((d) => d.assignedBusId === b.id);
    const linkedRoute =
      (b.routeId ? allRoutes.find((r) => r.id === b.routeId) : undefined) ||
      allRoutes.find((r) => r.busId === b.id);
    const linkedDevice =
      (b.gpsDeviceId ? allDevices.find((g) => g.id === b.gpsDeviceId) : undefined) ||
      allDevices.find((g) => g.busId === b.id);
    return {
      ...b,
      driverId: linkedDriver?.id ?? b.driverId ?? null,
      routeId: linkedRoute?.id ?? b.routeId ?? null,
      gpsDeviceId: linkedDevice?.id ?? b.gpsDeviceId ?? null,
      ...computeBusMetrics(b.id),
    };
  });

  const normalizedDrivers = allDrivers.map((d) => {
    const linkedBus =
      (d.assignedBusId ? normalizedBuses.find((b) => b.id === d.assignedBusId) : undefined) ||
      normalizedBuses.find((b) => b.driverId === d.id);
    return {
      ...d,
      assignedBusId: linkedBus?.id ?? null,
      history: (() => {
        try {
          return JSON.parse(d.historyJson || '[]');
        } catch {
          return [];
        }
      })(),
    };
  });

  const normalizedRoutes = allRoutes.map((r) => {
    const linkedBus =
      (r.busId ? normalizedBuses.find((b) => b.id === r.busId) : undefined) ||
      normalizedBuses.find((b) => b.routeId === r.id);
    return {
      ...r,
      busId: linkedBus?.id ?? null,
    };
  });

  const normalizedDevices = allDevices.map((g) => {
    const linkedBus =
      (g.busId ? normalizedBuses.find((b) => b.id === g.busId) : undefined) ||
      normalizedBuses.find((b) => b.gpsDeviceId === g.id);
    const linkedDriver =
      (g.driverId ? normalizedDrivers.find((d) => d.id === g.driverId) : undefined) ||
      (linkedBus?.driverId
        ? normalizedDrivers.find((d) => d.id === linkedBus.driverId)
        : undefined);
    return {
      ...g,
      busId: linkedBus?.id ?? null,
      driverId: linkedDriver?.id ?? null,
    };
  });

  return {
    role: 'admin' as const,
    school,
    callServiceStatus: getCallServiceStatus(),
    buses: normalizedBuses,
    drivers: normalizedDrivers,
    gpsDevices: normalizedDevices,
    routes: normalizedRoutes,
    busStops: allStops,
    parents: allParents,
    students: allStudents,
    trips: allTrips,
    notifications: adminNotifications,
  };
}
