import React from 'react';
import {
  Bus as BusIcon,
  Check,
  Home,
  MapPin,
  Navigation,
  School as SchoolIcon,
} from 'lucide-react';
import type {
  Bus,
  BusStop,
  CombinedBusRouteData,
  FleetRoute,
  GpsDevice,
  SchoolConfig,
  Student,
} from '../../types/fleet';

interface ParentStopTimelineProps {
  combinedRoute: CombinedBusRouteData | null;
  fallbackStops: BusStop[];
  selectedStudent: Student | null;
  activeBus: Bus | null;
  activeDevice: GpsDevice | null;
  activeRoute: FleetRoute | null;
  school: SchoolConfig;
}

export const ParentStopTimeline: React.FC<ParentStopTimelineProps> = ({
  combinedRoute,
  fallbackStops,
  selectedStudent,
  activeBus,
  activeDevice,
  activeRoute,
  school,
}) => {
  const isDropOff = combinedRoute?.tripMode === 'dropoff';
  const orderedStops = combinedRoute?.orderedStops || [];
  const nextStopKey = isDropOff
    ? combinedRoute?.nextDropOffStop?.stopKey ?? null
    : combinedRoute?.nextStop?.stopKey ?? null;

  if (orderedStops.length === 0 && fallbackStops.length === 0) {
    return (
      <div className="rounded-2xl bg-[#eff4ff] p-5 text-center border border-[#c3c6d1]/50">
        <MapPin className="w-6 h-6 text-[#0051d5] mx-auto mb-2" />
        <p className="text-[14px] font-semibold text-[#002550]">
          {activeBus
            ? 'No pickup stops mapped on this bus route yet'
            : 'No bus assigned yet'}
        </p>
        <p className="text-[12px] text-[#43474f] mt-1">
          {activeBus
            ? `Destination remains ${school.name}. Stops will appear here automatically once the school administrator assigns pickup points.`
            : 'Pickup stops and live route progress will appear once the school assigns a bus to your child.'}
        </p>
      </div>
    );
  }

  // Determine where to render the live bus position banner along the ordered stops
  const arrivedIdx = orderedStops.findIndex((s) => s.stopStatus === 'ARRIVED');
  const nextStopIdx =
    arrivedIdx >= 0
      ? arrivedIdx
      : nextStopKey
      ? orderedStops.findIndex((s) => s.stopKey === nextStopKey)
      : -1;

  return (
    <div className="flex flex-col">
      {combinedRoute && orderedStops.length > 0 && (
        <div className="mb-4 rounded-xl bg-[#F8FAFF] border border-[#DCE9FF] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="font-bold text-[#002550] tabular-nums">
            {isDropOff ? 'Drop-Off' : 'Pickup'} Progress: {combinedRoute.completedStopsCount} /{' '}
            {orderedStops.length} Stops Completed
          </span>
          <span className="font-mono text-[11px] font-semibold text-[#2563EB] tabular-nums">
            Auto-Geofence: {combinedRoute.stopGeofenceRadiusMeters}m
          </span>
        </div>
      )}

      {/* Bus Start Origin Node */}
      {combinedRoute?.busStartLocation && (
        <div className="flex gap-3.5 relative pb-5">
          <div className="absolute left-[15px] top-8 bottom-0 w-0.5 bg-[#d3e4fe]" />
          <div className="relative z-10 w-8 h-8 rounded-full bg-[#e5eeff] text-[#002550] flex items-center justify-center shrink-0 border border-[#c3c6d1]">
            <Navigation className="w-3.5 h-3.5 text-[#0051d5]" />
          </div>
          <div className="flex-1 min-w-0 pt-0.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#0b1c30] truncate">
                Route Start Origin
              </span>
              <span className="text-[11px] font-mono text-[#43474f] uppercase shrink-0">
                {combinedRoute.busStartLocation.source === 'trip_start'
                  ? 'Trip Start'
                  : combinedRoute.busStartLocation.source === 'live_gps'
                  ? 'Live GPS'
                  : 'Last Known'}
              </span>
            </div>
            <p className="text-[12px] font-mono text-[#43474f] tabular-nums mt-0.5">
              {combinedRoute.busStartLocation.lat.toFixed(5)},{' '}
              {combinedRoute.busStartLocation.lng.toFixed(5)}
            </p>
          </div>
        </div>
      )}

      {/* Combined Route Ordered Stops (Automatic Geofence Lifecycle) */}
      {orderedStops.length > 0
        ? orderedStops.map((stop, idx) => {
            const stopStatus = stop.stopStatus;
            const isArrived = stopStatus === 'ARRIVED';
            const isCompleted = stopStatus === 'COMPLETED';
            const isApproaching = stopStatus === 'APPROACHING';
            const isNext = nextStopKey === stop.stopKey;
            const containsOwnChild = stop.students.some(
              (s) => s.isOwnChild || (selectedStudent && s.id === selectedStudent.id)
            );
            const ownChildEntry =
              stop.students.find((s) => selectedStudent && s.id === selectedStudent.id) ||
              stop.students.find((s) => s.isOwnChild);

            const showBusEnRouteBeforeThisStop =
              Boolean(activeBus && activeDevice) &&
              ((nextStopIdx >= 0 && idx === nextStopIdx) ||
                (nextStopIdx === -1 && idx === 0 && !combinedRoute?.allStopsCompleted));

            const statusBadgeClass = isArrived
              ? 'bg-[#15803D] text-white'
              : isCompleted
              ? 'bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC]'
              : isApproaching
              ? 'bg-[#DBEAFE] text-[#1D4ED8] border border-[#93C5FD]'
              : 'bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]';

            return (
              <React.Fragment key={stop.stopKey}>
                {showBusEnRouteBeforeThisStop && activeBus && (
                  <div className="ml-11 mb-4 rounded-xl bg-[#dbe1ff]/55 border border-[#b4c5ff] px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-[#ffddb8] text-[#382100] flex items-center justify-center shrink-0">
                        <BusIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[12px] font-bold text-[#002550] truncate">
                          {isArrived
                            ? `${activeBus.reg} Arrived at Stop #${stop.order}`
                            : `${activeBus.reg} En Route to Stop #${stop.order}`}
                        </div>
                        <div className="text-[11px] text-[#43474f] truncate">
                          {activeDevice
                            ? `${activeDevice.status} · Updated ${activeDevice.lastUpdate}`
                            : 'Waiting for live GPS signal'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        activeDevice?.status === 'ONLINE' ? 'bg-[#15803D]' : 'bg-[#B45309]'
                      }`}
                    />
                  </div>
                )}

                <div className="flex gap-3.5 relative pb-5">
                  <div className="absolute left-[15px] top-8 bottom-0 w-0.5 bg-[#d3e4fe]" />

                  {/* Node Marker */}
                  {isCompleted ? (
                    <div className="relative z-10 w-8 h-8 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0 border border-[#86EFAC]">
                      <Check className="w-4 h-4" />
                    </div>
                  ) : isArrived ? (
                    <div className="relative z-10 w-8 h-8 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0 ring-4 ring-[#86EFAC]/55 font-mono text-[12px] font-bold">
                      {stop.order}
                    </div>
                  ) : containsOwnChild ? (
                    <div className="relative z-10 w-8 h-8 rounded-full bg-[#ffddb8] text-[#382100] flex items-center justify-center shrink-0 ring-4 ring-[#ffddb8]/45">
                      <Home className="w-4 h-4" />
                    </div>
                  ) : isNext || isApproaching ? (
                    <div className="relative z-10 w-8 h-8 rounded-full bg-[#0051d5] text-white flex items-center justify-center shrink-0 ring-4 ring-[#316bf3]/25 font-mono text-[12px] font-bold">
                      {stop.order}
                    </div>
                  ) : (
                    <div className="relative z-10 w-8 h-8 rounded-full bg-[#e5eeff] text-[#43474f] flex items-center justify-center shrink-0 font-mono text-[12px] font-bold">
                      {stop.order}
                    </div>
                  )}

                  {/* Stop Card / Row */}
                  <div
                    className={`flex-1 min-w-0 rounded-xl p-3 transition-colors ${
                      isArrived
                        ? 'bg-[#F0FDF4] border border-[#15803D] shadow-[0_4px_16px_rgba(21,128,61,0.08)]'
                        : containsOwnChild
                        ? 'bg-white border border-[#ffb95f] shadow-[0_4px_16px_rgba(18,59,112,0.06)]'
                        : isNext || isApproaching
                        ? 'bg-[#eff4ff] border border-[#b4c5ff]'
                        : 'bg-transparent px-0 py-0.5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[13.5px] font-bold truncate ${
                              isCompleted ? 'text-[#43474f]' : 'text-[#002550]'
                            }`}
                          >
                            Stop #{stop.order} · {stop.label}
                          </span>
                          {containsOwnChild && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#ffddb8] text-[#653e00]">
                              Your Child&apos;s Stop
                            </span>
                          )}
                          {isNext && !isCompleted && !isArrived && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#0051d5] text-white">
                              Next Stop
                            </span>
                          )}
                        </div>
                        <p className="text-[12px] text-[#43474f] mt-0.5">
                          {containsOwnChild && ownChildEntry
                            ? `${ownChildEntry.name}${
                                isDropOff
                                  ? ownChildEntry.droppedOff
                                    ? ` · Dropped off${
                                        ownChildEntry.droppedOffAt
                                          ? ` at ${ownChildEntry.droppedOffAt}`
                                          : ''
                                      }`
                                    : ' · Awaiting verified drop-off'
                                  : ownChildEntry.pickedUp
                                  ? ` · Picked up${
                                      ownChildEntry.pickedUpAt
                                        ? ` at ${ownChildEntry.pickedUpAt}`
                                        : ''
                                    }`
                                  : ' · Awaiting verified pickup'
                              }`
                            : isDropOff
                            ? `${stop.droppedOffCount}/${stop.totalStudents} student${
                                stop.totalStudents === 1 ? '' : 's'
                              } dropped off`
                            : `${stop.pickedUpCount}/${stop.totalStudents} student${
                                stop.totalStudents === 1 ? '' : 's'
                              } picked up`}
                        </p>
                        {(stop.arrivedAt || stop.completedAt) && (
                          <p className="text-[11px] font-mono font-semibold text-[#15803D] tabular-nums mt-0.5">
                            {stop.arrivedAt ? `Arrived at ${stop.arrivedAt}` : ''}
                            {stop.completedAt ? ` · Departed ${stop.completedAt}` : ''}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0 flex flex-col items-end gap-1">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${statusBadgeClass}`}
                        >
                          {stopStatus}
                        </span>
                        {stop.distanceFromBusMeters != null ? (
                          <div className="text-[11px] font-mono text-[#737780] tabular-nums">
                            {stop.distanceFromBusMeters}m from bus
                          </div>
                        ) : stop.distanceFromPrevMeters != null ? (
                          <div className="text-[11px] font-mono text-[#737780] tabular-nums">
                            {(stop.distanceFromPrevMeters / 1000).toFixed(2)} km leg
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        : fallbackStops.map((st) => {
            const isChildStop = selectedStudent?.stopId === st.id;
            return (
              <div key={st.id} className="flex gap-3.5 relative pb-5">
                <div className="absolute left-[15px] top-8 bottom-0 w-0.5 bg-[#d3e4fe]" />
                <div
                  className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 font-mono text-[12px] font-bold ${
                    isChildStop
                      ? 'bg-[#ffddb8] text-[#382100] ring-4 ring-[#ffddb8]/45'
                      : 'bg-[#e5eeff] text-[#002550]'
                  }`}
                >
                  {isChildStop ? <Home className="w-4 h-4" /> : st.stopOrder}
                </div>
                <div
                  className={`flex-1 min-w-0 ${
                    isChildStop
                      ? 'bg-white border border-[#ffb95f] rounded-xl p-3'
                      : 'pt-0.5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-semibold text-[#002550] truncate">
                      Stop #{st.stopOrder} · {st.name}
                    </span>
                    <span className="text-[11px] font-mono font-semibold text-[#43474f] tabular-nums shrink-0">
                      {st.pickupTime}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#43474f] mt-0.5">
                    {isChildStop && selectedStudent
                      ? `Assigned stop for ${selectedStudent.name}`
                      : activeRoute
                      ? `Route ${activeRoute.shortName}`
                      : 'Scheduled pickup stop'}
                  </p>
                </div>
              </div>
            );
          })}

      {/* Live Bus Completion Banner */}
      {!isDropOff && combinedRoute?.allStopsCompleted && activeBus && (
        <div className="ml-11 mb-4 rounded-xl bg-[#DCFCE7] border border-[#86EFAC] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0">
              <BusIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-bold text-[#14532D] truncate">
                {combinedRoute.destinationArrivedAt
                  ? `${activeBus.reg} Arrived at ${school.name}`
                  : `${activeBus.reg} Heading to School`}
              </div>
              <div className="text-[11px] text-[#166534] truncate">
                {combinedRoute.destinationArrivedAt
                  ? `All pickup stops completed · Arrived at ${combinedRoute.destinationArrivedAt}`
                  : `All pickup stops completed · Proceeding to ${school.name}`}
              </div>
            </div>
          </div>
        </div>
      )}

      {isDropOff && combinedRoute?.allStopsCompleted && activeBus && (
        <div className="ml-11 mb-4 rounded-xl bg-[#DCFCE7] border border-[#86EFAC] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-[#15803D] text-white flex items-center justify-center shrink-0">
              <Check className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-bold text-[#14532D] truncate">
                {activeBus.reg} · All Drop-Off Stops Completed
              </div>
              <div className="text-[11px] text-[#166534] truncate">
                {combinedRoute.destinationArrivedAt
                  ? `Route completed at ${combinedRoute.destinationArrivedAt}`
                  : 'All drop-off stops have been visited along the route.'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Campus Node */}
      <div className="flex gap-3.5 relative pt-0.5">
        <div className="relative z-10 w-8 h-8 rounded-full bg-[#002550] text-white flex items-center justify-center shrink-0">
          <SchoolIcon className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0 flex items-center justify-between gap-2 pt-0.5">
          <div className="min-w-0">
            <div className="text-[13.5px] font-bold text-[#002550] truncate">
              {school.name}
            </div>
            <div className="text-[12px] text-[#43474f] truncate">
              {isDropOff ? 'Departure Campus' : 'Final Destination'} · Geofence Alert Zone{' '}
              {school.alertRadiusMeters}m
            </div>
          </div>
          {combinedRoute?.destinationArrivedAt ? (
            <span className="text-[11.5px] font-mono font-bold text-[#15803D] tabular-nums shrink-0">
              Arrived {combinedRoute.destinationArrivedAt}
            </span>
          ) : activeBus?.etaMinutes != null ? (
            <span className="text-[12px] font-mono font-bold text-[#0051d5] tabular-nums shrink-0">
              Est. {activeBus.etaMinutes} min
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};
