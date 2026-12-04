import React, { useState } from 'react';
import {
  ArrowLeft,
  Bus as BusIcon,
  Check,
  ChevronDown,
  Clock,
  Crosshair,
  Headset,
  Minus,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  Route,
  School as SchoolIcon,
  WifiOff,
} from 'lucide-react';
import type { CombinedBusRouteData, SchoolConfig, Student } from '../../types/fleet';
import { ParentLiveMap } from './ParentLiveMap';
import {
  formatDistanceLabel,
  formatDurationLabel,
  getInitials,
  type ActiveChildContext,
  type ParentScreenId,
} from './parentTypes';

interface ParentLiveTrackingViewProps {
  school: SchoolConfig;
  students: Student[];
  activeContext: ActiveChildContext | null;
  combinedRoute: CombinedBusRouteData | null;
  routeMode: 'pickup' | 'dropoff';
  onChangeRouteMode: (mode: 'pickup' | 'dropoff') => void;
  socketConnected: boolean;
  liveSpeedKmh: number | null;
  onSelectChild: (student: Student) => void;
  onRefresh: () => Promise<void>;
  onNavigate: (screen: ParentScreenId) => void;
}

export const ParentLiveTrackingView: React.FC<ParentLiveTrackingViewProps> = ({
  school,
  students,
  activeContext,
  combinedRoute,
  routeMode,
  onChangeRouteMode,
  socketConnected,
  liveSpeedKmh,
  onSelectChild,
  onRefresh,
  onNavigate,
}) => {
  const [layerMode, setLayerMode] = useState<'satellite' | 'street'>('satellite');
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [zoomDeltaSignal, setZoomDeltaSignal] = useState({ seq: 0, delta: 0 });
  const [stopsExpanded, setStopsExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const activeChild = activeContext?.student || null;
  const activeBus = activeContext?.bus || null;
  const activeDriver = activeContext?.driver || null;
  const activeDevice = activeContext?.device || null;
  const activeRoute = activeContext?.route || null;
  const isDropOff = (combinedRoute?.tripMode ?? routeMode) === 'dropoff';

  const isLiveGpsOnline = Boolean(
    activeDevice &&
      activeDevice.status === 'ONLINE' &&
      activeDevice.lat !== null &&
      activeDevice.lng !== null
  );

  const hasAnyCoordinate = Boolean(
    (activeDevice && activeDevice.lat !== null && activeDevice.lng !== null) ||
      combinedRoute?.liveBusLocation
  );

  const lastTimestamp =
    activeDevice?.lastUpdate || combinedRoute?.liveBusLocation?.lastUpdate || null;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const etaDisplay =
    isLiveGpsOnline && activeBus?.etaMinutes !== null && activeBus?.etaMinutes !== undefined
      ? `${activeBus.etaMinutes} min${activeBus.etaMinutes === 1 ? '' : 's'}`
      : 'Unavailable';

  const distanceDisplay =
    isLiveGpsOnline && activeBus?.distanceMeters !== null && activeBus?.distanceMeters !== undefined
      ? formatDistanceLabel(activeBus.distanceMeters)
      : combinedRoute?.totalDistanceMeters !== null &&
        combinedRoute?.totalDistanceMeters !== undefined
      ? `${(combinedRoute.totalDistanceMeters / 1000).toFixed(2)} km route`
      : 'Unavailable';

  const effectiveSpeed =
    activeDevice?.speedKmh !== null && activeDevice?.speedKmh !== undefined
      ? activeDevice.speedKmh
      : liveSpeedKmh;

  const speedDisplay =
    isLiveGpsOnline && effectiveSpeed !== null
      ? `${Math.round(effectiveSpeed)} km/h`
      : 'Unavailable';

  const updatedDisplay = lastTimestamp || 'Unavailable';

  const startLabel = isDropOff
    ? school.name
    : combinedRoute?.orderedStops[0]?.label ||
      activeChild?.pickupAddress ||
      'Assigned Pickup Stop';

  const endLabel = isDropOff
    ? combinedRoute?.orderedStops[combinedRoute.orderedStops.length - 1]?.label ||
      activeChild?.homeAddress ||
      'Home Drop-Off Stop'
    : school.name;

  return (
    <div className="flex flex-col gap-4">
      {/* Top HUD Bar */}
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={() => onNavigate('dashboard')}
            className="w-11 h-11 rounded-full hover:bg-light-surface-container text-light-on-surface flex items-center justify-center shrink-0 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[17px] font-bold text-light-on-surface truncate leading-tight">
              Live Bus Tracking ({isDropOff ? 'Drop-Off' : 'Pickup'})
            </h1>
            <p className="text-[12px] text-light-outline truncate">
              {activeChild ? activeChild.name.split(' ')[0] : 'Student'} ·{' '}
              {activeBus ? activeBus.reg : 'No Bus Assigned'} ·{' '}
              {socketConnected ? 'Live Socket' : 'Server Disconnected'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
            <button
              type="button"
              onClick={() => onChangeRouteMode('pickup')}
              className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition-colors ${
                routeMode === 'pickup'
                  ? 'bg-[#002550] dark:bg-light-primary text-white'
                  : 'text-light-outline hover:text-light-on-surface hover:bg-light-surface-container'
              }`}
            >
              Pickup
            </button>
            <button
              type="button"
              onClick={() => onChangeRouteMode('dropoff')}
              className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition-colors ${
                routeMode === 'dropoff'
                  ? 'bg-[#002550] dark:bg-light-primary text-white'
                  : 'text-light-outline hover:text-light-on-surface hover:bg-light-surface-container'
              }`}
            >
              Drop-Off
            </button>
          </div>

          {students.length > 1 && (
            <div className="hidden sm:flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
              {students.map((stu) => {
                const selected = activeChild?.id === stu.id;
                return (
                  <button
                    key={stu.id}
                    type="button"
                    onClick={() => onSelectChild(stu)}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition-colors ${
                      selected
                        ? 'bg-[#002550] dark:bg-light-primary text-white'
                        : 'text-light-outline hover:text-light-on-surface hover:bg-light-surface-container'
                    }`}
                  >
                    {stu.name.split(' ')[0]}
                  </button>
                );
              })}
            </div>
          )}

          <span
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold tracking-wide uppercase inline-flex items-center gap-1.5 ${
              isLiveGpsOnline
                ? 'bg-success-container text-on-success-container border border-success/40'
                : 'bg-light-error text-white'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isLiveGpsOnline ? 'bg-success animate-pulse' : 'bg-white/80'
              }`}
            />
            <span>{isLiveGpsOnline ? 'LIVE GPS' : activeDevice?.status || 'OFFLINE'}</span>
          </span>
        </div>
      </div>

      {!socketConnected && (
        <div
          role="status"
          className="rounded-2xl bg-warning-container border border-warning/40 px-4 py-2.5 flex items-center gap-2.5 text-[12.5px] font-semibold text-on-warning-container"
        >
          <WifiOff className="w-4 h-4 shrink-0 text-warning" />
          <span>Server disconnected — reconnecting automatically to resume live bus updates.</span>
        </div>
      )}

      {/* Offline / Waiting Banner */}
      {!isLiveGpsOnline && (
        <div
          role="status"
          className="rounded-2xl bg-light-error-container border border-light-error/35 px-4 py-3 flex items-center gap-2.5 text-[12.5px] font-semibold text-light-on-error-container"
        >
          <WifiOff className="w-4 h-4 shrink-0 text-light-error" />
          <span>
            {hasAnyCoordinate && lastTimestamp
              ? `GPS offline. Showing last recorded coordinate (${lastTimestamp}) — not live.`
              : 'Waiting for Real Tracker GPS coordinates from the assigned bus.'}
          </span>
        </div>
      )}

      {/* Map + Floating Controls + Bottom Telemetry Sheet */}
      <div className="bg-light-surface rounded-3xl border border-light-outline-variant shadow-[0_8px_24px_rgba(18,59,112,0.08)] dark:shadow-none overflow-hidden flex flex-col">
        <div className="relative min-h-[380px] sm:min-h-[450px]">
          <ParentLiveMap
            mode={layerMode}
            school={school}
            bus={activeBus}
            device={activeDevice}
            activeChild={activeChild}
            combinedRoute={combinedRoute}
            recenterSignal={recenterSignal}
            zoomDeltaSignal={zoomDeltaSignal}
            minHeightClass="min-h-[380px] sm:min-h-[450px]"
          />

          {/* Top-left Satellite / Street Map Switch */}
          <div className="absolute top-3 left-3 z-[450] inline-flex items-center rounded-xl bg-light-surface/95 backdrop-blur-md p-1 shadow-md border border-light-outline-variant">
            <button
              type="button"
              onClick={() => setLayerMode('satellite')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors ${
                layerMode === 'satellite'
                  ? 'bg-[#002550] dark:bg-light-primary text-white'
                  : 'text-light-on-surface hover:bg-light-surface-container'
              }`}
            >
              Satellite
            </button>
            <button
              type="button"
              onClick={() => setLayerMode('street')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors ${
                layerMode === 'street'
                  ? 'bg-[#002550] dark:bg-light-primary text-white'
                  : 'text-light-on-surface hover:bg-light-surface-container'
              }`}
            >
              Street Map
            </button>
          </div>

          {/* Bottom-right Recenter & Zoom Controls */}
          <div className="absolute right-3 bottom-4 z-[450] flex flex-col gap-2">
            <button
              type="button"
              aria-label="Recenter map on bus and route"
              onClick={() => setRecenterSignal((v) => v + 1)}
              className="w-11 h-11 rounded-full bg-[#002550] dark:bg-light-primary text-white shadow-lg flex items-center justify-center hover:bg-light-primary transition-colors"
            >
              <Crosshair className="w-5 h-5" />
            </button>
            <div className="rounded-2xl bg-light-surface/95 backdrop-blur-md shadow-lg border border-light-outline-variant flex flex-col overflow-hidden">
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoomDeltaSignal((prev) => ({ seq: prev.seq + 1, delta: 1 }))}
                className="w-11 h-11 flex items-center justify-center text-light-on-surface hover:bg-light-surface-container border-b border-light-outline-variant"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoomDeltaSignal((prev) => ({ seq: prev.seq + 1, delta: -1 }))}
                className="w-11 h-11 flex items-center justify-center text-light-on-surface hover:bg-light-surface-container"
              >
                <Minus className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Telemetry Sheet */}
        <div className="p-5 flex flex-col gap-4 bg-light-surface border-t border-light-outline-variant">
          {/* Driver & Vehicle Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-full bg-light-secondary-container border border-light-primary/25 text-light-on-secondary-container font-bold text-[15px] flex items-center justify-center shrink-0">
                {activeDriver ? getInitials(activeDriver.name) : <BusIcon className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="text-[14.5px] font-bold text-light-on-surface truncate font-mono">
                  {activeBus ? activeBus.reg : 'Bus Unassigned'}
                  {activeRoute ? ` · ${activeRoute.shortName}` : ''}
                </div>
                <div className="text-[12.5px] text-light-outline truncate">
                  Driver: <strong className="text-light-on-surface">{activeDriver?.name || 'Pending Assignment'}</strong>
                </div>
                <div
                  className={`text-[12px] font-semibold ${
                    isLiveGpsOnline ? 'text-light-primary' : 'text-light-outline'
                  }`}
                >
                  {isLiveGpsOnline
                    ? `Streaming Live GPS${activeDevice?.accuracy ? ` · Accuracy ${activeDevice.accuracy}` : ''}`
                    : 'Waiting for Bus GPS'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Refresh live GPS state"
                onClick={handleRefresh}
                disabled={refreshing}
                className="w-11 h-11 rounded-full bg-light-surface-container hover:bg-light-outline-variant text-light-on-surface flex items-center justify-center transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>

              {activeDriver?.phone ? (
                <a
                  href={`tel:${activeDriver.phone}`}
                  aria-label="Call Driver"
                  className="w-11 h-11 rounded-full bg-light-surface-container hover:bg-success-container text-success flex items-center justify-center transition-colors"
                >
                  <Phone className="w-4 h-4" />
                </a>
              ) : school.phone ? (
                <a
                  href={`tel:${school.phone}`}
                  aria-label="Call School Helpdesk"
                  className="w-11 h-11 rounded-full bg-light-surface-container hover:bg-light-secondary-container text-light-primary flex items-center justify-center transition-colors"
                >
                  <Headset className="w-4 h-4" />
                </a>
              ) : null}

              <button
                type="button"
                onClick={() => onNavigate('trip-details')}
                className="min-h-[44px] px-4 rounded-xl bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <Route className="w-4 h-4 text-light-primary" />
                <span>Details</span>
              </button>
            </div>
          </div>

          {/* 4-Metric Telemetry Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 text-center">
              <div className="text-[11px] font-medium text-light-outline">Est. Arrival</div>
              <div className="mt-0.5 text-[14px] font-bold text-light-on-surface tabular-nums">
                {etaDisplay !== 'Unavailable'
                  ? etaDisplay
                  : !isDropOff && combinedRoute?.estimatedArrivalTime
                  ? combinedRoute.estimatedArrivalTime
                  : 'Unavailable'}
              </div>
            </div>
            <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 text-center">
              <div className="text-[11px] font-medium text-light-outline">Distance</div>
              <div className="mt-0.5 text-[14px] font-bold text-light-on-surface tabular-nums">
                {distanceDisplay}
              </div>
            </div>
            <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 text-center">
              <div className="text-[11px] font-medium text-light-outline">Speed</div>
              <div className="mt-0.5 text-[14px] font-bold text-light-on-surface tabular-nums">
                {speedDisplay}
              </div>
            </div>
            <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3 text-center">
              <div className="text-[11px] font-medium text-light-outline">Updated</div>
              <div className="mt-0.5 text-[13px] font-bold text-light-on-surface tabular-nums truncate">
                {updatedDisplay}
              </div>
            </div>
          </div>

          {/* Expandable Road Route & Stops Timeline */}
          <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-low overflow-hidden">
            <button
              type="button"
              onClick={() => setStopsExpanded((v) => !v)}
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container transition-colors"
            >
              <div className="text-[13px] font-bold text-light-on-surface tabular-nums flex flex-wrap items-center gap-2">
                <span>
                  {combinedRoute
                    ? `${combinedRoute.completedStopsCount}/${combinedRoute.orderedStops.length} Stops · ${
                        combinedRoute.totalDistanceMeters !== null
                          ? `${(combinedRoute.totalDistanceMeters / 1000).toFixed(2)} km`
                          : 'Active'
                      }${
                        combinedRoute.totalDurationSec !== null
                          ? ` · ${formatDurationLabel(combinedRoute.totalDurationSec)}`
                          : ''
                      }`
                    : 'Assigned Route & Stops'}
                </span>
                {(combinedRoute?.vrpSummary?.applied ||
                  combinedRoute?.optimizationStatus === 'vrp_applied') && (
                  <span className="px-2 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container text-[10px] font-bold uppercase tracking-wider">
                    VRP Optimized
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 text-[12.5px] font-bold text-light-primary">
                <span>
                  Stops ({combinedRoute ? combinedRoute.orderedStops.length : 0})
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    stopsExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            <div className="px-4 pb-3 border-t border-light-outline-variant/70 pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 text-light-on-surface truncate">
                  <span className="w-2 h-2 rounded-full bg-success shrink-0" />
                  <span className="truncate">
                    <strong className="text-light-outline">
                      {(() => {
                        const arrivedStop = combinedRoute?.orderedStops.find(
                          (s) => s.stopStatus === 'ARRIVED'
                        );
                        const nextTarget = isDropOff
                          ? combinedRoute?.nextDropOffStop
                          : combinedRoute?.nextStop;
                        if (arrivedStop) return 'Arrived:';
                        if (nextTarget) return 'Next Stop:';
                        return 'Start:';
                      })()}
                    </strong>{' '}
                    {(() => {
                      const arrivedStop = combinedRoute?.orderedStops.find(
                        (s) => s.stopStatus === 'ARRIVED'
                      );
                      const nextTarget = isDropOff
                        ? combinedRoute?.nextDropOffStop
                        : combinedRoute?.nextStop;
                      if (arrivedStop) {
                        return `Stop #${arrivedStop.order} · ${arrivedStop.label}${
                          arrivedStop.arrivedAt ? ` (${arrivedStop.arrivedAt})` : ''
                        }`;
                      }
                      if (nextTarget) {
                        return `Stop #${nextTarget.order} · ${nextTarget.label}`;
                      }
                      return startLabel;
                    })()}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-light-on-surface truncate">
                  <span className="w-2 h-2 rounded-full bg-light-error shrink-0" />
                  <span className="truncate">
                    <strong className="text-light-outline">
                      {isDropOff ? 'Destination:' : 'School:'}
                    </strong>{' '}
                    {endLabel}
                    {combinedRoute?.destinationArrivedAt
                      ? ` · Arrived ${combinedRoute.destinationArrivedAt}`
                      : ''}
                  </span>
                </div>
              </div>
              <div className="flex flex-col items-end text-[11.5px] text-light-outline shrink-0">
                <span className="inline-flex items-center gap-1 font-semibold text-light-primary">
                  <Navigation className="w-3 h-3" />
                  <span>GPS Signal</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{isLiveGpsOnline ? 'Live Streaming' : 'GPS Offline'}</span>
                </span>
              </div>
            </div>

            {stopsExpanded && (
              <div className="border-t border-light-outline-variant bg-light-surface px-4 py-3 flex flex-col gap-3">
                {isDropOff && (
                  <div className="flex items-start gap-3 pb-1 border-b border-light-outline-variant">
                    <div className="w-6 h-6 rounded-full bg-[#002550] dark:bg-light-primary text-white flex items-center justify-center shrink-0 mt-0.5">
                      <SchoolIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold text-light-on-surface truncate">
                        {school.name}
                      </div>
                      <div className="text-[11.5px] text-light-outline truncate">
                        Departure Campus · {school.address}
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
                    const ownEntry = activeChild
                      ? stop.students.find((s) => s.id === activeChild.id)
                      : stop.students.find((s) => s.isOwnChild);
                    const badgeClass = isArrived
                      ? 'bg-success text-white'
                      : isCompleted
                      ? 'bg-success-container text-on-success-container'
                      : isApproaching
                      ? 'bg-light-secondary-container text-light-on-secondary-container'
                      : 'bg-light-surface-container text-light-outline';
                    return (
                      <div
                        key={stop.stopKey}
                        className={`flex items-start gap-3 rounded-xl p-2 ${
                          isArrived
                            ? 'bg-success-container/60 border border-success/50'
                            : isNext
                            ? 'bg-light-secondary-container/40 border border-light-primary/35'
                            : ''
                        }`}
                      >
                        <div
                          className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                            isCompleted || isArrived
                              ? 'bg-success text-white'
                              : isOwnStop || isNext || isApproaching
                              ? 'bg-light-primary text-white'
                              : 'bg-amber-accent text-white'
                          }`}
                        >
                          {isCompleted ? <Check className="w-3.5 h-3.5" /> : stop.order}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[13px] font-bold truncate ${
                                isCompleted
                                  ? 'text-light-outline'
                                  : isOwnStop
                                  ? 'text-light-primary'
                                  : 'text-light-on-surface'
                              }`}
                            >
                              {stop.label}
                              {isOwnStop ? ' (Your Child’s Stop)' : ''}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider shrink-0 ${badgeClass}`}
                            >
                              {stopStatus}
                            </span>
                          </div>
                          <div className="text-[11.5px] text-light-outline tabular-nums mt-0.5">
                            {stop.arrivedAt
                              ? `Arrived ${stop.arrivedAt}${stop.completedAt ? ` · Completed ${stop.completedAt}` : ''}`
                              : stop.distanceFromBusMeters !== null &&
                                stop.distanceFromBusMeters !== undefined
                              ? `${stop.distanceFromBusMeters}m from bus`
                              : stop.distanceFromPrevMeters !== null &&
                                stop.distanceFromPrevMeters !== undefined
                              ? `Leg distance: ${formatDistanceLabel(stop.distanceFromPrevMeters)}${
                                  stop.durationFromPrevSec
                                    ? ` · ~${formatDurationLabel(stop.durationFromPrevSec)}`
                                    : ''
                                }`
                              : ''}
                            {ownEntry && (
                              <span className="ml-2 font-semibold text-light-on-surface">
                                ·{' '}
                                {isDropOff
                                  ? ownEntry.droppedOff
                                    ? `Child dropped off${ownEntry.droppedOffAt ? ` (${ownEntry.droppedOffAt})` : ''}`
                                    : 'Awaiting drop-off verification'
                                  : ownEntry.pickedUp
                                  ? `Child picked up${ownEntry.pickedUpAt ? ` (${ownEntry.pickedUpAt})` : ''}`
                                  : 'Awaiting pickup verification'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-[12.5px] text-light-outline">
                    No numbered intermediate {isDropOff ? 'drop-off' : 'pickup'} stops loaded yet for
                    this route.
                  </p>
                )}

                {/* Final School Destination Step (Pickup mode) */}
                {!isDropOff && (
                  <div className="flex items-start gap-3 pt-1 border-t border-light-outline-variant">
                    <div className="w-6 h-6 rounded-full bg-[#002550] dark:bg-light-primary text-white flex items-center justify-center shrink-0 mt-0.5">
                      <SchoolIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold text-light-on-surface truncate">
                        {school.name}
                      </div>
                      <div className="text-[11.5px] text-light-outline truncate">
                        Final Destination · {school.address}
                        {combinedRoute?.destinationArrivedAt
                          ? ` · Arrived ${combinedRoute.destinationArrivedAt}`
                          : combinedRoute?.estimatedArrivalTime
                          ? ` · Est. Arrival ${combinedRoute.estimatedArrivalTime}`
                          : ''}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
