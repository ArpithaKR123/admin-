import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bus as BusIcon,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Navigation,
  Route,
  School as SchoolIcon,
} from 'lucide-react';
import type {
  AlertNotification,
  Bus,
  BusStop,
  CombinedBusRouteData,
  Driver,
  FleetRoute,
  SchoolConfig,
  Student,
  Trip,
} from '../../types/fleet';
import {
  formatDistanceLabel,
  formatDurationLabel,
  isChildDroppedOffInTrip,
  isChildPickedUpInTrip,
  type ActiveChildContext,
  type ParentScreenId,
} from './parentTypes';

interface ParentTripDetailsViewProps {
  school: SchoolConfig;
  activeContext: ActiveChildContext | null;
  combinedRoute: CombinedBusRouteData | null;
  routeMode: 'pickup' | 'dropoff';
  onChangeRouteMode: (mode: 'pickup' | 'dropoff') => void;
  busStops: BusStop[];
  onBack: () => void;
  onNavigate: (screen: ParentScreenId) => void;
}

export const ParentTripDetailsView: React.FC<ParentTripDetailsViewProps> = ({
  school,
  activeContext,
  combinedRoute,
  routeMode,
  onChangeRouteMode,
  busStops,
  onBack,
  onNavigate,
}) => {
  const activeChild = activeContext?.student || null;
  const activeBus = activeContext?.bus || null;
  const activeDriver = activeContext?.driver || null;
  const activeRoute = activeContext?.route || null;
  const activeTrip = activeContext?.activeTrip || activeContext?.latestTrip || null;

  const isDropOff = (combinedRoute?.tripMode ?? routeMode) === 'dropoff';

  const routeStops = useMemo(() => {
    if (!activeRoute) return [];
    return busStops
      .filter((s) => s.routeId === activeRoute.id)
      .slice()
      .sort((a, b) => a.stopOrder - b.stopOrder);
  }, [busStops, activeRoute]);

  const pickupState = activeChild
    ? isChildPickedUpInTrip(activeChild.id, activeTrip, combinedRoute)
    : { pickedUp: false, pickedUpAt: null };
  const dropOffState = activeChild
    ? isChildDroppedOffInTrip(activeChild.id, activeTrip, combinedRoute)
    : { droppedOff: false, droppedOffAt: null };

  return (
    <div className="flex flex-col gap-5">
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-light-surface-container text-light-on-surface flex items-center justify-center transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-light-on-surface">Trip Details</h1>
            <p className="text-[12px] text-light-outline">
              {activeBus ? `${activeBus.reg} · ` : ''}
              {activeRoute ? activeRoute.name : 'Assigned Route Manifest'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-light-surface-container-low p-1 border border-light-outline-variant">
            <button
              type="button"
              onClick={() => onChangeRouteMode('pickup')}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors ${
                routeMode === 'pickup'
                  ? 'bg-[#002550] dark:bg-light-primary text-white'
                  : 'text-light-outline hover:text-light-on-surface'
              }`}
            >
              Pickup
            </button>
            <button
              type="button"
              onClick={() => onChangeRouteMode('dropoff')}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors ${
                routeMode === 'dropoff'
                  ? 'bg-[#002550] dark:bg-light-primary text-white'
                  : 'text-light-outline hover:text-light-on-surface'
              }`}
            >
              Drop-Off
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('live-tracking')}
            className="min-h-[44px] px-4 rounded-xl bg-light-primary hover:bg-light-primary-container text-white text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Navigation className="w-4 h-4" />
            <span>Live Map</span>
          </button>
        </div>
      </div>

      {/* Trip Summary Card */}
      <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-bold uppercase tracking-wider text-light-primary">
              {activeTrip ? `${activeTrip.tripCode} · ${activeTrip.shift} Shift` : 'Route Summary'}
            </div>
            <h2 className="text-[18px] font-bold text-light-on-surface mt-0.5">
              {activeTrip
                ? activeTrip.status === 'ACTIVE'
                  ? `Active ${isDropOff ? 'Drop-Off' : 'Pickup'} Trip In Progress`
                  : `Trip ${activeTrip.status}`
                : 'No Active Trip Dispatched'}
            </h2>
          </div>

          <span
            className={`px-3 py-1 rounded-full text-[11.5px] font-bold uppercase ${
              activeTrip?.status === 'ACTIVE'
                ? 'bg-light-secondary-container text-light-on-secondary-container'
                : activeTrip?.status === 'COMPLETED'
                ? 'bg-success-container text-on-success-container'
                : 'bg-light-surface-container text-light-outline'
            }`}
          >
            {activeTrip?.status || 'STANDBY'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-light-outline-variant">
          <div className="rounded-xl bg-light-surface-container-low p-3">
            <div className="text-[11px] text-light-outline font-medium">Bus &amp; Driver</div>
            <div className="text-[13.5px] font-bold text-light-on-surface mt-0.5 truncate">
              {activeBus?.reg || '—'}
            </div>
            <div className="text-[11.5px] text-light-outline truncate">
              {activeDriver?.name || 'Pending'}
            </div>
          </div>
          <div className="rounded-xl bg-light-surface-container-low p-3">
            <div className="text-[11px] text-light-outline font-medium">Started At</div>
            <div className="text-[13.5px] font-bold text-light-on-surface mt-0.5 tabular-nums">
              {activeTrip?.startedAt || 'Not started'}
            </div>
            <div className="text-[11.5px] text-light-outline">
              {activeTrip?.endedAt ? `Ended ${activeTrip.endedAt}` : 'Live session'}
            </div>
          </div>
          <div className="rounded-xl bg-light-surface-container-low p-3">
            <div className="text-[11px] text-light-outline font-medium">Route Distance</div>
            <div className="text-[13.5px] font-bold text-light-on-surface mt-0.5 tabular-nums">
              {combinedRoute?.totalDistanceMeters !== null &&
              combinedRoute?.totalDistanceMeters !== undefined
                ? formatDistanceLabel(combinedRoute.totalDistanceMeters)
                : activeBus?.distanceMeters !== null && activeBus?.distanceMeters !== undefined
                ? formatDistanceLabel(activeBus.distanceMeters)
                : 'Unavailable'}
            </div>
            <div className="text-[11.5px] text-light-outline tabular-nums">
              {combinedRoute?.totalDurationSec
                ? `Est. ${formatDurationLabel(combinedRoute.totalDurationSec)}${
                    combinedRoute.estimatedArrivalTime
                      ? ` · ETA ${combinedRoute.estimatedArrivalTime}`
                      : ''
                  }`
                : 'OSRM path'}
            </div>
          </div>
          <div className="rounded-xl bg-light-surface-container-low p-3">
            <div className="text-[11px] text-light-outline font-medium">Child Pickup</div>
            <div
              className={`text-[13.5px] font-bold mt-0.5 ${
                pickupState.pickedUp ? 'text-success' : 'text-light-on-surface'
              }`}
            >
              {pickupState.pickedUp ? 'Picked Up' : 'Awaiting Pickup'}
            </div>
            <div className="text-[11px] text-light-outline tabular-nums">
              {pickupState.pickedUpAt || activeChild?.name || 'Student'}
            </div>
          </div>
          <div className="rounded-xl bg-light-surface-container-low p-3">
            <div className="text-[11px] text-light-outline font-medium">Child Drop-Off</div>
            <div
              className={`text-[13.5px] font-bold mt-0.5 ${
                dropOffState.droppedOff ? 'text-light-primary' : 'text-light-on-surface'
              }`}
            >
              {dropOffState.droppedOff ? 'Dropped Off' : 'Pending Drop-Off'}
            </div>
            <div className="text-[11px] text-light-outline tabular-nums">
              {dropOffState.droppedOffAt || activeChild?.homeAddress || 'Home Stop'}
            </div>
          </div>
        </div>
      </section>

      {/* Stop-by-Stop Route Timeline */}
      <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Route className="w-4 h-4 text-light-primary" />
            <h3 className="text-[16px] font-bold text-light-on-surface">
              {isDropOff
                ? 'Drop-Off Stops & Student Homes'
                : 'Pickup Stops & School Destination'}
            </h3>
          </div>
          {combinedRoute && (
            <div className="flex flex-wrap items-center gap-2">
              {(combinedRoute.vrpSummary?.applied ||
                combinedRoute.optimizationStatus === 'vrp_applied') && (
                <span className="px-2 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container text-[10.5px] font-bold uppercase tracking-wider">
                  AI VRP Optimized
                </span>
              )}
              <span className="text-[12px] font-semibold text-light-outline tabular-nums">
                {combinedRoute.completedStopsCount} / {combinedRoute.orderedStops.length} Stops ·{' '}
                {isDropOff
                  ? `${combinedRoute.droppedOffStudentCount} / ${combinedRoute.validAssignedStudents} Dropped Off`
                  : `${combinedRoute.pickedUpStudentCount} / ${combinedRoute.validAssignedStudents} Picked Up`}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {isDropOff && (
            <div className="rounded-xl border border-light-primary/35 bg-light-secondary-container/40 p-3.5 flex items-center gap-3">
              <div className="w-7 h-7 rounded-full bg-[#002550] dark:bg-light-primary text-white flex items-center justify-center shrink-0">
                <SchoolIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[14px] font-bold text-light-on-surface truncate">{school.name}</div>
                <div className="text-[12px] text-light-outline truncate">
                  Origin Campus · {school.address}
                </div>
              </div>
            </div>
          )}

          {combinedRoute && combinedRoute.orderedStops.length > 0 ? (
            combinedRoute.orderedStops.map((stop) => {
              const isOwnStop = activeChild
                ? stop.students.some((s) => s.id === activeChild.id)
                : stop.students.some((s) => s.isOwnChild);
              const stopStatus = stop.stopStatus;
              const isCompleted = stopStatus === 'COMPLETED';
              const isArrived = stopStatus === 'ARRIVED';
              const isApproaching = stopStatus === 'APPROACHING';
              const isNext = isDropOff
                ? combinedRoute.nextDropOffStop?.stopKey === stop.stopKey
                : combinedRoute.nextStop?.stopKey === stop.stopKey;
              const stopTime = isDropOff ? stop.dropOffTime : stop.pickupTime;
              const ownEntry = activeChild
                ? stop.students.find((s) => s.id === activeChild.id)
                : stop.students.find((s) => s.isOwnChild);
              return (
                <div
                  key={stop.stopKey}
                  className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                    isArrived
                      ? 'bg-success-container/50 border-success'
                      : isOwnStop || isNext
                      ? 'bg-light-secondary-container/40 border-light-primary/40'
                      : 'bg-light-surface-container-low border-light-outline-variant'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 ${
                      isCompleted || isArrived
                        ? 'bg-success text-white'
                        : isOwnStop || isNext || isApproaching
                        ? 'bg-light-primary text-white'
                        : 'bg-warning text-white'
                    }`}
                  >
                    {isCompleted ? <Check className="w-4 h-4" /> : stop.order}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-bold text-light-on-surface">
                        Stop #{stop.order}: {stop.label}
                        {stopTime ? ` (${stopTime})` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isNext && !isCompleted && !isArrived && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#002550] dark:bg-light-primary text-white">
                            Next Stop
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                            isArrived
                              ? 'bg-success text-white'
                              : isCompleted
                              ? 'bg-success-container text-on-success-container'
                              : isApproaching
                              ? 'bg-light-secondary-container text-light-on-secondary-container'
                              : 'bg-light-surface text-light-outline border border-light-outline-variant'
                          }`}
                        >
                          {stopStatus}
                        </span>
                      </div>
                    </div>
                    {(stop.arrivedAt || stop.completedAt || stop.distanceFromBusMeters != null) && (
                      <div className="text-[11.5px] font-mono text-success tabular-nums mt-1">
                        {stop.arrivedAt ? `Arrived at ${stop.arrivedAt}` : ''}
                        {stop.completedAt ? ` · Completed ${stop.completedAt}` : ''}
                        {!stop.arrivedAt && stop.distanceFromBusMeters != null
                          ? `${stop.distanceFromBusMeters}m from bus`
                          : ''}
                      </div>
                    )}
                    {isOwnStop && activeChild && (
                      <div className="text-[12px] font-semibold text-light-primary mt-1">
                        Assigned {isDropOff ? 'drop-off' : 'pickup'} stop for {activeChild.name}
                        {ownEntry && (
                          <span className="text-light-outline font-normal">
                            {' '}
                            ·{' '}
                            {isDropOff
                              ? ownEntry.droppedOff
                                ? `Dropped off${ownEntry.droppedOffAt ? ` at ${ownEntry.droppedOffAt}` : ''}`
                                : 'Awaiting drop-off verification'
                              : ownEntry.pickedUp
                              ? `Picked up${ownEntry.pickedUpAt ? ` at ${ownEntry.pickedUpAt}` : ''}`
                              : 'Awaiting pickup verification'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          ) : routeStops.length > 0 ? (
            routeStops.map((st) => (
              <div
                key={st.id}
                className="rounded-xl border border-light-outline-variant bg-light-surface-container-low p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 h-7 rounded-full bg-[#002550] dark:bg-light-primary text-white text-[12px] font-bold flex items-center justify-center shrink-0">
                    {st.stopOrder}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-light-on-surface truncate">{st.name}</div>
                    <div className="text-[11.5px] text-light-outline tabular-nums">
                      Pickup: {st.pickupTime} · Drop-Off: {st.dropOffTime || '15:30'}
                    </div>
                  </div>
                </div>
                <MapPin className="w-4 h-4 text-light-primary shrink-0" />
              </div>
            ))
          ) : (
            <div className="rounded-xl border border-light-outline-variant bg-light-surface-container-low p-4 text-[13px] text-light-outline">
              No stops configured on this route yet.
            </div>
          )}

          {/* Final School Destination (Pickup mode) */}
          {!isDropOff && (
            <div className="rounded-xl border border-light-primary/35 bg-light-secondary-container/40 p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-7 h-7 rounded-full bg-[#002550] dark:bg-light-primary text-white flex items-center justify-center shrink-0">
                  <SchoolIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-light-on-surface truncate">{school.name}</div>
                  <div className="text-[12px] text-light-outline truncate">
                    Final Destination · {school.address}
                  </div>
                </div>
              </div>
              {combinedRoute?.destinationArrivedAt ? (
                <span className="text-[11.5px] font-mono font-bold text-success shrink-0">
                  Arrived {combinedRoute.destinationArrivedAt}
                </span>
              ) : combinedRoute?.estimatedArrivalTime ? (
                <span className="text-[11.5px] font-mono font-semibold text-light-primary shrink-0 tabular-nums">
                  Est. Arrival {combinedRoute.estimatedArrivalTime}
                </span>
              ) : null}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

interface ParentTripHistoryViewProps {
  trips: Trip[];
  buses: Bus[];
  drivers: Driver[];
  routes: FleetRoute[];
  activeChild: Student | null;
  onBack: () => void;
  onInspectTrip: (busId: number) => void;
}

export const ParentTripHistoryView: React.FC<ParentTripHistoryViewProps> = ({
  trips,
  buses,
  drivers,
  routes,
  activeChild,
  onBack,
  onInspectTrip,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED' | 'SCHEDULED'>(
    'ALL'
  );

  const filteredTrips = useMemo(() => {
    const sorted = trips.slice().sort((a, b) => b.id - a.id);
    if (statusFilter === 'ALL') return sorted;
    return sorted.filter((t) => t.status === statusFilter);
  }, [trips, statusFilter]);

  return (
    <div className="flex flex-col gap-5">
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-light-surface-container text-light-on-surface flex items-center justify-center transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-light-on-surface">Trip History</h1>
            <p className="text-[12px] text-light-outline">
              Recorded trips for your children&apos;s assigned bus{buses.length === 1 ? '' : 'es'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-light-surface-container-low p-1 rounded-xl border border-light-outline-variant">
          {(['ALL', 'ACTIVE', 'COMPLETED', 'SCHEDULED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-[11.5px] font-bold transition-colors ${
                statusFilter === tab
                  ? 'bg-[#002550] dark:bg-light-primary text-white'
                  : 'text-light-outline hover:bg-light-surface-container hover:text-light-on-surface'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {filteredTrips.length === 0 ? (
        <div className="bg-light-surface rounded-2xl border border-light-outline-variant p-8 text-center flex flex-col items-center gap-2 text-light-outline">
          <BusIcon className="w-8 h-8 text-light-outline" />
          <div className="text-[15px] font-bold text-light-on-surface">No Trips Found</div>
          <p className="text-[13px] max-w-md">
            No {statusFilter === 'ALL' ? '' : statusFilter.toLowerCase() + ' '}trips have been
            recorded for your assigned bus yet.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredTrips.map((trip) => {
            const bus = buses.find((b) => b.id === trip.busId);
            const driver = drivers.find((d) => d.id === trip.driverId);
            const route = routes.find((r) => r.id === trip.routeId);
            const childPicked = activeChild
              ? Boolean(trip.pickedUpStudentIds?.includes(activeChild.id))
              : false;
            const childDropped = activeChild
              ? Boolean(trip.droppedOffStudentIds?.includes(activeChild.id))
              : false;

            return (
              <div
                key={trip.id}
                className="bg-light-surface rounded-2xl border border-light-outline-variant p-4 shadow-sm flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      trip.status === 'ACTIVE'
                        ? 'bg-light-secondary-container text-light-on-secondary-container'
                        : trip.status === 'COMPLETED'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-light-surface-container text-light-outline'
                    }`}
                  >
                    <BusIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[14px] font-bold text-light-on-surface">
                        {trip.tripCode}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-light-surface-container text-light-outline text-[11px] font-semibold">
                        {trip.shift}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                          trip.status === 'ACTIVE'
                            ? 'bg-light-secondary-container text-light-on-secondary-container'
                            : trip.status === 'COMPLETED'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-surface-container text-light-outline'
                        }`}
                      >
                        {trip.status}
                      </span>
                      {childPicked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Picked Up</span>
                        </span>
                      )}
                      {childDropped && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Dropped Off</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[12.5px] text-light-outline mt-1">
                      Bus <strong className="font-mono text-light-on-surface">{bus?.reg || `#${trip.busId}`}</strong>
                      {route ? ` · ${route.shortName}` : ''}
                      {driver ? ` · Driver ${driver.name}` : ''}
                    </div>
                    <div className="text-[11.5px] text-light-outline mt-0.5 tabular-nums flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5" />
                      <span>
                        Started: {trip.startedAt}
                        {trip.endedAt ? ` · Ended: ${trip.endedAt}` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onInspectTrip(trip.busId)}
                  className="min-h-[44px] px-4 rounded-xl bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface text-[12.5px] font-bold transition-colors"
                >
                  Inspect Route
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ParentAttendanceViewProps {
  activeChild: Student | null;
  trips: Trip[];
  notifications: AlertNotification[];
  onBack: () => void;
}

export const ParentAttendanceView: React.FC<ParentAttendanceViewProps> = ({
  activeChild,
  trips,
  notifications,
  onBack,
}) => {
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const boardingEvents = useMemo(() => {
    if (!activeChild) return [];
    const childNotifications = notifications.filter(
      (n) =>
        n.studentId === activeChild.id ||
        n.type === 'stop' ||
        (n.busId && n.busId === activeChild.busId && n.type === 'trip')
    );
    const childTrips = trips.filter(
      (t) =>
        t.busId === activeChild.busId &&
        (t.pickedUpStudentIds?.includes(activeChild.id) ||
          t.droppedOffStudentIds?.includes(activeChild.id) ||
          t.status === 'ACTIVE')
    );
    return { childNotifications, childTrips };
  }, [activeChild, notifications, trips]);

  const monthLabel = monthCursor.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;

  return (
    <div className="flex flex-col gap-5">
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant px-4 py-3 flex items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-light-surface-container text-light-on-surface flex items-center justify-center transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-light-on-surface">Attendance &amp; Boarding Logs</h1>
            <p className="text-[12px] text-light-outline">
              {activeChild
                ? `${activeChild.name} · Real recorded boarding confirmations`
                : 'Select a child to inspect boarding logs'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Calendar Card */}
        <section className="lg:col-span-7 bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-light-primary" />
              <h2 className="text-[16px] font-bold text-light-on-surface">{monthLabel}</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setMonthCursor(new Date(year, month - 1, 1))}
                className="w-10 h-10 rounded-full hover:bg-light-surface-container flex items-center justify-center text-light-on-surface transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setMonthCursor(new Date(year, month + 1, 1))}
                className="w-10 h-10 rounded-full hover:bg-light-surface-container flex items-center justify-center text-light-on-surface transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-light-outline mb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: firstWeekday }).map((_, idx) => (
              <div key={`empty-${idx}`} className="h-10" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const isToday = isCurrentMonth && day === today.getDate();
              const hasActiveBoarding =
                isToday &&
                !Array.isArray(boardingEvents) &&
                boardingEvents.childTrips.some(
                  (t) =>
                    activeChild &&
                    (t.pickedUpStudentIds?.includes(activeChild.id) ||
                      t.droppedOffStudentIds?.includes(activeChild.id))
                );

              return (
                <div
                  key={day}
                  className={`h-10 rounded-xl flex flex-col items-center justify-center text-[13px] font-semibold tabular-nums border ${
                    hasActiveBoarding
                      ? 'bg-success-container border-success/50 text-on-success-container'
                      : isToday
                      ? 'bg-[#002550] dark:bg-light-primary border-[#002550] dark:border-light-primary text-white'
                      : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface'
                  }`}
                >
                  <span>{day}</span>
                  {hasActiveBoarding && <span className="w-1.5 h-1.5 rounded-full bg-success" />}
                </div>
              );
            })}
          </div>
        </section>

        {/* Recorded Boarding & Drop-Off Events Feed */}
        <section className="lg:col-span-5 bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-light-on-surface">
            Recorded Pickup &amp; Drop-Off Events
          </h2>
          {Array.isArray(boardingEvents) ||
          (boardingEvents.childTrips.length === 0 &&
            boardingEvents.childNotifications.length === 0) ? (
            <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-5 text-[13px] text-light-outline">
              No boarding or drop-off confirmations recorded yet for{' '}
              {activeChild?.name || 'this student'}. Real pickup &amp; drop-off confirmations from
              the school trip appear here automatically.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {boardingEvents.childTrips.map((t) => {
                const picked = activeChild
                  ? Boolean(t.pickedUpStudentIds?.includes(activeChild.id))
                  : false;
                const dropped = activeChild
                  ? Boolean(t.droppedOffStudentIds?.includes(activeChild.id))
                  : false;
                return (
                  <div
                    key={t.id}
                    className="rounded-xl border border-light-outline-variant bg-light-surface-container-low p-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-[13px] font-bold text-light-on-surface">
                        {t.shift} Trip · <span className="font-mono">{t.tripCode}</span>
                      </div>
                      <div className="text-[11.5px] text-light-outline tabular-nums">
                        Started {t.startedAt}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {picked && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-success-container text-on-success-container">
                          Picked Up
                        </span>
                      )}
                      {dropped && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-light-secondary-container text-light-on-secondary-container">
                          Dropped Off
                        </span>
                      )}
                      {!picked && !dropped && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-warning-container text-on-warning-container">
                          {t.status}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {boardingEvents.childNotifications.slice(0, 6).map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-light-outline-variant bg-light-surface-container-low p-3.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-light-on-surface truncate">{n.title}</div>
                    <p className="text-[12px] text-light-outline mt-0.5">{n.message}</p>
                  </div>
                  <span className="text-[11px] font-mono text-light-outline shrink-0 tabular-nums">
                    {n.timestamp}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
