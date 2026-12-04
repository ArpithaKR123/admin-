import React, { useState } from 'react';
import { useFleet } from '../context/FleetContext';
import {
  Wifi,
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
  Bell,
  Trash2,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
  Route as RouteIcon,
} from 'lucide-react';
import { Modal } from '../components/Modal';

export const NotificationsPage: React.FC = () => {
  const {
    state,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearNotifications,
    showToast,
  } = useFleet();
  if (!state) return null;

  const [filterUnread, setFilterUnread] = useState(false);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [pushPerm, setPushPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Browser notifications are not supported in this browser.');
      return;
    }
    const perm = await window.Notification.requestPermission();
    setPushPerm(perm);
    showToast(
      perm === 'granted'
        ? 'Browser GPS Online & Offline alerts enabled.'
        : 'Browser notifications blocked; in-app alerts remain active.'
    );
  };

  const items = state.notifications.filter((n) => {
    if (filterUnread && n.read) return false;
    return true;
  });

  return (
    <div className="max-w-[1100px] w-full mx-auto flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Arrival &amp; Fleet Notifications
          </h1>
          <p className="text-[14px] text-light-outline">
            Automatic school geofence arrival alerts, GPS signal status, and voice call logs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pushPerm !== 'unsupported' && pushPerm !== 'granted' && (
            <button
              type="button"
              onClick={() => void handleEnableBrowserAlerts()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-secondary bg-light-secondary-container/30 hover:bg-light-secondary-container/50 text-[12px] font-semibold text-light-primary transition-colors"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Enable Browser Alerts</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setFilterUnread((v) => !v)}
            className={`px-3 py-2 rounded border text-[12px] font-semibold transition-colors ${
              filterUnread
                ? 'bg-light-primary text-white border-light-primary'
                : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:bg-light-surface-container'
            }`}
          >
            {filterUnread ? 'Showing Unread Only' : 'Filter Unread'}
          </button>
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-[12px] font-semibold text-light-on-surface"
          >
            Mark All Read
          </button>
          <button
            type="button"
            onClick={() => void clearNotifications(true)}
            className="px-3 py-2 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container text-[12px] font-semibold text-light-outline hover:text-light-on-surface"
          >
            Clear Read
          </button>
          {state.notifications.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearAllOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded border border-light-error/40 bg-light-surface hover:bg-light-error-container/40 text-[12px] font-semibold text-light-error"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>
      </div>

      <section className="bg-light-surface border border-light-outline-variant rounded-lg divide-y divide-light-outline-variant overflow-hidden">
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
                n.read ? 'opacity-65 bg-light-surface-container-low/50' : 'bg-light-surface'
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
                  ) : n.type === 'trip' && n.title.startsWith('GPS Location Online') ? (
                    <Wifi className="w-5 h-5 text-success" />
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
                <div className="flex items-center gap-3">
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
                  <button
                    type="button"
                    onClick={() => void deleteNotification(n.id)}
                    aria-label="Delete notification"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-light-error hover:underline"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </section>

      <Modal
        open={confirmClearAllOpen}
        title="Clear All Notifications"
        onClose={() => {
          if (!clearingAll) setConfirmClearAllOpen(false);
        }}
      >
        <div className="flex flex-col gap-4">
          <p className="text-[14px] text-light-on-surface">
            Delete all {state.notifications.length} notifications from the log?
          </p>
          <footer className="flex justify-end gap-2 pt-3 border-t border-light-outline-variant">
            <button
              type="button"
              disabled={clearingAll}
              onClick={() => setConfirmClearAllOpen(false)}
              className="px-4 py-2 rounded border border-light-outline-variant text-[13px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={clearingAll}
              onClick={async () => {
                setClearingAll(true);
                try {
                  const ok = await clearNotifications(false);
                  if (ok) {
                    setConfirmClearAllOpen(false);
                  }
                } finally {
                  setClearingAll(false);
                }
              }}
              className="px-4 py-2 rounded bg-light-error text-white text-[13px] font-semibold disabled:opacity-60"
            >
              {clearingAll ? 'Clearing...' : 'Delete All Notifications'}
            </button>
          </footer>
        </div>
      </Modal>
    </div>
  );
};

export const ReportsPage: React.FC = () => {
  const { state, showToast } = useFleet();
  if (!state) return null;

  const onlineCount = state.gpsDevices.filter((d) => d.status === 'ONLINE').length;
  const activeTrips = state.trips.filter((t) => t.status === 'ACTIVE');
  const completedTrips = state.trips.filter((t) => t.status === 'COMPLETED');

  const getBusTrip = (busId: number) =>
    state.trips.find((t) => t.busId === busId && t.status === 'ACTIVE') ||
    state.trips.find((t) => t.busId === busId);

  const busSummaryRows = state.buses.map((bus) => {
    const drv = state.drivers.find((d) => d.id === bus.driverId);
    const route = state.routes.find((r) => r.id === bus.routeId || r.busId === bus.id);
    const stops = route ? state.busStops.filter((s) => s.routeId === route.id) : [];
    const gps = state.gpsDevices.find((g) => g.busId === bus.id || g.id === bus.gpsDeviceId);
    const assignedStudents = state.students.filter((st) => st.busId === bus.id);
    const trip = getBusTrip(bus.id);
    const pickedCount = assignedStudents.filter((st) =>
      trip?.pickedUpStudentIds?.includes(st.id)
    ).length;
    const droppedCount = assignedStudents.filter((st) =>
      trip?.droppedOffStudentIds?.includes(st.id)
    ).length;
    return {
      bus,
      drv,
      route,
      stopCount: stops.length,
      gps,
      trip,
      studentCount: assignedStudents.length,
      pickedCount,
      droppedCount,
    };
  });

  const totalAssignedStudents = busSummaryRows.reduce((sum, r) => sum + r.studentCount, 0);
  const totalPickedUp = busSummaryRows.reduce((sum, r) => sum + r.pickedCount, 0);
  const totalDroppedOff = busSummaryRows.reduce((sum, r) => sum + r.droppedCount, 0);

  const exportFleetCsv = () => {
    const header = [
      'Bus Reg',
      'Bus Name',
      'Driver',
      'Route',
      'Stops',
      'Students',
      'Picked Up',
      'Dropped Off',
      'Trip Code',
      'Trip Shift',
      'Trip Status',
      'Distance (m)',
      'Proximity',
      'GPS Status',
    ];
    const rows = busSummaryRows.map((row) =>
      [
        row.bus.reg,
        `"${row.bus.name}"`,
        `"${row.drv?.name || 'Unassigned'}"`,
        `"${row.route?.shortName || 'Direct'}"`,
        row.stopCount,
        row.studentCount,
        row.pickedCount,
        row.droppedCount,
        row.trip?.tripCode ?? '',
        row.trip?.shift ?? '',
        row.trip?.status ?? '',
        row.bus.distanceMeters ?? '',
        row.bus.proximityStatus ?? '',
        row.gps?.status ?? 'OFFLINE',
      ].join(',')
    );
    const csvContent = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nexvia-pickup-dropoff-fleet-summary.csv';
    link.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded nexvia-pickup-dropoff-fleet-summary.csv');
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <div>
          <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
            Pickup, Drop-Off &amp; Fleet Summary — {state.school.name}
          </h1>
          <p className="text-[14px] text-light-outline">
            Whole fleet overview covering buses, drivers, stops, pickup &amp; drop-off progress, and live GPS telemetry
          </p>
        </div>
        <button
          type="button"
          onClick={exportFleetCsv}
          className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-white hover:bg-light-primary-container text-[13px] font-semibold"
        >
          <Download className="w-4 h-4" />
          <span>Download Summary CSV</span>
        </button>
      </div>

      {/* Whole Operations Summary KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[12px] font-semibold text-light-outline">
            <span>Whole Fleet &amp; GPS</span>
            <BusIcon className="w-4 h-4 text-light-primary" />
          </div>
          <div className="font-headline text-[24px] font-bold text-light-on-surface tabular-nums">
            {state.buses.length} Buses · {onlineCount}/{state.gpsDevices.length} GPS Online
          </div>
          <p className="text-[12px] text-light-outline tabular-nums">
            {state.drivers.length} Drivers · {state.routes.length} Routes · {state.busStops.length} Stops
          </p>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[12px] font-semibold text-light-outline">
            <span>Morning Pickup Summary</span>
            <ArrowUpRight className="w-4 h-4 text-success" />
          </div>
          <div className="font-headline text-[24px] font-bold text-success tabular-nums">
            {totalPickedUp} / {totalAssignedStudents || state.students.length} Picked Up
          </div>
          <p className="text-[12px] text-light-outline tabular-nums">
            {state.trips.filter((t) => t.shift === 'Morning').length} Morning trip(s) logged
          </p>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[12px] font-semibold text-light-outline">
            <span>Afternoon Drop-Off Summary</span>
            <ArrowDownLeft className="w-4 h-4 text-light-secondary" />
          </div>
          <div className="font-headline text-[24px] font-bold text-light-secondary tabular-nums">
            {totalDroppedOff} / {totalAssignedStudents || state.students.length} Dropped Off
          </div>
          <p className="text-[12px] text-light-outline tabular-nums">
            {state.trips.filter((t) => t.shift === 'Afternoon').length} Afternoon trip(s) logged
          </p>
        </article>

        <article className="bg-light-surface border border-light-outline-variant rounded-lg p-5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[12px] font-semibold text-light-outline">
            <span>Students, Parents &amp; Trips</span>
            <Users className="w-4 h-4 text-amber-accent" />
          </div>
          <div className="font-headline text-[24px] font-bold text-light-on-surface tabular-nums">
            {state.students.length} Students · {state.parents.length} Parents
          </div>
          <p className="text-[12px] text-light-outline tabular-nums">
            {activeTrips.length} Active Trip(s) · {completedTrips.length} Completed
          </p>
        </article>
      </section>

      {/* Bus-Wise Pickup & Drop-Off Operations Summary */}
      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <header className="px-6 py-4 border-b border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-[16px] font-semibold text-light-on-surface">
              Bus-Wise Pickup &amp; Drop-Off Summary
            </h2>
            <p className="text-[12px] text-light-outline">
              Live collection &amp; home drop-off counts per bus across {state.school.name}
            </p>
          </div>
          <RouteIcon className="w-4 h-4 text-light-secondary" />
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Bus Reg</th>
                <th className="px-4 py-2.5">Driver</th>
                <th className="px-4 py-2.5">Route &amp; Stops</th>
                <th className="px-4 py-2.5">Students</th>
                <th className="px-4 py-2.5">Pickup Summary</th>
                <th className="px-4 py-2.5">Drop-Off Summary</th>
                <th className="px-4 py-2.5">Distance to School</th>
                <th className="px-4 py-2.5">GPS Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[14px]">
              {busSummaryRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No buses registered yet
                  </td>
                </tr>
              ) : (
                busSummaryRows.map((row) => (
                  <tr key={row.bus.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-2.5">
                      <div className="font-mono text-[12px] font-semibold text-light-secondary">
                        {row.bus.reg}
                      </div>
                      <div className="text-[12px] text-light-outline">{row.bus.name}</div>
                    </td>
                    <td className="px-4 py-2.5">{row.drv?.name || 'Unassigned'}</td>
                    <td className="px-4 py-2.5 text-[12px]">
                      <div className="font-medium text-light-on-surface">
                        {row.route?.shortName || 'Direct'}
                      </div>
                      <div className="text-light-outline tabular-nums">{row.stopCount} stop(s)</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[13px] tabular-nums">
                      {row.studentCount}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[12px] tabular-nums">
                      <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-semibold">
                        {row.pickedCount} / {row.studentCount} Picked Up
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[12px] tabular-nums">
                      <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-semibold">
                        {row.droppedCount} / {row.studentCount} Dropped Off
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[13px] tabular-nums">
                      {row.bus.distanceMeters !== null && row.bus.distanceMeters !== undefined
                        ? `${row.bus.distanceMeters} m`
                        : '—'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[12px] tabular-nums">
                      {row.gps?.status || 'OFFLINE'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Student-Wise Pickup & Drop-Off Status Log */}
      <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
        <header className="px-6 py-4 border-b border-light-outline-variant">
          <h2 className="font-title text-[16px] font-semibold text-light-on-surface">
            Student-Wise Pickup &amp; Drop-Off Summary
          </h2>
          <p className="text-[12px] text-light-outline">
            Individual pickup point, home drop-off address, and boarding / drop-off status for all students
          </p>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left border-collapse">
            <thead>
              <tr className="bg-light-surface-container border-b border-light-outline-variant text-[12px] font-semibold text-light-on-surface-variant">
                <th className="px-4 py-2.5">Student</th>
                <th className="px-4 py-2.5">Bus</th>
                <th className="px-4 py-2.5">Pickup Stop / Address</th>
                <th className="px-4 py-2.5">Drop-Off (Home) Address</th>
                <th className="px-4 py-2.5">Pickup Status</th>
                <th className="px-4 py-2.5">Drop-Off Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-[13px]">
              {state.students.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-light-outline">
                    No students enrolled yet
                  </td>
                </tr>
              ) : (
                state.students.map((st) => {
                  const bus = state.buses.find((b) => b.id === st.busId);
                  const stop = state.busStops.find((sp) => sp.id === st.stopId);
                  const trip = st.busId ? getBusTrip(st.busId) : undefined;
                  const pickedUp = Boolean(trip?.pickedUpStudentIds?.includes(st.id));
                  const droppedOff = Boolean(trip?.droppedOffStudentIds?.includes(st.id));
                  return (
                    <tr key={st.id} className="hover:bg-light-surface-container-low">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-light-on-surface">{st.name}</div>
                        <div className="font-mono text-[11px] text-light-outline">
                          {st.admissionNo} · {st.className}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[12px]">
                        {bus?.reg || 'Unassigned'}
                      </td>
                      <td className="px-4 py-2.5 text-[12px]">
                        <div className="font-medium text-light-on-surface">
                          {st.pickupAddress || stop?.name || 'Stop'}
                          {stop?.pickupTime ? ` (${stop.pickupTime})` : ''}
                        </div>
                        <div className="font-mono text-[11px] text-light-outline tabular-nums">
                          {st.pickupLat.toFixed(5)}, {st.pickupLng.toFixed(5)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[12px]">
                        <div className="font-medium text-light-on-surface">
                          {st.homeAddress || st.pickupAddress || stop?.name || 'Home'}
                          {stop?.dropOffTime ? ` (${stop.dropOffTime})` : ''}
                        </div>
                        <div className="font-mono text-[11px] text-light-outline tabular-nums">
                          {st.homeLat.toFixed(5)}, {st.homeLng.toFixed(5)}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            pickedUp
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-surface-container text-light-outline'
                          }`}
                        >
                          {pickedUp ? 'Picked Up' : 'Pending Pickup'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            droppedOff
                              ? 'bg-light-secondary-container text-light-on-secondary-container'
                              : 'bg-light-surface-container text-light-outline'
                          }`}
                        >
                          {droppedOff ? 'Dropped Off' : 'Pending Drop-Off'}
                        </span>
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
      <div className="bg-light-surface/90 backdrop-blur-md border border-light-outline-variant rounded-lg px-5 py-4 shadow-2xs">
        <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
          Telemetry &amp; Routing Settings
        </h1>
        <p className="text-[14px] text-light-outline">
          Configure REAL TRACKER polling interval and OSRM road routing server endpoint
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-light-surface border border-light-outline-variant rounded-lg p-6 flex flex-col gap-5"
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
            className="w-40 rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 font-mono text-[13px] tabular-nums"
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
            className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 font-mono text-[13px]"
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
        className="bg-light-surface border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4"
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
              className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[13px]"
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
                className="w-full rounded border border-light-outline-variant bg-light-surface text-light-on-surface pl-3 pr-9 py-2 text-[13px]"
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
              className="rounded border border-light-outline-variant bg-light-surface text-light-on-surface px-3 py-2 text-[13px]"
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

      <section className="bg-light-surface border border-light-outline-variant rounded-lg p-6 flex flex-col gap-2">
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
