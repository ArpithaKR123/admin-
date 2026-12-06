import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  firebaseAuth,
  firestoreDb,
  handleFirestoreError,
  isFirestoreUnavailableError,
  OperationType,
} from './firebase';
import type {
  AlertNotification,
  Bus,
  BusStop,
  Driver,
  FleetRoute,
  FleetState,
  GpsConnectionStatus,
  GpsDevice,
  Parent,
  SchoolConfig,
  Student,
  Trip,
} from '../types/fleet';

export interface FirestoreFleetSnapshot {
  hasData: boolean;
  school: SchoolConfig | null;
  drivers: Driver[];
  buses: Bus[];
  gpsDevices: GpsDevice[];
  routes: FleetRoute[];
  busStops: BusStop[];
  parents: Parent[];
  students: Student[];
  trips: Trip[];
  notifications: AlertNotification[];
}

const OPERATIONAL_COLLECTIONS = [
  'drivers',
  'buses',
  'gpsDevices',
  'routes',
  'busStops',
  'parents',
  'students',
  'trips',
  'notifications',
] as const;

const knownExistingDocs = new Set<string>();
const lastSyncedHashes = new Map<string, string>();
let registryInitialized = false;
let syncChain: Promise<void> = Promise.resolve();

export function resetFirestoreSyncCache() {
  knownExistingDocs.clear();
  lastSyncedHashes.clear();
  registryInitialized = false;
}

export function isServerStateEmpty(state: FleetState | null): boolean {
  if (!state) return false;
  const isDefaultSchool =
    state.school.name === 'My School' &&
    (!state.school.phone || state.school.phone === '') &&
    state.school.address === 'Configure school address in School Settings';
  return (
    isDefaultSchool &&
    state.buses.length === 0 &&
    state.drivers.length === 0 &&
    state.gpsDevices.length === 0 &&
    state.routes.length === 0 &&
    state.busStops.length === 0 &&
    state.parents.length === 0 &&
    state.students.length === 0 &&
    state.trips.length === 0 &&
    state.notifications.length === 0
  );
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function safeLat(lat: unknown, fallback = 12.9716): number {
  return typeof lat === 'number' && Number.isFinite(lat) ? clamp(lat, -90, 90) : fallback;
}

function safeLng(lng: unknown, fallback = 77.5946): number {
  return typeof lng === 'number' && Number.isFinite(lng) ? clamp(lng, -180, 180) : fallback;
}

function safeNonEmpty(val: unknown, fallback: string, maxLen: number): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return (s || fallback).slice(0, maxLen);
}

function safeBounded(val: unknown, fallback: string, maxLen: number): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.slice(0, maxLen);
}

function safeNullableStr(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val);
  return s.slice(0, maxLen);
}

function safeNullableInt(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.round(val);
}

function safeNullableNumber(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return val;
}

export async function ensureAdminDoc(fbUser: User): Promise<void> {
  if (!fbUser.emailVerified) return;
  const docPath = `admins/${fbUser.uid}`;
  const ref = doc(firestoreDb, 'admins', fbUser.uid);
  try {
    let snap;
    try {
      snap = await getDocFromServer(ref);
    } catch (readErr) {
      if (isFirestoreUnavailableError(readErr)) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        snap = await getDocFromServer(ref);
      } else {
        throw readErr;
      }
    }
    const payload = {
      uid: fbUser.uid.slice(0, 128),
      email: safeNonEmpty(fbUser.email, 'admin@school.edu', 200).toLowerCase(),
      name: safeNonEmpty(fbUser.displayName, 'School Administrator', 120),
      role: 'admin' as const,
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (isFirestoreUnavailableError(err)) {
      throw err;
    }
    // Non-admin verified users cannot write admins/{uid}; let caller inspect permission cleanly
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (!msg.includes('permission')) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
    throw err;
  }
}

export async function loadFleetSnapshotFromFirestore(): Promise<FirestoreFleetSnapshot> {
  const schoolRef = doc(firestoreDb, 'schoolConfig', 'primary');
  let schoolSnap;
  try {
    schoolSnap = await getDocFromServer(schoolRef);
  } catch (err) {
    if (isFirestoreUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.GET, 'schoolConfig/primary');
  }

  let school: SchoolConfig | null = null;
  if (schoolSnap.exists()) {
    knownExistingDocs.add('schoolConfig/primary');
    const d = schoolSnap.data() as Record<string, unknown>;
    school = {
      id: typeof d.id === 'number' ? d.id : 1,
      code: String(d.code || 'SCH-001'),
      name: String(d.name || 'My School'),
      address: String(d.address || ''),
      phone: String(d.phone || ''),
      email: String(d.email || ''),
      lat: typeof d.lat === 'number' ? d.lat : 12.9716,
      lng: typeof d.lng === 'number' ? d.lng : 77.5946,
      alertRadiusMeters: typeof d.alertRadiusMeters === 'number' ? d.alertRadiusMeters : 500,
      stopGeofenceRadiusMeters:
        typeof d.stopGeofenceRadiusMeters === 'number' ? d.stopGeofenceRadiusMeters : 50,
      pollingIntervalSec: typeof d.pollingIntervalSec === 'number' ? d.pollingIntervalSec : 10,
      osrmUrl: String(d.osrmUrl || 'https://router.project-osrm.org'),
      livePollingEnabled: typeof d.livePollingEnabled === 'boolean' ? d.livePollingEnabled : true,
      callsEnabled: typeof d.callsEnabled === 'boolean' ? d.callsEnabled : false,
      authorizedCallNumbers: String(d.authorizedCallNumbers || ''),
    };
  }

  const readCollection = async <T>(name: string): Promise<T[]> => {
    try {
      const snap = await getDocsFromServer(collection(firestoreDb, name));
      const rows: T[] = [];
      snap.forEach((docSnap) => {
        knownExistingDocs.add(`${name}/${docSnap.id}`);
        rows.push(docSnap.data() as T);
      });
      return rows;
    } catch (err) {
      if (isFirestoreUnavailableError(err)) throw err;
      handleFirestoreError(err, OperationType.LIST, name);
    }
  };

  const [drivers, buses, gpsDevices, routes, busStops, parents, students, trips, notifications] =
    await Promise.all([
      readCollection<Driver>('drivers'),
      readCollection<Bus>('buses'),
      readCollection<GpsDevice>('gpsDevices'),
      readCollection<FleetRoute>('routes'),
      readCollection<BusStop>('busStops'),
      readCollection<Parent>('parents'),
      readCollection<Student>('students'),
      readCollection<Trip>('trips'),
      readCollection<AlertNotification>('notifications'),
    ]);

  registryInitialized = true;

  const schoolCustomized = Boolean(
    school &&
      (school.name !== 'My School' ||
        Boolean(school.phone) ||
        school.address !== 'Configure school address in School Settings')
  );

  const hasData =
    schoolCustomized ||
    buses.length > 0 ||
    drivers.length > 0 ||
    gpsDevices.length > 0 ||
    routes.length > 0 ||
    busStops.length > 0 ||
    parents.length > 0 ||
    students.length > 0 ||
    trips.length > 0 ||
    notifications.length > 0;

  return {
    hasData,
    school,
    drivers: drivers.sort((a, b) => a.id - b.id),
    buses: buses.sort((a, b) => a.id - b.id),
    gpsDevices: gpsDevices.sort((a, b) => a.id - b.id),
    routes: routes.sort((a, b) => a.id - b.id),
    busStops: busStops.sort((a, b) => a.id - b.id),
    parents: parents.sort((a, b) => a.id - b.id),
    students: students.sort((a, b) => a.id - b.id),
    trips: trips.sort((a, b) => b.id - a.id),
    notifications: notifications.sort((a, b) => b.id - a.id),
  };
}

async function ensureRegistryInitialized() {
  if (registryInitialized) return;
  try {
    const schoolSnap = await getDocFromServer(doc(firestoreDb, 'schoolConfig', 'primary'));
    if (schoolSnap.exists()) {
      knownExistingDocs.add('schoolConfig/primary');
    }
    await Promise.all(
      OPERATIONAL_COLLECTIONS.map(async (colName) => {
        const snap = await getDocsFromServer(collection(firestoreDb, colName));
        snap.forEach((docSnap) => {
          knownExistingDocs.add(`${colName}/${docSnap.id}`);
        });
      })
    );
    registryInitialized = true;
  } catch (err) {
    if (isFirestoreUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.LIST, 'fleet_registry_init');
  }
}

async function upsertDocIfChanged(
  collectionName: string,
  docId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const key = `${collectionName}/${docId}`;
  const hash = JSON.stringify(payload);
  if (lastSyncedHashes.get(key) === hash) {
    return;
  }

  const ref = doc(firestoreDb, collectionName, docId);
  try {
    if (knownExistingDocs.has(key)) {
      try {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'not-found') {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          knownExistingDocs.add(key);
        } else {
          throw err;
        }
      }
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      knownExistingDocs.add(key);
    }
    lastSyncedHashes.set(key, hash);
  } catch (err) {
    if (isFirestoreUnavailableError(err)) throw err;
    handleFirestoreError(err, OperationType.WRITE, key);
  }
}

async function deleteMissingDocs(collectionName: string, activeIds: Set<string>): Promise<void> {
  const prefix = `${collectionName}/`;
  const toDelete: string[] = [];
  for (const key of knownExistingDocs) {
    if (key.startsWith(prefix)) {
      const id = key.slice(prefix.length);
      if (!activeIds.has(id)) {
        toDelete.push(id);
      }
    }
  }
  for (const id of toDelete) {
    const key = `${collectionName}/${id}`;
    try {
      await deleteDoc(doc(firestoreDb, collectionName, id));
      knownExistingDocs.delete(key);
      lastSyncedHashes.delete(key);
    } catch (err) {
      if (isFirestoreUnavailableError(err)) throw err;
      handleFirestoreError(err, OperationType.DELETE, key);
    }
  }
}

function buildAuthorizedEmailMaps(state: FleetState) {
  const parentEmailById = new Map<number, string>();
  for (const p of state.parents) {
    if (p.email) {
      parentEmailById.set(p.id, p.email.trim().toLowerCase());
    }
  }

  const emailsByBusId = new Map<number, Set<string>>();
  const emailsByRouteId = new Map<number, Set<string>>();
  const emailsByStopId = new Map<number, Set<string>>();

  const addEmail = (map: Map<number, Set<string>>, id: number | null | undefined, email?: string) => {
    if (!id || !email) return;
    let set = map.get(id);
    if (!set) {
      set = new Set<string>();
      map.set(id, set);
    }
    set.add(email);
  };

  for (const stu of state.students) {
    const email = parentEmailById.get(stu.parentId);
    if (!email) continue;
    addEmail(emailsByBusId, stu.busId, email);
    addEmail(emailsByRouteId, stu.routeId, email);
    addEmail(emailsByStopId, stu.stopId, email);
  }

  for (const bus of state.buses) {
    if (bus.routeId) {
      const busEmails = emailsByBusId.get(bus.id);
      if (busEmails) {
        for (const e of busEmails) addEmail(emailsByRouteId, bus.routeId, e);
      }
    }
  }

  return {
    parentEmailById,
    getBusEmails: (busId: number | null | undefined) =>
      busId ? Array.from(emailsByBusId.get(busId) || []).slice(0, 200) : [],
    getRouteEmails: (routeId: number, busId: number | null) => {
      const merged = new Set<string>(emailsByRouteId.get(routeId) || []);
      if (busId) {
        for (const e of emailsByBusId.get(busId) || []) merged.add(e);
      }
      return Array.from(merged).slice(0, 200);
    },
    getStopEmails: (stopId: number, routeId: number) => {
      const merged = new Set<string>(emailsByStopId.get(stopId) || []);
      for (const e of emailsByRouteId.get(routeId) || []) merged.add(e);
      return Array.from(merged).slice(0, 200);
    },
  };
}

export function syncFleetStateToFirestore(state: FleetState): Promise<void> {
  syncChain = syncChain
    .catch(() => {
      // Keep sync chain alive across errors
    })
    .then(async () => {
      const fbUser = firebaseAuth.currentUser;
      if (!fbUser || !fbUser.emailVerified) return;
      if (state.role !== 'admin') return;

      await ensureRegistryInitialized();

      const { parentEmailById, getBusEmails, getRouteEmails, getStopEmails } =
        buildAuthorizedEmailMaps(state);

      // 1. School Config
      await upsertDocIfChanged('schoolConfig', 'primary', {
        id: Math.round(state.school.id || 1),
        singletonKey: 'primary',
        code: safeNonEmpty(state.school.code, 'SCH-001', 40),
        name: safeNonEmpty(state.school.name, 'My School', 180),
        address: safeBounded(state.school.address, '', 400),
        phone: safeBounded(state.school.phone, '', 40),
        email: safeBounded(state.school.email, '', 200),
        lat: safeLat(state.school.lat),
        lng: safeLng(state.school.lng),
        alertRadiusMeters: clamp(Math.round(state.school.alertRadiusMeters || 500), 50, 10000),
        stopGeofenceRadiusMeters: clamp(
          Math.round(state.school.stopGeofenceRadiusMeters || 50),
          20,
          1000
        ),
        pollingIntervalSec: clamp(Math.round(state.school.pollingIntervalSec || 10), 5, 300),
        osrmUrl: safeNonEmpty(state.school.osrmUrl, 'https://router.project-osrm.org', 300),
        livePollingEnabled: Boolean(state.school.livePollingEnabled ?? true),
        callsEnabled: Boolean(state.school.callsEnabled ?? false),
        authorizedCallNumbers: safeBounded(state.school.authorizedCallNumbers, '', 500),
      });

      // 2. Parents
      const activeParentIds = new Set<string>();
      for (const p of state.parents) {
        const docId = String(p.id);
        activeParentIds.add(docId);
        await upsertDocIfChanged('parents', docId, {
          id: Math.round(p.id),
          name: safeNonEmpty(p.name, `Parent #${p.id}`, 120),
          phone: safeBounded(p.phone, '', 40),
          email: safeNonEmpty(p.email, `parent-${p.id}@school.edu`, 200).toLowerCase(),
          active: Boolean(p.active),
          inAppAlertsEnabled: Boolean(p.inAppAlertsEnabled),
          pushAlertsEnabled: Boolean(p.pushAlertsEnabled),
          callConsent: Boolean(p.callConsent),
        });
      }
      await deleteMissingDocs('parents', activeParentIds);

      // 3. Drivers
      const activeDriverIds = new Set<string>();
      for (const drv of state.drivers) {
        const docId = String(drv.id);
        activeDriverIds.add(docId);
        const history = Array.isArray(drv.history)
          ? drv.history.slice(0, 100).map((h) => ({
              date: safeBounded(h.date, '', 40),
              busReg: safeBounded(h.busReg, '', 40),
              note: safeBounded(h.note, '', 200),
            }))
          : [];
        await upsertDocIfChanged('drivers', docId, {
          id: Math.round(drv.id),
          name: safeNonEmpty(drv.name, `Driver #${drv.id}`, 120),
          phone: safeBounded(drv.phone, '', 40),
          licenceNo: safeNonEmpty(drv.licenceNo, `LIC-${drv.id}`, 80),
          expiryDate: safeBounded(drv.expiryDate, '2028-06-30', 80),
          assignedBusId: safeNullableInt(drv.assignedBusId),
          history,
          authorizedParentEmails: getBusEmails(drv.assignedBusId),
        });
      }
      await deleteMissingDocs('drivers', activeDriverIds);

      // 4. Buses
      const activeBusIds = new Set<string>();
      for (const b of state.buses) {
        const docId = String(b.id);
        activeBusIds.add(docId);
        await upsertDocIfChanged('buses', docId, {
          id: Math.round(b.id),
          reg: safeNonEmpty(b.reg, `BUS-${b.id}`, 40),
          name: safeNonEmpty(b.name, `Bus #${b.id}`, 140),
          capacity: clamp(Math.round(b.capacity || 36), 1, 200),
          driverId: safeNullableInt(b.driverId),
          routeId: safeNullableInt(b.routeId),
          gpsDeviceId: safeNullableInt(b.gpsDeviceId),
          authorizedParentEmails: getBusEmails(b.id),
        });
      }
      await deleteMissingDocs('buses', activeBusIds);

      // 5. GPS Devices
      const activeDeviceIds = new Set<string>();
      for (const g of state.gpsDevices) {
        const docId = String(g.id);
        activeDeviceIds.add(docId);
        const status: GpsConnectionStatus =
          g.status === 'ONLINE' || g.status === 'GPS UNAVAILABLE' ? g.status : 'OFFLINE';
        await upsertDocIfChanged('gpsDevices', docId, {
          id: Math.round(g.id),
          name: safeNonEmpty(g.name, `Tracker #${g.id}`, 140),
          androidId: safeNonEmpty(g.androidId, `DEVICE-${g.id}`, 140),
          trackerLink: safeBounded(g.trackerLink, '', 500),
          pin: safeBounded(g.pin, '', 64),
          busId: safeNullableInt(g.busId),
          driverId: safeNullableInt(g.driverId),
          status,
          lastUpdate: safeBounded(g.lastUpdate, 'Not synced yet', 140),
          lastGpsTimestamp: safeNullableStr(g.lastGpsTimestamp, 64),
          lat: safeNullableNumber(g.lat),
          lng: safeNullableNumber(g.lng),
          battery: safeNullableStr(g.battery, 40),
          isCharging: typeof g.isCharging === 'boolean' ? g.isCharging : null,
          accuracy: safeNullableStr(g.accuracy, 40),
          accuracyMeters: safeNullableNumber(g.accuracyMeters),
          isRealTrackerLive: Boolean(g.isRealTrackerLive),
        });
      }
      await deleteMissingDocs('gpsDevices', activeDeviceIds);

      // 6. Routes
      const activeRouteIds = new Set<string>();
      for (const r of state.routes) {
        const docId = String(r.id);
        activeRouteIds.add(docId);
        await upsertDocIfChanged('routes', docId, {
          id: Math.round(r.id),
          shortName: safeNonEmpty(r.shortName, r.name || `Route ${r.id}`, 80),
          name: safeNonEmpty(r.name, `Route #${r.id}`, 200),
          busId: safeNullableInt(r.busId),
          authorizedParentEmails: getRouteEmails(r.id, r.busId),
        });
      }
      await deleteMissingDocs('routes', activeRouteIds);

      // 7. Bus Stops
      const activeStopIds = new Set<string>();
      for (const st of state.busStops) {
        const docId = String(st.id);
        activeStopIds.add(docId);
        await upsertDocIfChanged('busStops', docId, {
          id: Math.round(st.id),
          name: safeNonEmpty(st.name, `Stop #${st.id}`, 180),
          routeId: Math.max(1, Math.round(st.routeId)),
          pickupTime: safeNonEmpty(st.pickupTime, '07:00 AM', 40),
          dropOffTime: safeNullableStr(st.dropOffTime, 40),
          lat: safeLat(st.lat, state.school.lat),
          lng: safeLng(st.lng, state.school.lng),
          stopOrder: clamp(Math.round(st.stopOrder || 1), 1, 500),
          authorizedParentEmails: getStopEmails(st.id, st.routeId),
        });
      }
      await deleteMissingDocs('busStops', activeStopIds);

      // 8. Students
      const activeStudentIds = new Set<string>();
      for (const s of state.students) {
        const docId = String(s.id);
        activeStudentIds.add(docId);
        const parentEmail = parentEmailById.get(s.parentId) || `parent-${s.parentId}@school.edu`;
        await upsertDocIfChanged('students', docId, {
          id: Math.round(s.id),
          admissionNo: safeNonEmpty(s.admissionNo, `ADM-${s.id}`, 64),
          name: safeNonEmpty(s.name, `Student #${s.id}`, 120),
          className: safeNonEmpty(s.className, 'Grade 1', 64),
          homeAddress: safeBounded(s.homeAddress, '', 400),
          homeLat: safeLat(s.homeLat, state.school.lat),
          homeLng: safeLng(s.homeLng, state.school.lng),
          pickupAddress: safeBounded(s.pickupAddress, '', 400),
          pickupLat: safeLat(s.pickupLat, s.homeLat ?? state.school.lat),
          pickupLng: safeLng(s.pickupLng, s.homeLng ?? state.school.lng),
          parentId: Math.max(1, Math.round(s.parentId)),
          parentEmail: safeNonEmpty(parentEmail, `parent-${s.parentId}@school.edu`, 200),
          busId: safeNullableInt(s.busId),
          routeId: safeNullableInt(s.routeId),
          stopId: safeNullableInt(s.stopId),
        });
      }
      await deleteMissingDocs('students', activeStudentIds);

      // 9. Trips
      const activeTripIds = new Set<string>();
      for (const t of state.trips) {
        const docId = String(t.id);
        activeTripIds.add(docId);
        const validStartLoc =
          t.startLocation &&
          typeof t.startLocation.lat === 'number' &&
          typeof t.startLocation.lng === 'number' &&
          Number.isFinite(t.startLocation.lat) &&
          Number.isFinite(t.startLocation.lng) &&
          Math.abs(t.startLocation.lat) <= 90 &&
          Math.abs(t.startLocation.lng) <= 180
            ? { lat: t.startLocation.lat, lng: t.startLocation.lng }
            : null;
        const pickedUpStudentIds = Array.isArray(t.pickedUpStudentIds)
          ? t.pickedUpStudentIds
              .filter((id) => typeof id === 'number' && Number.isInteger(id) && id > 0)
              .slice(0, 500)
          : [];
        const droppedOffStudentIds = Array.isArray(t.droppedOffStudentIds)
          ? t.droppedOffStudentIds
              .filter((id) => typeof id === 'number' && Number.isInteger(id) && id > 0)
              .slice(0, 500)
          : [];
        await upsertDocIfChanged('trips', docId, {
          id: Math.round(t.id),
          tripCode: safeNonEmpty(t.tripCode, `TR-${t.id}`, 64),
          shift: t.shift === 'Afternoon' ? 'Afternoon' : 'Morning',
          busId: Math.max(1, Math.round(t.busId)),
          driverId: safeNullableInt(t.driverId),
          routeId: safeNullableInt(t.routeId),
          status:
            t.status === 'ACTIVE' || t.status === 'COMPLETED' || t.status === 'CANCELLED'
              ? t.status
              : 'SCHEDULED',
          startedAt: safeNonEmpty(t.startedAt, '00:00:00', 40),
          endedAt: safeNullableStr(t.endedAt, 40),
          arrivalAlertSent: Boolean(t.arrivalAlertSent),
          lastProximityStatus: safeNonEmpty(t.lastProximityStatus, 'FAR FROM SCHOOL', 64),
          lastDistanceMeters: safeNullableInt(t.lastDistanceMeters),
          startLocation: validStartLoc,
          pickedUpStudentIds,
          droppedOffStudentIds,
          authorizedParentEmails: getBusEmails(t.busId),
        });
      }
      await deleteMissingDocs('trips', activeTripIds);

      // 10. Notifications (sync latest 150 to keep storage tidy & within limits)
      const activeNotifIds = new Set<string>();
      for (const n of state.notifications.slice(0, 150)) {
        const docId = String(n.id);
        activeNotifIds.add(docId);
        const parentEmail = n.parentId ? parentEmailById.get(n.parentId) || null : null;
        await upsertDocIfChanged('notifications', docId, {
          id: Math.round(n.id),
          audience: n.audience === 'parent' ? 'parent' : 'admin',
          parentId: safeNullableInt(n.parentId),
          parentEmail: safeNullableStr(parentEmail, 200),
          studentId: safeNullableInt(n.studentId),
          tripId: safeNullableInt(n.tripId),
          busId: safeNullableInt(n.busId),
          type:
            n.type === 'approaching' ||
            n.type === 'gps_off' ||
            n.type === 'licence' ||
            n.type === 'stop'
              ? n.type
              : 'trip',
          title: safeNonEmpty(n.title, 'NEXVIA Alert', 240),
          message: safeNonEmpty(n.message, 'Alert update', 2000),
          busReg: safeNullableStr(n.busReg, 64),
          busLocationText: safeNullableStr(n.busLocationText, 240),
          distanceMeters: safeNullableInt(n.distanceMeters),
          etaMinutes: safeNullableInt(n.etaMinutes),
          channelInApp: Boolean(n.channelInApp),
          channelPush: Boolean(n.channelPush),
          channelCall: Boolean(n.channelCall),
          callStatus: safeNullableStr(n.callStatus, 64),
          timestamp: safeNonEmpty(n.timestamp, '00:00:00', 80),
          read: Boolean(n.read),
        });
      }
      await deleteMissingDocs('notifications', activeNotifIds);
    });

  return syncChain;
}
