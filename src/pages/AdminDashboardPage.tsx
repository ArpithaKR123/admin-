import React, { useEffect, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { useLanguage } from '../context/LanguageContext';
import { SatelliteMapCanvas } from '../components/SatelliteMapCanvas';
import { SmartVrpOptimizationPanel } from '../components/SmartVrpOptimizationPanel';
import { GpsStatusBadge, ProximityBadge, TripStatusBadge } from '../components/StatusBadge';
import { vrpPlanToCombinedRoutePreview } from '../utils/vrpPreview';
import {
  Bus as BusIcon,
  Route as RouteIcon,
  MapPin,
  Satellite,
  Wifi,
  WifiOff,
  Map as MapIcon,
  ExternalLink,
  AlertTriangle,
  Navigation,
  CheckCircle2,
  Bell,
  ArrowUpRight,
  ArrowDownLeft,
  FileBarChart,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { CombinedBusRouteData } from '../types/fleet';

export const AdminDashboardPage: React.FC = () => {
  const {
    state,
    setCurrentPage,
    selectedBusId,
    setSelectedBusId,
    getCombinedBusRoute,
    vrpOptimization,
    vrpLoading,
    vrpApplying,
    optimizePickupRoutes,
    applyOptimizedRoutes,
    fleetRevision,
  } = useFleet();
  const { t } = useLanguage();
  const [combinedRoute, setCombinedRoute] = useState<CombinedBusRouteData | null>(null);
  const [routeMode, setRouteMode] = useState<'pickup' | 'dropoff'>('pickup');
  const [vrpScope, setVrpScope] = useState<'fleet' | 'bus'>('fleet');
  const [showOriginalOnMap, setShowOriginalOnMap] = useState<boolean>(true);

  const school = state?.school!;
  const buses = state?.buses || [];
  const drivers = state?.drivers || [];
  const routes = state?.routes || [];
  const gpsDevices = state?.gpsDevices || [];
  const trips = state?.trips || [];
  const notifications = state?.notifications || [];
  const busStops = state?.busStops || [];
  const students = state?.students || [];
  const parents = state?.parents || [];

  const activeTrips = trips.filter((t) => t.status === 'ACTIVE');
  const approachingCount = buses.filter((b) => b.proximityStatus === 'APPROACHING SCHOOL').length;
  const nearCount = buses.filter((b) => b.proximityStatus === 'NEAR SCHOOL').length;
  const arrivedCount = buses.filter((b) => b.proximityStatus === 'ARRIVED AT SCHOOL').length;
  const offlineDevices = gpsDevices.filter(
    (d) => d.status === 'OFFLINE' || d.status === 'GPS UNAVAILABLE'
  ).length;
  const onlineDevices = gpsDevices.filter((d) => d.status === 'ONLINE').length;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const busOpRows = buses.map((bus) => {
    const driver = drivers.find((d) => d.id === bus.driverId);
    const gps = gpsDevices.find((d) => d.busId === bus.id || d.id === bus.gpsDeviceId);
    const busTrip =
      trips.find((t) => t.busId === bus.id && t.status === 'ACTIVE') ||
      trips.find((t) => t.busId === bus.id);
    const busStudents = students.filter((s) => s.busId === bus.id);
    const pickedUp = busStudents.filter((s) => busTrip?.pickedUpStudentIds?.includes(s.id)).length;
    const droppedOff = busStudents.filter((s) =>
      busTrip?.droppedOffStudentIds?.includes(s.id)
    ).length;
    return { bus, driver, gps, busTrip, studentCount: busStudents.length, pickedUp, droppedOff };
  });

  const totalAssignedStudents = busOpRows.reduce((sum, r) => sum + r.studentCount, 0);
  const totalPickedUp = busOpRows.reduce((sum, r) => sum + r.pickedUp, 0);
  const totalDroppedOff = busOpRows.reduce((sum, r) => sum + r.droppedOff, 0);
  const pickupPct =
    totalAssignedStudents > 0 ? Math.round((totalPickedUp / totalAssignedStudents) * 100) : 0;
  const dropOffPct =
    totalAssignedStudents > 0 ? Math.round((totalDroppedOff / totalAssignedStudents) * 100) : 0;

  const mapBuses = buses
    .map((bus) => ({
      bus,
      device: gpsDevices.find(
        (d) =>
          (d.busId === bus.id || d.id === bus.gpsDeviceId) &&
          d.isRealTrackerLive &&
          d.lat !== null &&
          d.lng !== null
      )!,
    }))
    .filter((item) => Boolean(item.device));

  const inspected =
    mapBuses.find((b) => b.bus.id === selectedBusId) || mapBuses[0] || null;
  const inspectedDriver = inspected
    ? drivers.find((d) => d.id === inspected.bus.driverId)
    : null;
  const inspectedTrip = state && inspected
    ? trips.find((t) => t.busId === inspected.bus.id && t.status === 'ACTIVE') ||
      trips.find((t) => t.busId === inspected.bus.id)
    : null;

  useEffect(() => {
    if (inspectedTrip?.shift === 'Afternoon') {
      setRouteMode('dropoff');
    } else if (inspectedTrip?.shift === 'Morning') {
      setRouteMode('pickup');
    }
  }, [inspected?.bus.id, inspectedTrip?.id, inspectedTrip?.shift]);

  useEffect(() => {
    const busId = inspected?.bus.id;
    if (!busId) {
      setCombinedRoute(null);
      return;
    }
    let cancelled = false;
    getCombinedBusRoute(busId, routeMode).then((r) => {
      if (!cancelled) setCombinedRoute(r);
    });
    return () => {
      cancelled = true;
    };
  }, [
    inspected?.bus.id,
    inspected?.device.lat,
    inspected?.device.lng,
    inspectedTrip?.status,
    inspectedTrip?.pickedUpStudentIds?.length,
    inspectedTrip?.droppedOffStudentIds?.length,
    routeMode,
    state?.students.length,
    state?.school.lat,
    state?.school.lng,
    fleetRevision,
    getCombinedBusRoute,
  ]);

  if (!state) return null;

  const activeVrpPlan =
    vrpOptimization && routeMode === 'pickup'
      ? vrpOptimization.busPlans.find((p) => p.busId === (inspected?.bus.id ?? selectedBusId)) ||
        vrpOptimization.busPlans[0] ||
        null
      : null;

  const effectiveMapRoute =
    activeVrpPlan && routeMode === 'pickup'
      ? vrpPlanToCombinedRoutePreview({
          plan: activeVrpPlan,
          baseRoute: combinedRoute,
          school,
        })
      : combinedRoute;

  const originalComparisonCoords =
    routeMode === 'pickup'
      ? activeVrpPlan?.originalRoute.coordinates ||
        combinedRoute?.vrpSummary?.originalCoordinates ||
        []
      : [];

  const handleRunOptimize = async () => {
    setRouteMode('pickup');
    const targetBus = inspected?.bus.id ?? selectedBusId ?? buses[0]?.id ?? null;
    await optimizePickupRoutes(vrpScope, targetBus);
    setShowOriginalOnMap(true);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            {school.name} — {t('admin.dash.fleetOperations')}
          </h1>
          <p className="text-[14px] text-light-outline">
            Live REAL TRACKER telemetry, bus-to-school OSRM routes, and automatic {school.alertRadiusMeters}m arrival alerts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={vrpLoading || buses.length === 0}
            onClick={() => void handleRunOptimize()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {vrpLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{vrpLoading ? 'Optimizing...' : 'Optimize Route'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentPage('school-settings')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <MapPin className="w-4 h-4" />
            <span>{t('admin.nav.schoolSettings')}</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentPage('live-tracking')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <MapIcon className="w-4 h-4" />
            <span>{t('admin.dash.openLiveMap')}</span>
          </button>
        </div>
      </div>

      {/* Single-School Arrival & Fleet KPIs */}
      <section aria-label="Fleet KPIs" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-4">
        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
          <header className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-light-outline">{t('admin.dash.totalBuses')}</span>
            <BusIcon className="w-4 h-4 text-amber-accent" />
          </header>
          <div className="flex items-baseline justify-between gap-1">
            <span className="font-headline text-[24px] font-bold text-light-on-surface tabular-nums">
              {buses.length}
            </span>
            <span className="text-[11px] text-light-outline text-right">
              {buses.length === 0 ? t('admin.dash.noBuses') : `${onlineDevices} online`}
            </span>
          </div>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
          <header className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-light-outline">{t('admin.dash.totalStudents')}</span>
            <Satellite className="w-4 h-4 text-light-primary" />
          </header>
          <div className="flex items-baseline justify-between gap-1">
            <span className="font-headline text-[24px] font-bold text-light-on-surface tabular-nums">
              {students.length}
            </span>
            <span className="text-[11px] text-light-outline text-right">
              {students.length === 0 ? t('admin.dash.noStudents') : t('admin.dash.enrolled')}
            </span>
          </div>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
          <header className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-light-outline">{t('admin.dash.activeTrips')}</span>
            <RouteIcon className="w-4 h-4 text-success" />
          </header>
          <div className="flex items-baseline justify-between gap-1">
            <span className="font-headline text-[24px] font-bold text-light-on-surface tabular-nums">
              {activeTrips.length}
            </span>
            <span className={`text-[11px] text-right ${activeTrips.length === 0 ? 'text-light-outline' : 'text-success'}`}>
              {activeTrips.length === 0 ? t('admin.dash.noActiveTrips') : t('admin.dash.enRoute')}
            </span>
          </div>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
          <header className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-light-outline">{t('admin.dash.approachingSchool')}</span>
            <Navigation className="w-4 h-4 text-light-secondary" />
          </header>
          <div className="flex items-baseline justify-between">
            <span className="font-headline text-[24px] font-bold text-light-secondary tabular-nums">
              {approachingCount}
            </span>
            <span className="text-[11px] text-light-outline">&le; 2000m</span>
          </div>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
          <header className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-light-outline">{t('admin.dash.nearSchool')}</span>
            <Bell className="w-4 h-4 text-warning" />
          </header>
          <div className="flex items-baseline justify-between">
            <span className="font-headline text-[24px] font-bold text-warning tabular-nums">
              {nearCount}
            </span>
            <span className="text-[11px] text-warning">&le; {school.alertRadiusMeters}m</span>
          </div>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
          <header className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-light-outline">{t('admin.dash.arrivedAtSchool')}</span>
            <CheckCircle2 className="w-4 h-4 text-success" />
          </header>
          <div className="flex items-baseline justify-between">
            <span className="font-headline text-[24px] font-bold text-success tabular-nums">
              {arrivedCount}
            </span>
            <span className="text-[11px] text-light-outline">{t('admin.dash.atCampus')}</span>
          </div>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
          <header className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-light-outline">{t('admin.dash.gpsDevices')}</span>
            {offlineDevices > 0 ? (
              <WifiOff className="w-4 h-4 text-light-error" />
            ) : onlineDevices > 0 ? (
              <Wifi className="w-4 h-4 text-success" />
            ) : (
              <WifiOff className="w-4 h-4 text-light-outline" />
            )}
          </header>
          <div className="flex items-baseline justify-between gap-1">
            <span
              className={`font-headline text-[24px] font-bold tabular-nums ${
                onlineDevices > 0 && offlineDevices === 0
                  ? 'text-success'
                  : offlineDevices > 0
                  ? 'text-light-error'
                  : 'text-light-on-surface'
              }`}
            >
              {onlineDevices}
            </span>
            <span
              className={`text-[11px] text-right font-medium ${
                offlineDevices > 0
                  ? 'text-light-error'
                  : onlineDevices > 0
                  ? 'text-success'
                  : 'text-light-outline'
              }`}
            >
              {gpsDevices.length === 0
                ? t('admin.dash.noGpsDevices')
                : offlineDevices > 0
                ? `${onlineDevices} online · ${offlineDevices} offline`
                : `${onlineDevices} online`}
            </span>
          </div>
        </article>
      </section>

      {/* Pickup, Drop-Off & Whole Operations Summary */}
      <section
        aria-label="Pickup Drop-Off and Fleet Summary"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4"
      >
        <article className="lg:col-span-4 bg-light-surface border border-light-outline-variant rounded-lg p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-success" />
              <h2 className="font-title text-[15px] font-semibold text-light-on-surface">
                Pickup Summary
              </h2>
            </div>
            <span className="font-mono text-[13px] font-bold text-success tabular-nums">
              {totalPickedUp} / {totalAssignedStudents} ({pickupPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
            <div
              className="h-full bg-success transition-all"
              style={{ width: `${pickupPct}%` }}
            />
          </div>
          <p className="text-[12px] text-light-outline tabular-nums">
            Morning Bus → Student Stops → {school.name} ·{' '}
            {trips.filter((tr) => tr.shift === 'Morning').length} morning trip(s)
          </p>
        </article>

        <article className="lg:col-span-4 bg-light-surface border border-light-outline-variant rounded-lg p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowDownLeft className="w-4 h-4 text-light-secondary" />
              <h2 className="font-title text-[15px] font-semibold text-light-on-surface">
                Drop-Off Summary
              </h2>
            </div>
            <span className="font-mono text-[13px] font-bold text-light-secondary tabular-nums">
              {totalDroppedOff} / {totalAssignedStudents} ({dropOffPct}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
            <div
              className="h-full bg-light-secondary transition-all"
              style={{ width: `${dropOffPct}%` }}
            />
          </div>
          <p className="text-[12px] text-light-outline tabular-nums">
            Afternoon {school.name} → Home Drop-Off ·{' '}
            {trips.filter((tr) => tr.shift === 'Afternoon').length} afternoon trip(s)
          </p>
        </article>

        <article className="lg:col-span-4 bg-light-surface border border-light-outline-variant rounded-lg p-5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-[15px] font-semibold text-light-on-surface">
              Whole Operations Overview
            </h2>
            <button
              type="button"
              onClick={() => setCurrentPage('reports')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-light-secondary hover:underline"
            >
              <FileBarChart className="w-3.5 h-3.5" />
              <span>Full Report</span>
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[12px] tabular-nums">
            <div className="rounded bg-light-surface-container-low px-2.5 py-1.5">
              <div className="text-light-outline text-[11px]">Drivers</div>
              <div className="font-bold text-light-on-surface">{drivers.length}</div>
            </div>
            <div className="rounded bg-light-surface-container-low px-2.5 py-1.5">
              <div className="text-light-outline text-[11px]">Routes / Stops</div>
              <div className="font-bold text-light-on-surface">
                {routes.length} / {busStops.length}
              </div>
            </div>
            <div className="rounded bg-light-surface-container-low px-2.5 py-1.5">
              <div className="text-light-outline text-[11px]">Parents</div>
              <div className="font-bold text-light-on-surface">{parents.length}</div>
            </div>
          </div>
        </article>
      </section>

      {/* All-Buses Live Map + Selected Bus Telemetry Inspector + Arrival Notifications */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <article className="xl:col-span-8 bg-light-surface border border-light-outline-variant rounded-lg flex flex-col overflow-hidden">
          <header className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
                Live Fleet Map &amp; Blue OSRM Road Route ({routeMode === 'dropoff' ? 'Drop-Off' : 'Pickup'})
              </h2>
              <p className="text-[12px] text-light-outline">
                Click any bus marker to view distance to school, battery, accuracy, and live blue road path
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded border border-light-outline-variant bg-light-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setRouteMode('pickup')}
                  className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold transition-colors ${
                    routeMode === 'pickup'
                      ? 'bg-light-primary text-white'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  Pickup
                </button>
                <button
                  type="button"
                  onClick={() => setRouteMode('dropoff')}
                  className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold transition-colors ${
                    routeMode === 'dropoff'
                      ? 'bg-light-secondary text-white'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  Drop-Off
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCurrentPage('live-tracking')}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-light-secondary hover:underline"
              >
                <span>{t('admin.dash.fullScreenMap')}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          </header>

          <div className="relative flex-1 min-h-[380px]">
            <SatelliteMapCanvas
              mode="satellite"
              school={school}
              stops={busStops}
              buses={mapBuses}
              selectedBusId={effectiveMapRoute?.busId ?? inspected?.bus.id ?? null}
              combinedRoute={effectiveMapRoute}
              originalRouteCoords={originalComparisonCoords}
              showOriginalComparison={showOriginalOnMap && originalComparisonCoords.length >= 2}
              suppressDirectBusFallback={Boolean(inspected || effectiveMapRoute)}
              onSelectBus={(busId) => setSelectedBusId(busId)}
              minHeightClass="min-h-[380px] h-full"
            />
            {mapBuses.length === 0 && (
              <div className="absolute bottom-3 left-3 z-[450] rounded bg-light-surface/95 border border-light-outline-variant px-3 py-1.5 text-[12px] font-semibold text-light-on-surface shadow">
                No buses available for tracking
              </div>
            )}
          </div>

          {inspected && (
            <div className="px-6 py-3.5 bg-light-surface-container-low border-t border-light-outline-variant grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-[12px]">
              <div>
                <div className="text-[11px] font-semibold text-light-outline">Selected Bus</div>
                <div className="font-mono font-semibold text-light-on-surface">{inspected.bus.reg}</div>
                <div className="text-[11px] text-light-outline">{inspectedDriver?.name || 'Driver'}</div>
                <div className="mt-1">
                  <GpsStatusBadge status={inspected.device.status} />
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-light-outline">Distance to School</div>
                <div className="font-mono font-semibold text-light-on-surface tabular-nums">
                  {inspected.bus.distanceMeters !== null && inspected.bus.distanceMeters !== undefined
                    ? `${inspected.bus.distanceMeters} m`
                    : '—'}
                </div>
                <div className="mt-0.5">
                  {inspected.bus.proximityStatus && (
                    <ProximityBadge status={inspected.bus.proximityStatus} />
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-light-outline">Actual GPS</div>
                <div className="font-mono text-light-on-surface tabular-nums">
                  {inspected.device.lat !== null && inspected.device.lng !== null
                    ? `${inspected.device.lat.toFixed(5)}, ${inspected.device.lng.toFixed(5)}`
                    : 'No Fix'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-light-outline">Battery &amp; Accuracy</div>
                <div className="font-mono text-light-on-surface tabular-nums">
                  {inspected.device.battery || 'N/A'} · {inspected.device.accuracy || '±GPS'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-light-outline">Last Update</div>
                <div className="font-mono text-light-on-surface tabular-nums truncate">
                  {inspected.device.lastUpdate}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-light-outline">Trip Status</div>
                <div className="mt-0.5">
                  {inspectedTrip ? (
                    <TripStatusBadge status={inspectedTrip.status} />
                  ) : (
                    <span className="text-light-outline">No active trips</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </article>

        {/* Notifications & Arrival Alerts */}
        <article className="xl:col-span-4 bg-light-surface border border-light-outline-variant rounded-lg flex flex-col">
          <header className="px-6 py-4 border-b border-light-outline-variant flex items-center justify-between">
            <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
              {t('admin.dash.arrivalAlerts')}
            </h2>
            <button
              type="button"
              onClick={() => setCurrentPage('notifications')}
              className="text-[12px] font-semibold text-light-secondary hover:underline tabular-nums"
            >
              {unreadCount} {t('admin.dash.unread')}
            </button>
          </header>

          <ul className="divide-y divide-light-outline-variant flex-1">
            {notifications.length === 0 ? (
              <li className="p-6 text-center text-[13px] text-light-outline">
                {t('admin.dash.noNotifications')}
              </li>
            ) : (
              notifications.slice(0, 5).map((n) => (
                <li key={n.id} className="p-4 flex items-start gap-3">
                  <span className="mt-0.5 shrink-0">
                    {n.type === 'approaching' ? (
                      <Navigation className="w-4 h-4 text-warning" />
                    ) : n.type === 'gps_off' ? (
                      <WifiOff className="w-4 h-4 text-light-error" />
                    ) : n.type === 'licence' ? (
                      <AlertTriangle className="w-4 h-4 text-warning" />
                    ) : n.type === 'trip' && n.title.startsWith('GPS Location Online') ? (
                      <Wifi className="w-4 h-4 text-success" />
                    ) : (
                      <BusIcon className="w-4 h-4 text-light-secondary" />
                    )}
                  </span>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-title text-[13px] font-semibold text-light-on-surface">
                      {n.title}
                    </span>
                    <span className="text-[12px] text-light-outline">{n.message}</span>
                    <span className="font-mono text-[11px] text-light-outline tabular-nums">
                      {n.timestamp}
                    </span>
                  </div>
                </li>
              ))
            )}
          </ul>
        </article>
      </section>

      {/* AI-Based Smart Pickup Route Optimization (VRP) & Original vs. Optimized Comparison */}
      <SmartVrpOptimizationPanel
        buses={buses}
        selectedBusId={inspected?.bus.id ?? selectedBusId ?? buses[0]?.id ?? null}
        onSelectBus={(busId) => setSelectedBusId(busId)}
        scope={vrpScope}
        onChangeScope={setVrpScope}
        vrpOptimization={vrpOptimization}
        vrpLoading={vrpLoading}
        vrpApplying={vrpApplying}
        showOriginalOnMap={showOriginalOnMap}
        onToggleOriginalOnMap={() => setShowOriginalOnMap((v) => !v)}
        onRunOptimize={() => void handleRunOptimize()}
        onApplyPlan={(plans) => void applyOptimizedRoutes(plans)}
        schoolName={school.name}
      />

      {/* Active Trips & Pickup/Drop-Off Summary Table */}
      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <header className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
              Active &amp; Recent Trips — Pickup &amp; Drop-Off Summary
            </h2>
            <p className="text-[12px] text-light-outline">
              Automatic arrival alert triggers once when a bus enters within {school.alertRadiusMeters}m of {school.name}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCurrentPage('trips')}
            className="text-[12px] font-semibold text-light-secondary hover:underline"
          >
            {t('admin.dash.manageTrips')}
          </button>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Trip Code</th>
                <th className="px-4 py-2.5">Shift</th>
                <th className="px-4 py-2.5">Bus Reg</th>
                <th className="px-4 py-2.5">Driver</th>
                <th className="px-4 py-2.5">Pickup / Drop-Off</th>
                <th className="px-4 py-2.5">Distance to School</th>
                <th className="px-4 py-2.5">Proximity</th>
                <th className="px-4 py-2.5">GPS</th>
                <th className="px-4 py-2.5">Trip Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {trips.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No active trips
                  </td>
                </tr>
              ) : (
                trips.map((trip) => {
                  const bus = buses.find((b) => b.id === trip.busId);
                  const driver = drivers.find((d) => d.id === trip.driverId);
                  const gps = gpsDevices.find((g) => g.busId === trip.busId);
                  const busStudentCount = students.filter((s) => s.busId === trip.busId).length;
                  const pickedCount = trip.pickedUpStudentIds?.length ?? 0;
                  const droppedCount = trip.droppedOffStudentIds?.length ?? 0;
                  return (
                    <tr
                      key={trip.id}
                      onClick={() => {
                        setSelectedBusId(trip.busId);
                        setCurrentPage('live-tracking');
                      }}
                      className="hover:bg-light-surface-container-low cursor-pointer"
                    >
                      <td className="px-4 py-2.5 font-mono text-[13px] tabular-nums">
                        {trip.tripCode}
                      </td>
                      <td className="px-4 py-2.5 text-[13px]">
                        <span className="font-semibold">{trip.shift}</span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[13px] font-semibold tabular-nums">
                        {bus?.reg}
                      </td>
                      <td className="px-4 py-2.5">{driver?.name || 'Assigned'}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">
                        <span className="text-success font-semibold">
                          In: {pickedCount}/{busStudentCount}
                        </span>
                        <span className="mx-1 text-light-outline">·</span>
                        <span className="text-light-secondary font-semibold">
                          Out: {droppedCount}/{busStudentCount}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px] tabular-nums">
                        {bus?.distanceMeters !== null && bus?.distanceMeters !== undefined
                          ? `${bus.distanceMeters} m`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {bus?.proximityStatus && <ProximityBadge status={bus.proximityStatus} />}
                      </td>
                      <td className="px-4 py-2.5">
                        {gps && <GpsStatusBadge status={gps.status} />}
                      </td>
                      <td className="px-4 py-2.5">
                        <TripStatusBadge status={trip.status} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
};
