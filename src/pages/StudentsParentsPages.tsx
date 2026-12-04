import React, { useEffect, useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { Modal } from '../components/Modal';
import { Plus, Search, AlertCircle, Pencil, Trash2 } from 'lucide-react';
import type { Parent, Student } from '../types/fleet';

export const StudentManagementPage: React.FC = () => {
  const { state, addStudent, updateStudent, deleteStudent } = useFleet();
  if (!state) return null;

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deletingStudent, setDeletingStudent] = useState(false);

  const [admissionNo, setAdmissionNo] = useState('');
  const [name, setName] = useState('');
  const [className, setClassName] = useState('Grade 1');
  const [homeAddress, setHomeAddress] = useState('');
  const [homeLat, setHomeLat] = useState('');
  const [homeLng, setHomeLng] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupLat, setPickupLat] = useState('');
  const [pickupLng, setPickupLng] = useState('');
  const [parentId, setParentId] = useState<string>(String(state.parents[0]?.id || ''));
  const [busId, setBusId] = useState<string>(String(state.buses[0]?.id || ''));
  const [stopId, setStopId] = useState<string>(String(state.busStops[0]?.id || ''));
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (modalOpen && !editingStudent) {
      setFormError(null);
      if (!parentId && state.parents[0]?.id) setParentId(String(state.parents[0].id));
      if (!busId && state.buses[0]?.id) setBusId(String(state.buses[0].id));
      if (!stopId && state.busStops[0]?.id) {
        const firstStop = state.busStops[0];
        setStopId(String(firstStop.id));
        if (!pickupLat && !pickupLng) {
          setPickupLat(String(firstStop.lat));
          setPickupLng(String(firstStop.lng));
          setPickupAddress(firstStop.name);
        }
        if (!homeLat && !homeLng) {
          setHomeLat(String(firstStop.lat));
          setHomeLng(String(firstStop.lng));
        }
      }
    }
  }, [modalOpen, editingStudent, state.parents, state.buses, state.busStops]);

  const students = state.students.filter((st) => {
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        st.name.toLowerCase().includes(q) ||
        st.admissionNo.toLowerCase().includes(q) ||
        st.className.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !admissionNo.trim()) {
      setFormError('Admission No and Student Name are required.');
      return;
    }
    if (!parentId) {
      setFormError('Please register a Parent in Parent Management first before enrolling a student.');
      return;
    }
    const selectedStop = state.busStops.find((s) => String(s.id) === stopId);
    const parsedLat = Number.parseFloat(homeLat);
    const parsedLng = Number.parseFloat(homeLng);
    const parsedPickupLat = Number.parseFloat(pickupLat);
    const parsedPickupLng = Number.parseFloat(pickupLng);

    const pLatNum = Number.isFinite(parsedPickupLat)
      ? parsedPickupLat
      : selectedStop?.lat ?? (Number.isFinite(parsedLat) ? parsedLat : undefined);
    const pLngNum = Number.isFinite(parsedPickupLng)
      ? parsedPickupLng
      : selectedStop?.lng ?? (Number.isFinite(parsedLng) ? parsedLng : undefined);

    const latNum = Number.isFinite(parsedLat) ? parsedLat : pLatNum;
    const lngNum = Number.isFinite(parsedLng) ? parsedLng : pLngNum;

    if (latNum === undefined || lngNum === undefined || pLatNum === undefined || pLngNum === undefined) {
      setFormError('Enter valid Pickup Latitude and Longitude (or select a Pickup Stop).');
      return;
    }

    const ok = editingStudent
      ? await updateStudent(editingStudent.id, {
          admissionNo: admissionNo.trim().toUpperCase(),
          name: name.trim(),
          className: className.trim(),
          homeAddress: homeAddress.trim() || selectedStop?.name || '',
          homeLat: latNum,
          homeLng: lngNum,
          pickupAddress: pickupAddress.trim() || selectedStop?.name || 'Assigned Stop',
          pickupLat: pLatNum,
          pickupLng: pLngNum,
          parentId: Number(parentId),
          busId: busId ? Number(busId) : null,
          stopId: stopId ? Number(stopId) : null,
        })
      : await addStudent({
          admissionNo: admissionNo.trim().toUpperCase(),
          name: name.trim(),
          className: className.trim(),
          homeAddress: homeAddress.trim() || selectedStop?.name || '',
          homeLat: latNum,
          homeLng: lngNum,
          pickupAddress: pickupAddress.trim() || selectedStop?.name || 'Assigned Stop',
          pickupLat: pLatNum,
          pickupLng: pLngNum,
          parentId: Number(parentId),
          busId: busId ? Number(busId) : null,
          stopId: stopId ? Number(stopId) : null,
        });

    if (ok) {
      setModalOpen(false);
      setEditingStudent(null);
      setAdmissionNo('');
      setName('');
      setHomeAddress('');
      setHomeLat('');
      setHomeLng('');
      setPickupAddress('');
      setPickupLat('');
      setPickupLng('');
    } else {
      setFormError('Could not save student. Verify Admission No is unique.');
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Student Management — {state.school.name}
          </h1>
          <p className="text-[14px] text-light-outline">
            All enrolled students belong to {state.school.name}; parents receive alerts strictly for their assigned bus
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingStudent(null);
            setAdmissionNo('');
            setName('');
            setClassName('Grade 1');
            setHomeAddress('');
            setHomeLat('');
            setHomeLng('');
            setPickupAddress('');
            setPickupLat('');
            setPickupLng('');
            setParentId(String(state.parents[0]?.id || ''));
            setBusId(String(state.buses[0]?.id || ''));
            setStopId(String(state.busStops[0]?.id || ''));
            setFormError(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Add Student</span>
        </button>
      </div>

      <div className="flex items-center justify-between gap-3">
        <label className="relative flex items-center w-full sm:w-80">
          <Search className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, admission no, class..."
            className="w-full pl-9 pr-3 py-2 rounded border border-light-outline-variant bg-light-surface text-light-on-surface text-[14px]"
          />
        </label>
        <span className="text-[12px] font-semibold text-light-on-surface bg-light-surface/90 border border-light-outline-variant px-3 py-1.5 rounded tabular-nums">
          {students.length} Enrolled Students
        </span>
      </div>

      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Admission</th>
                <th className="px-4 py-2.5">Student</th>
                <th className="px-4 py-2.5">Class</th>
                <th className="px-4 py-2.5">Pickup Location</th>
                <th className="px-4 py-2.5">Drop-Off (Home)</th>
                <th className="px-4 py-2.5">Trip Status</th>
                <th className="px-4 py-2.5">Parent</th>
                <th className="px-4 py-2.5">Bus &amp; Stop</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {students.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    {state.students.length === 0
                      ? 'No students registered yet'
                      : 'No students match your search.'}
                  </td>
                </tr>
              ) : (
                students.map((st) => {
                  const parent = state.parents.find((p) => p.id === st.parentId);
                  const bus = state.buses.find((b) => b.id === st.busId);
                  const stop = state.busStops.find((sp) => sp.id === st.stopId);
                  const busTrip =
                    state.trips.find((tr) => tr.busId === st.busId && tr.status === 'ACTIVE') ||
                    state.trips.find((tr) => tr.busId === st.busId);
                  const pickedUp = Boolean(busTrip?.pickedUpStudentIds?.includes(st.id));
                  const droppedOff = Boolean(busTrip?.droppedOffStudentIds?.includes(st.id));
                  return (
                    <tr key={st.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-2.5 font-mono text-[12px] text-light-outline tabular-nums">
                        {st.admissionNo}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-light-on-surface">{st.name}</td>
                      <td className="px-4 py-2.5">{st.className}</td>
                      <td className="px-4 py-2.5 text-[12px]">
                        <div className="font-medium text-light-on-surface truncate max-w-[170px]">
                          {st.pickupAddress || stop?.name || 'Stop'}
                        </div>
                        <div className="font-mono text-[11px] text-light-outline tabular-nums">
                          {st.pickupLat.toFixed(5)}, {st.pickupLng.toFixed(5)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[12px]">
                        <div className="font-medium text-light-on-surface truncate max-w-[170px]">
                          {st.homeAddress || st.pickupAddress || stop?.name || 'Home'}
                        </div>
                        <div className="font-mono text-[11px] text-light-outline tabular-nums">
                          {st.homeLat.toFixed(5)}, {st.homeLng.toFixed(5)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex flex-col gap-1 items-start text-[11px] font-semibold">
                          <span
                            className={`px-2 py-0.5 rounded-full ${
                              pickedUp
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-light-surface-container text-light-outline'
                            }`}
                          >
                            Pickup: {pickedUp ? 'Picked Up' : 'Pending'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full ${
                              droppedOff
                                ? 'bg-light-secondary-container text-light-on-secondary-container'
                                : 'bg-light-surface-container text-light-outline'
                            }`}
                          >
                            Drop-Off: {droppedOff ? 'Dropped Off' : 'Pending'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">{parent?.name || 'Unlinked'}</td>
                      <td className="px-4 py-2.5 font-mono text-[12px]">
                        {bus?.reg || 'Unassigned'} · {stop?.name || st.pickupAddress || 'Unassigned'}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingStudent(st);
                              setAdmissionNo(st.admissionNo);
                              setName(st.name);
                              setClassName(st.className);
                              setHomeAddress(st.homeAddress || '');
                              setHomeLat(String(st.homeLat));
                              setHomeLng(String(st.homeLng));
                              setPickupAddress(st.pickupAddress || '');
                              setPickupLat(String(st.pickupLat));
                              setPickupLng(String(st.pickupLng));
                              setParentId(String(st.parentId));
                              setBusId(String(st.busId || ''));
                              setStopId(String(st.stopId || ''));
                              setFormError(null);
                              setModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-light-outline-variant text-[12px] font-semibold text-light-on-surface hover:bg-light-surface-container"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(st)}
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

      <Modal
        open={modalOpen}
        title={editingStudent ? `Edit Student — ${editingStudent.name}` : 'Enroll New Student'}
        onClose={() => {
          setModalOpen(false);
          setEditingStudent(null);
        }}
      >
        <form onSubmit={handleSaveStudent} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Admission No</span>
              <input
                type="text"
                required
                value={admissionNo}
                onChange={(e) => setAdmissionNo(e.target.value)}
                placeholder="e.g. STU-2026-001"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Class / Grade</span>
              <input
                type="text"
                required
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Student Full Name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Student full name"
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Parent</span>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            >
              {state.parents.length === 0 ? (
                <option value="">No parents registered yet</option>
              ) : (
                state.parents.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.name} ({p.email})
                  </option>
                ))
              )}
            </select>
          </label>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-surface">
              Pickup &amp; Drop-Off (Home) Coordinates
            </span>
            <button
              type="button"
              onClick={() => {
                setHomeAddress(pickupAddress || homeAddress);
                setHomeLat(pickupLat || homeLat);
                setHomeLng(pickupLng || homeLng);
              }}
              className="text-[11px] font-semibold text-light-secondary hover:underline"
            >
              Copy Pickup to Drop-Off
            </button>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Drop-Off / Home Address</span>
            <input
              type="text"
              value={homeAddress}
              onChange={(e) => setHomeAddress(e.target.value)}
              placeholder="Enter home / drop-off address"
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Pickup Latitude</span>
              <input
                type="number"
                step="any"
                value={pickupLat}
                onChange={(e) => setPickupLat(e.target.value)}
                placeholder="e.g. 13.55285"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Pickup Longitude</span>
              <input
                type="number"
                step="any"
                value={pickupLng}
                onChange={(e) => setPickupLng(e.target.value)}
                placeholder="e.g. 76.01164"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Drop-Off (Home) Latitude</span>
              <input
                type="number"
                step="any"
                value={homeLat}
                onChange={(e) => setHomeLat(e.target.value)}
                placeholder="e.g. 13.55285"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Drop-Off (Home) Longitude</span>
              <input
                type="number"
                step="any"
                value={homeLng}
                onChange={(e) => setHomeLng(e.target.value)}
                placeholder="e.g. 76.01164"
                className="rounded border border-light-outline-variant px-3 py-2 font-mono text-[13px]"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Assigned Bus</span>
              <select
                value={busId}
                onChange={(e) => setBusId(e.target.value)}
                className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[14px]"
              >
                <option value="">Auto / Unassigned</option>
                {state.buses.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.reg} — {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Pickup Stop</span>
              <select
                value={stopId}
                onChange={(e) => {
                  const val = e.target.value;
                  setStopId(val);
                  const chosen = state.busStops.find((sp) => String(sp.id) === val);
                  if (chosen) {
                    setPickupAddress(chosen.name);
                    setPickupLat(String(chosen.lat));
                    setPickupLng(String(chosen.lng));
                    if (!homeLat) setHomeLat(String(chosen.lat));
                    if (!homeLng) setHomeLng(String(chosen.lng));
                    const linkedRoute = state.routes.find((r) => r.id === chosen.routeId);
                    if (linkedRoute?.busId && !busId) {
                      setBusId(String(linkedRoute.busId));
                    }
                  }
                }}
                className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[14px]"
              >
                <option value="">Unassigned</option>
                {state.busStops.map((sp) => (
                  <option key={sp.id} value={String(sp.id)}>
                    {sp.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {formError && (
            <div className="rounded border border-light-error bg-light-error-container text-light-on-error-container p-3 flex items-start gap-2 text-[12px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
          <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingStudent(null);
              }}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold"
            >
              {editingStudent ? 'Save Changes' : 'Save Student'}
            </button>
          </footer>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete Student ${deleteTarget.name}` : 'Delete Student'}
        onClose={() => {
          if (!deletingStudent) setDeleteTarget(null);
        }}
      >
        {deleteTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] text-light-on-surface">
              Remove student <strong>{deleteTarget.name}</strong> ({deleteTarget.admissionNo})?
            </p>
            <p className="text-[12px] text-light-outline">
              Any arrival alerts linked to this student will also be cleared.
            </p>
            <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
              <button
                type="button"
                disabled={deletingStudent}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingStudent}
                onClick={async () => {
                  setDeletingStudent(true);
                  await deleteStudent(deleteTarget.id);
                  setDeletingStudent(false);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 rounded bg-light-error text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {deletingStudent ? 'Deleting...' : 'Delete Student'}
              </button>
            </footer>
          </div>
        )}
      </Modal>
    </>
  );
};

export const ParentManagementPage: React.FC = () => {
  const { state, addParent, updateParentPreferences, deleteParent } = useFleet();
  if (!state) return null;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingParent, setEditingParent] = useState<Parent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Parent | null>(null);
  const [deletingParent, setDeletingParent] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [callConsent, setCallConsent] = useState(false);

  const handleSaveParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) return;
    const ok = editingParent
      ? await updateParentPreferences(editingParent.id, {
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          callConsent,
        })
      : await addParent({
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          inAppAlertsEnabled: true,
          pushAlertsEnabled: true,
          callConsent,
        });
    if (ok) {
      setModalOpen(false);
      setEditingParent(null);
      setName('');
      setPhone('');
      setEmail('');
      setCallConsent(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Parent Management — {state.school.name}
          </h1>
          <p className="text-[14px] text-light-outline">
            Manage parent accounts, notification opt-ins, and Twilio arrival voice call consent
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingParent(null);
            setName('');
            setPhone('');
            setEmail('');
            setCallConsent(false);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Plus className="w-4 h-4" />
          <span>Register Parent</span>
        </button>
      </div>

      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Parent Name</th>
                <th className="px-4 py-2.5">Phone / Email</th>
                <th className="px-4 py-2.5">Linked Children &amp; Assigned Bus</th>
                <th className="px-4 py-2.5">Alert Channels</th>
                <th className="px-4 py-2.5">Account</th>
                <th className="px-4 py-2.5">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {state.parents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No parents registered yet
                  </td>
                </tr>
              ) : (
                state.parents.map((p) => {
                const children = state.students.filter((st) => st.parentId === p.id);
                return (
                  <tr key={p.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-2.5 font-semibold text-light-on-surface">{p.name}</td>
                    <td className="px-4 py-2.5 text-[12px] text-light-outline">
                      {p.phone} · {p.email}
                    </td>
                    <td className="px-4 py-2.5 text-[12px] text-light-on-surface">
                      {children.length === 0 ? (
                        <span className="text-light-outline">No linked children yet</span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          {children.map((ch) => {
                            const bus = state.buses.find((b) => b.id === ch.busId);
                            const stop = state.busStops.find((s) => s.id === ch.stopId);
                            return (
                              <span key={ch.id}>
                                {ch.name} ({ch.className}) ·{' '}
                                <span className="font-mono font-semibold">{bus?.reg}</span> ·{' '}
                                {stop?.name || 'Stop'}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[12px]">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p.inAppAlertsEnabled}
                            onChange={(e) =>
                              updateParentPreferences(p.id, {
                                inAppAlertsEnabled: e.target.checked,
                              })
                            }
                          />
                          <span>In-App</span>
                        </label>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p.pushAlertsEnabled}
                            onChange={(e) =>
                              updateParentPreferences(p.id, {
                                pushAlertsEnabled: e.target.checked,
                              })
                            }
                          />
                          <span>Push</span>
                        </label>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p.callConsent}
                            onChange={(e) =>
                              updateParentPreferences(p.id, { callConsent: e.target.checked })
                            }
                          />
                          <span>Call Consent</span>
                        </label>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => updateParentPreferences(p.id, { active: !p.active })}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          p.active
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-offline-container text-on-offline-container'
                        }`}
                      >
                        {p.active ? 'ACTIVE' : 'INACTIVE'}
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingParent(p);
                            setName(p.name);
                            setPhone(p.phone);
                            setEmail(p.email);
                            setCallConsent(p.callConsent);
                            setModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-light-outline-variant text-[12px] font-semibold text-light-on-surface hover:bg-light-surface-container"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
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

      <Modal
        open={modalOpen}
        title={editingParent ? `Edit Parent — ${editingParent.name}` : 'Register Parent Account'}
        onClose={() => {
          setModalOpen(false);
          setEditingParent(null);
        }}
      >
        <form onSubmit={handleSaveParent} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold">Parent Full Name</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Parent full name"
              className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold">Email Address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="parent@example.com"
                className="rounded border border-light-outline-variant px-3 py-2 text-[14px]"
              />
            </label>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={callConsent}
              onChange={(e) => setCallConsent(e.target.checked)}
            />
            <span className="text-[13px]">Parent consents to automated arrival voice calls</span>
          </label>
          <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
            <button
              type="button"
              onClick={() => {
                setModalOpen(false);
                setEditingParent(null);
              }}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-light-primary text-white text-[13px] font-semibold"
            >
              {editingParent ? 'Save Changes' : 'Register Parent'}
            </button>
          </footer>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete Parent ${deleteTarget.name}` : 'Delete Parent'}
        onClose={() => {
          if (!deletingParent) setDeleteTarget(null);
        }}
      >
        {deleteTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-[14px] text-light-on-surface">
              Delete parent account <strong>{deleteTarget.name}</strong> ({deleteTarget.email})?
            </p>
            <p className="text-[12px] text-light-outline">
              Any students linked to this parent ({state.students.filter((s) => s.parentId === deleteTarget.id).length} student(s)) and their alerts will also be removed.
            </p>
            <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
              <button
                type="button"
                disabled={deletingParent}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingParent}
                onClick={async () => {
                  setDeletingParent(true);
                  await deleteParent(deleteTarget.id);
                  setDeletingParent(false);
                  setDeleteTarget(null);
                }}
                className="px-4 py-2 rounded bg-light-error text-white text-[13px] font-semibold disabled:opacity-60"
              >
                {deletingParent ? 'Deleting...' : 'Delete Parent'}
              </button>
            </footer>
          </div>
        )}
      </Modal>
    </>
  );
};
