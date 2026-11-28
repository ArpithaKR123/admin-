import React, { useEffect, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { Modal } from '../components/Modal';
import { SatelliteMapCanvas } from '../components/SatelliteMapCanvas';
import { ProximityBadge, TripStatusBadge } from '../components/StatusBadge';
import { Plus, ExternalLink, AlertCircle, Pencil, Trash2 } from 'lucide-react';
import type { CombinedBusRouteData, FleetRoute } from '../types/fleet';

export const RouteManagementPage: React.FC = () => {
  const { state, setCurrentPage, addRoute, updateRoute, deleteRoute, getCombinedBusRoute } =
    useFleet();
  const [previewCombinedRoute, setPreviewCombinedRoute] =
    useState<CombinedBusRouteData | null>(null);

  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(
    state?.routes[0]?.id ?? null
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<FleetRoute | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FleetRoute | null>(null);
  const [deletingRoute, setDeletingRoute] = useState(false);

  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [busId, setBusId] = useState<string>(String(state?.buses[0]?.id || ''));

  useEffect(() => {
    if (modalOpen && !editingRoute && !busId && state?.buses[0]?.id) {
      setBusId(String(state.buses[0].id));
    }
  }, [modalOpen, editingRoute, busId, state?.buses]);

  const previewRoute = state
    ? state.routes.find((r) => r.id === selectedRouteId) || state.routes[0]
    : undefined;
  const previewBus = state
    ? state.buses.find((b) => b.id === previewRoute?.busId)
    : undefined;
  const previewStops = state
    ? state.busStops.filter((st) => st.routeId === previewRoute?.id)
    : [];
  const previewStudents = state
    ? state.students.filter(
        (st) => st.routeId === previewRoute?.id || (previewBus && st.busId === previewBus.id)
      )
    : [];

  useEffect(() => {
    const busId = previewBus?.id;
    if (!busId) {
      setPreviewCombinedRoute(null);
      return;
    }
    let cancelled = false;
    getCombinedBusRoute(busId).then((r) => {
      if (!cancelled) setPreviewCombinedRoute(r);
    });
    return () => {
      cancelled = true;
    };
  }, [previewBus?.id, previewStudents.length, state?.school.lat, state?.school.lng, getCombinedBusRoute]);

  if (!state) return null;

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const payload = {
      name: name.trim(),
      shortName: shortName.trim() || name.split('—')[0].trim(),
      busId: busId ? Number(busId) : null,
    };
    const ok = editingRoute
      ? await updateRoute(editingRoute.id, payload)
      : Boolean(await addRoute(payload));
    if (ok) {
      setModalOpen(false);
      setEditingRoute(null);
      setName('');
      setShortName('');
      setBusId('');
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Route Management
          </h1>
          <p className="text-[14px] text-light-outline">
            All bus routes terminate at {state.school.name} with live OSRM road-following geometry
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingRoute(null);
            setName('');
            setShortName('');
            setBusId(String(state.buses[0]?.id || ''));
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Create Route</span>
        </button>
      </div>

      <section className="bg-white border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Route Name</th>
                <th className="px-4 py-2.5">Common Destination</th>
                <th className="px-4 py-2.5">Pickup Stops</th>
                <th className="px-4 py-2.5">Assigned Bus</th>
                <th className="px-4 py-2.5">Students</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {state.routes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No routes created yet
                  </td>
                </tr>
              ) : (
                state.routes.map((r) => {
                  const bus = state.buses.find((b) => b.id === r.busId || b.routeId === r.id);
                  const stopCount = state.busStops.filter((st) => st.routeId === r.id).length;
                  const stuCount = state.students.filter((st) => st.routeId === r.id).length;
                  const isSelected = previewRoute?.id === r.id;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedRouteId(r.id)}
                      className={`cursor-pointer hover:bg-light-surface-container-low ${
                        isSelected ? 'bg-light-surface-container-low' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5 font-semibold text-light-on-surface">{r.name}</td>
                      <td className="px-4 py-2.5 text-light-outline">{state.school.name}</td>
                      <td className="px-4 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                        {stopCount} Stops
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px]">
                        {bus ? `${bus.reg} — ${bus.name}` : 'Unassigned'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                        {stuCount}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCurrentPage('bus-stops');
                            }}
                            className="text-[12px] font-semibold text-light-secondary hover:underline"
                          >
                            Manage Stops
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingRoute(r);
                              setName(r.name);
                              setShortName(r.shortName);
                              setBusId(String(bus?.id || ''));
                              setModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-light-outline-variant text-[12px] font-semibold text-light-on-surface hover:bg-light-surface-container"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(r);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-light-error/40 text-[12px] font-semibold text-light-error hover:bg-light-error-container/50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {previewRoute && (
        <section className="bg-white border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
          <header className="px-6 py-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
                {previewRoute.name} · Bus-to-School Road Preview
              </h2>
              <p className="text-[12px] text-light-outline">
                Blue OSRM road route from current bus position to {state.school.name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentPage('live-tracking')}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-light-secondary hover:underline"
            >
              <span>Open Full Live Map</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </header>

          <SatelliteMapCanvas
            mode="satellite"
            school={state.school}
            stops={previewStops}
            buses={
              previewBus
                ? state.gpsDevices
                    .filter(
                      (d) =>
                        (d.busId === previewBus.id || d.id === previewBus.gpsDeviceId) &&
                        d.isRealTrackerLive &&
                        d.lat !== null &&
                        d.lng !== null
                    )
                    .map((device) => ({ bus: previewBus, device }))
                : []
            }
            selectedBusId={previewBus?.id ?? null}
            combinedRoute={previewCombinedRoute}
            minHeightClass="h-[360px]"
          />

          <div className="px-4 py-2.5 bg-light-surface-container-low border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-1 bg-route-blue rounded" />
                <span>Combined Blue Road Route (Bus → Stops → School)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-accent" />
                <span>Numbered Pickup Stops</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-navy-sidebar" />
                <span>{state.school.name}</span>
              </span>
            </div>
            <span className="font-mono text-light-outline tabular-nums">
              Bus: {previewBus?.reg || 'None'} · {previewStudents.length} Students
            </span>
          </div>
        </section>
      )}

      <Modal
        open={modalOpen}
        title={editingRoute ? `Edit Route — ${editingRoute.shortName}` : 'Create School Route'}
        onClose={() => {
          setModalOpen(false);
          setEditingRoute(null);
        }}
      >
        <form onSubmit={handleSaveRoute} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Route Name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Route 01 — North Corridor to School"
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Short Code</span>
            <input
              type="text"
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
              placeholder="e.g. Route 01"
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Assigned Bus</span>
            <select
              value={busId}
              onChange={(e) => setBusId(e.target.value)}
              className="rounded border border-light-outline-variant bg-white px-3 py-2 text-[14px]"
            >
              <option value="">Unassigned</option>
              {state.buses.map((b) => (
                <option key={b.id} value={String(b.id)}>
                  {b.reg} — {b.name}
                </option>
              ))}
            </select>
          </label>
          <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingRoute(null);
              }}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold"
            >
              {editingRoute ? 'Save Changes' : 'Create Route'}
            </button>
          </footer>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete Route ${deleteTarget.shortName}` : 'Delete Route'}
        onClose={() => {
          if (!deletingRoute) setDeleteTarget(null);
        }}
      >
        {deleteTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] text-light-on-surface">
              Delete route <strong>{deleteTarget.name}</strong>?
            </p>
            <p className="text-[12px] text-light-outline">
              All pickup stops under this route ({state.busStops.filter((s) => s.routeId === deleteTarget.id).length} stops) will be removed, and linked buses, trips, and students will be unassigned cleanly.
            </p>
            <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
              <button
                type="button"
                disabled={deletingRoute}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRoute}
                onClick={async () => {
                  setDeletingRoute(true);
                  await deleteRoute(deleteTarget.id);
                  setDeletingRoute(false);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 rounded bg-light-error text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {deletingRoute ? 'Deleting...' : 'Delete Route'}
              </button>
            </footer>
          </div>
        )}
      </Modal>
    </>
  );
};

export const BusStopManagementPage: React.FC = () => {
  const { state, addBusStop, addRoute } = useFleet();
  if (!state) return null;

  const [routeFilter, setRouteFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);

  const [stopName, setStopName] = useState('');
  const [routeId, setRouteId] = useState<string>(
    state.routes[0]?.id ? String(state.routes[0].id) : '__new__'
  );
  const [newRouteName, setNewRouteName] = useState('');
  const [newRouteBusId, setNewRouteBusId] = useState<string>(String(state.buses[0]?.id || ''));
  const [pickupTime, setPickupTime] = useState('06:50 AM');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [stopError, setStopError] = useState<string | null>(null);
  const [savingStop, setSavingStop] = useState(false);

  useEffect(() => {
    if (state.routes.length > 0 && (!routeId || (routeId !== '__new__' && !state.routes.some((r) => String(r.id) === routeId)))) {
      setRouteId(String(state.routes[0].id));
    } else if (state.routes.length === 0 && routeId !== '__new__') {
      setRouteId('__new__');
    }
  }, [state.routes, routeId]);

  useEffect(() => {
    if (modalOpen) {
      setStopError(null);
      if (state.routes.length > 0 && (!routeId || routeId === '__new__')) {
        setRouteId(String(state.routes[0].id));
      } else if (state.routes.length === 0) {
        setRouteId('__new__');
      }
      if (!newRouteBusId && state.buses[0]?.id) {
        setNewRouteBusId(String(state.buses[0].id));
      }
    }
  }, [modalOpen, state.routes, state.buses]);

  const stops = state.busStops.filter((st) => {
    if (routeFilter !== 'all' && String(st.routeId) !== routeFilter) return false;
    return true;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setStopError(null);
    if (!stopName.trim()) {
      setStopError('Enter a stop name.');
      return;
    }

    const parsedLat = Number.parseFloat(lat);
    const parsedLng = Number.parseFloat(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      setStopError('Enter valid numeric Latitude and Longitude coordinates for this stop.');
      return;
    }

    setSavingStop(true);
    let targetRouteId = routeId && routeId !== '__new__' ? Number(routeId) : null;

    if (routeId === '__new__' || !targetRouteId) {
      if (!newRouteName.trim()) {
        setSavingStop(false);
        setStopError('Enter a Route Name or select an existing route.');
        return;
      }
      const createdRouteId = await addRoute({
        name: newRouteName.trim(),
        shortName: newRouteName.split('—')[0].trim(),
        busId: newRouteBusId ? Number(newRouteBusId) : null,
      });
      if (!createdRouteId) {
        setSavingStop(false);
        setStopError('Could not create the new route. Please try again.');
        return;
      }
      targetRouteId = createdRouteId;
    }

    const ok = await addBusStop({
      name: stopName.trim(),
      routeId: targetRouteId,
      pickupTime: pickupTime.trim(),
      lat: parsedLat,
      lng: parsedLng,
    });
    setSavingStop(false);
    if (ok) {
      setModalOpen(false);
      setStopName('');
      setNewRouteName('');
      setLat('');
      setLng('');
      setRouteId(String(targetRouteId));
    } else {
      setStopError('Could not save bus stop.');
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Bus Stop Management
          </h1>
          <p className="text-[14px] text-light-outline">
            Ordered pickup stops for {state.school.name} routes
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Add Bus Stop</span>
        </button>
      </div>

      <div className="flex items-center gap-3">
        <select
          value={routeFilter}
          onChange={(e) => setRouteFilter(e.target.value)}
          className="rounded border border-light-outline-variant bg-white text-[14px] py-2 px-3"
        >
          <option value="all">All Routes</option>
          {state.routes.map((r) => (
            <option key={r.id} value={String(r.id)}>
              {r.name}
            </option>
          ))}
        </select>
      </div>

      <section className="bg-white border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Stop Name</th>
                <th className="px-4 py-2.5">Route</th>
                <th className="px-4 py-2.5">Pickup Time</th>
                <th className="px-4 py-2.5">Coordinates</th>
                <th className="px-4 py-2.5">Students</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {stops.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No bus stops added yet
                  </td>
                </tr>
              ) : (
                stops.map((st) => {
                  const route = state.routes.find((r) => r.id === st.routeId);
                  const stuCount = state.students.filter((s) => s.stopId === st.id).length;
                  return (
                    <tr key={st.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-2.5 font-semibold text-light-on-surface">
                        #{st.stopOrder} {st.name}
                      </td>
                      <td className="px-4 py-2.5">{route?.name}</td>
                      <td className="px-4 py-2.5 font-mono text-[12px] tabular-nums">
                        {st.pickupTime}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                        {st.lat.toFixed(5)}, {st.lng.toFixed(5)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                        {stuCount}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={modalOpen} title="Add Pickup / Drop Bus Stop" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleAdd} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Stop Name</span>
            <input
              type="text"
              required
              value={stopName}
              onChange={(e) => setStopName(e.target.value)}
              placeholder="Enter stop name"
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Route</span>
              <select
                value={routeId}
                onChange={(e) => setRouteId(e.target.value)}
                className="rounded border border-light-outline-variant bg-white px-3 py-2 text-[14px]"
              >
                {state.routes.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.name}
                  </option>
                ))}
                <option value="__new__">+ Create New Route Now</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Scheduled Pickup Time</span>
              <input
                type="text"
                required
                value={pickupTime}
                onChange={(e) => setPickupTime(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
          </div>
          {routeId === '__new__' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">New Route Name</span>
                <input
                  type="text"
                  required
                  value={newRouteName}
                  onChange={(e) => setNewRouteName(e.target.value)}
                  placeholder="e.g. Route 01 — Kadur to School"
                  className="rounded border border-light-outline-variant bg-white px-3 py-2 text-[13px]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Assign Bus to Route</span>
                <select
                  value={newRouteBusId}
                  onChange={(e) => setNewRouteBusId(e.target.value)}
                  className="rounded border border-light-outline-variant bg-white px-3 py-2 text-[13px]"
                >
                  <option value="">Unassigned</option>
                  {state.buses.map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      {b.reg} — {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Latitude</span>
              <input
                type="number"
                step="any"
                required
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder={String(state.school.lat)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Longitude</span>
              <input
                type="number"
                step="any"
                required
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder={String(state.school.lng)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
          </div>
          {stopError && (
            <div className="rounded border border-light-error bg-light-error-container text-light-on-error-container p-3 flex items-start gap-2 text-[12px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{stopError}</span>
            </div>
          )}
          <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
            <button
              type="button"
              disabled={savingStop}
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingStop}
              className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold disabled:opacity-60"
            >
              {savingStop ? 'Saving...' : 'Add Bus Stop'}
            </button>
          </footer>
        </form>
      </Modal>
    </>
  );
};

export const TripManagementPage: React.FC = () => {
  const { state, setCurrentPage, setSelectedBusId, addTrip, updateTripStatus } = useFleet();
  if (!state) return null;

  const [modalOpen, setModalOpen] = useState(false);
  const [shift, setShift] = useState<'Morning' | 'Afternoon'>('Morning');
  const [busId, setBusId] = useState<string>(String(state.buses[0]?.id || ''));

  useEffect(() => {
    if (modalOpen && !busId && state.buses[0]?.id) {
      setBusId(String(state.buses[0].id));
    }
  }, [modalOpen, busId, state.buses]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!busId) return;
    const ok = await addTrip({
      shift,
      busId: Number(busId),
      status: 'ACTIVE',
    });
    if (ok) setModalOpen(false);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Trip Management — {state.school.name}
          </h1>
          <p className="text-[14px] text-light-outline">
            Starting a new active trip resets school arrival geofence alert deduplication for that trip
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Start / Schedule Trip</span>
        </button>
      </div>

      <section className="bg-white border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[940px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Trip Code</th>
                <th className="px-4 py-2.5">Shift</th>
                <th className="px-4 py-2.5">Bus</th>
                <th className="px-4 py-2.5">Driver</th>
                <th className="px-4 py-2.5">Proximity</th>
                <th className="px-4 py-2.5">Alert Sent</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {state.trips.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No active trips
                  </td>
                </tr>
              ) : (
                state.trips.map((tr) => {
                  const bus = state.buses.find((b) => b.id === tr.busId);
                  const driver = state.drivers.find((d) => d.id === tr.driverId);
                  return (
                    <tr key={tr.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-2.5 font-mono text-[13px] tabular-nums">{tr.tripCode}</td>
                      <td className="px-4 py-2.5">{tr.shift}</td>
                      <td className="px-4 py-2.5 font-mono text-[12px]">{bus?.reg}</td>
                      <td className="px-4 py-2.5">{driver?.name || 'Unassigned'}</td>
                      <td className="px-4 py-2.5">
                        {tr.lastProximityStatus && <ProximityBadge status={tr.lastProximityStatus} />}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px]">
                        {tr.arrivalAlertSent ? 'YES (Deduplicated)' : 'Ready'}
                      </td>
                      <td className="px-4 py-2.5">
                        <TripStatusBadge status={tr.status} />
                      </td>
                      <td className="px-4 py-2.5 flex items-center gap-3">
                        {tr.status === 'ACTIVE' && (
                          <button
                            type="button"
                            onClick={() => updateTripStatus(tr.id, 'COMPLETED')}
                            className="text-[12px] font-semibold text-light-secondary hover:underline"
                          >
                            Complete Trip
                          </button>
                        )}
                        {tr.status === 'SCHEDULED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateTripStatus(tr.id, 'ACTIVE')}
                              className="text-[12px] font-semibold text-light-secondary hover:underline"
                            >
                              Start Trip
                            </button>
                            <button
                              type="button"
                              onClick={() => updateTripStatus(tr.id, 'CANCELLED')}
                              className="text-[12px] font-semibold text-light-error hover:underline"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        {(tr.status === 'COMPLETED' || tr.status === 'ACTIVE') && (
                          <button
                            type="button"
                            onClick={() => {
                              if (bus) setSelectedBusId(bus.id);
                              setCurrentPage('live-tracking');
                            }}
                            className="text-[12px] font-semibold text-light-outline hover:underline"
                          >
                            Track on Map
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={modalOpen} title="Start New Bus Trip" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSchedule} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Shift</span>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value as 'Morning' | 'Afternoon')}
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            >
              <option value="Morning">Morning</option>
              <option value="Afternoon">Afternoon</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Select Bus (Destination: {state.school.name})</span>
            <select
              value={busId}
              onChange={(e) => setBusId(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            >
              {state.buses.length === 0 ? (
                <option value="">No buses registered yet</option>
              ) : (
                state.buses.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.reg} — {b.name}
                  </option>
                ))
              )}
            </select>
          </label>
          <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold"
            >
              Start Active Trip
            </button>
          </footer>
        </form>
      </Modal>
    </>
  );
};
