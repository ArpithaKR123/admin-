import React, { useEffect, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { useLanguage } from '../context/LanguageContext';
import { SatelliteMapCanvas } from '../components/SatelliteMapCanvas';
import { GpsStatusBadge, ProximityBadge, TripStatusBadge } from '../components/StatusBadge';
import {
  Bus as BusIcon,
  Route as RouteIcon,
  MapPin,
  Satellite,
  WifiOff,
  Map as MapIcon,
  ExternalLink,
  AlertTriangle,
  Navigation,
  CheckCircle2,
  Bell,
} from 'lucide-react';
import type { CombinedBusRouteData } from '../types/fleet';

export const AdminDashboardPage: React.FC = () => {
  const {
    state,
    setCurrentPage,
    selectedBusId,
    setSelectedBusId,
    getCombinedBusRoute,
    fleetRevision,
  } = useFleet();
  const { t } = useLanguage();
  const [combinedRoute, setCombinedRoute] = useState<CombinedBusRouteData | null>(null);

  const school = state?.school!;
  const buses = state?.buses || [];
  const drivers = state?.drivers || [];
  const gpsDevices = state?.gpsDevices || [];
  const trips = state?.trips || [];
  const notifications = state?.notifications || [];
  const busStops = state?.busStops || [];
  const students = state?.students || [];

  const activeTrips = trips.filter((t) => t.status === 'ACTIVE');
  const approachingCount = buses.filter((b) => b.proximityStatus === 'APPROACHING SCHOOL').length;
  const nearCount = buses.filter((b) => b.proximityStatus === 'NEAR SCHOOL').length;
  const arrivedCount = buses.filter((b) => b.proximityStatus === 'ARRIVED AT SCHOOL').length;
  const offlineDevices = gpsDevices.filter(
    (d) => d.status === 'OFFLINE' || d.status === 'GPS UNAVAILABLE'
  ).length;
  const onlineDevices = gpsDevices.filter((d) => d.status === 'ONLINE').length;
  const unreadCount = notifications.filter((n) => !n.read).length;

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
    const busId = inspected?.bus.id;
    if (!busId) {
      setCombinedRoute(null);
      return;
    }
    let cancelled = false;
    getCombinedBusRoute(busId).then((r) => {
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
    state?.students.length,
    state?.school.lat,
    state?.school.lng,
    fleetRevision,
    getCombinedBusRoute,
  ]);

  if (!state) return null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            {school.name} — {t('admin.dash.fleetOperations')}
          </h1>
          <p className="text-[14px] text-light-outline">
            Live REAL TRACKER telemetry, bus-to-school OSRM routes, and automatic {school.alertRadiusMeters}m arrival alerts
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setCurrentPage('school-settings')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-white text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container text-[13px] font-semibold transition-colors whitespace-nowrap"
          >
            <MapPin className="w-4 h-4" />
            <span>{t('admin.nav.schoolSettings')}</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentPage('live-tracking')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold transition-colors whitespace-nowrap"
          >
            <MapIcon className="w-4 h-4" />
            <span>{t('admin.dash.openLiveMap')}</span>
          </button>
        </div>
      </div>

      {/* Single-School Arrival & Fleet KPIs */}
      <section aria-label="Fleet KPIs" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-4">
        <article className="bg-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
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

        <article className="bg-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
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

        <article className="bg-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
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

        <article className="bg-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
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

        <article className="bg-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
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

        <article className="bg-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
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

        <article className="bg-white border border-light-outline-variant rounded-lg p-4 flex flex-col gap-1.5">
          <header className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-light-outline">{t('admin.dash.gpsDevices')}</span>
            <WifiOff className="w-4 h-4 text-light-error" />
          </header>
          <div className="flex items-baseline justify-between gap-1">
            <span className="font-headline text-[24px] font-bold text-light-on-surface tabular-nums">
              {onlineDevices}
            </span>
            <span className="text-[11px] text-light-outline text-right">
              {gpsDevices.length === 0 ? t('admin.dash.noGpsDevices') : `${offlineDevices} offline`}
            </span>
          </div>
        </article>
      </section>

      {/* All-Buses Live Map + Selected Bus Telemetry Inspector + Arrival Notifications */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <article className="xl:col-span-8 bg-white border border-light-outline-variant rounded-lg flex flex-col overflow-hidden">
          <header className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
                Live Fleet Map &amp; Blue OSRM Road Route to {school.name}
              </h2>
              <p className="text-[12px] text-light-outline">
                Click any bus marker to view distance to school, battery, accuracy, and live blue road path
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentPage('live-tracking')}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-light-secondary hover:underline"
            >
              <span>{t('admin.dash.fullScreenMap')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </header>

          <div className="relative flex-1 min-h-[380px]">
            <SatelliteMapCanvas
              mode="satellite"
              school={school}
              stops={busStops}
              buses={mapBuses}
              selectedBusId={inspected?.bus.id ?? null}
              combinedRoute={combinedRoute}
              suppressDirectBusFallback={Boolean(inspected)}
              onSelectBus={(busId) => setSelectedBusId(busId)}
              minHeightClass="min-h-[380px] h-full"
            />
            {mapBuses.length === 0 && (
              <div className="absolute bottom-3 left-3 z-[450] rounded bg-white/95 border border-light-outline-variant px-3 py-1.5 text-[12px] font-semibold text-light-on-surface shadow">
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
        <article className="xl:col-span-4 bg-white border border-light-outline-variant rounded-lg flex flex-col">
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

      {/* Active Trips & Proximity Table */}
      <section className="bg-white border border-light-outline-variant rounded-lg overflow-hidden">
        <header className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
              Active &amp; Recent Trips to {school.name}
            </h2>
            <p className="text-[12px] text-light-outline">
              Automatic arrival alert triggers once when a bus enters within {school.alertRadiusMeters}m of the school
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
                <th className="px-4 py-2.5">Bus Reg</th>
                <th className="px-4 py-2.5">Driver</th>
                <th className="px-4 py-2.5">Distance to School</th>
                <th className="px-4 py-2.5">Proximity</th>
                <th className="px-4 py-2.5">GPS</th>
                <th className="px-4 py-2.5">Trip Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {trips.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No active trips
                  </td>
                </tr>
              ) : (
                trips.map((trip) => {
                  const bus = buses.find((b) => b.id === trip.busId);
                  const driver = drivers.find((d) => d.id === trip.driverId);
                  const gps = gpsDevices.find((g) => g.busId === trip.busId);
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
                      <td className="px-4 py-2.5 font-mono text-[13px] font-semibold tabular-nums">
                        {bus?.reg}
                      </td>
                      <td className="px-4 py-2.5">{driver?.name || 'Assigned'}</td>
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
