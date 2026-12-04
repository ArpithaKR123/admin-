import React, { useEffect, useMemo, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { SatelliteMapCanvas } from '../components/SatelliteMapCanvas';
import { SmartVrpOptimizationPanel } from '../components/SmartVrpOptimizationPanel';
import { vrpPlanToCombinedRoutePreview } from '../utils/vrpPreview';
import {
  GpsStatusBadge,
  ProximityBadge,
  StopGeofenceStatusBadge,
  TripStatusBadge,
} from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import {
  Plus,
  Minus,
  Maximize2,
  Search,
  School as SchoolIcon,
  Satellite,
  LocateFixed,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  Trash2,
  CheckCircle2,
  Play,
  Navigation,
  Sparkles,
  Loader2,
} from 'lucide-react';
import type { Bus, CombinedBusRouteData } from '../types/fleet';

export const LiveTrackingPage: React.FC = () => {
  const {
    state,
    selectedBusId,
    setSelectedBusId,
    setCurrentPage,
    focusBusTrigger,
    triggerFocusBus,
    trackPhoneLive,
    refreshGpsDevice,
    deleteBus,
    getCombinedBusRoute,
    vrpOptimization,
    vrpLoading,
    vrpApplying,
    optimizePickupRoutes,
    applyOptimizedRoutes,
    confirmStudentPickup,
    confirmStudentDropOff,
    addTrip,
    updateTripStatus,
    fleetRevision,
  } = useFleet();
  if (!state) return null;

  const [layerMode, setLayerMode] = useState<'satellite' | 'street'>('satellite');
  const [zoom, setZoom] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [routeFilter, setRouteFilter] = useState('all');
  const [driverFilter, setDriverFilter] = useState('all');
  const [gpsFilter, setGpsFilter] = useState('all');

  // Track Phone (Link -> PIN -> Check Location)
  const [trackOpen, setTrackOpen] = useState(false);
  const [phoneLink, setPhoneLink] = useState('');
  const [phonePin, setPhonePin] = useState('');
  const [targetBusId, setTargetBusId] = useState('');
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [syncingDevice, setSyncingDevice] = useState(false);
  const [deleteConfirmBus, setDeleteConfirmBus] = useState<Bus | null>(null);
  const [deletingBus, setDeletingBus] = useState(false);

  const filteredFleet = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.buses
      .map((bus) => {
        const device = state.gpsDevices.find(
          (d) =>
            (d.busId === bus.id || d.id === bus.gpsDeviceId) &&
            d.isRealTrackerLive &&
            d.lat !== null &&
            d.lng !== null
        );
        const driver = state.drivers.find((d) => d.id === bus.driverId);
        const route = state.routes.find((r) => r.id === bus.routeId);
        const trip =
          state.trips.find((t) => t.busId === bus.id && t.status === 'ACTIVE') ||
          state.trips.find((t) => t.busId === bus.id);
        return { bus, device, driver, route, trip };
      })
      .filter((item) => {
        if (!item.device) return false;
        if (routeFilter !== 'all' && String(item.bus.routeId) !== routeFilter) return false;
        if (driverFilter !== 'all' && String(item.bus.driverId) !== driverFilter) return false;
        if (gpsFilter !== 'all' && item.device.status !== gpsFilter) return false;
        if (q) {
          const hit =
            item.bus.reg.toLowerCase().includes(q) ||
            item.bus.name.toLowerCase().includes(q) ||
            (item.driver?.name.toLowerCase().includes(q) ?? false) ||
            (item.route?.name.toLowerCase().includes(q) ?? false);
          if (!hit) return false;
        }
        return true;
      });
  }, [state, routeFilter, driverFilter, gpsFilter, searchQuery]);

  const activeSelection =
    filteredFleet.find((f) => f.bus.id === selectedBusId) || filteredFleet[0] || null;

  const [combinedRoute, setCombinedRoute] = useState<CombinedBusRouteData | null>(null);
  const [routeMode, setRouteMode] = useState<'pickup' | 'dropoff'>('pickup');
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);
  const [vrpScope, setVrpScope] = useState<'fleet' | 'bus'>('fleet');
  const [showOriginalOnMap, setShowOriginalOnMap] = useState<boolean>(true);

  useEffect(() => {
    if (activeSelection?.trip?.shift === 'Afternoon') {
      setRouteMode('dropoff');
    } else if (activeSelection?.trip?.shift === 'Morning') {
      setRouteMode('pickup');
    }
  }, [activeSelection?.bus.id, activeSelection?.trip?.id, activeSelection?.trip?.shift]);

  const pickedUpSignature = useMemo(() => {
    return (activeSelection?.trip?.pickedUpStudentIds || []).join(',');
  }, [activeSelection?.trip?.pickedUpStudentIds]);

  const droppedOffSignature = useMemo(() => {
    return (activeSelection?.trip?.droppedOffStudentIds || []).join(',');
  }, [activeSelection?.trip?.droppedOffStudentIds]);

  const stopStatesSignature = useMemo(() => {
    const states = activeSelection?.trip?.stopStates;
    if (!states) return '';
    return Object.entries(states)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}:${v.status}:${v.arrivedAt ?? ''}:${v.completedAt ?? ''}`)
      .join('|');
  }, [activeSelection?.trip?.stopStates]);

  const studentsSignature = useMemo(() => {
    if (!activeSelection) return '';
    return state.students
      .filter((s) => s.busId === activeSelection.bus.id)
      .map(
        (s) =>
          `${s.id}:${s.pickupLat}:${s.pickupLng}:${s.homeLat}:${s.homeLng}:${s.stopId ?? ''}`
      )
      .join('|');
  }, [state.students, activeSelection?.bus.id]);

  useEffect(() => {
    const busId = activeSelection?.bus.id;
    if (!busId) {
      setCombinedRoute(null);
      return;
    }
    let cancelled = false;
    setLoadingRoute(true);
    getCombinedBusRoute(busId, routeMode).then((routeData) => {
      if (!cancelled) {
        setCombinedRoute(routeData);
        setLoadingRoute(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    activeSelection?.bus.id,
    activeSelection?.device?.lat,
    activeSelection?.device?.lng,
    activeSelection?.trip?.id,
    activeSelection?.trip?.status,
    activeSelection?.trip?.destinationArrivedAt,
    pickedUpSignature,
    droppedOffSignature,
    stopStatesSignature,
    routeMode,
    studentsSignature,
    state.school.lat,
    state.school.lng,
    state.school.stopGeofenceRadiusMeters,
    state.school.osrmUrl,
    fleetRevision,
    getCombinedBusRoute,
  ]);

  const activeVrpPlan =
    vrpOptimization && routeMode === 'pickup'
      ? vrpOptimization.busPlans.find(
          (p) => p.busId === (activeSelection?.bus.id ?? selectedBusId)
        ) ||
        vrpOptimization.busPlans[0] ||
        null
      : null;

  const effectiveMapRoute =
    activeVrpPlan && routeMode === 'pickup'
      ? vrpPlanToCombinedRoutePreview({
          plan: activeVrpPlan,
          baseRoute: combinedRoute,
          school: state.school,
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
    const targetBus = activeSelection?.bus.id ?? selectedBusId ?? state.buses[0]?.id ?? null;
    await optimizePickupRoutes(vrpScope, targetBus);
    setShowOriginalOnMap(true);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Live Bus Tracking — {state.school.name}
          </h1>
          <p className="text-[14px] text-light-outline">
            Genuine REAL TRACKER GPS coordinates · Blue OSRM road route from current bus location to school
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-light-outline-variant bg-light-surface p-0.5">
            <button
              type="button"
              onClick={() => setRouteMode('pickup')}
              className={`px-3 py-1 rounded-sm text-[12px] font-semibold transition-colors ${
                routeMode === 'pickup'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container'
              }`}
            >
              Pickup Route
            </button>
            <button
              type="button"
              onClick={() => setRouteMode('dropoff')}
              className={`px-3 py-1 rounded-sm text-[12px] font-semibold transition-colors ${
                routeMode === 'dropoff'
                  ? 'bg-light-secondary text-white'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container'
              }`}
            >
              Drop-Off Route
            </button>
          </div>
          <button
            type="button"
            disabled={vrpLoading || state.buses.length === 0}
            onClick={() => void handleRunOptimize()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-primary text-white text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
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
            onClick={() => {
              setTrackError(null);
              setTrackOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-light-secondary text-white hover:bg-light-primary text-[13px] font-semibold transition-colors"
          >
            <Satellite className="w-4 h-4" />
            <span>Track Phone (Link + PIN)</span>
          </button>
          <div className="inline-flex rounded border border-light-outline-variant bg-light-surface p-0.5">
            <button
              type="button"
              onClick={() => setLayerMode('street')}
              className={`px-3 py-1 rounded-sm text-[12px] font-semibold transition-colors ${
                layerMode === 'street'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container'
              }`}
            >
              Street Map
            </button>
            <button
              type="button"
              onClick={() => setLayerMode('satellite')}
              className={`px-3 py-1 rounded-sm text-[12px] font-semibold transition-colors ${
                layerMode === 'satellite'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container'
              }`}
            >
              Satellite
            </button>
          </div>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.2).toFixed(1)))}
            aria-label="Zoom in"
            className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, +(z - 0.2).toFixed(1)))}
            aria-label="Zoom out"
            className="inline-flex items-center justify-center w-9 h-9 rounded bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-light-surface text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container text-[13px] font-semibold"
          >
            <Maximize2 className="w-4 h-4" />
            <span>Fit Bus &amp; School</span>
          </button>
        </div>
      </div>

      {/* Filter Strip */}
      <div className="bg-light-surface border border-light-outline-variant rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <label className="relative flex items-center">
          <Search className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search bus reg, driver, or route..."
            className="w-full pl-9 pr-3 py-2 rounded border border-light-outline-variant bg-light-surface text-[14px] text-light-on-surface placeholder:text-light-outline"
          />
        </label>

        <select
          value={routeFilter}
          onChange={(e) => setRouteFilter(e.target.value)}
          className="rounded border border-light-outline-variant bg-light-surface text-[14px] py-2 px-3"
        >
          <option value="all">All Routes</option>
          {state.routes.map((r) => (
            <option key={r.id} value={String(r.id)}>
              {r.name}
            </option>
          ))}
        </select>

        <select
          value={driverFilter}
          onChange={(e) => setDriverFilter(e.target.value)}
          className="rounded border border-light-outline-variant bg-light-surface text-[14px] py-2 px-3"
        >
          <option value="all">All Drivers</option>
          {state.drivers.map((d) => (
            <option key={d.id} value={String(d.id)}>
              {d.name}
            </option>
          ))}
        </select>

        <select
          value={gpsFilter}
          onChange={(e) => setGpsFilter(e.target.value)}
          className="rounded border border-light-outline-variant bg-light-surface text-[14px] py-2 px-3"
        >
          <option value="all">All GPS States</option>
          <option value="ONLINE">ONLINE Only</option>
          <option value="GPS UNAVAILABLE">GPS UNAVAILABLE</option>
          <option value="OFFLINE">OFFLINE Only</option>
        </select>
      </div>

      {/* Map + Selected Bus Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
          <div className="relative flex-1 min-h-[540px]">
            <SatelliteMapCanvas
              mode={layerMode}
              zoom={zoom}
              school={state.school}
              buses={filteredFleet.map((f) => ({
                bus: f.bus,
                device: f.device!,
              }))}
              selectedBusId={effectiveMapRoute?.busId ?? activeSelection?.bus.id ?? null}
              combinedRoute={effectiveMapRoute}
              originalRouteCoords={originalComparisonCoords}
              showOriginalComparison={showOriginalOnMap && originalComparisonCoords.length >= 2}
              suppressDirectBusFallback={Boolean(activeSelection || effectiveMapRoute)}
              onSelectBus={(id) => triggerFocusBus(id)}
              focusBusTrigger={focusBusTrigger}
              minHeightClass="min-h-[540px] h-full"
            />
            {filteredFleet.length === 0 && (
              <div className="absolute bottom-4 left-4 z-[450] rounded bg-light-surface/95 border border-light-outline-variant px-3.5 py-2 text-[13px] font-semibold text-light-on-surface shadow">
                No buses available for tracking
              </div>
            )}
          </div>
          <div className="px-4 py-2.5 bg-light-surface-container-low border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-success" />
                <span>GPS Online / {routeMode === 'dropoff' ? 'Dropped Off' : 'Collected'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-accent" />
                <span>
                  {routeMode === 'dropoff' ? 'Numbered Drop-Off Stops' : 'Numbered Pickup Stops'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-1 bg-route-blue rounded" />
                <span>
                  {routeMode === 'dropoff'
                    ? 'Combined Drop-Off Route (Bus → Student Homes)'
                    : 'Combined Pickup Route (Bus → Stops → School)'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#001229] dark:bg-light-primary border border-light-outline-variant" />
                <span>{state.school.name} ({state.school.alertRadiusMeters}m zone)</span>
              </span>
            </div>
            <span className="font-mono text-light-outline tabular-nums">
              {filteredFleet.length} Buses Plotted
            </span>
          </div>
        </div>

        {/* Right Inspector Sidebar */}
        <aside className="xl:col-span-4 bg-light-surface border border-light-outline-variant rounded-lg flex flex-col overflow-hidden">
          <div className="p-4 border-b border-light-outline-variant flex flex-col gap-2.5">
            <h2 className="font-title text-[15px] font-semibold text-light-on-surface">
              School Fleet ({filteredFleet.length})
            </h2>
            {filteredFleet.length === 0 ? (
              <div className="text-[13px] text-light-outline py-3">
                No buses available for tracking. Register a bus and verify a REAL TRACKER GPS device to view live location.
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
                {filteredFleet.map(({ bus, device, driver }) => {
                  const isActive = activeSelection?.bus.id === bus.id;
                  return (
                    <button
                      key={bus.id}
                      type="button"
                      onClick={() => setSelectedBusId(bus.id)}
                      className={`w-full text-left p-2.5 rounded flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? 'border-2 border-light-secondary bg-light-secondary-container/30'
                          : 'border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[12px] font-semibold text-light-on-surface tabular-nums">
                          {bus.reg}
                        </div>
                        <div className="text-[12px] text-light-outline truncate">
                          {driver?.name || 'Driver'} ·{' '}
                          {bus.distanceMeters !== null && bus.distanceMeters !== undefined
                            ? `${bus.distanceMeters}m to school`
                            : 'Distance pending'}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          device?.status === 'ONLINE'
                            ? 'text-success'
                            : device?.status === 'GPS UNAVAILABLE'
                            ? 'text-light-error'
                            : 'text-offline'
                        }`}
                      >
                        {device?.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeSelection && (
            <div className="p-4 flex flex-col gap-4 flex-1 overflow-y-auto">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[18px] font-semibold text-light-on-surface tabular-nums">
                    {activeSelection.bus.reg}
                  </span>
                  <p className="text-[12px] text-light-outline">
                    Destination: {state.school.name}
                  </p>
                </div>
                <GpsStatusBadge status={activeSelection.device!.status} />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeSelection.bus.proximityStatus && (
                  <ProximityBadge status={activeSelection.bus.proximityStatus} />
                )}
                {activeSelection.trip && <TripStatusBadge status={activeSelection.trip.status} />}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerFocusBus(activeSelection.bus.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-[12px] font-semibold text-light-on-surface"
                >
                  <LocateFixed className="w-3.5 h-3.5 text-light-secondary" />
                  <span>Fit Bus &amp; School</span>
                </button>
                {activeSelection.device!.trackerLink?.includes('niksviks.in') && (
                  <button
                    type="button"
                    disabled={syncingDevice}
                    onClick={async () => {
                      setSyncingDevice(true);
                      await refreshGpsDevice(activeSelection.device!.id);
                      setSyncingDevice(false);
                      triggerFocusBus(activeSelection.bus.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-success text-white hover:opacity-90 text-[12px] font-semibold disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingDevice ? 'animate-spin' : ''}`} />
                    <span>{syncingDevice ? 'Syncing...' : 'Sync Current Location'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDeleteConfirmBus(activeSelection.bus)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-error/40 text-light-error hover:bg-light-error-container/50 text-[12px] font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Bus</span>
                </button>
              </div>

              <dl className="grid grid-cols-2 gap-3 p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
                <div>
                  <dt className="text-[11px] font-semibold text-light-outline">Assigned Driver</dt>
                  <dd className="text-[13px] text-light-on-surface font-medium">
                    {activeSelection.driver?.name || 'Live Phone'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-light-outline">
                    Combined Route (OSRM)
                  </dt>
                  <dd className="font-mono text-[13px] text-light-on-surface font-semibold tabular-nums">
                    {effectiveMapRoute?.geometryStatus === 'ok' &&
                    effectiveMapRoute.totalDistanceMeters !== null
                      ? `${(effectiveMapRoute.totalDistanceMeters / 1000).toFixed(2)} km${
                          effectiveMapRoute.totalDurationSec
                            ? ` (~${Math.max(1, Math.round(effectiveMapRoute.totalDurationSec / 60))} min)`
                            : ''
                        }${
                          effectiveMapRoute.estimatedArrivalTime
                            ? ` · ETA ${effectiveMapRoute.estimatedArrivalTime}`
                            : ''
                        }`
                      : activeSelection.bus.distanceMeters !== null &&
                        activeSelection.bus.distanceMeters !== undefined
                      ? `${activeSelection.bus.distanceMeters} m to school`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-light-outline">Last GPS Update</dt>
                  <dd className="font-mono text-[12px] text-light-on-surface tabular-nums">
                    {activeSelection.device!.lastUpdate}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold text-light-outline">Coordinates</dt>
                  <dd className="font-mono text-[12px] text-light-on-surface tabular-nums">
                    {activeSelection.device!.lat !== null && activeSelection.device!.lng !== null
                      ? `${activeSelection.device!.lat.toFixed(5)}, ${activeSelection.device!.lng.toFixed(5)}`
                      : 'Unavailable'}
                  </dd>
                </div>
                {activeSelection.device!.battery && (
                  <div>
                    <dt className="text-[11px] font-semibold text-light-outline">Battery</dt>
                    <dd className="font-mono text-[12px] text-light-on-surface tabular-nums">
                      {activeSelection.device!.battery}{' '}
                      {activeSelection.device!.isCharging ? '· Charging' : ''}
                    </dd>
                  </div>
                )}
                {activeSelection.device!.accuracy && (
                  <div>
                    <dt className="text-[11px] font-semibold text-light-outline">GPS Accuracy</dt>
                    <dd className="font-mono text-[12px] text-light-on-surface tabular-nums">
                      {activeSelection.device!.accuracy}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Single Combined Pickup / Drop-Off Route & Live Confirmation */}
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[13px] font-semibold text-light-on-surface">
                      {routeMode === 'dropoff' ? 'Combined Drop-Off Route' : 'Combined Pickup Route'} (
                      {effectiveMapRoute?.orderedStops.length ?? 0} Stops ·{' '}
                      {effectiveMapRoute?.stopGeofenceRadiusMeters ??
                        state.school.stopGeofenceRadiusMeters ??
                        50}
                      m Auto-Geofence)
                    </h3>
                    <p className="text-[11px] text-light-outline tabular-nums">
                      {effectiveMapRoute
                        ? `${effectiveMapRoute.completedStopsCount} / ${effectiveMapRoute.orderedStops.length} stops completed · ${
                            routeMode === 'dropoff'
                              ? `${effectiveMapRoute.droppedOffStudentCount ?? 0} / ${effectiveMapRoute.validAssignedStudents} dropped off`
                              : `${effectiveMapRoute.pickedUpStudentCount} / ${effectiveMapRoute.validAssignedStudents} picked up`
                          }`
                        : loadingRoute
                        ? 'Optimizing stop order...'
                        : 'Route summary'}
                    </p>
                  </div>
                  {(!activeSelection.trip || activeSelection.trip.status !== 'ACTIVE') && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (activeSelection.trip?.status === 'SCHEDULED') {
                          await updateTripStatus(activeSelection.trip.id, 'ACTIVE');
                        } else {
                          await addTrip({
                            shift: routeMode === 'dropoff' ? 'Afternoon' : 'Morning',
                            busId: activeSelection.bus.id,
                            status: 'ACTIVE',
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-primary text-white text-[11px] font-semibold"
                    >
                      <Play className="w-3 h-3" />
                      <span>
                        {routeMode === 'dropoff' ? 'Start Drop-Off Trip' : 'Start Pickup Trip'}
                      </span>
                    </button>
                  )}
                </div>

                {effectiveMapRoute && (
                  <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                    <button
                      type="button"
                      onClick={() => setRouteMode('pickup')}
                      className={`p-2 rounded border text-left transition-colors ${
                        routeMode === 'pickup'
                          ? 'border-success bg-success/10'
                          : 'border-light-outline-variant bg-light-surface-container-low'
                      }`}
                    >
                      <div className="font-semibold text-light-outline">Pickup Progress</div>
                      <div className="font-mono font-bold text-success">
                        {effectiveMapRoute.pickedUpStudentCount} / {effectiveMapRoute.validAssignedStudents} Picked Up
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRouteMode('dropoff')}
                      className={`p-2 rounded border text-left transition-colors ${
                        routeMode === 'dropoff'
                          ? 'border-light-secondary bg-light-secondary-container/30'
                          : 'border-light-outline-variant bg-light-surface-container-low'
                      }`}
                    >
                      <div className="font-semibold text-light-outline">Drop-Off Progress</div>
                      <div className="font-mono font-bold text-light-secondary">
                        {effectiveMapRoute.droppedOffStudentCount ?? 0} / {effectiveMapRoute.validAssignedStudents} Dropped Off
                      </div>
                    </button>
                  </div>
                )}

                {effectiveMapRoute?.optimizationMessage && (
                  <div className="rounded border border-warning/40 bg-warning-container/60 text-on-warning-container p-2.5 flex items-start gap-2 text-[11px]">
                    <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                    <span>{effectiveMapRoute.optimizationMessage}</span>
                  </div>
                )}

                {effectiveMapRoute && effectiveMapRoute.excludedStudents.length > 0 && (
                  <div className="rounded border border-light-error/40 bg-light-error-container/50 text-light-on-error-container p-2.5 flex flex-col gap-1 text-[11px]">
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {effectiveMapRoute.excludedStudents.length} student(s) excluded (invalid coordinates)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentPage('students')}
                        className="underline font-semibold"
                      >
                        Fix in Students
                      </button>
                    </div>
                    <ul className="list-disc pl-4">
                      {effectiveMapRoute.excludedStudents.map((ex) => (
                        <li key={ex.studentId}>
                          {ex.name} ({ex.admissionNo}): {ex.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {effectiveMapRoute && (
                  <div className="rounded border border-light-outline-variant bg-light-surface-container-low px-3 py-2 flex items-center justify-between gap-2 text-[12px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-light-on-surface">
                      <Navigation className="w-3.5 h-3.5 text-light-secondary shrink-0" />
                      <span>
                        {(() => {
                          const arrivedStop = effectiveMapRoute.orderedStops.find(
                            (s) => s.stopStatus === 'ARRIVED'
                          );
                          const activeTarget =
                            arrivedStop ||
                            (routeMode === 'dropoff'
                              ? effectiveMapRoute.nextDropOffStop
                              : effectiveMapRoute.nextStop);
                          if (arrivedStop) {
                            return `Arrived at Stop #${arrivedStop.order} (${arrivedStop.label})${
                              arrivedStop.arrivedAt ? ` · ${arrivedStop.arrivedAt}` : ''
                            }`;
                          }
                          if (effectiveMapRoute.allStopsCompleted) {
                            return routeMode === 'dropoff'
                              ? 'All drop-off stops completed — Route complete'
                              : effectiveMapRoute.destinationArrivedAt
                              ? `All stops completed · Arrived at ${state.school.name} (${effectiveMapRoute.destinationArrivedAt})`
                              : `All pickup stops completed — Continuing to ${state.school.name}`;
                          }
                          if (activeTarget) {
                            return routeMode === 'dropoff'
                              ? `Next Drop-Off: Stop #${activeTarget.order} (${activeTarget.label})`
                              : `Next Pickup: Stop #${activeTarget.order} (${activeTarget.label})`;
                          }
                          return routeMode === 'dropoff'
                            ? `Proceeding from ${state.school.name}`
                            : `Proceeding to ${state.school.name}`;
                        })()}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-light-outline shrink-0">
                      {activeVrpPlan && routeMode === 'pickup' && !activeVrpPlan.alreadyApplied
                        ? 'VRP Preview'
                        : effectiveMapRoute.optimizationStatus === 'vrp_applied'
                        ? 'VRP Optimized'
                        : effectiveMapRoute.optimizationStatus === 'osrm_trip'
                        ? 'OSRM Optimized'
                        : effectiveMapRoute.optimizationStatus === 'fallback_nearest_neighbor'
                        ? 'Fallback Order'
                        : effectiveMapRoute.optimizationStatus === 'single_stop'
                        ? '1 Stop'
                        : 'Direct'}
                    </span>
                  </div>
                )}

                <ol className="flex flex-col gap-2 text-[12px]">
                  {effectiveMapRoute?.busStartLocation && (
                    <li className="p-2 rounded border border-light-outline-variant bg-light-surface flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-light-on-surface">
                        <span className="w-5 h-5 rounded-full bg-slate-700 text-white text-[10px] font-bold inline-flex items-center justify-center">
                          B
                        </span>
                        <span>Bus Starting Location</span>
                      </span>
                      <span className="font-mono text-[11px] text-light-outline tabular-nums">
                        {effectiveMapRoute.busStartLocation.lat.toFixed(4)},{' '}
                        {effectiveMapRoute.busStartLocation.lng.toFixed(4)}
                      </span>
                    </li>
                  )}

                  {effectiveMapRoute && effectiveMapRoute.orderedStops.length > 0 ? (
                    effectiveMapRoute.orderedStops.map((stop) => {
                      const isDropOff = routeMode === 'dropoff';
                      const stopStatus = stop.stopStatus;
                      const isArrived = stopStatus === 'ARRIVED';
                      const isCompletedStop = stopStatus === 'COMPLETED';
                      const isApproaching = stopStatus === 'APPROACHING';
                      const isNext =
                        (isDropOff
                          ? effectiveMapRoute.nextDropOffStop?.stopKey
                          : effectiveMapRoute.nextStop?.stopKey) === stop.stopKey;
                      const isActiveTrip = activeSelection.trip?.status === 'ACTIVE';
                      return (
                        <li
                          key={stop.stopKey}
                          className={`p-2.5 rounded border flex flex-col gap-2 ${
                            isArrived
                              ? 'border-success bg-success/10 ring-1 ring-success/30'
                              : isCompletedStop
                              ? 'border-success/40 bg-success/5'
                              : isNext || isApproaching
                              ? 'border-light-secondary bg-light-secondary-container/20'
                              : 'border-light-outline-variant bg-light-surface'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-5 h-5 rounded-full text-white text-[11px] font-mono font-bold inline-flex items-center justify-center shrink-0 ${
                                  isCompletedStop || isArrived
                                    ? 'bg-success'
                                    : isNext || isApproaching
                                    ? 'bg-route-blue'
                                    : 'bg-amber-accent'
                                }`}
                              >
                                {isCompletedStop ? '✓' : stop.order}
                              </span>
                              <div className="min-w-0">
                                <div className="font-semibold text-light-on-surface truncate">
                                  {isDropOff ? 'Drop-Off' : 'Pickup'} #{stop.order}: {stop.label}
                                </div>
                                <div className="font-mono text-[10px] text-light-outline tabular-nums">
                                  {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
                                  {isDropOff && stop.dropOffTime
                                    ? ` · ${stop.dropOffTime}`
                                    : !isDropOff && stop.pickupTime
                                    ? ` · ${stop.pickupTime}`
                                    : ''}
                                  {stop.distanceFromBusMeters !== null &&
                                  stop.distanceFromBusMeters !== undefined
                                    ? ` · ${stop.distanceFromBusMeters}m away`
                                    : stop.distanceFromPrevMeters !== null &&
                                      stop.distanceFromPrevMeters !== undefined
                                    ? ` · ${(stop.distanceFromPrevMeters / 1000).toFixed(2)} km leg`
                                    : ''}
                                </div>
                                {(stop.arrivedAt || stop.completedAt) && (
                                  <div className="font-mono text-[10px] font-semibold text-success tabular-nums mt-0.5">
                                    {stop.arrivedAt ? `Arrived ${stop.arrivedAt}` : ''}
                                    {stop.completedAt ? ` · Completed ${stop.completedAt}` : ''}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <StopGeofenceStatusBadge status={stopStatus} />
                              {isNext && stopStatus !== 'COMPLETED' && stopStatus !== 'ARRIVED' && (
                                <span className="text-[9.5px] font-bold uppercase tracking-wider text-light-secondary">
                                  Active Next Stop
                                </span>
                              )}
                            </div>
                          </div>

                          <ul className="flex flex-col gap-1 pl-7">
                            {stop.students.map((stu) => {
                              const stuDone = isDropOff ? Boolean(stu.droppedOff) : stu.pickedUp;
                              const stuAt = isDropOff ? stu.droppedOffAt : stu.pickedUpAt;
                              return (
                                <li
                                  key={stu.id}
                                  className="flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <span
                                    className={`truncate ${
                                      stuDone
                                        ? 'text-success font-semibold'
                                        : 'text-light-on-surface-variant'
                                    }`}
                                  >
                                    {stuDone ? '✓ ' : '• '}
                                    {stu.name}
                                    {stuAt ? ` (${stuAt})` : ''}
                                  </span>
                                  {isActiveTrip && activeSelection.trip && (
                                    <button
                                      type="button"
                                      disabled={confirmingKey === `stu-${stu.id}`}
                                      onClick={async () => {
                                        setConfirmingKey(`stu-${stu.id}`);
                                        if (isDropOff) {
                                          await confirmStudentDropOff(
                                            activeSelection.trip!.id,
                                            [stu.id],
                                            !stuDone
                                          );
                                        } else {
                                          await confirmStudentPickup(
                                            activeSelection.trip!.id,
                                            [stu.id],
                                            !stuDone
                                          );
                                        }
                                        setConfirmingKey(null);
                                      }}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                        stuDone
                                          ? 'text-light-outline hover:underline'
                                          : 'text-light-secondary border border-light-secondary/40 hover:bg-light-secondary-container/30'
                                      }`}
                                    >
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>
                                        {stuDone
                                          ? isDropOff
                                            ? 'Dropped Off'
                                            : 'Picked Up'
                                          : isDropOff
                                          ? 'Drop Off'
                                          : 'Collect'}
                                      </span>
                                    </button>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </li>
                      );
                    })
                  ) : (
                    <li className="p-2.5 rounded border border-light-outline-variant text-[12px] text-light-outline">
                      No valid student {routeMode === 'dropoff' ? 'drop-off' : 'pickup'} stops assigned to this bus yet.
                    </li>
                  )}

                  <li className="p-2 rounded border border-light-primary/30 bg-light-primary/5 flex items-center justify-between gap-2 font-semibold text-light-primary">
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <SchoolIcon className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {routeMode === 'dropoff'
                          ? `Origin / Campus: ${state.school.name}`
                          : `Final Destination: ${state.school.name}`}
                      </span>
                    </span>
                    {effectiveMapRoute?.destinationArrivedAt ? (
                      <span className="font-mono text-[10px] text-success shrink-0">
                        Arrived {effectiveMapRoute.destinationArrivedAt}
                      </span>
                    ) : effectiveMapRoute?.estimatedArrivalTime && routeMode === 'pickup' ? (
                      <span className="font-mono text-[10px] text-light-primary shrink-0">
                        ETA {effectiveMapRoute.estimatedArrivalTime}
                      </span>
                    ) : null}
                  </li>
                </ol>
              </div>
            </div>
          )}
        </aside>
      </div>

      <SmartVrpOptimizationPanel
        buses={state.buses}
        selectedBusId={activeSelection?.bus.id ?? selectedBusId ?? state.buses[0]?.id ?? null}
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
        schoolName={state.school.name}
      />

      <Modal
        open={trackOpen}
        title="Track Live Phone via REAL TRACKER Link & PIN"
        onClose={() => setTrackOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setTrackError(null);
            if (!phoneLink.trim()) {
              setTrackError('Step 1: Enter the REAL TRACKER link first.');
              return;
            }
            if (!phonePin.trim()) {
              setTrackError('Step 2: Enter the Tracking PIN.');
              return;
            }
            setTrackingLoading(true);
            const res = await trackPhoneLive({
              trackerLink: phoneLink.trim(),
              pin: phonePin.trim(),
              busId: targetBusId ? Number(targetBusId) : null,
            });
            setTrackingLoading(false);
            if (!res.ok) {
              setTrackError(res.error || 'Could not verify link and PIN.');
              return;
            }
            setTrackOpen(false);
            setPhoneLink('');
            setPhonePin('');
            setTargetBusId('');
          }}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Step 1 — REAL TRACKER GPS Link</span>
            <input
              type="url"
              required
              value={phoneLink}
              onChange={(e) => {
                setPhoneLink(e.target.value);
                setTrackError(null);
              }}
              placeholder="https://niksviks.in/trackyourphone/index.html?data=..."
              className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[12px]"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Step 2 — Tracking PIN</span>
            <input
              type="password"
              required
              value={phonePin}
              onChange={(e) => {
                setPhonePin(e.target.value);
                setTrackError(null);
              }}
              placeholder="Enter 6-digit Tracking PIN"
              className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Attach to Existing Bus (Optional)</span>
            <select
              value={targetBusId}
              onChange={(e) => setTargetBusId(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            >
              <option value="">Create new live tracked bus marker</option>
              {state.buses.map((b) => (
                <option key={b.id} value={String(b.id)}>
                  {b.reg} — {b.name}
                </option>
              ))}
            </select>
          </label>

          {trackError && (
            <div className="rounded border border-light-error bg-light-error-container text-light-on-error-container p-3 flex items-start gap-2 text-[12px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{trackError}</span>
            </div>
          )}

          <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
            <button
              type="button"
              onClick={() => setTrackOpen(false)}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={trackingLoading}
              className="px-4 py-2 rounded bg-light-secondary text-white hover:bg-light-primary text-[13px] font-semibold disabled:opacity-60"
            >
              {trackingLoading ? 'Checking Location...' : 'Check PIN & Locate Phone'}
            </button>
          </footer>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteConfirmBus)}
        title={deleteConfirmBus ? `Delete Bus ${deleteConfirmBus.reg}` : 'Delete Bus'}
        onClose={() => {
          if (!deletingBus) setDeleteConfirmBus(null);
        }}
      >
        {deleteConfirmBus && (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] text-light-on-surface">
              Remove troubled bus <strong className="font-mono">{deleteConfirmBus.reg}</strong> ({deleteConfirmBus.name})?
            </p>
            <p className="text-[12px] text-light-outline">
              Assigned drivers, students, routes, and paired REAL TRACKER GPS devices will be unlinked cleanly, and trips or alerts for this bus will be cleared.
            </p>
            <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
              <button
                type="button"
                disabled={deletingBus}
                onClick={() => setDeleteConfirmBus(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBus}
                onClick={async () => {
                  setDeletingBus(true);
                  await deleteBus(deleteConfirmBus.id, false);
                  setDeletingBus(false);
                  setDeleteConfirmBus(null);
                }}
                className="px-4 py-2 rounded bg-light-error text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {deletingBus ? 'Deleting...' : 'Confirm Delete Bus'}
              </button>
            </footer>
          </div>
        )}
      </Modal>
    </>
  );
};
