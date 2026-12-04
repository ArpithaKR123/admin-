import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import type { CombinedBusRouteData, Student } from '../types/fleet';
import { haversineMetersClient } from '../utils/osrm';
import type { ActiveChildContext, ParentScreenId } from '../components/parent/parentTypes';
import { ParentBottomNav, ParentDesktopSidebar } from '../components/parent/ParentNavigation';
import { LanguageSelector } from '../components/LanguageSelector';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ThemedPageBackdrop } from '../components/ThemedPageBackdrop';
import { ThemeToggle } from '../components/ThemeToggle';
import { ParentHomeDashboard, ParentSplashView } from '../components/parent/ParentHomeDashboard';
import { ParentLiveTrackingView } from '../components/parent/ParentLiveTrackingView';
import {
  ParentChildProfileView,
  ParentChildrenListView,
} from '../components/parent/ParentChildrenViews';
import {
  ParentAttendanceView,
  ParentTripDetailsView,
  ParentTripHistoryView,
} from '../components/parent/ParentTripViews';
import {
  ParentEmergencyView,
  ParentNotificationsView,
  ParentProfileView,
} from '../components/parent/ParentAlertsAndProfileViews';

export const ParentPortalPage: React.FC = () => {
  const {
    state,
    user,
    socketConnected,
    selectedBusId,
    setSelectedBusId,
    getCombinedBusRoute,
    refreshState,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearNotifications,
    logout,
    toastMessage,
    showToast,
    fleetRevision,
  } = useFleet();

  const [activeScreen, setActiveScreen] = useState<ParentScreenId>('dashboard');
  const [activeChildId, setActiveChildId] = useState<number | null>(null);
  const [routeMode, setRouteMode] = useState<'pickup' | 'dropoff'>('pickup');
  const [combinedRoute, setCombinedRoute] = useState<CombinedBusRouteData | null>(null);
  const [liveSpeedKmh, setLiveSpeedKmh] = useState<number | null>(null);

  const lastGpsSampleRef = useRef<{
    deviceId: number;
    lat: number;
    lng: number;
    observedAtMs: number;
  } | null>(null);

  const students = state?.students || [];

  // Keep activeChildId synchronized with available children
  useEffect(() => {
    if (students.length === 0) {
      setActiveChildId(null);
      return;
    }
    if (activeChildId && students.some((s) => s.id === activeChildId)) {
      return;
    }
    const matchingBusChild = selectedBusId
      ? students.find((s) => s.busId === selectedBusId)
      : undefined;
    const initial = matchingBusChild || students[0];
    setActiveChildId(initial.id);
    if (initial.busId && initial.busId !== selectedBusId) {
      setSelectedBusId(initial.busId);
    }
  }, [students, activeChildId, selectedBusId, setSelectedBusId]);

  const activeChild = useMemo(() => {
    if (students.length === 0) return null;
    return students.find((s) => s.id === activeChildId) || students[0];
  }, [students, activeChildId]);

  const activeContext = useMemo<ActiveChildContext | null>(() => {
    if (!state || !activeChild) return null;
    const bus =
      (activeChild.busId ? state.buses.find((b) => b.id === activeChild.busId) : null) ||
      (selectedBusId ? state.buses.find((b) => b.id === selectedBusId) : null) ||
      state.buses[0] ||
      null;
    const driver = bus
      ? state.drivers.find((d) => d.id === bus.driverId || d.assignedBusId === bus.id) || null
      : null;
    const device = bus
      ? state.gpsDevices.find(
          (d) =>
            (d.busId === bus.id || d.id === bus.gpsDeviceId) &&
            d.isRealTrackerLive !== false
        ) ||
        state.gpsDevices.find((d) => d.busId === bus.id || d.id === bus.gpsDeviceId) ||
        null
      : null;
    const route =
      (activeChild.routeId ? state.routes.find((r) => r.id === activeChild.routeId) : null) ||
      (bus?.routeId ? state.routes.find((r) => r.id === bus.routeId) : null) ||
      (bus ? state.routes.find((r) => r.busId === bus.id) : null) ||
      null;
    const stop = activeChild.stopId
      ? state.busStops.find((s) => s.id === activeChild.stopId) || null
      : null;
    const activeTrip = bus
      ? state.trips.find((t) => t.busId === bus.id && t.status === 'ACTIVE') || null
      : null;
    const latestTrip = bus
      ? activeTrip || state.trips.find((t) => t.busId === bus.id) || null
      : null;

    return {
      student: activeChild,
      bus,
      driver,
      device,
      route,
      stop,
      activeTrip,
      latestTrip,
    };
  }, [state, activeChild, selectedBusId]);

  const activeBus = activeContext?.bus || null;
  const activeDevice = activeContext?.device || null;
  const activeTrip = activeContext?.activeTrip || activeContext?.latestTrip || null;

  useEffect(() => {
    if (activeTrip?.shift === 'Afternoon') {
      setRouteMode('dropoff');
    } else if (activeTrip?.shift === 'Morning') {
      setRouteMode('pickup');
    }
  }, [activeTrip?.id, activeTrip?.shift]);

  // Compute genuine instantaneous speed only when consecutive live GPS coordinates arrive
  useEffect(() => {
    if (
      !activeDevice ||
      activeDevice.status !== 'ONLINE' ||
      activeDevice.lat === null ||
      activeDevice.lng === null
    ) {
      lastGpsSampleRef.current = null;
      setLiveSpeedKmh(null);
      return;
    }

    const parsedGpsTime = activeDevice.lastGpsTimestamp
      ? Date.parse(activeDevice.lastGpsTimestamp)
      : NaN;
    const sampleTimeMs = Number.isFinite(parsedGpsTime) ? parsedGpsTime : Date.now();
    const prev = lastGpsSampleRef.current;

    if (prev && prev.deviceId === activeDevice.id) {
      const movedMeters = haversineMetersClient(
        prev.lat,
        prev.lng,
        activeDevice.lat,
        activeDevice.lng
      );
      const dtSec = (sampleTimeMs - prev.observedAtMs) / 1000;
      if (dtSec >= 1 && movedMeters >= 2) {
        const kmh = (movedMeters / 1000) / (dtSec / 3600);
        if (kmh >= 0 && kmh <= 130) {
          setLiveSpeedKmh(kmh);
        }
        lastGpsSampleRef.current = {
          deviceId: activeDevice.id,
          lat: activeDevice.lat,
          lng: activeDevice.lng,
          observedAtMs: sampleTimeMs,
        };
      }
    } else {
      lastGpsSampleRef.current = {
        deviceId: activeDevice.id,
        lat: activeDevice.lat,
        lng: activeDevice.lng,
        observedAtMs: sampleTimeMs,
      };
    }
  }, [
    activeDevice?.id,
    activeDevice?.status,
    activeDevice?.lat,
    activeDevice?.lng,
    activeDevice?.lastGpsTimestamp,
  ]);

  const pickedUpKey = useMemo(
    () => (activeTrip?.pickedUpStudentIds || []).join(','),
    [activeTrip?.pickedUpStudentIds]
  );

  const droppedOffKey = useMemo(
    () => (activeTrip?.droppedOffStudentIds || []).join(','),
    [activeTrip?.droppedOffStudentIds]
  );

  const stopStatesKey = useMemo(() => {
    const states = activeTrip?.stopStates;
    if (!states) return '';
    return Object.entries(states)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v.status}:${v.arrivedAt ?? ''}:${v.completedAt ?? ''}`)
      .join('|');
  }, [activeTrip?.stopStates]);

  // Load combined OSRM student pickup/dropoff route for the selected child's bus
  useEffect(() => {
    const busId = activeBus?.id;
    if (!busId || !state || !user || user.role !== 'parent') {
      setCombinedRoute(null);
      return;
    }
    let cancelled = false;
    getCombinedBusRoute(busId, routeMode).then((routeData) => {
      if (!cancelled) setCombinedRoute(routeData);
    });
    return () => {
      cancelled = true;
    };
  }, [
    activeBus?.id,
    activeDevice?.lat,
    activeDevice?.lng,
    activeTrip?.id,
    activeTrip?.status,
    activeTrip?.destinationArrivedAt,
    pickedUpKey,
    droppedOffKey,
    stopStatesKey,
    routeMode,
    state?.school.lat,
    state?.school.lng,
    state?.school.stopGeofenceRadiusMeters,
    user?.role,
    fleetRevision,
    getCombinedBusRoute,
  ]);

  const handleSelectChild = useCallback(
    (student: Student) => {
      setActiveChildId(student.id);
      if (student.busId) {
        setSelectedBusId(student.busId);
      }
    },
    [setSelectedBusId]
  );

  const requestPushPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Browser notifications are not supported in this browser.');
      return;
    }
    const perm = await window.Notification.requestPermission();
    showToast(
      perm === 'granted'
        ? 'Browser arrival notifications enabled.'
        : 'Browser notifications blocked; in-app Socket.IO alerts remain active.'
    );
  }, [showToast]);

  if (!state || !user || user.role !== 'parent') return null;

  const unreadCount = state.notifications.filter((n) => !n.read).length;
  const isLiveGpsOnline = Boolean(
    activeDevice &&
      activeDevice.status === 'ONLINE' &&
      activeDevice.lat !== null &&
      activeDevice.lng !== null
  );

  return (
    <div className="relative min-h-screen text-light-on-surface transition-colors duration-300">
      <ThemedPageBackdrop />
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-24 lg:pb-10 flex flex-col lg:flex-row gap-6 items-start">
        <ParentDesktopSidebar
          activeScreen={activeScreen}
          onSelectScreen={setActiveScreen}
          schoolName={state.school.name}
          students={state.students}
          activeChildId={activeChild?.id ?? null}
          activeBusReg={activeBus?.reg ?? null}
          onSelectChild={handleSelectChild}
          socketConnected={socketConnected}
          isLiveGpsOnline={isLiveGpsOnline}
          unreadCount={unreadCount}
          onLogout={logout}
        />

        <main className="w-full flex-1 min-w-0">
          <div className="lg:hidden flex items-center justify-between gap-2 mb-3 bg-light-surface/95 backdrop-blur-md rounded-2xl border border-light-outline-variant px-3.5 py-2 shadow-xs">
            <span className="text-[12px] font-bold text-light-on-surface truncate">
              NEXVIA · {state.school.name}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <ThemeToggle variant="parent" />
              <PWAInstallButton variant="header" label="Install" />
              <LanguageSelector variant="parent-pill" />
            </div>
          </div>
          {activeScreen === 'splash' && (
            <ParentSplashView
              school={state.school}
              parent={state.parent}
              user={user}
              socketConnected={socketConnected}
              onContinue={setActiveScreen}
            />
          )}

          {activeScreen === 'dashboard' && (
            <ParentHomeDashboard
              school={state.school}
              parent={state.parent}
              user={user}
              students={state.students}
              activeContext={activeContext}
              combinedRoute={combinedRoute}
              routeMode={routeMode}
              onChangeRouteMode={setRouteMode}
              notifications={state.notifications}
              socketConnected={socketConnected}
              onSelectChild={handleSelectChild}
              onNavigate={setActiveScreen}
            />
          )}

          {activeScreen === 'live-tracking' && (
            <ParentLiveTrackingView
              school={state.school}
              students={state.students}
              activeContext={activeContext}
              combinedRoute={combinedRoute}
              routeMode={routeMode}
              onChangeRouteMode={setRouteMode}
              socketConnected={socketConnected}
              liveSpeedKmh={liveSpeedKmh}
              onSelectChild={handleSelectChild}
              onRefresh={refreshState}
              onNavigate={setActiveScreen}
            />
          )}

          {activeScreen === 'children' && (
            <ParentChildrenListView
              school={state.school}
              students={state.students}
              buses={state.buses}
              routes={state.routes}
              busStops={state.busStops}
              trips={state.trips}
              combinedRoute={combinedRoute}
              onViewProfile={(stu) => {
                handleSelectChild(stu);
                setActiveScreen('child-profile');
              }}
              onTrackChildBus={(stu) => {
                handleSelectChild(stu);
                setActiveScreen('live-tracking');
              }}
              onOpenEmergency={() => setActiveScreen('emergency')}
            />
          )}

          {activeScreen === 'child-profile' && (
            <ParentChildProfileView
              school={state.school}
              student={activeContext?.student ?? null}
              bus={activeContext?.bus ?? null}
              driver={activeContext?.driver ?? null}
              route={activeContext?.route ?? null}
              stop={activeContext?.stop ?? null}
              trip={activeTrip}
              combinedRoute={combinedRoute}
              onBack={() => setActiveScreen('children')}
              onNavigate={setActiveScreen}
            />
          )}

          {activeScreen === 'trip-details' && (
            <ParentTripDetailsView
              school={state.school}
              activeContext={activeContext}
              combinedRoute={combinedRoute}
              routeMode={routeMode}
              onChangeRouteMode={setRouteMode}
              busStops={state.busStops}
              onBack={() => setActiveScreen('dashboard')}
              onNavigate={setActiveScreen}
            />
          )}

          {activeScreen === 'attendance' && (
            <ParentAttendanceView
              activeChild={activeChild}
              trips={state.trips}
              notifications={state.notifications}
              onBack={() => setActiveScreen('dashboard')}
            />
          )}

          {activeScreen === 'notifications' && (
            <ParentNotificationsView
              school={state.school}
              notifications={state.notifications}
              students={state.students}
              onMarkRead={markNotificationRead}
              onMarkAllRead={markAllNotificationsRead}
              onDeleteNotification={deleteNotification}
              onClearNotifications={clearNotifications}
              onRequestPush={requestPushPermission}
              onBack={() => setActiveScreen('dashboard')}
            />
          )}

          {activeScreen === 'trip-history' && (
            <ParentTripHistoryView
              trips={state.trips}
              buses={state.buses}
              drivers={state.drivers}
              routes={state.routes}
              activeChild={activeChild}
              onBack={() => setActiveScreen('dashboard')}
              onInspectTrip={(busId) => {
                setSelectedBusId(busId);
                const matchingChild = state.students.find((s) => s.busId === busId);
                if (matchingChild) setActiveChildId(matchingChild.id);
                setActiveScreen('trip-details');
              }}
            />
          )}

          {activeScreen === 'profile' && (
            <ParentProfileView
              school={state.school}
              parent={state.parent}
              user={user}
              students={state.students}
              buses={state.buses}
              onSelectChildProfile={(stu) => {
                handleSelectChild(stu);
                setActiveScreen('child-profile');
              }}
              onRequestPush={requestPushPermission}
              onOpenEmergency={() => setActiveScreen('emergency')}
              onLogout={logout}
            />
          )}

          {activeScreen === 'emergency' && (
            <ParentEmergencyView
              school={state.school}
              activeBus={activeBus}
              activeDriver={activeContext?.driver ?? null}
              activeDevice={activeDevice}
              activeChild={activeChild}
              onBack={() => setActiveScreen('profile')}
              onCopySuccess={showToast}
              onNavigate={setActiveScreen}
            />
          )}
        </main>
      </div>

      <ParentBottomNav
        activeScreen={activeScreen}
        onSelectScreen={setActiveScreen}
        unreadCount={unreadCount}
        isLiveGpsOnline={isLiveGpsOnline}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 bg-[#0F2744] dark:bg-light-surface-container-high text-white px-4 py-2.5 rounded-xl shadow-lg border border-white/15 dark:border-light-outline-variant text-[13px] font-medium max-w-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};
