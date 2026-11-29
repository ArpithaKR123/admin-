import React, { useState } from 'react';
import { useFleet } from '../context/FleetContext';
import {
  WifiOff,
  AlertTriangle,
  Bus as BusIcon,
  MapPin,
  Download,
  Check,
  Navigation,
  PhoneCall,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export const NotificationsPage: React.FC = () => {
  const { state, markNotificationRead, markAllNotificationsRead } = useFleet();
  if (!state) return null;

  const [filterUnread, setFilterUnread] = useState(false);

  const items = state.notifications.filter((n) => {
    if (filterUnread && n.read) return false;
    return true;
  });

  return (
    <div className="max-w-[1100px] w-full mx-auto flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Arrival &amp; Fleet Notifications
          </h1>
          <p className="text-[14px] text-light-outline">
            Automatic school geofence arrival alerts, GPS signal status, and voice call logs
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setFilterUnread((v) => !v)}
            className={`px-3 py-2 rounded border text-[12px] font-semibold transition-colors ${
              filterUnread
                ? 'bg-light-primary text-white border-light-primary'
                : 'bg-white text-light-on-surface border-light-outline-variant'
            }`}
          >
            {filterUnread ? 'Showing Unread Only' : 'Filter Unread'}
          </button>
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="px-4 py-2 rounded border border-light-outline-variant bg-white hover:bg-light-surface-container text-[12px] font-semibold text-light-on-surface"
          >
            Mark All Read
          </button>
        </div>
      </div>

      <section className="bg-white border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant">
        {items.length === 0 ? (
          <div className="p-8 text-center text-[14px] text-light-outline">
            {state.notifications.length === 0
              ? 'No notifications yet.'
              : 'No notifications match the active filter.'}
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-start justify-between gap-4 ${
                n.read ? 'opacity-65' : 'bg-white'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 shrink-0">
                  {n.type === 'approaching' ? (
                    <Navigation className="w-5 h-5 text-warning" />
                  ) : n.type === 'gps_off' ? (
                    <WifiOff className="w-5 h-5 text-light-error" />
                  ) : n.type === 'licence' ? (
                    <AlertTriangle className="w-5 h-5 text-warning" />
                  ) : n.type === 'trip' ? (
                    <BusIcon className="w-5 h-5 text-success" />
                  ) : (
                    <MapPin className="w-5 h-5 text-light-outline" />
                  )}
                </span>
                <div className="flex flex-col gap-1">
                  <div className="font-title text-[15px] font-semibold text-light-on-surface">
                    {n.title}
                  </div>
                  <div className="text-[14px] text-light-outline">{n.message}</div>
                  {n.callStatus && n.callStatus !== 'disabled' && (
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-light-secondary">
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>
                        Call Status:{' '}
                        {n.callStatus === 'not_configured'
                          ? 'Phone call service not configured'
                          : n.callStatus}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <span className="font-mono text-[12px] text-light-outline tabular-nums">
                  {n.timestamp}
                </span>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-light-secondary hover:underline"
                  >
                    <Check className="w-3 h-3" />
                    <span>Mark Read</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
};

export const ReportsPage: React.FC = () => {
  const { state, showToast } = useFleet();
  if (!state) return null;

  const onlineCount = state.gpsDevices.filter((d) => d.status === 'ONLINE').length;

  const exportFleetCsv = () => {
    const header = ['Bus Reg', 'Bus Name', 'Driver', 'Students', 'Distance (m)', 'Proximity', 'GPS Status'];
    const rows = state.buses.map((bus) => {
      const driver = state.drivers.find((d) => d.id === bus.driverId);
      const gps = state.gpsDevices.find((g) => g.busId === bus.id);
      const stuCount = state.students.filter((st) => st.busId === bus.id).length;
      return [
        bus.reg,
        `"${bus.name}"`,
        `"${driver?.name || 'Unassigned'}"`,
        stuCount,
        bus.distanceMeters ?? '',
        bus.proximityStatus ?? '',
        gps?.status ?? 'OFFLINE',
      ].join(',');
    });
    const csvContent = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nexvia-single-school-fleet-report.csv';
    link.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded nexvia-single-school-fleet-report.csv');
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Fleet Reports — {state.school.name}
          </h1>
          <p className="text-[14px] text-light-outline">
            Bus-wise utilization, proximity telemetry, and REAL TRACKER uptime
          </p>
        </div>
        <button
          type="button"
          onClick={exportFleetCsv}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Download className="w-4 h-4" />
          <span>Download CSV</span>
        </button>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <article className="bg-white border border-light-outline-variant rounded-lg p-6 flex flex-col gap-2">
          <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
            Single-School Destination Coverage
          </h2>
          <p className="text-[14px] text-light-outline">
            All {state.buses.length} buses and {state.students.length} students are routed to {state.school.name} ({state.school.alertRadiusMeters}m arrival alert radius).
          </p>
        </article>

        <article className="bg-white border border-light-outline-variant rounded-lg p-6 flex flex-col gap-2">
          <h2 className="font-title text-[17px] font-semibold text-light-on-surface">
            REAL TRACKER GPS Uptime
          </h2>
          <p className="text-[14px] text-light-outline tabular-nums">
            {onlineCount} of {state.gpsDevices.length} paired Android devices are reporting live telemetry.
          </p>
        </article>
      </section>

      <section className="bg-white border border-light-outline-variant rounded-lg overflow-hidden">
        <header className="px-6 py-4 border-b border-light-outline-variant">
          <h2 className="font-title text-[16px] font-semibold text-light-on-surface">
            Bus-Wise Fleet Utilization
          </h2>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Bus Reg</th>
                <th className="px-4 py-2.5">Bus Name</th>
                <th className="px-4 py-2.5">Driver</th>
                <th className="px-4 py-2.5">Students</th>
                <th className="px-4 py-2.5">Distance to School</th>
                <th className="px-4 py-2.5">GPS Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {state.buses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No buses registered yet
                  </td>
                </tr>
              ) : (
                state.buses.map((bus) => {
                  const drv = state.drivers.find((d) => d.id === bus.driverId);
                  const gps = state.gpsDevices.find((g) => g.busId === bus.id);
                  const stuCount = state.students.filter((st) => st.busId === bus.id).length;
                  return (
                    <tr key={bus.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-2.5 font-mono text-[12px] text-light-secondary">
                        {bus.reg}
                      </td>
                      <td className="px-4 py-2.5 font-medium">{bus.name}</td>
                      <td className="px-4 py-2.5">{drv?.name || 'Unassigned'}</td>
                      <td className="px-4 py-2.5 font-mono text-[13px] tabular-nums">{stuCount}</td>
                      <td className="px-4 py-2.5 font-mono text-[13px] tabular-nums">
                        {bus.distanceMeters !== null && bus.distanceMeters !== undefined
                          ? `${bus.distanceMeters} m`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px] tabular-nums">
                        {gps?.status || 'OFFLINE'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
};

export const SettingsPage: React.FC = () => {
  const {
    state,
    user,
    hasCustomAdminPassword,
    updateSchoolConfig,
    updateAdminCredentials,
    resetDemoData,
  } = useFleet();
  if (!state) return null;

  const [polling, setPolling] = useState(String(state.school.pollingIntervalSec || 10));
  const [osrmUrl, setOsrmUrl] = useState(state.school.osrmUrl || 'https://router.project-osrm.org');
  const [livePolling, setLivePolling] = useState(Boolean(state.school.livePollingEnabled ?? true));

  const [adminEmail, setAdminEmail] = useState(user?.email || state.school.email || '');
  const [adminPassword, setAdminPassword] = useState('');
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [credSaving, setCredSaving] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [credSuccess, setCredSuccess] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSchoolConfig({
      pollingIntervalSec: Math.max(5, Math.min(120, Number(polling) || 10)),
      osrmUrl: osrmUrl.trim() || 'https://router.project-osrm.org',
      livePollingEnabled: livePolling,
    });
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredError(null);
    setCredSuccess(null);

    if (!adminEmail.trim()) {
      setCredError('Please enter a valid administrator email.');
      return;
    }
    if (adminPassword.length < 6) {
      setCredError('Administrator password must be at least 6 characters.');
      return;
    }
    if (adminPassword !== confirmAdminPassword) {
      setCredError('Passwords do not match.');
      return;
    }

    setCredSaving(true);
    const res = await updateAdminCredentials(adminEmail.trim(), adminPassword);
    setCredSaving(false);

    if (!res.ok) {
      setCredError(res.error || 'Could not save administrator credentials.');
      return;
    }

    setAdminPassword('');
    setConfirmAdminPassword('');
    setCredSuccess('Manual administrator email & password saved. You can now sign in manually anytime.');
  };

  return (
    <div className="max-w-[920px] w-full mx-auto flex flex-col gap-6">
      <div>
        <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
          Telemetry &amp; Routing Settings
        </h1>
        <p className="text-[14px] text-light-outline">
          Configure REAL TRACKER polling interval and OSRM road routing server endpoint
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-light-outline-variant rounded-lg p-6 flex flex-col gap-5"
      >
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-light-on-surface">
            REAL TRACKER Polling Interval (Seconds)
          </span>
          <input
            type="number"
            min={5}
            max={120}
            value={polling}
            onChange={(e) => setPolling(e.target.value)}
            className="w-40 rounded border border-light-outline-variant bg-white px-3 py-2 font-mono text-[13px] tabular-nums"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-light-on-surface">
            OSRM Routing Server URL
          </span>
          <input
            type="url"
            value={osrmUrl}
            onChange={(e) => setOsrmUrl(e.target.value)}
            className="rounded border border-light-outline-variant bg-white px-3 py-2 font-mono text-[13px]"
          />
        </label>

        <label className="inline-flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={livePolling}
            onChange={(e) => setLivePolling(e.target.checked)}
            className="rounded border-light-outline-variant text-light-secondary"
          />
          <span className="text-[14px] text-light-on-surface">
            Enable server-side live polling for paired REAL TRACKER phones
          </span>
        </label>

        <div className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={resetDemoData}
            className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold text-light-error hover:bg-light-error-container/40"
          >
            Clear All Operational Data
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded bg-light-primary text-white text-[13px] font-semibold hover:bg-light-primary-container"
          >
            Save Configuration
          </button>
        </div>
      </form>

      <form
        onSubmit={handleSaveCredentials}
        className="bg-white border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-light-secondary" />
            <h2 className="font-title text-[16px] font-semibold text-light-on-surface">
              Administrator Manual Sign-In Credentials
            </h2>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded border border-light-outline-variant bg-light-surface-container text-light-on-surface-variant">
            {hasCustomAdminPassword ? 'Custom Password Active' : 'Using Server Passcode / Google Only'}
          </span>
        </div>

        <p className="text-[13px] text-light-outline">
          Set or update your manual Administrator Email and Password so you can sign in directly on the login screen without relying solely on Google Sign-In.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">
              Administrator Email
            </span>
            <input
              type="email"
              required
              value={adminEmail}
              onChange={(e) => {
                setAdminEmail(e.target.value);
                setCredError(null);
                setCredSuccess(null);
              }}
              placeholder="admin@school.edu"
              className="rounded border border-light-outline-variant bg-white px-3 py-2 text-[13px]"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">
              New Password
            </span>
            <div className="relative flex items-center">
              <input
                type={showAdminPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={adminPassword}
                onChange={(e) => {
                  setAdminPassword(e.target.value);
                  setCredError(null);
                  setCredSuccess(null);
                }}
                placeholder="Minimum 6 characters"
                className="w-full rounded border border-light-outline-variant bg-white pl-3 pr-9 py-2 text-[13px]"
              />
              <button
                type="button"
                onClick={() => setShowAdminPassword((v) => !v)}
                aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 text-light-outline hover:text-light-on-surface p-1"
              >
                {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[12px] font-semibold text-light-on-surface">
              Confirm Password
            </span>
            <input
              type={showAdminPassword ? 'text' : 'password'}
              required
              minLength={6}
              value={confirmAdminPassword}
              onChange={(e) => {
                setConfirmAdminPassword(e.target.value);
                setCredError(null);
                setCredSuccess(null);
              }}
              placeholder="Re-enter password"
              className="rounded border border-light-outline-variant bg-white px-3 py-2 text-[13px]"
            />
          </label>
        </div>

        {credError && (
          <div className="rounded border border-light-error bg-light-error-container text-light-on-error-container px-3 py-2 flex items-center gap-2 text-[12px]">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{credError}</span>
          </div>
        )}

        {credSuccess && (
          <div className="rounded border border-success/40 bg-success/10 text-success px-3 py-2 flex items-center gap-2 text-[12px] font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{credSuccess}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={credSaving}
            className="px-5 py-2 rounded bg-light-secondary text-white text-[13px] font-semibold hover:bg-light-primary disabled:opacity-60"
          >
            {credSaving ? 'Saving Credentials...' : 'Save Manual Login Password'}
          </button>
        </div>
      </form>

      <section className="bg-white border border-light-outline-variant rounded-lg p-6 flex flex-col gap-2">
        <h2 className="font-title text-[16px] font-semibold text-light-on-surface">
          Automatic 5-Minute Student Pickup Alerts
        </h2>
        <p className="text-[13.5px] text-light-outline">
          During any <strong>ACTIVE</strong> trip with an <strong>ONLINE</strong> GPS device, NEXVIA automatically calculates live distance and ETA from the bus to each unassigned-pickup student&apos;s pickup coordinates (or assigned Bus Stop) on every GPS update. When the bus comes within <strong>5 minutes (~2 km)</strong> before reaching a student&apos;s location, their parent receives a deduplicated in-app and browser push alert (plus voice call if enabled).
        </p>
      </section>
    </div>
  );
};
