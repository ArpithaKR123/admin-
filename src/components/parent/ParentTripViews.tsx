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
      <div className="bg-white rounded-2xl border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-[#EFF4FF] text-[#0B1C30] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-[#0B1C30]">Trip Details</h1>
            <p className="text-[12px] text-[#64748B]">
              {activeBus ? `${activeBus.reg} · ` : ''}
              {activeRoute ? activeRoute.name : 'Assigned Route Manifest'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#F4F7FC] p-1 border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => onChangeRouteMode('pickup')}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors ${
                routeMode === 'pickup' ? 'bg-[#002550] text-white' : 'text-[#43474F]'
              }`}
            >
              Pickup
            </button>
            <button
              type="button"
              onClick={() => onChangeRouteMode('dropoff')}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors ${
                routeMode === 'dropoff' ? 'bg-[#002550] text-white' : 'text-[#43474F]'
              }`}
            >
              Drop-Off
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('live-tracking')}
            className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[13px] font-bold inline-flex items-center gap-1.5"
          >
            <Navigation className="w-4 h-4" />
            <span>Live Map</span>
          </button>
        </div>
      </div>

      {/* Trip Summary Card */}
      <section className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11.5px] font-bold uppercase tracking-wider text-[#2563EB]">
              {activeTrip ? `${activeTrip.tripCode} · ${activeTrip.shift} Shift` : 'Route Summary'}
            </div>
            <h2 className="text-[18px] font-bold text-[#0B1C30] mt-0.5">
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
                ? 'bg-[#EFF6FF] text-[#2563EB]'
                : activeTrip?.status === 'COMPLETED'
                ? 'bg-[#ECFDF5] text-[#047857]'
                : 'bg-[#F1F5F9] text-[#475569]'
            }`}
          >
            {activeTrip?.status || 'STANDBY'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-[#F1F5F9]">
          <div className="rounded-xl bg-[#F8FAFF] p-3">
            <div className="text-[11px] text-[#64748B] font-medium">Bus &amp; Driver</div>
            <div className="text-[13.5px] font-bold text-[#0B1C30] mt-0.5 truncate">
              {activeBus?.reg || '—'}
            </div>
            <div className="text-[11.5px] text-[#43474F] truncate">
              {activeDriver?.name || 'Pending'}
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFF] p-3">
            <div className="text-[11px] text-[#64748B] font-medium">Started At</div>
            <div className="text-[13.5px] font-bold text-[#0B1C30] mt-0.5 tabular-nums">
              {activeTrip?.startedAt || 'Not started'}
            </div>
            <div className="text-[11.5px] text-[#43474F]">
              {activeTrip?.endedAt ? `Ended ${activeTrip.endedAt}` : 'Live session'}
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFF] p-3">
            <div className="text-[11px] text-[#64748B] font-medium">Route Distance</div>
            <div className="text-[13.5px] font-bold text-[#0B1C30] mt-0.5 tabular-nums">
              {combinedRoute?.totalDistanceMeters !== null &&
              combinedRoute?.totalDistanceMeters !== undefined
                ? formatDistanceLabel(combinedRoute.totalDistanceMeters)
                : activeBus?.distanceMeters !== null && activeBus?.distanceMeters !== undefined
                ? formatDistanceLabel(activeBus.distanceMeters)
                : 'Unavailable'}
            </div>
            <div className="text-[11.5px] text-[#43474F]">
              {combinedRoute?.totalDurationSec
                ? `Est. ${formatDurationLabel(combinedRoute.totalDurationSec)}`
                : 'OSRM path'}
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFF] p-3">
            <div className="text-[11px] text-[#64748B] font-medium">Child Pickup</div>
            <div
              className={`text-[13.5px] font-bold mt-0.5 ${
                pickupState.pickedUp ? 'text-[#15803D]' : 'text-[#0B1C30]'
              }`}
            >
              {pickupState.pickedUp ? 'Picked Up' : 'Awaiting Pickup'}
            </div>
            <div className="text-[11px] text-[#43474F] tabular-nums">
              {pickupState.pickedUpAt || activeChild?.name || 'Student'}
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFF] p-3">
            <div className="text-[11px] text-[#64748B] font-medium">Child Drop-Off</div>
            <div
              className={`text-[13.5px] font-bold mt-0.5 ${
                dropOffState.droppedOff ? 'text-[#1D4ED8]' : 'text-[#0B1C30]'
              }`}
            >
              {dropOffState.droppedOff ? 'Dropped Off' : 'Pending Drop-Off'}
            </div>
            <div className="text-[11px] text-[#43474F] tabular-nums">
              {dropOffState.droppedOffAt || activeChild?.homeAddress || 'Home Stop'}
            </div>
          </div>
        </div>
      </section>

      {/* Stop-by-Stop Route Timeline */}
      <section className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Route className="w-4 h-4 text-[#2563EB]" />
            <h3 className="text-[16px] font-bold text-[#0B1C30]">
              {isDropOff
                ? 'Drop-Off Stops & Student Homes'
                : 'Pickup Stops & School Destination'}
            </h3>
          </div>
          {combinedRoute && (
            <span className="text-[12px] font-semibold text-[#64748B] tabular-nums">
              {combinedRoute.completedStopsCount} / {combinedRoute.orderedStops.length} Stops ·{' '}
              {isDropOff
                ? `${combinedRoute.droppedOffStudentCount} / ${combinedRoute.validAssignedStudents} Dropped Off`
                : `${combinedRoute.pickedUpStudentCount} / ${combinedRoute.validAssignedStudents} Picked Up`}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {isDropOff && (
            <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF4FF] p-3.5 flex items-center gap-3">
              <div className="w-7 h-7 rounded-full bg-[#002550] text-white flex items-center justify-center shrink-0">
                <SchoolIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[14px] font-bold text-[#002550] truncate">{school.name}</div>
                <div className="text-[12px] text-[#43474F] truncate">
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
                      ? 'bg-[#F0FDF4] border-[#15803D]'
                      : isOwnStop || isNext
                      ? 'bg-[#EFF4FF] border-[#93C5FD]'
                      : 'bg-[#F8FAFF] border-[#E2E8F0]'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-full text-[12px] font-bold flex items-center justify-center shrink-0 ${
                      isCompleted || isArrived
                        ? 'bg-[#10B981] text-white'
                        : isOwnStop || isNext || isApproaching
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#F59E0B] text-white'
                    }`}
                  >
                    {isCompleted ? <Check className="w-4 h-4" /> : stop.order}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-bold text-[#0B1C30]">
                        Stop #{stop.order}: {stop.label}
                        {stopTime ? ` (${stopTime})` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isNext && !isCompleted && !isArrived && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#002550] text-white">
                            Next Stop
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                            isArrived
                              ? 'bg-[#15803D] text-white'
                              : isCompleted
                              ? 'bg-[#ECFDF5] text-[#047857]'
                              : isApproaching
                              ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                              : 'bg-white text-[#64748B] border border-[#E2E8F0]'
                          }`}
                        >
                          {stopStatus}
                        </span>
                      </div>
                    </div>
                    {(stop.arrivedAt || stop.completedAt || stop.distanceFromBusMeters != null) && (
                      <div className="text-[11.5px] font-mono text-[#15803D] tabular-nums mt-1">
                        {stop.arrivedAt ? `Arrived at ${stop.arrivedAt}` : ''}
                        {stop.completedAt ? ` · Completed ${stop.completedAt}` : ''}
                        {!stop.arrivedAt && stop.distanceFromBusMeters != null
                          ? `${stop.distanceFromBusMeters}m from bus`
                          : ''}
                      </div>
                    )}
                    {isOwnStop && activeChild && (
                      <div className="text-[12px] font-semibold text-[#1D4ED8] mt-1">
                        Assigned {isDropOff ? 'drop-off' : 'pickup'} stop for {activeChild.name}
                        {ownEntry && (
                          <span className="text-[#43474F] font-normal">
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
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFF] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 h-7 rounded-full bg-[#123B70] text-white text-[12px] font-bold flex items-center justify-center shrink-0">
                    {st.stopOrder}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-[#0B1C30] truncate">{st.name}</div>
                    <div className="text-[11.5px] text-[#64748B] tabular-nums">
                      Pickup: {st.pickupTime} · Drop-Off: {st.dropOffTime || '15:30'}
                    </div>
                  </div>
                </div>
                <MapPin className="w-4 h-4 text-[#2563EB] shrink-0" />
              </div>
            ))
          ) : (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFF] p-4 text-[13px] text-[#64748B]">
              No stops configured on this route yet.
            </div>
          )}

          {/* Final School Destination (Pickup mode) */}
          {!isDropOff && (
            <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF4FF] p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-7 h-7 rounded-full bg-[#002550] text-white flex items-center justify-center shrink-0">
                  <SchoolIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-[#002550] truncate">{school.name}</div>
                  <div className="text-[12px] text-[#43474F] truncate">
                    Final Destination · {school.address}
                  </div>
                </div>
              </div>
              {combinedRoute?.destinationArrivedAt && (
                <span className="text-[11.5px] font-mono font-bold text-[#15803D] shrink-0">
                  Arrived {combinedRoute.destinationArrivedAt}
                </span>
              )}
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
      <div className="bg-white rounded-2xl border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-[#EFF4FF] text-[#0B1C30] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-[#0B1C30]">Trip History</h1>
            <p className="text-[12px] text-[#64748B]">
              Recorded trips for your children&apos;s assigned bus{buses.length === 1 ? '' : 'es'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-[#F4F7FC] p-1 rounded-xl">
          {(['ALL', 'ACTIVE', 'COMPLETED', 'SCHEDULED'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-[11.5px] font-bold transition-colors ${
                statusFilter === tab
                  ? 'bg-[#002550] text-white'
                  : 'text-[#43474F] hover:bg-[#DCE9FF]'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {filteredTrips.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center flex flex-col items-center gap-2 text-[#64748B]">
          <BusIcon className="w-8 h-8 text-[#94A3B8]" />
          <div className="text-[15px] font-bold text-[#0B1C30]">No Trips Found</div>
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
                className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-sm flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      trip.status === 'ACTIVE'
                        ? 'bg-[#EFF6FF] text-[#2563EB]'
                        : trip.status === 'COMPLETED'
                        ? 'bg-[#ECFDF5] text-[#10B981]'
                        : 'bg-[#F1F5F9] text-[#64748B]'
                    }`}
                  >
                    <BusIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[14px] font-bold text-[#0B1C30]">
                        {trip.tripCode}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[#43474F] text-[11px] font-semibold">
                        {trip.shift}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                          trip.status === 'ACTIVE'
                            ? 'bg-[#DBEAFE] text-[#1D4ED8]'
                            : trip.status === 'COMPLETED'
                            ? 'bg-[#ECFDF5] text-[#047857]'
                            : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                      >
                        {trip.status}
                      </span>
                      {childPicked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Picked Up</span>
                        </span>
                      )}
                      {childDropped && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Dropped Off</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[12.5px] text-[#43474F] mt-1">
                      Bus <strong className="font-mono">{bus?.reg || `#${trip.busId}`}</strong>
                      {route ? ` · ${route.shortName}` : ''}
                      {driver ? ` · Driver ${driver.name}` : ''}
                    </div>
                    <div className="text-[11.5px] text-[#64748B] mt-0.5 tabular-nums flex items-center gap-2">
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
                  className="min-h-[44px] px-4 rounded-xl bg-[#F4F7FC] hover:bg-[#EFF4FF] text-[#002550] text-[12.5px] font-bold"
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
      <div className="bg-white rounded-2xl border border-[#E2E8F0] px-4 py-3 flex items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-[#EFF4FF] text-[#0B1C30] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-[#0B1C30]">Attendance &amp; Boarding Logs</h1>
            <p className="text-[12px] text-[#64748B]">
              {activeChild
                ? `${activeChild.name} · Real recorded boarding confirmations`
                : 'Select a child to inspect boarding logs'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Calendar Card */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#2563EB]" />
              <h2 className="text-[16px] font-bold text-[#0B1C30]">{monthLabel}</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setMonthCursor(new Date(year, month - 1, 1))}
                className="w-10 h-10 rounded-full hover:bg-[#EFF4FF] flex items-center justify-center text-[#0B1C30]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setMonthCursor(new Date(year, month + 1, 1))}
                className="w-10 h-10 rounded-full hover:bg-[#EFF4FF] flex items-center justify-center text-[#0B1C30]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-[#64748B] mb-2">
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
                      ? 'bg-[#ECFDF5] border-[#86EFAC] text-[#047857]'
                      : isToday
                      ? 'bg-[#002550] border-[#002550] text-white'
                      : 'bg-[#F8FAFF] border-[#E2E8F0] text-[#0B1C30]'
                  }`}
                >
                  <span>{day}</span>
                  {hasActiveBoarding && <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />}
                </div>
              );
            })}
          </div>
        </section>

        {/* Recorded Boarding & Drop-Off Events Feed */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm flex flex-col gap-3">
          <h2 className="text-[16px] font-bold text-[#0B1C30]">
            Recorded Pickup &amp; Drop-Off Events
          </h2>
          {Array.isArray(boardingEvents) ||
          (boardingEvents.childTrips.length === 0 &&
            boardingEvents.childNotifications.length === 0) ? (
            <div className="rounded-xl bg-[#F8FAFF] border border-[#E2E8F0] p-5 text-[13px] text-[#64748B]">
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
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFF] p-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-[13px] font-bold text-[#0B1C30]">
                        {t.shift} Trip · <span className="font-mono">{t.tripCode}</span>
                      </div>
                      <div className="text-[11.5px] text-[#64748B] tabular-nums">
                        Started {t.startedAt}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {picked && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#ECFDF5] text-[#047857]">
                          Picked Up
                        </span>
                      )}
                      {dropped && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#EFF6FF] text-[#1D4ED8]">
                          Dropped Off
                        </span>
                      )}
                      {!picked && !dropped && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FEF3C7] text-[#B45309]">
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
                  className="rounded-xl border border-[#E2E8F0] bg-white p-3.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-[#0B1C30] truncate">{n.title}</div>
                    <p className="text-[12px] text-[#43474F] mt-0.5">{n.message}</p>
                  </div>
                  <span className="text-[11px] font-mono text-[#64748B] shrink-0 tabular-nums">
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
