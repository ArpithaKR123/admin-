import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bus as BusIcon,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  Navigation,
  Route as RouteIcon,
  School as SchoolIcon,
  Sparkles,
  Users,
} from 'lucide-react';
import type { Bus, VrpBusPlan, VrpOptimizationResult } from '../types/fleet';
import { GpsStatusBadge, StopGeofenceStatusBadge } from './StatusBadge';

interface SmartVrpOptimizationPanelProps {
  buses: Bus[];
  selectedBusId: number | null;
  onSelectBus: (busId: number) => void;
  scope: 'fleet' | 'bus';
  onChangeScope: (scope: 'fleet' | 'bus') => void;
  vrpOptimization: VrpOptimizationResult | null;
  vrpLoading: boolean;
  vrpApplying: boolean;
  showOriginalOnMap: boolean;
  onToggleOriginalOnMap: () => void;
  onRunOptimize: () => void;
  onApplyPlan: (plans: VrpBusPlan[]) => void;
  schoolName: string;
}

function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return '—';
  return `${(meters / 1000).toFixed(2)} km`;
}

function formatDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—';
  const totalMin = Math.max(0, Math.round(sec / 60));
  if (totalMin >= 60) {
    const hrs = Math.floor(totalMin / 60);
    const rem = totalMin % 60;
    return `${hrs}h ${rem}m`;
  }
  return `${totalMin} min`;
}

export const SmartVrpOptimizationPanel: React.FC<SmartVrpOptimizationPanelProps> = ({
  buses,
  selectedBusId,
  onSelectBus,
  scope,
  onChangeScope,
  vrpOptimization,
  vrpLoading,
  vrpApplying,
  showOriginalOnMap,
  onToggleOriginalOnMap,
  onRunOptimize,
  onApplyPlan,
  schoolName,
}) => {
  const activeBusPlan: VrpBusPlan | null = vrpOptimization
    ? vrpOptimization.busPlans.find((p) => p.busId === selectedBusId) ||
      vrpOptimization.busPlans[0] ||
      null
    : null;

  const canApply = Boolean(
    vrpOptimization &&
      vrpOptimization.busPlans.some((p) => p.optimizedRoute.stops.length > 0) &&
      !vrpOptimization.busPlans.every((p) => p.alreadyApplied)
  );

  return (
    <section
      aria-label="AI-Based Smart Pickup Route Optimization"
      className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden"
    >
      <header className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-accent shrink-0" />
            <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
              AI-Based Smart Pickup Route Optimization (VRP)
            </h2>
          </div>
          <p className="text-[12px] text-light-outline mt-0.5">
            Real OSRM road travel-time matrix · Capacitated Vehicle Routing before {schoolName} · Compare Original vs. Optimized road sequence
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-light-outline-variant bg-light-surface p-0.5">
            <button
              type="button"
              onClick={() => onChangeScope('fleet')}
              className={`px-2.5 py-1 rounded-sm text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                scope === 'fleet'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container'
              }`}
            >
              All Fleet Buses
            </button>
            <button
              type="button"
              onClick={() => onChangeScope('bus')}
              className={`px-2.5 py-1 rounded-sm text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                scope === 'bus'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container'
              }`}
            >
              Selected Bus
            </button>
          </div>

          {vrpOptimization && (
            <button
              type="button"
              onClick={onToggleOriginalOnMap}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-[12px] font-semibold whitespace-nowrap shrink-0"
            >
              {showOriginalOnMap ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span>{showOriginalOnMap ? 'Hide Original Overlay' : 'Compare on Map'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={vrpLoading || buses.length === 0}
            onClick={onRunOptimize}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {vrpLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RouteIcon className="w-4 h-4" />
            )}
            <span>{vrpLoading ? 'Optimizing Roads...' : 'Optimize Route'}</span>
          </button>

          {vrpOptimization && (
            <button
              type="button"
              disabled={vrpApplying || !canApply}
              onClick={() => onApplyPlan(vrpOptimization.busPlans)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-success text-white text-[13px] font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {vrpApplying ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {vrpOptimization.busPlans.every((p) => p.alreadyApplied)
                  ? 'Applied to Fleet & Parents'
                  : 'Apply Optimized Route'}
              </span>
            </button>
          )}
        </div>
      </header>

      {!vrpOptimization ? (
        <div className="px-6 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13px] text-light-outline">
          <div className="flex flex-col gap-1">
            <span className="font-semibold text-light-on-surface">
              Ready to calculate the fastest road-following pickup sequence
            </span>
            <span>
              Fetches live bus GPS positions, registered student pickup coordinates, and bus capacities ({buses.length} bus{buses.length === 1 ? '' : 'es'} configured) to minimize travel distance before reaching {schoolName}.
            </span>
          </div>
          <span className="font-mono text-[11px] tabular-nums shrink-0">
            OSRM Road Network · Capacity VRP
          </span>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-light-outline-variant">
          {/* Fleet-wide Summary Comparison Strip */}
          <div className="px-6 py-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 bg-light-surface-container-low">
            <div>
              <div className="text-[11px] font-semibold text-light-outline">Original Total Distance</div>
              <div className="font-mono text-[16px] font-bold text-light-on-surface tabular-nums mt-0.5">
                {formatDistance(vrpOptimization.summary.originalTotalDistanceMeters)}
              </div>
              <div className="text-[11px] text-light-outline tabular-nums">
                Est. {formatDuration(vrpOptimization.summary.originalTotalDurationSec)}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-light-outline">Optimized Distance</div>
              <div className="font-mono text-[16px] font-bold text-light-primary tabular-nums mt-0.5">
                {formatDistance(vrpOptimization.summary.optimizedTotalDistanceMeters)}
              </div>
              <div className="text-[11px] text-light-primary font-semibold tabular-nums">
                Est. {formatDuration(vrpOptimization.summary.optimizedTotalDurationSec)}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-light-outline">Distance / Time Saved</div>
              <div className="font-mono text-[16px] font-bold text-success tabular-nums mt-0.5">
                {vrpOptimization.summary.distanceSavedMeters >= 0 ? '−' : '+'}
                {formatDistance(Math.abs(vrpOptimization.summary.distanceSavedMeters))}
              </div>
              <div className="text-[11px] text-success font-semibold tabular-nums">
                {vrpOptimization.summary.timeSavedSec >= 0 ? '−' : '+'}
                {formatDuration(Math.abs(vrpOptimization.summary.timeSavedSec))} ·{' '}
                {vrpOptimization.summary.distanceReductionPct}%
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-light-outline">Students Assigned</div>
              <div className="font-mono text-[16px] font-bold text-light-on-surface tabular-nums mt-0.5">
                {vrpOptimization.summary.totalAssignedStudents} /{' '}
                {vrpOptimization.summary.totalFleetCapacity}
              </div>
              <div className="text-[11px] text-light-outline tabular-nums">
                {vrpOptimization.routableStudentsCount} routable of{' '}
                {vrpOptimization.totalRegisteredStudents}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-light-outline">GPS Buses Routed</div>
              <div className="font-mono text-[16px] font-bold text-light-on-surface tabular-nums mt-0.5">
                {vrpOptimization.summary.busesWithGps} / {vrpOptimization.summary.busesAnalyzed}
              </div>
              <div className="text-[11px] text-light-outline">
                {vrpOptimization.distanceMatrixSource === 'osrm_table'
                  ? 'OSRM Road Matrix'
                  : 'OSRM + Geo Estimate'}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold text-light-outline">Solver Method</div>
              <div className="text-[12px] font-semibold text-light-on-surface mt-0.5 leading-snug">
                {vrpOptimization.scope === 'fleet' ? 'Capacitated VRP' : 'Single-Bus TSP + 2-Opt'}
              </div>
              <div className="text-[11px] text-light-outline truncate">
                All pickups before school
              </div>
            </div>
          </div>

          {/* Warnings for Missing Coordinates / Over-Capacity */}
          {(vrpOptimization.overflowStudents.length > 0 ||
            vrpOptimization.excludedStudents.length > 0) && (
            <div className="px-6 py-3 bg-warning-container/60 text-on-warning-container text-[12px] flex flex-col gap-1">
              {vrpOptimization.overflowStudents.length > 0 && (
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                  <span>
                    Capacity constraint notice: {vrpOptimization.overflowStudents.length} student(s) could not fit inside available bus seats (
                    {vrpOptimization.overflowStudents.map((s) => s.name).join(', ')}).
                  </span>
                </div>
              )}
              {vrpOptimization.excludedStudents.length > 0 && (
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
                  <span>
                    Skipped {vrpOptimization.excludedStudents.length} student(s) missing valid pickup coordinates (
                    {vrpOptimization.excludedStudents.map((s) => s.name).join(', ')}).
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Bus Tabs when multiple buses exist in Fleet VRP */}
          {vrpOptimization.busPlans.length > 1 && (
            <div className="px-6 py-3 flex flex-wrap items-center gap-2 bg-light-surface">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-light-outline mr-1">
                Inspect Bus Plan:
              </span>
              {vrpOptimization.busPlans.map((plan) => {
                const isSelected = activeBusPlan?.busId === plan.busId;
                return (
                  <button
                    key={plan.busId}
                    type="button"
                    onClick={() => onSelectBus(plan.busId)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded border text-[12px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-light-primary text-white border-light-primary'
                        : 'bg-light-surface text-light-on-surface border-light-outline-variant'
                    }`}
                  >
                    <BusIcon className="w-3.5 h-3.5" />
                    <span>{plan.busReg}</span>
                    <span className="opacity-80 tabular-nums">
                      ({plan.assignedStudentCount}/{plan.capacity})
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Selected Bus Detailed Comparison & Numbered Student Pickup Sequence */}
          {activeBusPlan && (
            <div className="p-6 grid grid-cols-1 xl:grid-cols-12 gap-6">
              {/* Left: Side-by-side Original vs Optimized Metrics + Live Status */}
              <div className="xl:col-span-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[15px] font-bold text-light-on-surface">
                        {activeBusPlan.busReg} — {activeBusPlan.busName}
                      </span>
                      <GpsStatusBadge status={activeBusPlan.gpsStatus} />
                    </div>
                    <div className="text-[12px] text-light-outline mt-0.5 tabular-nums">
                      {activeBusPlan.driverName || 'Assigned Driver'} ·{' '}
                      {activeBusPlan.liveBusLocation
                        ? `Live GPS: ${activeBusPlan.liveBusLocation.lat.toFixed(
                            5
                          )}, ${activeBusPlan.liveBusLocation.lng.toFixed(5)}`
                        : 'GPS awaiting tracker sync'}
                    </div>
                  </div>
                </div>

                {activeBusPlan.warnings.length > 0 && (
                  <div className="rounded border border-warning/40 bg-warning-container/50 px-3 py-2 text-[12px] text-on-warning-container flex flex-col gap-1">
                    {activeBusPlan.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Original vs Optimized Comparison Table */}
                <div className="border border-light-outline-variant rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse text-[12.5px]">
                    <thead>
                      <tr className="bg-light-surface-container border-b border-light-outline-variant text-[11px] font-semibold text-light-on-surface-variant">
                        <th className="px-3 py-2">Metric</th>
                        <th className="px-3 py-2">Original Route</th>
                        <th className="px-3 py-2">Optimized Route</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant tabular-nums">
                      <tr>
                        <td className="px-3 py-2 font-medium text-light-outline">Total Distance</td>
                        <td className="px-3 py-2 font-mono text-light-on-surface">
                          {formatDistance(activeBusPlan.originalRoute.totalDistanceMeters)}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-light-primary">
                          {formatDistance(activeBusPlan.optimizedRoute.totalDistanceMeters)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-light-outline">Est. Travel Time</td>
                        <td className="px-3 py-2 font-mono text-light-on-surface">
                          {formatDuration(activeBusPlan.originalRoute.totalDurationSec)}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-light-primary">
                          {formatDuration(activeBusPlan.optimizedRoute.totalDurationSec)}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-light-outline">Est. School Arrival</td>
                        <td className="px-3 py-2 font-mono text-light-on-surface">
                          {activeBusPlan.originalRoute.estimatedArrivalTime || '—'}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-success">
                          {activeBusPlan.optimizedRoute.estimatedArrivalTime || '—'}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-light-outline">Pickup Stops</td>
                        <td className="px-3 py-2 font-mono text-light-on-surface">
                          {activeBusPlan.originalRoute.stops.length} stops
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-light-on-surface">
                          {activeBusPlan.optimizedRoute.stops.length} stops
                        </td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-medium text-light-outline">Students / Capacity</td>
                        <td className="px-3 py-2 font-mono text-light-on-surface">
                          {activeBusPlan.originalRoute.studentCount} / {activeBusPlan.capacity}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-light-on-surface">
                          {activeBusPlan.assignedStudentCount} / {activeBusPlan.capacity} (
                          {activeBusPlan.capacityUtilizationPct}%)
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Live Completion & Savings Metadata */}
                <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3.5 flex flex-col gap-2 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-light-on-surface flex items-center gap-1.5">
                      <Navigation className="w-3.5 h-3.5 text-light-primary" />
                      <span>Route Completion Status</span>
                    </span>
                    <span className="font-mono font-semibold text-light-on-surface tabular-nums">
                      {activeBusPlan.completionStatus}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-light-outline tabular-nums">
                    <span>Seat Capacity Utilization</span>
                    <span className="font-mono font-semibold text-light-on-surface">
                      {activeBusPlan.assignedStudentCount} / {activeBusPlan.capacity} seats
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        activeBusPlan.assignedStudentCount > activeBusPlan.capacity
                          ? 'bg-light-error'
                          : 'bg-light-primary'
                      }`}
                      style={{
                        width: `${Math.min(100, activeBusPlan.capacityUtilizationPct)}%`,
                      }}
                    />
                  </div>
                  {(activeBusPlan.reassignedInCount > 0 ||
                    activeBusPlan.reassignedOutCount > 0) && (
                    <div className="text-[11.5px] text-light-primary font-medium pt-1">
                      Fleet VRP balancing: +{activeBusPlan.reassignedInCount} student(s) assigned in ·{' '}
                      {activeBusPlan.reassignedOutCount} reassigned to closer buses
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Numbered Optimized Student Pickup Sequence */}
              <div className="xl:col-span-7 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-title text-[14px] font-semibold text-light-on-surface flex items-center gap-2">
                    <Users className="w-4 h-4 text-light-primary" />
                    <span>
                      Optimized Student Pickup Sequence ({activeBusPlan.optimizedRoute.stops.length}{' '}
                      stops → {schoolName})
                    </span>
                  </h3>
                  <span className="font-mono text-[11px] text-light-outline tabular-nums">
                    {activeBusPlan.optimizedRoute.geometryStatus === 'ok'
                      ? 'Road-following OSRM geometry active'
                      : 'Road geometry unavailable'}
                  </span>
                </div>

                {activeBusPlan.optimizedRoute.stops.length === 0 ? (
                  <div className="rounded-lg border border-light-outline-variant p-5 text-center text-[13px] text-light-outline">
                    No student pickup stops assigned to {activeBusPlan.busReg} under this optimization plan.
                  </div>
                ) : (
                  <ol className="flex flex-col gap-2 max-h-[340px] overflow-y-auto pr-1">
                    {activeBusPlan.liveBusLocation && (
                      <li className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-2 text-[12px]">
                        <span className="inline-flex items-center gap-2 font-semibold text-light-on-surface">
                          <span className="w-5 h-5 rounded-full bg-slate-700 text-white font-mono text-[10px] font-bold inline-flex items-center justify-center">
                            B
                          </span>
                          <span>Bus Origin ({activeBusPlan.busReg})</span>
                        </span>
                        <span className="font-mono text-[11px] text-light-outline tabular-nums">
                          {activeBusPlan.liveBusLocation.lat.toFixed(5)},{' '}
                          {activeBusPlan.liveBusLocation.lng.toFixed(5)}
                        </span>
                      </li>
                    )}

                    {activeBusPlan.optimizedRoute.stops.map((stop) => (
                      <li
                        key={stop.stopKey}
                        className="px-3 py-2.5 rounded border border-light-outline-variant bg-light-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12px]"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-light-primary text-white font-mono text-[11px] font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                            {stop.order}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-light-on-surface truncate">
                              {stop.label}
                            </div>
                            <div className="text-[11.5px] text-light-on-surface-variant truncate">
                              {stop.studentNames.join(', ')} ({stop.studentCount} student
                              {stop.studentCount === 1 ? '' : 's'})
                            </div>
                            <div className="font-mono text-[10.5px] text-light-outline tabular-nums mt-0.5">
                              <MapPin className="w-3 h-3 inline mr-1 -mt-0.5" />
                              {stop.lat.toFixed(5)}, {stop.lng.toFixed(5)}
                              {stop.legDistanceMeters !== null
                                ? ` · Leg ${(stop.legDistanceMeters / 1000).toFixed(2)} km`
                                : ''}
                              {stop.legDurationSec !== null
                                ? ` (${formatDuration(stop.legDurationSec)})`
                                : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                          <StopGeofenceStatusBadge status={stop.stopStatus} />
                          {stop.estimatedArrivalTime && (
                            <span className="font-mono text-[11px] font-semibold text-light-primary tabular-nums inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              ETA {stop.estimatedArrivalTime}
                            </span>
                          )}
                        </div>
                      </li>
                    ))}

                    <li className="px-3 py-2 rounded border border-light-primary/35 bg-light-primary/5 flex items-center justify-between gap-2 text-[12px] font-semibold text-light-primary">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <SchoolIcon className="w-4 h-4 shrink-0" />
                        <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Final Destination: {schoolName}</span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums shrink-0">
                        ETA {activeBusPlan.optimizedRoute.estimatedArrivalTime || '—'}
                      </span>
                    </li>
                  </ol>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
