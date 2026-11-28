import React, { useEffect, useMemo, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { SatelliteMapCanvas } from '../components/SatelliteMapCanvas';
import { GpsStatusBadge, ProximityBadge, TripStatusBadge } from '../components/StatusBadge';
import {
  Bus as BusIcon,
  Bell,
  LogOut,
  MapPin,
  School as SchoolIcon,
  UserCheck,
  Navigation,
  Phone,
  Check,
  BellRing,
} from 'lucide-react';
import type { CombinedBusRouteData } from '../types/fleet';

export const ParentPortalPage: React.FC = () => {
  const {
    state,
    user,
    socketConnected,
    selectedBusId,
    setSelectedBusId,
    getCombinedBusRoute,
    markNotificationRead,
    markAllNotificationsRead,
    logout,
    toastMessage,
    showToast,
    fleetRevision,
  } = useFleet();

  const [layerMode, setLayerMode] = useState<'satellite' | 'street'>('satellite');
  const [combinedRoute, setCombinedRoute] = useState<CombinedBusRouteData | null>(null);

  const activeBus =
    state?.buses.find((b) => b.id === selectedBusId) || state?.buses[0] || null;
  const activeDevice = activeBus
    ? state?.gpsDevices.find(
        (d) =>
          (d.busId === activeBus.id || d.id === activeBus.gpsDeviceId) &&
          d.isRealTrackerLive &&
          d.lat !== null &&
          d.lng !== null
      )
    : null;
  const activeDriver = activeBus
    ? state?.drivers.find((d) => d.id === activeBus.driverId)
    : null;
  const activeTrip = activeBus
    ? state?.trips.find((t) => t.busId === activeBus.id && t.status === 'ACTIVE') ||
      state?.trips.find((t) => t.busId === activeBus.id)
    : null;

  const pickedUpKey = useMemo(
    () => (activeTrip?.pickedUpStudentIds || []).join(','),
    [activeTrip?.pickedUpStudentIds]
  );

  useEffect(() => {
    const busId = activeBus?.id;
    if (!busId || !state || !user || user.role !== 'parent') {
      setCombinedRoute(null);
      return;
    }
    let cancelled = false;
    getCombinedBusRoute(busId).then((routeData) => {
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
    pickedUpKey,
    state?.school.lat,
    state?.school.lng,
    user?.role,
    fleetRevision,
    getCombinedBusRoute,
  ]);

  if (!state || !user || user.role !== 'parent') return null;

  const unreadCount = state.notifications.filter((n) => !n.read).length;

  const requestPushPermission = async () => {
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
  };

  return (
    <div className="min-h-screen bg-light-background text-light-on-background flex flex-col">
      {/* Parent App Top Header */}
      <header className="bg-navy-sidebar text-on-navy-sidebar border-b border-white/10 px-6 py-3.5 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded bg-amber-accent text-white flex items-center justify-center shrink-0">
              <BusIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="font-headline text-[17px] font-bold text-white leading-tight">
                NEXVIA Parent App — {state.school.name}
              </div>
              <div className="text-[12px] text-on-navy-sidebar/75">
                Signed in as {user.name} · Scoped strictly to your children &amp; assigned bus
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 text-[12px] font-semibold ${
                socketConnected ? 'text-green-300' : 'text-amber-300'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-green-400' : 'bg-amber-400'}`}
              />
              <span>{socketConnected ? 'Live Alerts Active' : 'Reconnecting...'}</span>
            </span>

            <button
              type="button"
              onClick={requestPushPermission}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-white/25 bg-white/10 hover:bg-white/20 text-[12px] font-semibold text-white"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>Enable Push</span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white text-navy-sidebar hover:bg-light-surface-container text-[12px] font-semibold"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Switch Account</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl w-full mx-auto p-6 flex flex-col gap-6 flex-1">
        {/* Enrolled Children Summary */}
        <section aria-label="My Children" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {state.students.length === 0 ? (
            <div className="col-span-full bg-white border border-light-outline-variant rounded-lg p-6 text-center text-[13px] text-light-outline">
              No students linked to your account yet.
            </div>
          ) : (
            state.students.map((stu) => {
            const bus = state.buses.find((b) => b.id === stu.busId);
            const stop = state.busStops.find((s) => s.id === stu.stopId);
            const isSelected = activeBus?.id === bus?.id;
            const combinedStop =
              combinedRoute && combinedRoute.busId === bus?.id
                ? combinedRoute.orderedStops.find((cs) =>
                    cs.students.some((s) => s.id === stu.id)
                  )
                : null;
            const combinedStu = combinedStop?.students.find((s) => s.id === stu.id);
            return (
              <article
                key={stu.id}
                onClick={() => bus && setSelectedBusId(bus.id)}
                className={`bg-white rounded-lg p-4 border cursor-pointer transition-colors flex flex-col gap-2 ${
                  isSelected
                    ? 'border-2 border-light-secondary bg-light-secondary-container/20'
                    : 'border-light-outline-variant hover:border-light-secondary'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-light-secondary" />
                      <span className="font-title text-[16px] font-semibold text-light-on-surface">
                        {stu.name}
                      </span>
                    </div>
                    <div className="text-[12px] text-light-outline">
                      {stu.className} · Admission {stu.admissionNo}
                    </div>
                  </div>
                  {combinedStu?.pickedUp ? (
                    <span className="px-2 py-0.5 rounded bg-success/15 text-success text-[11px] font-semibold">
                      Picked Up{combinedStu.pickedUpAt ? ` · ${combinedStu.pickedUpAt}` : ''}
                    </span>
                  ) : (
                    bus?.proximityStatus && <ProximityBadge status={bus.proximityStatus} />
                  )}
                </div>
                <div className="pt-2 border-t border-light-outline-variant flex items-center justify-between text-[12px]">
                  <span className="font-mono font-semibold text-light-on-surface">
                    Bus: {bus?.reg || 'Unassigned'}
                  </span>
                  <span className="text-light-outline">
                    {combinedStop
                      ? `Stop #${combinedStop.order}: ${combinedStop.label}`
                      : `Stop: ${stop?.name || stu.pickupAddress || 'School Drop'}`}
                  </span>
                </div>
              </article>
            );
            })
          )}
        </section>

        {/* Live Bus-to-School Map + Arrival Status */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          <section className="xl:col-span-8 bg-white border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
            <header className="px-5 py-3.5 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1 className="font-title text-[17px] font-semibold text-light-on-surface">
                  Live Bus Location &amp; Combined Route to {state.school.name}
                </h1>
                <p className="text-[12px] text-light-outline">
                  One continuous blue OSRM road route following numbered pickup stops to {state.school.name}
                </p>
              </div>
              <div className="inline-flex rounded border border-light-outline-variant bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setLayerMode('street')}
                  className={`px-3 py-1 rounded-sm text-[12px] font-semibold ${
                    layerMode === 'street' ? 'bg-light-primary text-white' : 'text-light-outline'
                  }`}
                >
                  Street
                </button>
                <button
                  type="button"
                  onClick={() => setLayerMode('satellite')}
                  className={`px-3 py-1 rounded-sm text-[12px] font-semibold ${
                    layerMode === 'satellite' ? 'bg-light-primary text-white' : 'text-light-outline'
                  }`}
                >
                  Satellite
                </button>
              </div>
            </header>

            <div className="relative flex-1 min-h-[420px]">
              <SatelliteMapCanvas
                mode={layerMode}
                school={state.school}
                buses={
                  activeBus && activeDevice
                    ? [{ bus: activeBus, device: activeDevice }]
                    : []
                }
                selectedBusId={activeBus?.id ?? null}
                combinedRoute={combinedRoute}
                suppressDirectBusFallback={Boolean(activeBus && activeDevice)}
                minHeightClass="min-h-[420px] h-full"
              />
              {(!activeBus || !activeDevice) && (
                <div className="absolute bottom-3 left-3 z-[450] rounded bg-white/95 border border-light-outline-variant px-3 py-1.5 text-[12px] font-semibold text-light-on-surface shadow">
                  No buses available for tracking
                </div>
              )}
            </div>

            {combinedRoute && (
              <div className="px-5 py-2.5 bg-white border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-light-on-surface">
                  <Navigation className="w-3.5 h-3.5 text-light-secondary shrink-0" />
                  <span>
                    {combinedRoute.allStudentsCollected
                      ? `All assigned students picked up — Bus is proceeding to ${state.school.name}`
                      : combinedRoute.nextStop
                      ? `Next Pickup: Stop #${combinedRoute.nextStop.order} (${combinedRoute.nextStop.label})`
                      : `Heading directly to ${state.school.name}`}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-light-outline tabular-nums">
                  {combinedRoute.pickedUpStudentCount} / {combinedRoute.validAssignedStudents} Picked Up
                  {combinedRoute.totalDistanceMeters !== null
                    ? ` · ${(combinedRoute.totalDistanceMeters / 1000).toFixed(2)} km route`
                    : ''}
                </span>
              </div>
            )}

            {activeBus && activeDevice && (
              <div className="px-5 py-3 bg-light-surface-container-low border-t border-light-outline-variant grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
                <div>
                  <div className="text-[11px] font-semibold text-light-outline">Assigned Bus</div>
                  <div className="font-mono font-semibold text-light-on-surface">
                    {activeBus.reg}
                  </div>
                  <div className="mt-0.5">
                    <GpsStatusBadge status={activeDevice.status} />
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-light-outline">
                    Distance to School
                  </div>
                  <div className="font-mono text-[14px] font-bold text-light-primary tabular-nums">
                    {activeBus.distanceMeters !== null && activeBus.distanceMeters !== undefined
                      ? `${activeBus.distanceMeters} m`
                      : '—'}
                  </div>
                  <div className="text-[11px] text-light-outline">
                    {activeBus.etaMinutes !== null && activeBus.etaMinutes !== undefined
                      ? `Est. ${activeBus.etaMinutes} min to school`
                      : ''}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-light-outline">Driver</div>
                  <div className="font-medium text-light-on-surface">
                    {activeDriver?.name || 'Assigned'}
                  </div>
                  {activeDriver?.phone && (
                    <div className="inline-flex items-center gap-1 font-mono text-[11px] text-light-outline">
                      <Phone className="w-3 h-3" />
                      <span>{activeDriver.phone}</span>
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-light-outline">Trip &amp; Update</div>
                  <div>{activeTrip ? <TripStatusBadge status={activeTrip.status} /> : '—'}</div>
                  <div className="font-mono text-[11px] text-light-outline mt-0.5 truncate">
                    {activeDevice.lastUpdate}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Parent-Scoped Arrival Notifications */}
          <aside className="xl:col-span-4 bg-white border border-light-outline-variant rounded-lg flex flex-col">
            <header className="px-5 py-4 border-b border-light-outline-variant flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-light-secondary" />
                <h2 className="font-title text-[16px] font-semibold text-light-on-surface">
                  My Bus Arrival Alerts
                </h2>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="text-[12px] font-semibold text-light-secondary hover:underline"
                >
                  Mark All Read ({unreadCount})
                </button>
              )}
            </header>

            <div className="flex-1 divide-y divide-light-outline-variant overflow-y-auto max-h-[520px]">
              {state.notifications.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-light-outline flex flex-col items-center gap-2">
                  <SchoolIcon className="w-6 h-6 text-light-outline/60" />
                  <p>
                    No arrival notifications yet. You will automatically receive an alert here when your child&apos;s bus comes within {state.school.alertRadiusMeters}m of {state.school.name}.
                  </p>
                </div>
              ) : (
                state.notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 flex flex-col gap-1.5 ${n.read ? 'opacity-65' : 'bg-white'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-title text-[13px] font-semibold text-light-on-surface">
                        <Navigation className="w-3.5 h-3.5 text-warning shrink-0" />
                        <span>{n.title}</span>
                      </span>
                      <span className="font-mono text-[11px] text-light-outline tabular-nums shrink-0">
                        {n.timestamp}
                      </span>
                    </div>
                    <p className="text-[13px] text-light-on-surface-variant">{n.message}</p>
                    {n.busLocationText && (
                      <div className="inline-flex items-center gap-1 font-mono text-[11px] text-light-outline">
                        <MapPin className="w-3 h-3" />
                        <span>Bus GPS: {n.busLocationText}</span>
                      </div>
                    )}
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead(n.id)}
                        className="self-start inline-flex items-center gap-1 text-[11px] font-semibold text-light-secondary hover:underline"
                      >
                        <Check className="w-3 h-3" />
                        <span>Acknowledge</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      </main>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-light-primary text-white px-4 py-2.5 rounded-md shadow-lg border border-navy-sidebar-active text-[13px] font-medium max-w-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};
