import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import {
  onAuthStateChanged,
  signInWithPopup,
  getRedirectResult,
  signOut,
  type User
} from 'firebase/auth';
import {
  firebaseAuth,
  googleAuthProvider,
  isFirestoreUnavailableError,
  testFirestoreConnection,
} from '../lib/firebase';
import {
  ensureAdminDoc,
  isServerStateEmpty,
  loadFleetSnapshotFromFirestore,
  resetFirestoreSyncCache,
  syncFleetStateToFirestore,
} from '../lib/firestoreSync';
import { apiUrl, SOCKET_BASE_URL } from '../lib/api';
import {
  AlertNotification,
  CombinedBusRouteData,
  FleetState,
  GpsConnectionStatus,
  PageId,
  ProximityStatus,
  ResolvedTrackerLocation,
  SchoolConfig,
  SessionUser,
  TripStatus,
  VrpBusPlan,
  VrpOptimizationResult,
} from '../types/fleet';

interface FleetContextValue {
  state: FleetState | null;
  loading: boolean;
  user: SessionUser | null;
  socketConnected: boolean;
  currentPage: PageId;
  setCurrentPage: (page: PageId) => void;
  selectedBusId: number | null;
  setSelectedBusId: (busId: number | null) => void;
  focusBusTrigger: number;
  triggerFocusBus: (busId?: number | null) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  dismissToast: () => void;
  urgentAlert: AlertNotification | null;
  dismissUrgentAlert: () => void;
  onlineAlert: AlertNotification | null;
  dismissOnlineAlert: () => void;
  fleetRevision: number;
  adminPasswordRequired: boolean;
  hasCustomAdminPassword: boolean;
  envPasscodeActive: boolean;
  publicSchoolName: string | null;
  cloudSyncConnected: boolean;
  cloudSyncBusy: boolean;
  cloudSyncEmail: string | null;
  cloudSyncError: string | null;
  connectCloudSync: () => Promise<{ ok: boolean; error?: string }>;
  refreshState: () => Promise<void>;
  // Auth
  loginAsAdmin: (email?: string, password?: string) => Promise<{ ok: boolean; error?: string }>;
  setupAdminAccount: (
    email: string,
    password: string,
    name?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  updateAdminCredentials: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  loginAsParent: (email: string, phone?: string) => Promise<{ ok: boolean; error?: string }>;
  loginWithGoogle: (preferredRole?: 'admin' | 'parent') => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  // Single-School Settings & Fleet Actions
  updateSchoolConfig: (payload: Partial<SchoolConfig>) => Promise<boolean>;
  addBus: (payload: {
    reg: string;
    name: string;
    capacity: number;
    driverId?: number | null;
    routeId?: number | null;
    gpsDeviceId?: number | null;
  }) => Promise<boolean>;
  updateBus: (
    busId: number,
    payload: {
      reg: string;
      name: string;
      capacity: number;
      driverId?: number | null;
      routeId?: number | null;
      gpsDeviceId?: number | null;
    }
  ) => Promise<boolean>;
  deleteBus: (busId: number, deleteGps?: boolean) => Promise<boolean>;
  addDriver: (payload: {
    name: string;
    phone: string;
    licenceNo: string;
    expiryDate: string;
    assignedBusId?: number | null;
  }) => Promise<boolean>;
  updateDriver: (
    driverId: number,
    payload: {
      name: string;
      phone: string;
      licenceNo: string;
      expiryDate: string;
      assignedBusId?: number | null;
    }
  ) => Promise<boolean>;
  deleteDriver: (driverId: number) => Promise<boolean>;
  reassignDriverBus: (driverId: number, newBusId: number | null, note: string) => Promise<boolean>;
  resolveTrackerLink: (trackerLink: string, pin: string) => Promise<ResolvedTrackerLocation>;
  refreshGpsDevice: (deviceId: number) => Promise<boolean>;
  updateGpsStatus: (deviceId: number, status: GpsConnectionStatus) => Promise<boolean>;
  updateGpsDevice: (
    deviceId: number,
    payload: {
      name?: string;
      androidId?: string;
      trackerLink?: string;
      pin?: string;
      busId?: number | null;
      driverId?: number | null;
    }
  ) => Promise<boolean>;
  deleteGpsDevice: (deviceId: number) => Promise<boolean>;
  assignGpsDevice: (
    deviceId: number,
    busId: number | null,
    driverId: number | null
  ) => Promise<boolean>;
  trackPhoneLive: (payload: {
    trackerLink: string;
    pin: string;
    busId?: number | null;
    driverId?: number | null;
    name?: string;
  }) => Promise<{
    ok: boolean;
    busId?: number;
    error?: string;
    resolved?: ResolvedTrackerLocation;
  }>;
  sendBusGpsTelemetry: (
    busId: number,
    lat: number,
    lng: number
  ) => Promise<{ ok: boolean; proximityStatus?: ProximityStatus; distanceMeters?: number | null }>;
  addRoute: (payload: { name: string; shortName?: string; busId?: number | null }) => Promise<number | null>;
  updateRoute: (
    routeId: number,
    payload: { name: string; shortName?: string; busId?: number | null }
  ) => Promise<boolean>;
  deleteRoute: (routeId: number) => Promise<boolean>;
  addBusStop: (payload: {
    name: string;
    routeId: number;
    pickupTime: string;
    dropOffTime?: string | null;
    lat: number;
    lng: number;
    stopOrder?: number;
  }) => Promise<boolean>;
  updateBusStop: (
    stopId: number,
    payload: {
      name: string;
      routeId: number;
      pickupTime: string;
      dropOffTime?: string | null;
      lat: number;
      lng: number;
      stopOrder?: number;
    }
  ) => Promise<boolean>;
  deleteBusStop: (stopId: number) => Promise<boolean>;
  addStudent: (payload: {
    admissionNo: string;
    name: string;
    className: string;
    homeAddress: string;
    homeLat: number;
    homeLng: number;
    pickupAddress: string;
    pickupLat: number;
    pickupLng: number;
    parentId: number;
    busId?: number | null;
    stopId?: number | null;
  }) => Promise<boolean>;
  updateStudent: (
    studentId: number,
    payload: {
      admissionNo: string;
      name: string;
      className: string;
      homeAddress: string;
      homeLat: number;
      homeLng: number;
      pickupAddress?: string;
      pickupLat?: number;
      pickupLng?: number;
      parentId: number;
      busId?: number | null;
      stopId?: number | null;
    }
  ) => Promise<boolean>;
  deleteStudent: (studentId: number) => Promise<boolean>;
  addParent: (payload: {
    name: string;
    phone: string;
    email: string;
    inAppAlertsEnabled?: boolean;
    pushAlertsEnabled?: boolean;
    callConsent?: boolean;
  }) => Promise<boolean>;
  updateParentPreferences: (
    parentId: number,
    payload: {
      name?: string;
      phone?: string;
      email?: string;
      active?: boolean;
      inAppAlertsEnabled?: boolean;
      pushAlertsEnabled?: boolean;
      callConsent?: boolean;
    }
  ) => Promise<boolean>;
  deleteParent: (parentId: number) => Promise<boolean>;
  addTrip: (payload: {
    shift: 'Morning' | 'Afternoon';
    busId: number;
    status?: TripStatus;
  }) => Promise<boolean>;
  updateTrip: (
    tripId: number,
    payload: {
      tripCode?: string;
      shift: 'Morning' | 'Afternoon';
      busId: number;
      driverId?: number | null;
      routeId?: number | null;
      status: TripStatus;
    }
  ) => Promise<boolean>;
  deleteTrip: (tripId: number) => Promise<boolean>;
  updateTripStatus: (tripId: number, status: TripStatus) => Promise<boolean>;
  getCombinedBusRoute: (
    busId: number,
    mode?: 'pickup' | 'dropoff'
  ) => Promise<CombinedBusRouteData | null>;
  vrpOptimization: VrpOptimizationResult | null;
  vrpLoading: boolean;
  vrpApplying: boolean;
  optimizePickupRoutes: (
    scope: 'bus' | 'fleet',
    busId?: number | null
  ) => Promise<{ ok: boolean; error?: string; result?: VrpOptimizationResult }>;
  applyOptimizedRoutes: (plans: VrpBusPlan[]) => Promise<boolean>;
  clearVrpOptimization: () => void;
  confirmStudentPickup: (
    tripId: number,
    studentIds: number[],
    collected: boolean
  ) => Promise<boolean>;
  confirmStudentDropOff: (
    tripId: number,
    studentIds: number[],
    droppedOff: boolean
  ) => Promise<boolean>;
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (id: number) => Promise<boolean>;
  clearNotifications: (readOnly?: boolean) => Promise<boolean>;
  resetDemoData: () => Promise<void>;
}

const FleetContext = createContext<FleetContextValue | null>(null);

export const FleetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [state, setState] = useState<FleetState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [socketConnected, setSocketConnected] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<PageId>('dashboard');
  const [selectedBusId, setSelectedBusId] = useState<number | null>(null);
  const [focusBusTrigger, setFocusBusTrigger] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [urgentAlert, setUrgentAlert] = useState<AlertNotification | null>(null);
  const [onlineAlert, setOnlineAlert] = useState<AlertNotification | null>(null);
  const [fleetRevision, setFleetRevision] = useState<number>(0);
  const [adminPasswordRequired, setAdminPasswordRequired] = useState<boolean>(false);
  const [hasCustomAdminPassword, setHasCustomAdminPassword] = useState<boolean>(false);
  const [envPasscodeActive, setEnvPasscodeActive] = useState<boolean>(false);
  const [publicSchoolName, setPublicSchoolName] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(firebaseAuth.currentUser);
  const [cloudSyncConnected, setCloudSyncConnected] = useState<boolean>(false);
  const [cloudSyncBusy, setCloudSyncBusy] = useState<boolean>(false);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudReconcileNonce, setCloudReconcileNonce] = useState<number>(0);
  const [vrpOptimization, setVrpOptimization] = useState<VrpOptimizationResult | null>(null);
  const [vrpLoading, setVrpLoading] = useState<boolean>(false);
  const [vrpApplying, setVrpApplying] = useState<boolean>(false);

  const socketRef = useRef<Socket | null>(null);
  const stateRef = useRef<FleetState | null>(null);
  stateRef.current = state;
  const userRef = useRef<SessionUser | null>(null);
  userRef.current = user;
  const urgentAlertRef = useRef<AlertNotification | null>(null);
  urgentAlertRef.current = urgentAlert;
  const toastTimerRef = useRef<number | null>(null);
  const onlineAlertTimerRef = useRef<number | null>(null);
  const cloudReconciledKeyRef = useRef<string | null>(null);
  const explicitResetRef = useRef<boolean>(false);
  const surfacedAlertIdsRef = useRef<Set<number>>(new Set());
  const cloudRetryCountRef = useRef<number>(0);
  const cloudRetryTimerRef = useRef<number | null>(null);
  const refreshInFlightRef = useRef<Promise<{ token: string; user: SessionUser } | null> | null>(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(null);
  }, []);

  const dismissUrgentAlert = useCallback(() => {
    setUrgentAlert(null);
  }, []);

  const dismissOnlineAlert = useCallback(() => {
    if (onlineAlertTimerRef.current !== null) {
      window.clearTimeout(onlineAlertTimerRef.current);
      onlineAlertTimerRef.current = null;
    }
    setOnlineAlert(null);
  }, []);

  const triggerOnlineAlert = useCallback((notif: AlertNotification) => {
    if (onlineAlertTimerRef.current !== null) {
      window.clearTimeout(onlineAlertTimerRef.current);
    }
    setOnlineAlert(notif);
    onlineAlertTimerRef.current = window.setTimeout(() => {
      setOnlineAlert(null);
      onlineAlertTimerRef.current = null;
    }, 8000);
  }, []);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 6000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (onlineAlertTimerRef.current !== null) window.clearTimeout(onlineAlertTimerRef.current);
    };
  }, []);

  


  const refreshAccessSession = useCallback(async (): Promise<{
    token: string;
    user: SessionUser;
  } | null> => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }
    const task = (async () => {
      try {
        const res = await fetch(apiUrl('/api/auth/refresh'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          ok?: boolean;
          token?: string;
          user?: SessionUser;
        };
        if (!data.ok || !data.token || !data.user) return null;
        setAuthToken(data.token);
        setUser(data.user);
        return { token: data.token, user: data.user };
      } catch {
        return null;
      } finally {
        refreshInFlightRef.current = null;
      }
    })();
    refreshInFlightRef.current = task;
    return task;
  }, []);

  const safeNetworkFetch = useCallback(
    async (input: string, init: RequestInit): Promise<Response> => {
      try {
        return await fetch(input, init);
      } catch {
        // Retry once after a brief pause in case the dev server or network connection was cycling
        await new Promise((resolve) => window.setTimeout(resolve, 350));
        try {
          return await fetch(input, init);
        } catch {
          return new Response(
            JSON.stringify({
              ok: false,
              error: 'Unable to reach the NEXVIA server. Please try again.',
            }),
            {
              status: 503,
              statusText: 'Service Unavailable',
              headers: { 'Content-Type': 'application/json' },
            }
          );
        }
      }
    },
    []
  );

  const apiFetch = useCallback(
    async (url: string, options: RequestInit = {}, overrideToken?: string) => {
      const token = overrideToken ?? authToken;
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (!headers.has('X-Requested-With')) {
        headers.set('X-Requested-With', 'XMLHttpRequest');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await safeNetworkFetch(apiUrl(url), {
        ...options,
        credentials: 'include',
        headers,
      });
      if (res.status === 401 && !overrideToken) {
        const refreshed = await refreshAccessSession();
        if (refreshed) {
          const retryHeaders = new Headers(options.headers || {});
          if (!retryHeaders.has('Content-Type') && options.body) {
            retryHeaders.set('Content-Type', 'application/json');
          }
          if (!retryHeaders.has('X-Requested-With')) {
            retryHeaders.set('X-Requested-With', 'XMLHttpRequest');
          }
          retryHeaders.set('Authorization', `Bearer ${refreshed.token}`);
          return safeNetworkFetch(apiUrl(url), {
            ...options,
            credentials: 'include',
            headers: retryHeaders,
          });
        }
        if (user?.role === 'admin' && !adminPasswordRequired) {
          try {
            const reAuth = await safeNetworkFetch(apiUrl('/api/auth/login'), {
              method: 'POST',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
              },
              body: JSON.stringify({ role: 'admin', email: user.email }),
            });
            const reData = (await reAuth.json().catch(() => ({}))) as {
              ok?: boolean;
              token?: string;
              user?: SessionUser;
            };
            if (reAuth.ok && reData.ok && reData.token) {
              setAuthToken(reData.token);
              if (reData.user) setUser(reData.user);
              const retryHeaders = new Headers(options.headers || {});
              if (!retryHeaders.has('Content-Type') && options.body) {
                retryHeaders.set('Content-Type', 'application/json');
              }
              if (!retryHeaders.has('X-Requested-With')) {
                retryHeaders.set('X-Requested-With', 'XMLHttpRequest');
              }
              retryHeaders.set('Authorization', `Bearer ${reData.token}`);
              return safeNetworkFetch(apiUrl(url), {
                ...options,
                credentials: 'include',
                headers: retryHeaders,
              });
            }
          } catch {
            // Fall through to original 401 response
          }
        }
        if (user) {
          setAuthToken(null);
          setUser(null);
          setState(null);
          setCurrentPage('login');
        }
      }
      return res;
    },
    [authToken, user, adminPasswordRequired, refreshAccessSession, safeNetworkFetch]
  );

  const fetchStateWithToken = useCallback(async (token: string) => {
    let res: Response;
    try {
      res = await safeNetworkFetch(apiUrl('/api/fleet/state'), {
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
    } catch {
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as ({ ok: boolean } & FleetState) | null;
    if (!data || !data.ok) return null;
    setState({
      role: data.role,
      school: data.school,
      callServiceStatus: data.callServiceStatus,
      parent: data.parent,
      buses: data.buses || [],
      drivers: data.drivers || [],
      gpsDevices: data.gpsDevices || [],
      routes: data.routes || [],
      busStops: data.busStops || [],
      students: data.students || [],
      parents: data.parents || [],
      trips: data.trips || [],
      notifications: data.notifications || [],
    });
    setSelectedBusId((prev) => prev ?? data.buses?.[0]?.id ?? null);
    setFleetRevision((v) => v + 1);
    if (data.role === 'admin' && Array.isArray(data.notifications)) {
      const devices = data.gpsDevices || [];
      const latestOnlineNotif = data.notifications.find(
        (n) => !n.read && n.type === 'trip' && n.title.startsWith('GPS Location Online')
      );
      const latestOfflineNotif = data.notifications.find(
        (n) => !n.read && n.type === 'gps_off'
      );
      if (latestOnlineNotif && !surfacedAlertIdsRef.current.has(latestOnlineNotif.id)) {
        const matchedDev = latestOnlineNotif.busId
          ? devices.find((d) => d.busId === latestOnlineNotif.busId)
          : devices.find((d) => d.status === 'ONLINE');
        const supersededByOffline = data.notifications.some(
          (n) =>
            n.type === 'gps_off' &&
            n.id > latestOnlineNotif.id &&
            (!latestOnlineNotif.busId || n.busId === latestOnlineNotif.busId)
        );
        if (
          !supersededByOffline &&
          matchedDev?.status === 'ONLINE'
        ) {
          surfacedAlertIdsRef.current.add(latestOnlineNotif.id);
          triggerOnlineAlert(latestOnlineNotif);
        }
      }
      if (latestOfflineNotif && !surfacedAlertIdsRef.current.has(latestOfflineNotif.id)) {
        const matchedDev = latestOfflineNotif.busId
          ? devices.find((d) => d.busId === latestOfflineNotif.busId)
          : undefined;
        if (!matchedDev || matchedDev.status !== 'ONLINE') {
          surfacedAlertIdsRef.current.add(latestOfflineNotif.id);
          setUrgentAlert(latestOfflineNotif);
        }
      }
    }
    return data;
  }, [safeNetworkFetch, triggerOnlineAlert]);

  const refreshState = useCallback(async () => {
    if (!authToken) return;
    await fetchStateWithToken(authToken);
  }, [authToken, fetchStateWithToken]);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/auth/status'), {
        credentials: 'include',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        ok?: boolean;
        hasAdminPassword?: boolean;
        hasCustomAdminPassword?: boolean;
        envPasscodeActive?: boolean;
        schoolName?: string;
      };
      if (data.ok) {
        setAdminPasswordRequired(Boolean(data.hasAdminPassword));
        setHasCustomAdminPassword(Boolean(data.hasCustomAdminPassword));
        setEnvPasscodeActive(Boolean(data.envPasscodeActive));
        if (data.schoolName) setPublicSchoolName(data.schoolName);
        return data;
      }
    } catch {
      // Ignore auth status fetch error
    }
    return null;
  }, []);

  const loginAsAdmin = useCallback(
    async (email?: string, password?: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(apiUrl('/api/auth/login'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ role: 'admin', email, password }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          token?: string;
          user?: SessionUser;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Admin login failed.' };
        }
        setAuthToken(data.token);
        setUser(data.user);
        setSelectedBusId(null);
        await fetchStateWithToken(data.token);
        setCurrentPage('dashboard');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach the NEXVIA server. Please try again.' };
      }
    },
    [fetchStateWithToken]
  );

  const setupAdminAccount = useCallback(
    async (
      email: string,
      password: string,
      name?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(apiUrl('/api/auth/admin/setup'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ email, password, name }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          token?: string;
          user?: SessionUser;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Could not save administrator credentials.' };
        }
        setAdminPasswordRequired(true);
        setHasCustomAdminPassword(true);
        setAuthToken(data.token);
        setUser(data.user);
        setSelectedBusId(null);
        await fetchStateWithToken(data.token);
        setCurrentPage('dashboard');
        showToast('Administrator password configured and signed in.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach the NEXVIA server. Please try again.' };
      }
    },
    [fetchStateWithToken, showToast]
  );

  const updateAdminCredentials = useCallback(
    async (email: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await apiFetch('/api/auth/admin/password', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          email?: string;
          hasCustomAdminPassword?: boolean;
          token?: string;
          user?: SessionUser;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || 'Could not update administrator credentials.' };
        }
        setAdminPasswordRequired(true);
        setHasCustomAdminPassword(true);
        if (data.token) {
          setAuthToken(data.token);
        }
        if (data.user) {
          setUser(data.user);
        } else if (data.email) {
          setUser((prev) => (prev && prev.role === 'admin' ? { ...prev, email: data.email! } : prev));
        }
        await (data.token ? fetchStateWithToken(data.token) : refreshState());
        showToast('Manual administrator email & password saved.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach the NEXVIA server. Please try again.' };
      }
    },
    [apiFetch, fetchStateWithToken, refreshState, showToast]
  );

  const loginAsParent = useCallback(
    async (email: string, phone?: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const res = await fetch(apiUrl('/api/auth/login'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ role: 'parent', email, phone }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          token?: string;
          user?: SessionUser;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Parent login failed.' };
        }
        setAuthToken(data.token);
        setUser(data.user);
        setSelectedBusId(null);
        await fetchStateWithToken(data.token);
        setCurrentPage('parent-portal');
        showToast(`Signed in as Parent: ${data.user.name}`);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach the NEXVIA server during parent login.' };
      }
    },
    [fetchStateWithToken, showToast]
  );

  const loginWithGoogle = useCallback(
    async (preferredRole: 'admin' | 'parent' = 'admin'): Promise<{ ok: boolean; error?: string }> => {
      try {
        const cred = await signInWithPopup(firebaseAuth, googleAuthProvider);
        const idToken = await cred.user.getIdToken();
        const res = await fetch(apiUrl('/api/auth/google'), {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ idToken, preferredRole }),
        });
        const data = (await res.json()) as {
          ok: boolean;
          token?: string;
          user?: SessionUser;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Google sign-in failed.' };
        }
        setAuthToken(data.token);
        setUser(data.user);
        setSelectedBusId(null);
        await fetchStateWithToken(data.token);
        setCurrentPage(data.user.role === 'parent' ? 'parent-portal' : 'dashboard');
        showToast(`Signed in via Google as ${data.user.name}`);
        return { ok: true };
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : '';
        const lower = rawMsg.toLowerCase();
        if (
          lower.includes('failed to fetch') ||
          lower.includes('network-request-failed') ||
          lower.includes('popup-blocked') ||
          lower.includes('unauthorized-domain') ||
          lower.includes('operation-not-supported')
        ) {
          return {
            ok: false,
            error:
              'Google popup sign-in is blocked or unavailable in this embedded preview. Please use the Email Sign-In option above, or open the app in a separate browser tab.',
          };
        }
        if (lower.includes('popup-closed-by-user') || lower.includes('cancelled-popup-request')) {
          return { ok: false, error: 'Google sign-in popup was closed before completing.' };
        }
        return { ok: false, error: rawMsg || 'Google sign-in cancelled or failed.' };
      }
    },
    [fetchStateWithToken, showToast]
  );


  const connectCloudSync = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      setCloudSyncBusy(true);
      setCloudSyncError(null);

      const existing = firebaseAuth.currentUser;
      const needsAccountSwitch = Boolean(
        cloudSyncError && cloudSyncError.toLowerCase().includes('permission')
      );
      if (existing && existing.emailVerified && !needsAccountSwitch) {
        setFirebaseUser(existing);
        cloudRetryCountRef.current = 0;
        cloudReconciledKeyRef.current = null;
        setCloudReconcileNonce((n) => n + 1);
        return { ok: true };
      }

      googleAuthProvider.setCustomParameters({
        prompt: 'select_account',
      });

      const cred = await signInWithPopup(firebaseAuth, googleAuthProvider);
      setFirebaseUser(cred.user);
      cloudReconciledKeyRef.current = null;
      setCloudReconcileNonce((n) => n + 1);
      showToast(`Connected Cloud Sync as ${cred.user.email || 'Google Admin'}`);
      return { ok: true };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const lower = rawMsg.toLowerCase();
      let msg = rawMsg || 'Could not complete Google Cloud Sync authentication.';
      if (
        lower.includes('popup-blocked') ||
        lower.includes('unauthorized-domain') ||
        lower.includes('operation-not-supported')
      ) {
        msg =
          'Google sign-in popup was blocked in this preview frame. Please allow popups or open NEXVIA in a separate browser tab and click Enable Cloud Sync.';
      } else if (
        lower.includes('popup-closed-by-user') ||
        lower.includes('cancelled-popup-request')
      ) {
        msg = 'Google Cloud Sync sign-in popup was closed before completing.';
      }
      setCloudSyncError(msg);
      showToast(msg);
      return { ok: false, error: msg };
    } finally {
      setCloudSyncBusy(false);
    }
  }, [cloudSyncError, showToast]);

  const logout = useCallback(async () => {
    const currentToken = authToken;
    try {
      await fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
        },
      });
    } catch {
      // Proceed with local logout even if network fails
    }
    signOut(firebaseAuth).catch(() => {});
    resetFirestoreSyncCache();
    cloudReconciledKeyRef.current = null;
    cloudRetryCountRef.current = 0;
    if (cloudRetryTimerRef.current !== null) {
      window.clearTimeout(cloudRetryTimerRef.current);
      cloudRetryTimerRef.current = null;
    }
    setCloudSyncConnected(false);
    setCloudSyncError(null);
    setFirebaseUser(null);
    setAuthToken(null);
    setUser(null);
    setState(null);
    setVrpOptimization(null);
    setUrgentAlert(null);
    surfacedAlertIdsRef.current.clear();
    dismissOnlineAlert();
    dismissToast();
    setCurrentPage('login');
    refreshAuthStatus().catch(() => {});
  }, [authToken, dismissOnlineAlert, dismissToast, refreshAuthStatus]);

  // Keep Firebase Auth state synchronized across reloads/restarts
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setCloudSyncConnected(false);
        setCloudSyncError(null);
        cloudReconciledKeyRef.current = null;
        resetFirestoreSyncCache();
      }
    });
    return () => unsubscribe();
  }, []);
useEffect(() => {
  let active = true;

  getRedirectResult(firebaseAuth)
    .then((result) => {
      if (!active || !result) return;

      setFirebaseUser(result.user);
      cloudReconciledKeyRef.current = null;
      setCloudReconcileNonce((n) => n + 1);

      showToast(
        `Connected Cloud Sync as ${result.user.email || 'Google Admin'}`
      );
    })
    .catch((err) => {
      if (!active) return;

      const msg =
        err instanceof Error
          ? err.message
          : 'Google Cloud Sync authentication failed.';

      setCloudSyncError(msg);
      showToast(msg);
    });

  return () => {
    active = false;
  };
}, [showToast]);
  const hasLoadedState = Boolean(state);

  // Reconcile Express server database with Cloud Firestore on Admin sign-in / reopen
  useEffect(() => {
    if (!authToken || !user || user.role !== 'admin' || !hasLoadedState) return;
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setCloudSyncConnected(false);
      return;
    }

    const reconcileKey = `${firebaseUser.uid}:${authToken.slice(0, 12)}:${cloudReconcileNonce}`;
    if (cloudReconciledKeyRef.current === reconcileKey) return;

    let cancelled = false;
    (async () => {
      try {
        setCloudSyncBusy(true);
        setCloudSyncError(null);
        await testFirestoreConnection();
        await ensureAdminDoc(firebaseUser);
        const snapshot = await loadFleetSnapshotFromFirestore();
        if (cancelled) return;

        const currentState = stateRef.current;
        if (!currentState) return;

        if (isServerStateEmpty(currentState) && snapshot.hasData) {
          const hydrateRes = await apiFetch('/api/fleet/hydrate', {
            method: 'POST',
            body: JSON.stringify({
              school: snapshot.school,
              drivers: snapshot.drivers,
              buses: snapshot.buses,
              gpsDevices: snapshot.gpsDevices,
              routes: snapshot.routes,
              busStops: snapshot.busStops,
              parents: snapshot.parents,
              students: snapshot.students,
              trips: snapshot.trips,
              notifications: snapshot.notifications,
            }),
          });
          if (hydrateRes.ok && !cancelled) {
            await fetchStateWithToken(authToken);
            showToast('Restored saved school & fleet data from Cloud Firestore.');
          }
        } else {
          await syncFleetStateToFirestore(currentState);
        }

        if (!cancelled) {
          cloudRetryCountRef.current = 0;
          cloudReconciledKeyRef.current = reconcileKey;
          setCloudSyncConnected(true);
          setCloudSyncError(null);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
        let readable = msg;
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed?.error) readable = parsed.error;
        } catch {
          // Plain error
        }
        const transientOffline = isFirestoreUnavailableError(err) || isFirestoreUnavailableError(readable);
        console.warn('Firestore reconciliation error:', readable);
        if (!cancelled) {
          setCloudSyncConnected(false);
          if (transientOffline) {
            setCloudSyncError('Cloud Firestore is temporarily unreachable. Retrying automatically...');
            if (cloudRetryCountRef.current < 3) {
              cloudRetryCountRef.current += 1;
              if (cloudRetryTimerRef.current !== null) {
                window.clearTimeout(cloudRetryTimerRef.current);
              }
              cloudRetryTimerRef.current = window.setTimeout(() => {
                cloudRetryTimerRef.current = null;
                setCloudReconcileNonce((n) => n + 1);
              }, 5000 * cloudRetryCountRef.current);
            }
          } else {
            setCloudSyncError(
              readable.includes('permission')
                ? `Signed-in Google account (${firebaseUser.email}) does not have Firestore Admin permission. Sign in with krarpitha812@gmail.com.`
                : readable
            );
            showToast('Cloud sync failed: ' + readable);
          }
        }
      } finally {
        if (!cancelled) {
          setCloudSyncBusy(false);
        }
      }
    })();

    const handleOnline = () => {
      cloudRetryCountRef.current = 0;
      cloudReconciledKeyRef.current = null;
      setCloudReconcileNonce((n) => n + 1);
    };
    window.addEventListener('online', handleOnline);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      if (cloudRetryTimerRef.current !== null) {
        window.clearTimeout(cloudRetryTimerRef.current);
        cloudRetryTimerRef.current = null;
      }
    };
  }, [
    authToken,
    user,
    hasLoadedState,
    firebaseUser,
    cloudReconcileNonce,
    apiFetch,
    fetchStateWithToken,
    showToast,
  ]);

  // Automatically persist ongoing Admin fleet & telemetry changes to Cloud Firestore
  useEffect(() => {
    if (!cloudSyncConnected || !user || user.role !== 'admin' || !state) return;
    if (!cloudReconciledKeyRef.current) return;

    // Never overwrite Cloud Firestore with a freshly wiped server unless explicitly reset by Admin
    if (isServerStateEmpty(state) && !explicitResetRef.current) return;

    const timer = window.setTimeout(() => {
      explicitResetRef.current = false;
      syncFleetStateToFirestore(state).catch((err) => {
        if (isFirestoreUnavailableError(err)) {
          console.warn('Background Firestore sync skipped while offline; will resync when online.');
        } else {
          console.warn('Background Firestore sync warning:', err);
        }
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [cloudSyncConnected, user, state]);

  // Initial bootstrap: restore persistent HTTP-only cookie / refresh session before showing login
  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const status = await refreshAuthStatus();
      let restored: { token: string; user: SessionUser } | null = null;

      try {
        const sessionRes = await fetch(apiUrl('/api/auth/session'), {
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (sessionRes.ok) {
          const sessionData = (await sessionRes.json()) as {
            ok?: boolean;
            authenticated?: boolean;
            token?: string;
            user?: SessionUser;
          };
          if (sessionData.ok && sessionData.authenticated && sessionData.token && sessionData.user) {
            restored = { token: sessionData.token, user: sessionData.user };
          }
        }
      } catch {
        // Fall through to refresh token exchange
      }

      if (!restored) {
        restored = await refreshAccessSession();
      }

      if (!active) return;

      if (restored) {
        setAuthToken(restored.token);
        setUser(restored.user);
        const loadedState = await fetchStateWithToken(restored.token);
        if (active) {
          if (loadedState) {
            setCurrentPage(restored.user.role === 'parent' ? 'parent-portal' : 'dashboard');
          } else {
            setAuthToken(null);
            setUser(null);
            setCurrentPage('login');
          }
        }
      } else if (!status?.hasAdminPassword) {
        await loginAsAdmin();
      } else {
        setCurrentPage('login');
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Proactively renew short-lived access token every 12 minutes while signed in
  useEffect(() => {
    if (!authToken) return;
    const timer = window.setInterval(() => {
      refreshAccessSession().catch(() => {});
    }, 12 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [authToken, refreshAccessSession]);

  // Real-Time Socket.IO Connection (room-scoped per user role/parentId)
  useEffect(() => {
    if (!authToken) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketConnected(false);
      return;
    }

    const socket = io(SOCKET_BASE_URL, {
      auth: { token: authToken },
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketConnected(true);
      if (stateRef.current) {
        fetchStateWithToken(authToken).catch(() => {});
      }
    });
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on(
      'fleet:gps_update',
      (payload: {
        deviceId: number;
        busId: number | null;
        lat: number;
        lng: number;
        battery?: string | null;
        isCharging?: boolean | null;
        accuracy?: string | null;
        speedKmh?: number | null;
        heading?: number | null;
        status: GpsConnectionStatus;
        lastUpdate: string;
        lastGpsTimestamp?: string | null;
        proximityStatus?: ProximityStatus;
        distanceMeters?: number | null;
        etaMinutes?: number | null;
      }) => {
        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            gpsDevices: prev.gpsDevices.map((d) =>
              d.id === payload.deviceId
                ? {
                    ...d,
                    lat: payload.lat,
                    lng: payload.lng,
                    battery: payload.battery ?? d.battery,
                    isCharging: payload.isCharging ?? d.isCharging,
                    accuracy: payload.accuracy ?? d.accuracy,
                    speedKmh: payload.speedKmh ?? d.speedKmh,
                    heading: payload.heading ?? d.heading,
                    status: payload.status,
                    lastUpdate: payload.lastUpdate,
                    lastGpsTimestamp: payload.lastGpsTimestamp ?? d.lastGpsTimestamp,
                  }
                : d
            ),
            buses: prev.buses.map((b) =>
              b.id === payload.busId
                ? {
                    ...b,
                    distanceMeters: payload.distanceMeters ?? b.distanceMeters,
                    proximityStatus: payload.proximityStatus ?? b.proximityStatus,
                    etaMinutes: payload.etaMinutes ?? b.etaMinutes,
                  }
                : b
            ),
          };
        });
        if (payload.status === 'ONLINE') {
          const currAlert = urgentAlertRef.current;
          if (currAlert && (currAlert.busId === null || currAlert.busId === payload.busId)) {
            setUrgentAlert(null);
          }
        }
      }
    );

    socket.on(
      'bus:proximity_update',
      (payload: {
        busId: number;
        tripId: number;
        distanceMeters: number;
        proximityStatus: ProximityStatus;
        etaMinutes: number;
      }) => {
        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            buses: prev.buses.map((b) =>
              b.id === payload.busId
                ? {
                    ...b,
                    distanceMeters: payload.distanceMeters,
                    proximityStatus: payload.proximityStatus,
                    etaMinutes: payload.etaMinutes,
                  }
                : b
            ),
            trips: prev.trips.map((t) =>
              t.id === payload.tripId
                ? {
                    ...t,
                    lastProximityStatus: payload.proximityStatus,
                    lastDistanceMeters: payload.distanceMeters,
                  }
                : t
            ),
          };
        });
      }
    );

    socket.on('notification:new', (notif: AlertNotification) => {
      surfacedAlertIdsRef.current.add(notif.id);
      setState((prev) => {
        if (!prev) return prev;
        if (prev.notifications.some((n) => n.id === notif.id)) return prev;
        return {
          ...prev,
          notifications: [notif, ...prev.notifications],
        };
      });
      const isGpsOnlineNotif =
        notif.type === 'trip' && notif.title.startsWith('GPS Location Online');
      if (notif.type === 'gps_off' && userRef.current?.role === 'admin') {
        setOnlineAlert((curr) =>
          curr && (curr.busId === null || curr.busId === notif.busId) ? null : curr
        );
        setUrgentAlert(notif);
      } else if (isGpsOnlineNotif && userRef.current?.role === 'admin') {
        setUrgentAlert((curr) =>
          curr && (curr.busId === null || curr.busId === notif.busId) ? null : curr
        );
        triggerOnlineAlert(notif);
      } else {
        showToast(notif.message);
      }
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted' &&
        notif.channelPush
      ) {
        try {
          new window.Notification(notif.title, { body: notif.message });
        } catch {
          // Ignore notification permission runtime error
        }
      }
    });

    socket.on(
      'trip:pickup_updated',
      (payload: { tripId: number; busId: number; pickedUpStudentIds: number[] }) => {
        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            trips: prev.trips.map((t) =>
              t.id === payload.tripId
                ? { ...t, pickedUpStudentIds: payload.pickedUpStudentIds }
                : t
            ),
          };
        });
        setFleetRevision((v) => v + 1);
      }
    );

    socket.on(
      'trip:dropoff_updated',
      (payload: { tripId: number; busId: number; droppedOffStudentIds: number[] }) => {
        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            trips: prev.trips.map((t) =>
              t.id === payload.tripId
                ? { ...t, droppedOffStudentIds: payload.droppedOffStudentIds }
                : t
            ),
          };
        });
        setFleetRevision((v) => v + 1);
      }
    );

    socket.on(
      'trip:stop_status_updated',
      (payload: {
        tripId: number;
        busId: number;
        mode: 'pickup' | 'dropoff';
        tripStatus: 'ACTIVE' | 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
        endedAt: string | null;
        destinationArrivedAt: string | null;
        stopStates: NonNullable<import('../types/fleet').Trip['stopStates']>;
      }) => {
        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            trips: prev.trips.map((t) =>
              t.id === payload.tripId
                ? {
                    ...t,
                    status: payload.tripStatus,
                    endedAt: payload.endedAt,
                    destinationArrivedAt: payload.destinationArrivedAt,
                    stopStates: payload.stopStates,
                  }
                : t
            ),
          };
        });
        setFleetRevision((v) => v + 1);
      }
    );

    socket.on('fleet:bus_deleted', (payload: { busId: number }) => {
      setState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          buses: prev.buses.filter((b) => b.id !== payload.busId),
          trips: prev.trips.filter((t) => t.busId !== payload.busId),
          notifications: prev.notifications.filter((n) => n.busId !== payload.busId),
          gpsDevices: prev.gpsDevices.map((d) =>
            d.busId === payload.busId ? { ...d, busId: null } : d
          ),
          drivers: prev.drivers.map((drv) =>
            drv.assignedBusId === payload.busId ? { ...drv, assignedBusId: null } : drv
          ),
          routes: prev.routes.map((r) =>
            r.busId === payload.busId ? { ...r, busId: null } : r
          ),
          students: prev.students.map((st) =>
            st.busId === payload.busId ? { ...st, busId: null } : st
          ),
        };
      });
      setSelectedBusId((prev) => (prev === payload.busId ? null : prev));
    });

    socket.on('fleet:updated', () => {
      if (authToken) {
        fetchStateWithToken(authToken).catch(() => {});
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocketConnected(false);
    };
  }, [authToken, fetchStateWithToken, showToast, triggerOnlineAlert]);

  const triggerFocusBus = (busId?: number | null) => {
    if (busId) setSelectedBusId(busId);
    setFocusBusTrigger((v) => v + 1);
  };

  const updateSchoolConfig = async (payload: Partial<SchoolConfig>): Promise<boolean> => {
    const res = await apiFetch('/api/school', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showToast('Failed to update school configuration');
      return false;
    }
    await refreshState();
    showToast('Single-school configuration saved');
    return true;
  };

  const addBus: FleetContextValue['addBus'] = async (payload) => {
    const res = await apiFetch('/api/buses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showToast('Could not register bus (check plate number)');
      return false;
    }
    await refreshState();
    showToast(`Registered bus ${payload.reg}`);
    return true;
  };

  const updateBus: FleetContextValue['updateBus'] = async (busId, payload) => {
    const res = await apiFetch(`/api/buses/${busId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not update bus');
      return false;
    }
    await refreshState();
    showToast(`Updated bus ${payload.reg}`);
    return true;
  };

  const deleteBus: FleetContextValue['deleteBus'] = async (busId, deleteGps = false) => {
    const res = await apiFetch(`/api/buses/${busId}${deleteGps ? '?deleteGps=true' : ''}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      deletedReg?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not delete bus');
      return false;
    }
    setSelectedBusId((prev) => (prev === busId ? null : prev));
    await refreshState();
    showToast(`Deleted bus ${data.deletedReg || `#${busId}`}`);
    return true;
  };

  const addDriver: FleetContextValue['addDriver'] = async (payload) => {
    const res = await apiFetch('/api/drivers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showToast('Could not save driver');
      return false;
    }
    await refreshState();
    showToast(`Added driver ${payload.name}`);
    return true;
  };

  const updateDriver: FleetContextValue['updateDriver'] = async (driverId, payload) => {
    const res = await apiFetch(`/api/drivers/${driverId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not update driver');
      return false;
    }
    await refreshState();
    showToast(`Updated driver ${payload.name}`);
    return true;
  };

  const deleteDriver: FleetContextValue['deleteDriver'] = async (driverId) => {
    const res = await apiFetch(`/api/drivers/${driverId}`, {
      method: 'DELETE',
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      deletedName?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not delete driver');
      return false;
    }
    await refreshState();
    showToast(`Deleted driver ${data.deletedName || `#${driverId}`}`);
    return true;
  };

  const reassignDriverBus = async (driverId: number, newBusId: number | null, note: string) => {
    const res = await apiFetch(`/api/drivers/${driverId}/reassign`, {
      method: 'POST',
      body: JSON.stringify({ newBusId, note }),
    });
    if (!res.ok) return false;
    await refreshState();
    showToast('Driver assignment updated');
    return true;
  };

  const resolveTrackerLink = async (
    trackerLink: string,
    pin: string
  ): Promise<ResolvedTrackerLocation> => {
    try {
      const response = await apiFetch('/api/tracker/resolve', {
        method: 'POST',
        body: JSON.stringify({ trackerLink, pin }),
      });
      return (await response.json()) as ResolvedTrackerLocation;
    } catch {
      return { ok: false, error: 'Network error while verifying tracker link and PIN.' };
    }
  };

  const refreshGpsDevice = async (deviceId: number): Promise<boolean> => {
    const res = await apiFetch(`/api/gps-devices/${deviceId}/sync`, { method: 'POST' });
    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      device?: { id?: number; busId?: number | null; name: string; lat: number; lng: number };
    };
    if (!res.ok || !data.ok || !data.device) {
      showToast(data.error || 'Could not fetch live location for this device');
      return false;
    }
    setUrgentAlert((curr) =>
      curr && (curr.busId === null || curr.busId === data.device?.busId) ? null : curr
    );
    await refreshState();
    showToast(
      `Synced live coordinates for ${data.device.name}: ${data.device.lat.toFixed(
        5
      )}, ${data.device.lng.toFixed(5)}`
    );
    return true;
  };

  const updateGpsStatus = async (deviceId: number, status: GpsConnectionStatus) => {
    const res = await apiFetch(`/api/gps-devices/${deviceId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (!res.ok) return false;
    await refreshState();
    showToast(`GPS device status set to ${status}`);
    return true;
  };

  const updateGpsDevice: FleetContextValue['updateGpsDevice'] = async (deviceId, payload) => {
    const res = await apiFetch(`/api/gps-devices/${deviceId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not update GPS device');
      return false;
    }
    await refreshState();
    showToast('GPS device updated');
    return true;
  };

  const deleteGpsDevice: FleetContextValue['deleteGpsDevice'] = async (deviceId) => {
    const res = await apiFetch(`/api/gps-devices/${deviceId}`, { method: 'DELETE' });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not delete GPS device');
      return false;
    }
    await refreshState();
    showToast('Deleted GPS device');
    return true;
  };

  const assignGpsDevice = async (
    deviceId: number,
    busId: number | null,
    driverId: number | null
  ) => {
    const res = await apiFetch(`/api/gps-devices/${deviceId}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ busId, driverId }),
    });
    if (!res.ok) {
      showToast('Could not update GPS pairing');
      return false;
    }
    await refreshState();
    showToast('GPS device pairing updated');
    return true;
  };

  const trackPhoneLive: FleetContextValue['trackPhoneLive'] = async (payload) => {
    try {
      const res = await apiFetch('/api/gps-devices/track-phone', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok: boolean;
        busId?: number;
        device?: { status?: GpsConnectionStatus };
        error?: string;
        resolved?: ResolvedTrackerLocation;
      };
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Failed to verify tracker link and PIN.' };
      }
      if (data.device?.status === 'ONLINE') {
        setUrgentAlert((curr) =>
          curr && (!data.busId || curr.busId === null || curr.busId === data.busId) ? null : curr
        );
      }
      await refreshState();
      if (data.busId) {
        setSelectedBusId(data.busId);
        setFocusBusTrigger((v) => v + 1);
      }
      if (data.device?.status && data.device.status !== 'ONLINE') {
        showToast('Tracker paired, but phone GPS is currently OFFLINE (showing last recorded location).');
      } else if (data.resolved?.lat !== undefined && data.resolved?.lng !== undefined) {
        showToast(
          `Verified live GPS: ${data.resolved.lat.toFixed(5)}, ${data.resolved.lng.toFixed(5)}`
        );
      }
      return data;
    } catch {
      return { ok: false, error: 'Network error verifying REAL TRACKER link.' };
    }
  };

  const sendBusGpsTelemetry: FleetContextValue['sendBusGpsTelemetry'] = async (busId, lat, lng) => {
    const res = await apiFetch(`/api/buses/${busId}/gps-telemetry`, {
      method: 'POST',
      body: JSON.stringify({ lat, lng, accuracyMeters: 5 }),
    });
    const data = (await res.json()) as {
      ok: boolean;
      proximity?: { proximityStatus: ProximityStatus; distanceMeters: number | null };
    };
    if (!res.ok || !data.ok) return { ok: false };
    await refreshState();
    return {
      ok: true,
      proximityStatus: data.proximity?.proximityStatus,
      distanceMeters: data.proximity?.distanceMeters,
    };
  };

  const addRoute: FleetContextValue['addRoute'] = async (payload) => {
    const res = await apiFetch('/api/routes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      route?: { id: number };
    };
    if (!res.ok || !data.ok || !data.route?.id) return null;
    await refreshState();
    showToast(`Created route "${payload.name}"`);
    return data.route.id;
  };

  const updateRoute: FleetContextValue['updateRoute'] = async (routeId, payload) => {
    const res = await apiFetch(`/api/routes/${routeId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showToast('Could not update route');
      return false;
    }
    await refreshState();
    showToast(`Updated route "${payload.name}"`);
    return true;
  };

  const deleteRoute: FleetContextValue['deleteRoute'] = async (routeId) => {
    const res = await apiFetch(`/api/routes/${routeId}`, { method: 'DELETE' });
    if (!res.ok) {
      showToast('Could not delete route');
      return false;
    }
    await refreshState();
    showToast('Deleted route');
    return true;
  };

  const addBusStop: FleetContextValue['addBusStop'] = async (payload) => {
    const res = await apiFetch('/api/bus-stops', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) return false;
    await refreshState();
    showToast(`Added bus stop "${payload.name}"`);
    return true;
  };

  const updateBusStop: FleetContextValue['updateBusStop'] = async (stopId, payload) => {
    const res = await apiFetch(`/api/bus-stops/${stopId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not update bus stop');
      return false;
    }
    await refreshState();
    showToast(`Updated bus stop "${payload.name}"`);
    return true;
  };

  const deleteBusStop: FleetContextValue['deleteBusStop'] = async (stopId) => {
    const res = await apiFetch(`/api/bus-stops/${stopId}`, { method: 'DELETE' });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not delete bus stop');
      return false;
    }
    await refreshState();
    showToast('Deleted bus stop');
    return true;
  };

  const addStudent: FleetContextValue['addStudent'] = async (payload) => {
    const res = await apiFetch('/api/students', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) return false;
    await refreshState();
    showToast(`Enrolled student ${payload.name}`);
    return true;
  };

  const updateStudent: FleetContextValue['updateStudent'] = async (studentId, payload) => {
    const res = await apiFetch(`/api/students/${studentId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showToast('Could not update student');
      return false;
    }
    await refreshState();
    showToast(`Updated student ${payload.name}`);
    return true;
  };

  const deleteStudent: FleetContextValue['deleteStudent'] = async (studentId) => {
    const res = await apiFetch(`/api/students/${studentId}`, { method: 'DELETE' });
    if (!res.ok) {
      showToast('Could not delete student');
      return false;
    }
    await refreshState();
    showToast('Deleted student');
    return true;
  };

  const addParent: FleetContextValue['addParent'] = async (payload) => {
    const res = await apiFetch('/api/parents', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) return false;
    await refreshState();
    showToast(`Registered parent ${payload.name}`);
    return true;
  };

  const updateParentPreferences: FleetContextValue['updateParentPreferences'] = async (
    parentId,
    payload
  ) => {
    const res = await apiFetch(`/api/parents/${parentId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showToast('Could not update parent');
      return false;
    }
    await refreshState();
    showToast(payload.name || payload.email ? 'Updated parent details' : 'Updated parent alert preferences');
    return true;
  };

  const deleteParent: FleetContextValue['deleteParent'] = async (parentId) => {
    const res = await apiFetch(`/api/parents/${parentId}`, { method: 'DELETE' });
    if (!res.ok) {
      showToast('Could not delete parent');
      return false;
    }
    await refreshState();
    showToast('Deleted parent account');
    return true;
  };

  const addTrip: FleetContextValue['addTrip'] = async (payload) => {
    const res = await apiFetch('/api/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!res.ok) return false;
    await refreshState();
    showToast('Trip scheduled');
    return true;
  };

  const updateTrip: FleetContextValue['updateTrip'] = async (tripId, payload) => {
    const res = await apiFetch(`/api/trips/${tripId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not update trip');
      return false;
    }
    await refreshState();
    showToast('Trip updated');
    return true;
  };

  const deleteTrip: FleetContextValue['deleteTrip'] = async (tripId) => {
    const res = await apiFetch(`/api/trips/${tripId}`, { method: 'DELETE' });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      showToast(data.error || 'Could not delete trip');
      return false;
    }
    await refreshState();
    showToast('Deleted trip');
    return true;
  };

  const updateTripStatus = async (tripId: number, status: TripStatus) => {
    const res = await apiFetch(`/api/trips/${tripId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (!res.ok) return false;
    await refreshState();
    showToast(`Trip marked ${status}`);
    return true;
  };

  const getCombinedBusRoute = useCallback(
    async (busId: number, mode?: 'pickup' | 'dropoff'): Promise<CombinedBusRouteData | null> => {
      try {
        const query = mode ? `?mode=${mode}` : '';
        const res = await apiFetch(`/api/buses/${busId}/combined-route${query}`);
        if (!res.ok) return null;
        const data = (await res.json()) as { ok?: boolean; route?: CombinedBusRouteData };
        return data.ok && data.route ? data.route : null;
      } catch {
        return null;
      }
    },
    [apiFetch]
  );

  const optimizePickupRoutes: FleetContextValue['optimizePickupRoutes'] = useCallback(
    async (scope, busId) => {
      setVrpLoading(true);
      try {
        const res = await apiFetch('/api/routes/optimize', {
          method: 'POST',
          body: JSON.stringify({
            scope,
            busId: scope === 'bus' ? busId ?? null : null,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          optimization?: VrpOptimizationResult;
        };
        if (!res.ok || !data.ok || !data.optimization) {
          const errMsg = data.error || 'Could not compute optimized pickup route.';
          showToast(errMsg);
          return { ok: false, error: errMsg };
        }
        setVrpOptimization(data.optimization);
        const savedKm = (data.optimization.summary.distanceSavedMeters / 1000).toFixed(2);
        const savedMin = Math.round(data.optimization.summary.timeSavedSec / 60);
        if (data.optimization.summary.distanceSavedMeters > 50) {
          showToast(`VRP optimized route ready: saves ${savedKm} km (${savedMin} min)`);
        } else {
          showToast('VRP route analysis complete');
        }
        return { ok: true, result: data.optimization };
      } catch {
        showToast('Network error while optimizing pickup routes');
        return { ok: false, error: 'Network error while optimizing pickup routes.' };
      } finally {
        setVrpLoading(false);
      }
    },
    [apiFetch, showToast]
  );

  const applyOptimizedRoutes: FleetContextValue['applyOptimizedRoutes'] = useCallback(
    async (plans) => {
      if (!plans || plans.length === 0) return false;
      setVrpApplying(true);
      try {
        const res = await apiFetch('/api/routes/optimize/apply', {
          method: 'POST',
          body: JSON.stringify({
            plans: plans.map((p) => ({
              busId: p.busId,
              stopOrderKeys: p.optimizedRoute.stopOrderKeys,
              studentIds: p.optimizedRoute.studentIds,
              baselineStopOrderKeys: p.originalRoute.stopOrderKeys,
              originalDistanceMeters: p.originalRoute.totalDistanceMeters,
              originalDurationSec: p.originalRoute.totalDurationSec,
              optimizedDistanceMeters: p.optimizedRoute.totalDistanceMeters,
              optimizedDurationSec: p.optimizedRoute.totalDurationSec,
              originalCoordinates: p.originalRoute.coordinates,
            })),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          affectedParentsCount?: number;
        };
        if (!res.ok || !data.ok) {
          showToast(data.error || 'Could not apply optimized routes');
          return false;
        }
        await refreshState();
        setFleetRevision((v) => v + 1);
        setVrpOptimization((prev) =>
          prev
            ? {
                ...prev,
                busPlans: prev.busPlans.map((bp) => ({ ...bp, alreadyApplied: true })),
              }
            : prev
        );
        showToast(
          `Optimized pickup route applied & synced to ${data.affectedParentsCount ?? 0} parent account(s)`
        );
        return true;
      } catch {
        showToast('Network error applying optimized routes');
        return false;
      } finally {
        setVrpApplying(false);
      }
    },
    [apiFetch, refreshState, showToast]
  );

  const clearVrpOptimization = useCallback(() => {
    setVrpOptimization(null);
  }, []);

  const confirmStudentPickup = async (
    tripId: number,
    studentIds: number[],
    collected: boolean
  ): Promise<boolean> => {
    const res = await apiFetch(`/api/trips/${tripId}/pickup-confirm`, {
      method: 'POST',
      body: JSON.stringify({ studentIds, collected }),
    });
    if (!res.ok) {
      showToast('Could not update pickup confirmation');
      return false;
    }
    await refreshState();
    showToast(
      collected
        ? 'Confirmed student pickup collection'
        : 'Reverted student pickup status to pending'
    );
    return true;
  };

  const confirmStudentDropOff = async (
    tripId: number,
    studentIds: number[],
    droppedOff: boolean
  ): Promise<boolean> => {
    const res = await apiFetch(`/api/trips/${tripId}/dropoff-confirm`, {
      method: 'POST',
      body: JSON.stringify({ studentIds, droppedOff }),
    });
    if (!res.ok) {
      showToast('Could not update drop-off confirmation');
      return false;
    }
    await refreshState();
    showToast(
      droppedOff
        ? 'Confirmed student drop-off'
        : 'Reverted student drop-off status to pending'
    );
    return true;
  };

  const markNotificationRead = async (id: number) => {
    try {
      const res = await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      if (!res.ok) {
        showToast('Could not mark notification as read');
        return;
      }
      setState((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
            }
          : prev
      );
    } catch {
      showToast('Could not mark notification as read');
    }
  };

  const markAllNotificationsRead = async () => {
    try {
      const res = await apiFetch('/api/notifications/read-all', { method: 'POST' });
      if (!res.ok) {
        showToast('Could not mark notifications as read');
        return;
      }
      setState((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) => ({ ...n, read: true })),
            }
          : prev
      );
      showToast('All notifications marked as read');
    } catch {
      showToast('Could not mark notifications as read');
    }
  };

  const deleteNotification = async (id: number): Promise<boolean> => {
    try {
      const res = await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        showToast('Could not delete notification');
        return false;
      }
      setState((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.filter((n) => n.id !== id),
            }
          : prev
      );
      showToast('Notification deleted');
      return true;
    } catch {
      showToast('Could not delete notification');
      return false;
    }
  };

  const clearNotifications = async (readOnly = false): Promise<boolean> => {
    try {
      const res = await apiFetch(`/api/notifications${readOnly ? '?readOnly=true' : ''}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast('Could not clear notifications');
        return false;
      }
      setState((prev) =>
        prev
          ? {
              ...prev,
              notifications: readOnly ? prev.notifications.filter((n) => !n.read) : [],
            }
          : prev
      );
      showToast(readOnly ? 'Cleared read notifications' : 'Cleared all notifications');
      return true;
    } catch {
      showToast('Could not clear notifications');
      return false;
    }
  };

  const resetDemoData = async () => {
    const res = await apiFetch('/api/fleet/reset', { method: 'POST' });
    if (!res.ok) return;
    explicitResetRef.current = true;
    setSelectedBusId(null);
    setVrpOptimization(null);
    await refreshState();
    showToast('Operational fleet data cleared (school settings & admin preserved)');
  };

  const value = useMemo<FleetContextValue>(
    () => ({
      state,
      loading,
      user,
      socketConnected,
      currentPage,
      setCurrentPage,
      selectedBusId,
      setSelectedBusId,
      focusBusTrigger,
      triggerFocusBus,
      toastMessage,
      showToast,
      dismissToast,
      urgentAlert,
      dismissUrgentAlert,
      onlineAlert,
      dismissOnlineAlert,
      fleetRevision,
      adminPasswordRequired,
      hasCustomAdminPassword,
      envPasscodeActive,
      publicSchoolName,
      cloudSyncConnected,
      cloudSyncBusy,
      cloudSyncEmail: firebaseUser?.email ?? null,
      cloudSyncError,
      connectCloudSync,
      refreshState,
      loginAsAdmin,
      setupAdminAccount,
      updateAdminCredentials,
      loginAsParent,
      loginWithGoogle,
      logout,
      updateSchoolConfig,
      addBus,
      updateBus,
      deleteBus,
      addDriver,
      updateDriver,
      deleteDriver,
      reassignDriverBus,
      resolveTrackerLink,
      refreshGpsDevice,
      updateGpsStatus,
      updateGpsDevice,
      deleteGpsDevice,
      assignGpsDevice,
      trackPhoneLive,
      sendBusGpsTelemetry,
      addRoute,
      updateRoute,
      deleteRoute,
      addBusStop,
      updateBusStop,
      deleteBusStop,
      addStudent,
      updateStudent,
      deleteStudent,
      addParent,
      updateParentPreferences,
      deleteParent,
      addTrip,
      updateTrip,
      deleteTrip,
      updateTripStatus,
      getCombinedBusRoute,
      vrpOptimization,
      vrpLoading,
      vrpApplying,
      optimizePickupRoutes,
      applyOptimizedRoutes,
      clearVrpOptimization,
      confirmStudentPickup,
      confirmStudentDropOff,
      markNotificationRead,
      markAllNotificationsRead,
      deleteNotification,
      clearNotifications,
      resetDemoData,
    }),
    [
      state,
      loading,
      user,
      socketConnected,
      currentPage,
      selectedBusId,
      focusBusTrigger,
      toastMessage,
      showToast,
      dismissToast,
      urgentAlert,
      dismissUrgentAlert,
      onlineAlert,
      dismissOnlineAlert,
      fleetRevision,
      adminPasswordRequired,
      hasCustomAdminPassword,
      envPasscodeActive,
      publicSchoolName,
      cloudSyncConnected,
      cloudSyncBusy,
      firebaseUser?.email,
      cloudSyncError,
      connectCloudSync,
      updateAdminCredentials,
      getCombinedBusRoute,
      vrpOptimization,
      vrpLoading,
      vrpApplying,
      optimizePickupRoutes,
      applyOptimizedRoutes,
      clearVrpOptimization,
    ]
  );

  return <FleetContext.Provider value={value}>{children}</FleetContext.Provider>;
};

export function useFleet() {
  const ctx = useContext(FleetContext);
  if (!ctx) throw new Error('useFleet must be used inside FleetProvider');
  return ctx;
}
