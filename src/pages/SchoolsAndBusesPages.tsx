import React, { useEffect, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { Modal } from '../components/Modal';
import { GpsStatusBadge, ProximityBadge } from '../components/StatusBadge';
import { SatelliteMapCanvas } from '../components/SatelliteMapCanvas';
import { PhoneCall, Plus, Search, MapPin, Save, AlertTriangle, CheckCircle2, Trash2, Pencil } from 'lucide-react';
import type { Bus } from '../types/fleet';

export const SchoolSettingsPage: React.FC = () => {
  const { state, updateSchoolConfig } = useFleet();
  if (!state) return null;

  const s = state.school;
  const [name, setName] = useState(s.name);
  const [address, setAddress] = useState(s.address);
  const [phone, setPhone] = useState(s.phone);
  const [email, setEmail] = useState(s.email);
  const [lat, setLat] = useState(String(s.lat));
  const [lng, setLng] = useState(String(s.lng));
  const [alertRadiusMeters, setAlertRadiusMeters] = useState(String(s.alertRadiusMeters || 500));
  const [stopGeofenceRadiusMeters, setStopGeofenceRadiusMeters] = useState(
    String(s.stopGeofenceRadiusMeters || 50)
  );
  const [callsEnabled, setCallsEnabled] = useState(Boolean(s.callsEnabled));
  const [authorizedCallNumbers, setAuthorizedCallNumbers] = useState(
    s.authorizedCallNumbers || ''
  );
  const [layerMode, setLayerMode] = useState<'satellite' | 'street'>('satellite');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(s.name);
    setAddress(s.address);
    setPhone(s.phone);
    setEmail(s.email);
    setLat(String(s.lat));
    setLng(String(s.lng));
    setAlertRadiusMeters(String(s.alertRadiusMeters || 500));
    setStopGeofenceRadiusMeters(String(s.stopGeofenceRadiusMeters || 50));
    setCallsEnabled(Boolean(s.callsEnabled));
    setAuthorizedCallNumbers(s.authorizedCallNumbers || '');
  }, [s]);

  const parsedLat = Number.parseFloat(lat);
  const parsedLng = Number.parseFloat(lng);
  const parsedStopRadius = Math.max(
    20,
    Math.min(1000, Number.parseInt(stopGeofenceRadiusMeters, 10) || 50)
  );
  const previewSchool = {
    ...s,
    name: name || s.name,
    address: address || s.address,
    lat: Number.isFinite(parsedLat) ? parsedLat : s.lat,
    lng: Number.isFinite(parsedLng) ? parsedLng : s.lng,
    alertRadiusMeters: Math.max(100, Number.parseInt(alertRadiusMeters, 10) || 500),
    stopGeofenceRadiusMeters: parsedStopRadius,
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    await updateSchoolConfig({
      name: name.trim(),
      address: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
      lat: previewSchool.lat,
      lng: previewSchool.lng,
      alertRadiusMeters: previewSchool.alertRadiusMeters,
      stopGeofenceRadiusMeters: previewSchool.stopGeofenceRadiusMeters,
      callsEnabled,
      authorizedCallNumbers: authorizedCallNumbers.trim(),
    });
    setSaving(false);
  };

  const callConfigured = Boolean(state.callServiceStatus?.configured);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            School Settings (Single-School Destination)
          </h1>
          <p className="text-[14px] text-light-outline">
            Configure your single school campus, fixed destination coordinates, geofence arrival alert radius, and automated voice calls
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[12px] font-semibold">
          Singleton Destination · {s.code}
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSave}
          className="xl:col-span-6 bg-light-surface border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4"
        >
          <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
            School Profile &amp; Arrival Alert Configuration
          </h2>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">School Name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">School Address</span>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                School Contact Number
              </span>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                Admin Contact Email
              </span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                School Latitude
              </span>
              <input
                type="number"
                step="any"
                required
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px] tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                School Longitude
              </span>
              <input
                type="number"
                step="any"
                required
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px] tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                School Alert Radius (m)
              </span>
              <input
                type="number"
                min={100}
                max={5000}
                required
                value={alertRadiusMeters}
                onChange={(e) => setAlertRadiusMeters(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px] tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                Stop Geofence Radius (m)
              </span>
              <input
                type="number"
                min={20}
                max={1000}
                required
                value={stopGeofenceRadiusMeters}
                onChange={(e) => setStopGeofenceRadiusMeters(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px] tabular-nums"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-title text-[14px] font-semibold text-light-on-surface flex items-center gap-1.5">
                <PhoneCall className="w-4 h-4 text-light-secondary" />
                <span>Automated Arrival Voice Calls (Twilio)</span>
              </span>
              {callConfigured ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container text-[11px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Twilio Configured</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container text-[11px] font-semibold">
                  <AlertTriangle className="w-3 h-3" />
                  <span>Phone call service not configured</span>
                </span>
              )}
            </div>

            <label className="inline-flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={callsEnabled}
                onChange={(e) => setCallsEnabled(e.target.checked)}
                className="rounded border-light-outline-variant text-light-secondary"
              />
              <span className="text-[13px] text-light-on-surface">
                Trigger automated phone calls when a bus first enters the school alert radius
              </span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                Authorized Admin Alert Phone Numbers (comma-separated, E.164 format)
              </span>
              <input
                type="text"
                value={authorizedCallNumbers}
                onChange={(e) => setAuthorizedCallNumbers(e.target.value)}
                placeholder="e.g. +919800000000"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-light-outline-variant flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save School Settings'}</span>
            </button>
          </div>
        </form>

        {/* Interactive Click-to-Set School Location Map */}
        <section className="xl:col-span-6 bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden flex flex-col">
          <header className="px-5 py-3.5 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-[16px] font-semibold text-light-on-surface flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-light-secondary" />
                <span>School Location &amp; Arrival Geofence Zone</span>
              </h2>
              <p className="text-[12px] text-light-outline">
                Click anywhere on the map to update your fixed school destination coordinates
              </p>
            </div>
            <div className="inline-flex rounded border border-light-outline-variant bg-light-surface p-0.5">
              <button
                type="button"
                onClick={() => setLayerMode('street')}
                className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold ${
                  layerMode === 'street' ? 'bg-light-primary text-white' : 'text-light-outline'
                }`}
              >
                Street
              </button>
              <button
                type="button"
                onClick={() => setLayerMode('satellite')}
                className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold ${
                  layerMode === 'satellite' ? 'bg-light-primary text-white' : 'text-light-outline'
                }`}
              >
                Satellite
              </button>
            </div>
          </header>

          <SatelliteMapCanvas
            mode={layerMode}
            school={previewSchool}
            buses={[]}
            onPickLocation={(newLat, newLng) => {
              setLat(String(newLat));
              setLng(String(newLng));
            }}
            minHeightClass="min-h-[430px]"
          />

          <div className="px-4 py-2.5 bg-light-surface-container-low border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="font-mono text-light-on-surface tabular-nums">
              Selected Pin: {previewSchool.lat.toFixed(6)}, {previewSchool.lng.toFixed(6)}
            </span>
            <span className="font-mono text-light-secondary tabular-nums">
              Geofence Radius: {previewSchool.alertRadiusMeters}m
            </span>
          </div>
        </section>
      </div>
    </>
  );
};

export const BusManagementPage: React.FC = () => {
  const { state, addBus, updateBus, deleteBus } = useFleet();
  if (!state) return null;

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBus, setEditingBus] = useState<Bus | null>(null);
  const [savingBus, setSavingBus] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Bus | null>(null);
  const [alsoDeleteGps, setAlsoDeleteGps] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [reg, setReg] = useState('');
  const [busName, setBusName] = useState('');
  const [capacity, setCapacity] = useState('40');
  const [driverId, setDriverId] = useState<string>('');
  const [routeId, setRouteId] = useState<string>('');
  const [gpsDeviceId, setGpsDeviceId] = useState<string>('');

  const buses = state.buses.filter((b) => {
    if (search.trim()) {
      const q = search.toLowerCase();
      return b.reg.toLowerCase().includes(q) || b.name.toLowerCase().includes(q);
    }
    return true;
  });

  const openCreateModal = () => {
    setEditingBus(null);
    setReg('');
    setBusName('');
    setCapacity('40');
    setDriverId('');
    setRouteId('');
    setGpsDeviceId('');
    setModalOpen(true);
  };

  const openEditModal = (bus: Bus) => {
    setEditingBus(bus);
    setReg(bus.reg);
    setBusName(bus.name);
    setCapacity(String(bus.capacity || 40));
    setDriverId(bus.driverId ? String(bus.driverId) : '');
    setRouteId(bus.routeId ? String(bus.routeId) : '');
    setGpsDeviceId(bus.gpsDeviceId ? String(bus.gpsDeviceId) : '');
    setModalOpen(true);
  };

  const handleSaveBus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reg.trim() || !busName.trim()) return;
    setSavingBus(true);
    const payload = {
      reg: reg.trim().toUpperCase(),
      name: busName.trim(),
      capacity: Math.max(10, Number(capacity) || 40),
      driverId: driverId ? Number(driverId) : null,
      routeId: routeId ? Number(routeId) : null,
      gpsDeviceId: gpsDeviceId ? Number(gpsDeviceId) : null,
    };
    const ok = editingBus
      ? await updateBus(editingBus.id, payload)
      : await addBus(payload);
    setSavingBus(false);
    if (ok) {
      setModalOpen(false);
      setEditingBus(null);
      setReg('');
      setBusName('');
      setCapacity('40');
      setDriverId('');
      setRouteId('');
      setGpsDeviceId('');
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Bus Management
          </h1>
          <p className="text-[14px] text-light-outline">
            All fleet buses operate for {state.school.name} with live arrival proximity monitoring
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Register Bus</span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-4">
        <label className="relative flex items-center w-full sm:w-80">
          <Search className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bus reg or name..."
            className="w-full pl-9 pr-3 py-2 rounded border border-light-outline-variant bg-light-surface text-[14px]"
          />
        </label>
        <span className="text-[12px] font-semibold text-light-outline tabular-nums">
          {buses.length} Fleet Buses · Destination: {state.school.name}
        </span>
      </div>

      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Bus Reg</th>
                <th className="px-4 py-2.5">Bus Name</th>
                <th className="px-4 py-2.5">Occupancy / Cap</th>
                <th className="px-4 py-2.5">Driver</th>
                <th className="px-4 py-2.5">Route</th>
                <th className="px-4 py-2.5">Distance to School</th>
                <th className="px-4 py-2.5">GPS Status</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {buses.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    {state.buses.length === 0 ? 'No buses registered yet' : 'No buses match your search.'}
                  </td>
                </tr>
              ) : (
                buses.map((bus) => {
                  const driver = state.drivers.find(
                    (d) => d.id === bus.driverId || d.assignedBusId === bus.id
                  );
                  const route = state.routes.find(
                    (r) => r.id === bus.routeId || r.busId === bus.id
                  );
                  const gps = state.gpsDevices.find(
                    (g) => g.id === bus.gpsDeviceId || g.busId === bus.id
                  );
                  const enrolled = state.students.filter((st) => st.busId === bus.id).length;
                  return (
                    <tr key={bus.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-2.5 font-mono text-[13px] font-semibold tabular-nums">
                        {bus.reg}
                      </td>
                      <td className="px-4 py-2.5 font-medium">{bus.name}</td>
                      <td className="px-4 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                        {enrolled} / {bus.capacity}
                      </td>
                      <td className="px-4 py-2.5">{driver?.name || 'Unassigned'}</td>
                      <td className="px-4 py-2.5 text-light-outline">
                        {route?.shortName || 'Direct to School'}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[12px] tabular-nums">
                            {bus.distanceMeters !== null && bus.distanceMeters !== undefined
                              ? `${bus.distanceMeters} m`
                              : '—'}
                          </span>
                          {bus.proximityStatus && <ProximityBadge status={bus.proximityStatus} />}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        {gps ? <GpsStatusBadge status={gps.status} /> : <span className="text-light-outline text-[12px]">Unpaired</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(bus)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container text-[12px] font-semibold"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAlsoDeleteGps(false);
                              setDeleteTarget(bus);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-error/40 text-light-error hover:bg-light-error-container/50 text-[12px] font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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

      <Modal
        open={modalOpen}
        title={editingBus ? `Edit Bus — ${editingBus.reg}` : 'Register School Bus'}
        onClose={() => {
          if (!savingBus) {
            setModalOpen(false);
            setEditingBus(null);
          }
        }}
      >
        <form onSubmit={handleSaveBus} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Registration Plate</span>
              <input
                type="text"
                required
                value={reg}
                onChange={(e) => setReg(e.target.value)}
                placeholder="e.g. KA-01-XX-0001"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Seat Capacity</span>
              <input
                type="number"
                required
                min={10}
                max={80}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px] tabular-nums"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Bus Fleet Name</span>
            <input
              type="text"
              required
              value={busName}
              onChange={(e) => setBusName(e.target.value)}
              placeholder="e.g. School Bus 01"
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>
          <div className="rounded bg-light-surface-container-low border border-light-outline-variant px-3 py-2 text-[12px] text-light-outline">
            Common Destination: <strong className="text-light-on-surface">{state.school.name}</strong>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Driver</span>
              <select
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
                className="rounded border border-light-outline-variant px-2 py-2 text-[13px]"
              >
                <option value="">Unassigned</option>
                {state.drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Route</span>
              <select
                value={routeId}
                onChange={(e) => setRouteId(e.target.value)}
                className="rounded border border-light-outline-variant px-2 py-2 text-[13px]"
              >
                <option value="">Direct</option>
                {state.routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.shortName}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">GPS Device</span>
              <select
                value={gpsDeviceId}
                onChange={(e) => setGpsDeviceId(e.target.value)}
                className="rounded border border-light-outline-variant px-2 py-2 text-[13px]"
              >
                <option value="">Unpaired</option>
                {state.gpsDevices.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
            <button
              type="button"
              disabled={savingBus}
              onClick={() => {
                setModalOpen(false);
                setEditingBus(null);
              }}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingBus}
              className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold disabled:opacity-60"
            >
              {savingBus ? 'Saving...' : editingBus ? 'Update Bus' : 'Register Bus'}
            </button>
          </footer>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete Bus ${deleteTarget.reg}` : 'Delete Bus'}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      >
        {deleteTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] text-light-on-surface">
              Delete bus <strong className="font-mono">{deleteTarget.reg}</strong> ({deleteTarget.name}) from {state.school.name}?
            </p>
            <p className="text-[12px] text-light-outline">
              Assigned driver, route, and students will be unassigned cleanly. Any trips and arrival alerts for this bus will be removed.
            </p>
            <label className="inline-flex items-center gap-2 cursor-pointer text-[13px] text-light-on-surface">
              <input
                type="checkbox"
                checked={alsoDeleteGps}
                onChange={(e) => setAlsoDeleteGps(e.target.checked)}
              />
              <span>Also delete paired GPS tracker record (otherwise keep it unlinked)</span>
            </label>
            <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  await deleteBus(deleteTarget.id, alsoDeleteGps);
                  setDeleting(false);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 rounded bg-light-error text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Bus'}
              </button>
            </footer>
          </div>
        )}
      </Modal>
    </>
  );
};
