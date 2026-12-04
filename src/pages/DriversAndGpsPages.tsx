import React, { useEffect, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { Modal } from '../components/Modal';
import { GpsStatusBadge } from '../components/StatusBadge';
import { Driver, GpsConnectionStatus, GpsDevice, ResolvedTrackerLocation } from '../types/fleet';
import {
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Wifi,
  PowerOff,
  WifiOff,
  Eye,
  EyeOff,
  RefreshCw,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Link2,
  Pencil,
  Trash2,
} from 'lucide-react';

export const DriverManagementPage: React.FC = () => {
  const { state, addDriver, updateDriver, deleteDriver, reassignDriverBus } = useFleet();
  if (!state) return null;

  const [addOpen, setAddOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Driver | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savingDriver, setSavingDriver] = useState(false);
  const [historyDriver, setHistoryDriver] = useState<Driver | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [licenceNo, setLicenceNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('2028-06-30');
  const [assignedBusId, setAssignedBusId] = useState<string>(String(state.buses[0]?.id || ''));

  const [newBusId, setNewBusId] = useState<string>('');
  const [reassignNote, setReassignNote] = useState('');

  const openAddModal = () => {
    setEditingDriver(null);
    setName('');
    setPhone('');
    setLicenceNo('');
    setExpiryDate('2028-06-30');
    setAssignedBusId(String(state.buses[0]?.id || ''));
    setAddOpen(true);
  };

  const openEditModal = (drv: Driver, linkedBusId?: number | null) => {
    setEditingDriver(drv);
    setName(drv.name);
    setPhone(drv.phone || '');
    setLicenceNo(drv.licenceNo || '');
    setExpiryDate(drv.expiryDate || '2028-06-30');
    setAssignedBusId(linkedBusId ? String(linkedBusId) : drv.assignedBusId ? String(drv.assignedBusId) : '');
    setAddOpen(true);
  };

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !licenceNo.trim()) return;
    setSavingDriver(true);
    const payload = {
      name: name.trim(),
      phone: phone.trim(),
      licenceNo: licenceNo.trim().toUpperCase(),
      expiryDate,
      assignedBusId: assignedBusId ? Number(assignedBusId) : null,
    };
    const ok = editingDriver
      ? await updateDriver(editingDriver.id, payload)
      : await addDriver(payload);
    setSavingDriver(false);
    if (ok) {
      setAddOpen(false);
      setEditingDriver(null);
      setName('');
      setPhone('');
      setLicenceNo('');
    }
  };

  const handleReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!historyDriver) return;
    const ok = await reassignDriverBus(
      historyDriver.id,
      newBusId ? Number(newBusId) : null,
      reassignNote
    );
    if (ok) {
      setHistoryDriver(null);
      setReassignNote('');
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Driver Management — {state.school.name}
          </h1>
          <p className="text-[14px] text-light-outline">
            Admin-managed driver licence details, expiry alerts, bus assignments, and history (No Driver Login)
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Add Driver</span>
        </button>
      </div>

      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Driver Name</th>
                <th className="px-4 py-2.5">Phone</th>
                <th className="px-4 py-2.5">Licence No</th>
                <th className="px-4 py-2.5">Expiry Date</th>
                <th className="px-4 py-2.5">Assigned Bus</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {state.drivers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No drivers registered yet
                  </td>
                </tr>
              ) : (
                state.drivers.map((drv) => {
                const bus = state.buses.find((b) => b.id === drv.assignedBusId || b.driverId === drv.id);
                const expiringSoon = Boolean(drv.expiryDate && drv.expiryDate <= '2026-12-31');
                return (
                  <tr key={drv.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-2.5 font-semibold text-light-on-surface">{drv.name}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                      {drv.phone}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[12px]">{drv.licenceNo}</td>
                    <td className="px-4 py-2.5">
                      {expiringSoon ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-mono text-[12px] font-semibold tabular-nums">
                          {drv.expiryDate} (Expiring)
                        </span>
                      ) : (
                        <span className="font-mono text-[12px] text-success tabular-nums">
                          {drv.expiryDate}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[13px]">
                      {bus ? (
                        <span>
                          <span className="font-mono text-[12px] font-semibold">{bus.reg}</span>
                          <span className="text-light-outline"> — {bus.name}</span>
                        </span>
                      ) : (
                        <span className="font-mono text-[12px] text-light-outline">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(drv, bus?.id ?? null)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant text-[12px] font-semibold text-light-on-surface hover:bg-light-surface-container"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(drv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-error/40 text-[12px] font-semibold text-light-error hover:bg-light-error-container/50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setHistoryDriver(drv);
                            setNewBusId(String(bus?.id || state.buses[0]?.id || ''));
                          }}
                          className="text-[12px] font-semibold text-light-secondary hover:underline ml-1"
                        >
                          Reassign / History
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
        open={addOpen}
        title={editingDriver ? `Edit Driver — ${editingDriver.name}` : 'Add School Bus Driver'}
        onClose={() => {
          if (!savingDriver) {
            setAddOpen(false);
            setEditingDriver(null);
          }
        }}
      >
        <form onSubmit={handleSaveDriver} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Full Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Driver full name"
                className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Phone Number</span>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91..."
                className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Licence No</span>
              <input
                type="text"
                required
                value={licenceNo}
                onChange={(e) => setLicenceNo(e.target.value)}
                placeholder="Enter licence number"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Licence Expiry Date</span>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Assigned Bus</span>
            <select
              value={assignedBusId}
              onChange={(e) => setAssignedBusId(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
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
              disabled={savingDriver}
              onClick={() => {
                setAddOpen(false);
                setEditingDriver(null);
              }}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingDriver}
              className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold disabled:opacity-60"
            >
              {savingDriver ? 'Saving...' : editingDriver ? 'Update Driver' : 'Save Driver'}
            </button>
          </footer>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete Driver — ${deleteTarget.name}` : 'Delete Driver'}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      >
        {deleteTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] text-light-on-surface">
              Delete driver <strong>{deleteTarget.name}</strong> (Licence{' '}
              <span className="font-mono">{deleteTarget.licenceNo}</span>) from {state.school.name}?
            </p>
            <p className="text-[12px] text-light-outline">
              Any assigned bus, GPS tracker, or trip reference will be safely unassigned without deleting the bus itself.
            </p>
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
                  await deleteDriver(deleteTarget.id);
                  setDeleting(false);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 rounded bg-light-error text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Driver'}
              </button>
            </footer>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(historyDriver)}
        title={historyDriver ? `${historyDriver.name} — Reassign & History` : 'Driver History'}
        onClose={() => setHistoryDriver(null)}
      >
        {historyDriver && (
          <div className="flex flex-col gap-4">
            <form
              onSubmit={handleReassign}
              className="flex flex-col gap-3 p-3 rounded bg-light-surface-container-low border border-light-outline-variant"
            >
              <h3 className="text-[13px] font-semibold text-light-on-surface">Reassign Bus</h3>
              <select
                value={newBusId}
                onChange={(e) => setNewBusId(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[13px]"
              >
                <option value="">Unassigned</option>
                {state.buses.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.reg} — {b.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={reassignNote}
                onChange={(e) => setReassignNote(e.target.value)}
                placeholder="Reason / shift note..."
                className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[13px]"
              />
              <button
                type="submit"
                className="self-end px-3 py-1.5 rounded bg-light-primary text-white text-[12px] font-semibold"
              >
                Update Assignment
              </button>
            </form>

            <div>
              <h3 className="text-[13px] font-semibold text-light-on-surface mb-2">
                Assignment History
              </h3>
              <ul className="divide-y divide-light-outline-variant border border-light-outline-variant rounded">
                {(historyDriver.history || []).map((h, i) => (
                  <li key={i} className="p-2.5 flex items-center justify-between gap-2 text-[12px]">
                    <div>
                      <span className="font-mono font-semibold text-light-on-surface">
                        {h.busReg}
                      </span>
                      <span className="text-light-outline"> · {h.note}</span>
                    </div>
                    <span className="font-mono text-light-outline tabular-nums">{h.date}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};

export const GpsDeviceManagementPage: React.FC = () => {
  const {
    state,
    updateGpsStatus,
    updateGpsDevice,
    deleteGpsDevice,
    assignGpsDevice,
    resolveTrackerLink,
    trackPhoneLive,
    refreshGpsDevice,
    triggerFocusBus,
    setCurrentPage,
  } = useFleet();
  if (!state) return null;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);

  const [trackerLink, setTrackerLink] = useState('');
  const [pin, setPin] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [busId, setBusId] = useState<string>(String(state.buses[0]?.id || ''));
  const [driverId, setDriverId] = useState<string>(String(state.drivers[0]?.id || ''));
  const [checkingLocation, setCheckingLocation] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [verifiedLoc, setVerifiedLoc] = useState<ResolvedTrackerLocation | null>(null);
  const [syncingId, setSyncingId] = useState<number | null>(null);

  const [assignTarget, setAssignTarget] = useState<GpsDevice | null>(null);
  const [assignBusId, setAssignBusId] = useState<string>('');
  const [assignDriverId, setAssignDriverId] = useState<string>('');
  const [savingAssign, setSavingAssign] = useState(false);

  const [editTarget, setEditTarget] = useState<GpsDevice | null>(null);
  const [editName, setEditName] = useState('');
  const [editAndroidId, setEditAndroidId] = useState('');
  const [editTrackerLink, setEditTrackerLink] = useState('');
  const [editPin, setEditPin] = useState('');
  const [editStatus, setEditStatus] = useState<GpsConnectionStatus>('ONLINE');
  const [editBusId, setEditBusId] = useState('');
  const [editDriverId, setEditDriverId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<GpsDevice | null>(null);
  const [deletingDevice, setDeletingDevice] = useState(false);

  useEffect(() => {
    if (modalOpen) {
      if (!busId && state.buses[0]?.id) setBusId(String(state.buses[0].id));
      if (!driverId && state.drivers[0]?.id) setDriverId(String(state.drivers[0].id));
    }
  }, [modalOpen, state.buses, state.drivers]);

  const devices = state.gpsDevices.filter((d) => {
    if (statusFilter !== 'all' && d.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const bus = state.buses.find((b) => b.id === d.busId);
      const drv = state.drivers.find((dr) => dr.id === d.driverId);
      return (
        d.name.toLowerCase().includes(q) ||
        (bus?.reg.toLowerCase().includes(q) ?? false) ||
        (drv?.name.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const onlineCount = state.gpsDevices.filter((d) => d.status === 'ONLINE').length;
  const offlineCount = state.gpsDevices.filter((d) => d.status === 'OFFLINE').length;
  const unavailCount = state.gpsDevices.filter((d) => d.status === 'GPS UNAVAILABLE').length;

  const toggleReveal = (id: number) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCheckLocation = async (): Promise<ResolvedTrackerLocation | null> => {
    setCheckError(null);
    if (!trackerLink.trim()) {
      setCheckError('Step 1: Enter the REAL TRACKER application link first.');
      return null;
    }
    if (!pin.trim()) {
      setCheckError('Step 2: Enter the Tracking PIN before checking location.');
      return null;
    }
    setCheckingLocation(true);
    const res = await resolveTrackerLink(trackerLink.trim(), pin.trim());
    setCheckingLocation(false);
    if (!res.ok || res.lat === undefined || res.lng === undefined) {
      setVerifiedLoc(null);
      setCheckError(res.error || 'Could not verify link and PIN.');
      return null;
    }
    setVerifiedLoc(res);
    if (res.deviceLabel && !deviceName.trim()) {
      setDeviceName(res.deviceLabel.trim());
    }
    return res;
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckError(null);
    if (!trackerLink.trim() || !pin.trim()) {
      setCheckError('Enter REAL TRACKER link and PIN.');
      return;
    }
    setCheckingLocation(true);
    const res = await trackPhoneLive({
      trackerLink: trackerLink.trim(),
      pin: pin.trim(),
      busId: busId ? Number(busId) : null,
      driverId: driverId ? Number(driverId) : null,
      name: deviceName.trim() || undefined,
    });
    setCheckingLocation(false);
    if (!res.ok) {
      setCheckError(res.error || 'Verification failed.');
      return;
    }
    setModalOpen(false);
    setDeviceName('');
    setTrackerLink('');
    setPin('');
    setVerifiedLoc(null);
    setCheckError(null);
    setCurrentPage('live-tracking');
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            GPS Device Management
          </h1>
          <p className="text-[14px] text-light-outline">
            Android REAL TRACKER (niksviks.in) devices paired with buses for {state.school.name}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Register &amp; Verify GPS Device</span>
        </button>
      </div>

      <div className="bg-light-secondary-container text-light-on-secondary-container border border-light-secondary rounded-md p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
        <div className="flex flex-col gap-0.5">
          <span className="font-title text-[13px] font-semibold">
            Verified REAL TRACKER Telemetry &amp; Admin-Only Credentials
          </span>
          <p className="text-[12px]">
            Tracking links and PINs are verified on the backend and persisted in PostgreSQL. Android IDs and Tracking PINs are masked by default and are never exposed to the Parent App.
          </p>
        </div>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-semibold text-light-outline">Total Registered</span>
            <div className="font-headline text-[24px] font-bold text-light-on-surface tabular-nums">
              {state.gpsDevices.length}
            </div>
          </div>
          <Smartphone className="w-5 h-5 text-light-primary" />
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-semibold text-light-outline">Online</span>
            <div className="font-headline text-[24px] font-bold text-success tabular-nums">
              {onlineCount}
            </div>
          </div>
          <Wifi className="w-5 h-5 text-success" />
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-semibold text-light-outline">Offline</span>
            <div className="font-headline text-[24px] font-bold text-offline tabular-nums">
              {offlineCount}
            </div>
          </div>
          <PowerOff className="w-5 h-5 text-offline" />
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-lg p-4 flex items-center justify-between">
          <div>
            <span className="text-[12px] font-semibold text-light-outline">GPS Unavailable</span>
            <div className="font-headline text-[24px] font-bold text-light-error tabular-nums">
              {unavailCount}
            </div>
          </div>
          <WifiOff className="w-5 h-5 text-light-error" />
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="relative flex items-center w-full sm:w-80">
          <Search className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search device name, bus, or driver..."
            className="w-full pl-9 pr-3 py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[14px]"
          />
        </label>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[14px] py-2 px-3"
        >
          <option value="all">All Connection States</option>
          <option value="ONLINE">ONLINE</option>
          <option value="OFFLINE">OFFLINE</option>
          <option value="GPS UNAVAILABLE">GPS UNAVAILABLE</option>
        </select>
      </div>

      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-3 py-2.5">Device</th>
                <th className="px-3 py-2.5">Android ID</th>
                <th className="px-3 py-2.5">REAL TRACKER Link</th>
                <th className="px-3 py-2.5">PIN</th>
                <th className="px-3 py-2.5">Bus</th>
                <th className="px-3 py-2.5">Driver</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Last Update</th>
                <th className="px-3 py-2.5">Lat / Lng</th>
                <th className="px-3 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[13px]">
              {devices.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    {state.gpsDevices.length === 0
                      ? 'No GPS devices connected'
                      : 'No GPS devices match the active filter.'}
                  </td>
                </tr>
              ) : (
                devices.map((dev) => {
                const bus = state.buses.find((b) => b.id === dev.busId);
                const driver = state.drivers.find((d) => d.id === dev.driverId);
                const revealed = Boolean(revealedIds[dev.id]);
                const maskedId = dev.androidId ? `AND-••••-${dev.androidId.slice(-4)}` : '—';
                return (
                  <tr key={dev.id} className="hover:bg-light-surface-container-low">
                    <td className="px-3 py-2.5 font-semibold text-light-on-surface">{dev.name}</td>
                    <td className="px-3 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                      {revealed ? dev.androidId || '—' : maskedId}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px] text-light-secondary">
                      <span title={dev.trackerLink || ''} className="block max-w-[200px] truncate">
                        {dev.trackerLink || '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                      {revealed ? dev.pin || '—' : '••••'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px] tabular-nums">
                      {bus?.reg || 'Unpaired'}
                    </td>
                    <td className="px-3 py-2.5">{driver?.name || 'Unassigned'}</td>
                    <td className="px-3 py-2.5">
                      <select
                        aria-label={`Change status for ${dev.name}`}
                        value={dev.status}
                        onChange={(e) =>
                          updateGpsStatus(dev.id, e.target.value as GpsConnectionStatus)
                        }
                        className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[11px] font-semibold px-2 py-1"
                      >
                        <option value="ONLINE">ONLINE</option>
                        <option value="OFFLINE">OFFLINE</option>
                        <option value="GPS UNAVAILABLE">GPS UNAVAILABLE</option>
                      </select>
                      <div className="mt-1">
                        <GpsStatusBadge status={dev.status} />
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px] tabular-nums">
                      <div>{dev.lastUpdate}</div>
                      {dev.battery && (
                        <div className="text-[11px] text-light-outline">
                          Battery {dev.battery} {dev.isCharging ? '(Charging)' : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                      {dev.lat !== null && dev.lng !== null
                        ? `${dev.lat.toFixed(5)}, ${dev.lng.toFixed(5)}`
                        : 'Unavailable'}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col gap-1.5 items-start">
                        <button
                          type="button"
                          onClick={() => toggleReveal(dev.id)}
                          className="inline-flex items-center gap-1 text-[12px] font-semibold text-light-secondary hover:underline"
                        >
                          {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{revealed ? 'Mask' : 'Reveal'}</span>
                        </button>
                        {dev.trackerLink?.includes('niksviks.in') && (
                          <button
                            type="button"
                            disabled={syncingId === dev.id}
                            onClick={async () => {
                              setSyncingId(dev.id);
                              await refreshGpsDevice(dev.id);
                              setSyncingId(null);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-success hover:underline disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${syncingId === dev.id ? 'animate-spin' : ''}`} />
                            <span>{syncingId === dev.id ? 'Syncing...' : 'Sync Live'}</span>
                          </button>
                        )}
                        {dev.busId && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerFocusBus(dev.busId);
                              setCurrentPage('live-tracking');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-light-primary hover:underline"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Locate on Map</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setAssignTarget(dev);
                            setAssignBusId(String(dev.busId || ''));
                            setAssignDriverId(String(dev.driverId || ''));
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-light-secondary hover:underline"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Assign Bus / Driver</span>
                        </button>
                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditTarget(dev);
                              setEditName(dev.name);
                              setEditAndroidId(dev.androidId || '');
                              setEditTrackerLink(dev.trackerLink || '');
                              setEditPin(dev.pin || '');
                              setEditStatus(dev.status);
                              setEditBusId(String(dev.busId || ''));
                              setEditDriverId(String(dev.driverId || ''));
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-outline-variant text-[11px] font-semibold text-light-on-surface hover:bg-light-surface-container"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(dev)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-error/40 text-[11px] font-semibold text-light-error hover:bg-light-error-container/50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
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
        title="Register & Verify REAL TRACKER GPS Device"
        onClose={() => {
          setModalOpen(false);
          setCheckError(null);
        }}
      >
        <form onSubmit={handleRegister} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">
              Step 1 — REAL TRACKER Application Link
            </span>
            <input
              type="url"
              required
              value={trackerLink}
              onChange={(e) => {
                setTrackerLink(e.target.value);
                setVerifiedLoc(null);
                setCheckError(null);
              }}
              placeholder="https://niksviks.in/trackyourphone/index.html?data=..."
              className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[12px]"
            />
          </label>

          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
            <label className="flex flex-col gap-1 flex-1">
              <span className="text-[12px] font-semibold">Step 2 — Tracking PIN</span>
              <input
                type="password"
                required
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  setVerifiedLoc(null);
                  setCheckError(null);
                }}
                placeholder="Enter 6-digit PIN"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
            <button
              type="button"
              disabled={checkingLocation}
              onClick={handleCheckLocation}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-light-secondary text-white hover:bg-light-primary text-[13px] font-semibold disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingLocation ? 'animate-spin' : ''}`} />
              <span>{checkingLocation ? 'Checking...' : 'Check Location'}</span>
            </button>
          </div>

          {checkError && (
            <div className="rounded border border-light-error bg-light-error-container text-light-on-error-container p-3 flex items-start gap-2 text-[12px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{checkError}</span>
            </div>
          )}

          {verifiedLoc?.ok && verifiedLoc.lat !== undefined && verifiedLoc.lng !== undefined && (
            <div className="rounded border border-success bg-success-container text-on-success-container p-3 flex flex-col gap-1 text-[12px]">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Verified Live Location ({verifiedLoc.deviceLabel})</span>
              </div>
              <div className="font-mono tabular-nums">
                Coordinates: {verifiedLoc.lat.toFixed(6)}, {verifiedLoc.lng.toFixed(6)}
              </div>
              <div className="font-mono text-[11px] tabular-nums">
                Updated: {verifiedLoc.datetime} · Battery: {verifiedLoc.battery || 'N/A'} ·{' '}
                {verifiedLoc.accuracy || ''}
              </div>
            </div>
          )}

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">GPS Device Name (Optional)</span>
            <input
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="Auto-filled from tracker label"
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Assigned Bus</span>
              <select
                value={busId}
                onChange={(e) => setBusId(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
              >
                <option value="">Create new live bus marker</option>
                {state.buses.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.reg} — {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Assigned Driver</span>
              <select
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
              >
                <option value="">Unassigned</option>
                {state.drivers.map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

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
              disabled={checkingLocation}
              className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold disabled:opacity-60"
            >
              {checkingLocation ? 'Verifying...' : 'Save & View on Live Map'}
            </button>
          </footer>
        </form>
      </Modal>

      <Modal
        open={Boolean(assignTarget)}
        title={assignTarget ? `Pair GPS Device — ${assignTarget.name}` : 'Assign GPS Device'}
        onClose={() => {
          if (!savingAssign) setAssignTarget(null);
        }}
      >
        {assignTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingAssign(true);
              const ok = await assignGpsDevice(
                assignTarget.id,
                assignBusId ? Number(assignBusId) : null,
                assignDriverId ? Number(assignDriverId) : null
              );
              setSavingAssign(false);
              if (ok) setAssignTarget(null);
            }}
            className="flex flex-col gap-4"
          >
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Assigned Bus</span>
              <select
                value={assignBusId}
                onChange={(e) => {
                  const val = e.target.value;
                  setAssignBusId(val);
                  const matchedBus = state.buses.find((b) => String(b.id) === val);
                  if (matchedBus?.driverId) {
                    setAssignDriverId(String(matchedBus.driverId));
                  }
                }}
                className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[14px]"
              >
                <option value="">Unpaired</option>
                {state.buses.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.reg} — {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Assigned Driver</span>
              <select
                value={assignDriverId}
                onChange={(e) => setAssignDriverId(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[14px]"
              >
                <option value="">Unassigned</option>
                {state.drivers.map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
              <button
                type="button"
                disabled={savingAssign}
                onClick={() => setAssignTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAssign}
                className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {savingAssign ? 'Saving...' : 'Save Pairing'}
              </button>
            </footer>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        title={editTarget ? `Edit GPS Device — ${editTarget.name}` : 'Edit GPS Device'}
        onClose={() => {
          if (!savingEdit) setEditTarget(null);
        }}
      >
        {editTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editName.trim()) return;
              setSavingEdit(true);
              const ok = await updateGpsDevice(editTarget.id, {
                name: editName.trim(),
                androidId: editAndroidId.trim(),
                trackerLink: editTrackerLink.trim() || undefined,
                pin: editPin.trim() || undefined,
                busId: editBusId ? Number(editBusId) : null,
                driverId: editDriverId ? Number(editDriverId) : null,
              });
              if (ok && editStatus !== editTarget.status) {
                await updateGpsStatus(editTarget.id, editStatus);
              }
              setSavingEdit(false);
              if (ok) setEditTarget(null);
            }}
            className="flex flex-col gap-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Device Name</span>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Android Device ID</span>
                <input
                  type="text"
                  value={editAndroidId}
                  onChange={(e) => setEditAndroidId(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
                />
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">REAL TRACKER Link</span>
              <input
                type="url"
                value={editTrackerLink}
                onChange={(e) => setEditTrackerLink(e.target.value)}
                placeholder="https://niksviks.in/trackyourphone/index.html?data=..."
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[12px]"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Tracking PIN</span>
                <input
                  type="text"
                  value={editPin}
                  onChange={(e) => setEditPin(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Connection Status</span>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as GpsConnectionStatus)}
                  className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[13px]"
                >
                  <option value="ONLINE">ONLINE</option>
                  <option value="OFFLINE">OFFLINE</option>
                  <option value="GPS UNAVAILABLE">GPS UNAVAILABLE</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Assigned Bus</span>
                <select
                  value={editBusId}
                  onChange={(e) => setEditBusId(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[14px]"
                >
                  <option value="">Unpaired</option>
                  {state.buses.map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      {b.reg} — {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-semibold">Assigned Driver</span>
                <select
                  value={editDriverId}
                  onChange={(e) => setEditDriverId(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[14px]"
                >
                  <option value="">Unassigned</option>
                  {state.drivers.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {savingEdit ? 'Saving...' : 'Update GPS Device'}
              </button>
            </footer>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete GPS Device — ${deleteTarget.name}` : 'Delete GPS Device'}
        onClose={() => {
          if (!deletingDevice) setDeleteTarget(null);
        }}
      >
        {deleteTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] text-light-on-surface">
              Delete GPS tracker <strong>{deleteTarget.name}</strong>?
            </p>
            <p className="text-[12px] text-light-outline">
              Any paired bus and driver will be cleanly unlinked, and telemetry history for this tracker will be removed.
            </p>
            <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
              <button
                type="button"
                disabled={deletingDevice}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingDevice}
                onClick={async () => {
                  setDeletingDevice(true);
                  await deleteGpsDevice(deleteTarget.id);
                  setDeletingDevice(false);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 rounded bg-light-error text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {deletingDevice ? 'Deleting...' : 'Delete GPS Device'}
              </button>
            </footer>
          </div>
        )}
      </Modal>
    </>
  );
};
