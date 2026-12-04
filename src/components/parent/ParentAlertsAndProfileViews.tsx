import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  Bus as BusIcon,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Headset,
  Languages,
  LogOut,
  Mail,
  MapPin,
  Navigation,
  Phone,
  School as SchoolIcon,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { LanguageSelector } from '../LanguageSelector';
import type {
  AlertNotification,
  Bus,
  Driver,
  GpsDevice,
  Parent,
  SchoolConfig,
  SessionUser,
  Student,
} from '../../types/fleet';
import {
  getInitials,
  getNotificationCategoryLabel,
  isEmergencyNotification,
  type ParentScreenId,
} from './parentTypes';

interface ParentNotificationsViewProps {
  school: SchoolConfig;
  notifications: AlertNotification[];
  students: Student[];
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDeleteNotification: (id: number) => Promise<boolean | void>;
  onClearNotifications: (readOnly?: boolean) => Promise<boolean | void>;
  onRequestPush: () => Promise<void>;
  onBack: () => void;
}

export const ParentNotificationsView: React.FC<ParentNotificationsViewProps> = ({
  school,
  notifications,
  students,
  onMarkRead,
  onMarkAllRead,
  onDeleteNotification,
  onClearNotifications,
  onRequestPush,
  onBack,
}) => {
  const { t } = useLanguage();
  const [filter, setFilter] = useState<'all' | 'unread' | 'emergencies'>('all');

  const unreadCount = notifications.filter((n) => !n.read).length;
  const readCount = notifications.filter((n) => n.read).length;

  const filtered = useMemo(() => {
    if (filter === 'unread') return notifications.filter((n) => !n.read);
    if (filter === 'emergencies') return notifications.filter(isEmergencyNotification);
    return notifications;
  }, [notifications, filter]);

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-light-surface-container text-light-on-surface flex items-center justify-center transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[19px] font-bold text-light-on-surface">{t('parent.alerts.title')}</h1>
            <p className="text-[12px] text-light-outline tabular-nums">
              {unreadCount} unread update{unreadCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRequestPush}
            className="min-h-[42px] px-3.5 rounded-xl bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface text-[12px] font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <BellRing className="w-4 h-4 text-light-primary" />
            <span>{t('parent.alerts.enablePush')}</span>
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#002550] dark:bg-light-primary hover:opacity-90 text-white text-[12px] font-bold transition-opacity"
            >
              {t('parent.alerts.markAllRead')} ({unreadCount})
            </button>
          )}
          {readCount > 0 && (
            <button
              type="button"
              onClick={() => onClearNotifications(true)}
              className="min-h-[42px] px-3.5 rounded-xl bg-light-error-container hover:bg-light-error-container/80 border border-light-error/40 text-light-on-error-container text-[12px] font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Read ({readCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 gap-2 bg-light-surface-container p-1.5 rounded-2xl border border-light-outline-variant">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`min-h-[44px] rounded-xl text-[12.5px] font-bold transition-colors ${
            filter === 'all'
              ? 'bg-light-surface text-light-on-surface shadow-xs'
              : 'text-light-outline hover:text-light-on-surface'
          }`}
        >
          {t('parent.alerts.all')}
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`min-h-[44px] rounded-xl text-[12.5px] font-bold transition-colors tabular-nums ${
            filter === 'unread'
              ? 'bg-light-surface text-light-on-surface shadow-xs'
              : 'text-light-outline hover:text-light-on-surface'
          }`}
        >
          {t('parent.alerts.unread')} ({unreadCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('emergencies')}
          className={`min-h-[44px] rounded-xl text-[12.5px] font-bold transition-colors ${
            filter === 'emergencies'
              ? 'bg-light-surface text-light-on-surface shadow-xs'
              : 'text-light-outline hover:text-light-on-surface'
          }`}
        >
          {t('parent.alerts.emergencies')}
        </button>
      </div>

      {/* Notifications List */}
      {filtered.length === 0 ? (
        <div className="bg-light-surface rounded-2xl border border-light-outline-variant p-8 text-center flex flex-col items-center gap-2 text-light-outline">
          <Bell className="w-8 h-8 text-light-outline" />
          <div className="text-[15px] font-bold text-light-on-surface">{t('parent.alerts.empty')}</div>
          <p className="text-[13px] max-w-md">
            You will automatically receive real-time alerts here when your child&apos;s bus is
            within 5 minutes of their stop, picks up or drops off your child, or enters{' '}
            {school.alertRadiusMeters}m of {school.name}.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((n) => {
            const student = n.studentId ? students.find((s) => s.id === n.studentId) : null;
            const isWarning = n.type === 'gps_off' || n.type === 'licence';
            const isApproaching = n.type === 'approaching';

            return (
              <article
                key={n.id}
                className={`bg-light-surface rounded-2xl border p-4 shadow-sm flex items-start gap-3.5 transition-opacity ${
                  n.read ? 'border-light-outline-variant opacity-75' : 'border-light-primary/45'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isWarning
                      ? 'bg-light-error-container text-light-on-error-container'
                      : isApproaching
                      ? 'bg-warning-container text-on-warning-container'
                      : n.type === 'stop'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-secondary-container text-light-on-secondary-container'
                  }`}
                >
                  {isWarning ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : n.type === 'stop' ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <BusIcon className="w-5 h-5" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-[10.5px] font-bold tracking-wider uppercase ${
                        isWarning
                          ? 'text-light-error'
                          : isApproaching
                          ? 'text-warning'
                          : n.type === 'stop'
                          ? 'text-success'
                          : 'text-light-primary'
                      }`}
                    >
                      {getNotificationCategoryLabel(n)}
                    </span>
                    <span className="text-[11px] font-mono text-light-outline tabular-nums">
                      {n.timestamp}
                    </span>
                  </div>

                  <h2 className="text-[15px] font-bold text-light-on-surface mt-0.5">{n.title}</h2>
                  <p className="text-[13px] text-light-outline mt-1">{n.message}</p>

                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-light-outline">
                    {student && (
                      <span>
                        Student: <strong className="text-light-on-surface">{student.name}</strong>
                      </span>
                    )}
                    {n.busReg && (
                      <span>
                        Bus: <strong className="font-mono text-light-on-surface">{n.busReg}</strong>
                      </span>
                    )}
                    {n.busLocationText && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <MapPin className="w-3.5 h-3.5 text-light-primary" />
                        <span>{n.busLocationText}</span>
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(n.id)}
                        className="min-h-[38px] px-3 rounded-lg bg-light-secondary-container hover:bg-light-secondary-container/80 text-light-on-secondary-container text-[12px] font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{t('parent.alerts.acknowledge')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete alert: ${n.title}`}
                      onClick={() => onDeleteNotification(n.id)}
                      className="min-h-[38px] px-3 rounded-lg bg-light-error-container hover:bg-light-error-container/80 text-light-on-error-container text-[12px] font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ParentProfileViewProps {
  school: SchoolConfig;
  parent: Parent | null | undefined;
  user: SessionUser;
  students: Student[];
  buses: Bus[];
  onSelectChildProfile: (student: Student) => void;
  onRequestPush: () => Promise<void>;
  onOpenEmergency: () => void;
  onLogout: () => void;
}

export const ParentProfileView: React.FC<ParentProfileViewProps> = ({
  school,
  parent,
  user,
  students,
  buses,
  onSelectChildProfile,
  onRequestPush,
  onOpenEmergency,
  onLogout,
}) => {
  const { t } = useLanguage();
  const [showPrefsDrawer, setShowPrefsDrawer] = useState(false);
  const [showPrivacyInfo, setShowPrivacyInfo] = useState(false);

  const guardianName = parent?.name || user.name;
  const guardianEmail = parent?.email || user.email;
  const guardianPhone = parent?.phone || 'On file with school';

  const updateEmailHref = school.email
    ? `mailto:${school.email}?subject=${encodeURIComponent(
        `Parent Account Update Request - ${guardianName}`
      )}&body=${encodeURIComponent(
        `School: ${school.name}\nParent: ${guardianName} (${guardianEmail})\nRequested change:\n`
      )}`
    : undefined;

  return (
    <div className="flex flex-col gap-5">
      {/* Navy Profile Header Card */}
      <section className="rounded-3xl bg-gradient-to-br from-[#002550] to-[#123B70] text-white p-6 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-white/15 border border-white/25 text-[22px] font-bold flex items-center justify-center shrink-0">
            {getInitials(guardianName)}
          </div>
          <div className="min-w-0">
            <h1 className="text-[21px] font-bold truncate">{guardianName}</h1>
            <div className="flex items-center gap-1.5 text-[12.5px] text-[#D6E3FF] mt-0.5 truncate">
              <Mail className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{guardianEmail}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[12.5px] text-[#D6E3FF] mt-0.5 tabular-nums">
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>{guardianPhone}</span>
            </div>
          </div>
        </div>
      </section>

      {/* School & Associated Children Card */}
      <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm flex flex-col gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-light-outline">
            {t('parent.profile.schoolInfo')}
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-[15px] font-bold text-light-on-surface">
            <SchoolIcon className="w-4 h-4 text-light-primary shrink-0" />
            <span>{school.name}</span>
          </div>
          <p className="text-[12.5px] text-light-outline mt-0.5">{school.address}</p>
        </div>

        <div className="border-t border-light-outline-variant pt-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-light-outline mb-2.5">
            {t('parent.profile.children')}
          </div>
          {students.length === 0 ? (
            <p className="text-[13px] text-light-outline">No children linked yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {students.map((stu) => {
                const bus = buses.find((b) => b.id === stu.busId);
                return (
                  <button
                    key={stu.id}
                    type="button"
                    onClick={() => onSelectChildProfile(stu)}
                    className="w-full min-h-[56px] rounded-xl bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[12px] font-bold flex items-center justify-center shrink-0">
                        {getInitials(stu.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold text-light-on-surface truncate">
                          {stu.name}
                        </div>
                        <div className="text-[12px] text-light-outline truncate">
                          {stu.className} · {bus ? bus.reg : 'Unassigned'}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-light-outline shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* App Language Selection Card */}
      <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
            <Languages className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-bold text-light-on-surface">{t('lang.appLanguage')}</div>
            <div className="text-[12px] text-light-outline">{t('lang.subtitle')}</div>
          </div>
        </div>
        <LanguageSelector variant="card" />
      </section>

      {/* Action Rows */}
      <section className="bg-light-surface rounded-2xl border border-light-outline-variant divide-y divide-light-outline-variant shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPrefsDrawer((v) => !v)}
          className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-light-surface-container-low transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-light-on-surface">{t('parent.profile.notifPrefs')}</div>
              <div className="text-[12px] text-light-outline truncate">
                {t('parent.profile.notifPrefsSub')}
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 text-light-outline shrink-0 transition-transform ${
              showPrefsDrawer ? 'rotate-90' : ''
            }`}
          />
        </button>

        {showPrefsDrawer && (
          <div className="bg-light-surface-container-low px-5 py-4 flex flex-col gap-3 text-[13px]">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-light-surface border border-light-outline-variant p-3">
                <div className="text-[11px] font-semibold text-light-outline">In-App Alerts</div>
                <div className="font-bold text-light-on-surface mt-0.5">
                  {parent?.inAppAlertsEnabled !== false ? 'Enabled' : 'Disabled'}
                </div>
              </div>
              <div className="rounded-xl bg-light-surface border border-light-outline-variant p-3">
                <div className="text-[11px] font-semibold text-light-outline">Push Alerts</div>
                <div className="font-bold text-light-on-surface mt-0.5">
                  {parent?.pushAlertsEnabled ? 'Enabled' : 'Standard'}
                </div>
              </div>
              <div className="rounded-xl bg-light-surface border border-light-outline-variant p-3">
                <div className="text-[11px] font-semibold text-light-outline">Voice Call Consent</div>
                <div className="font-bold text-light-on-surface mt-0.5">
                  {parent?.callConsent ? 'Authorized' : 'Disabled'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onRequestPush}
                className="min-h-[42px] px-4 rounded-xl bg-light-primary hover:bg-light-primary-container text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <BellRing className="w-4 h-4" />
                <span>Enable Browser Push Notifications</span>
              </button>
              {updateEmailHref && (
                <a
                  href={updateEmailHref}
                  className="min-h-[42px] px-4 rounded-xl bg-light-surface border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Mail className="w-4 h-4" />
                  <span>Request Contact Update</span>
                </a>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenEmergency}
          className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-light-surface-container-low transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
              <Headset className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-light-on-surface">
                {t('parent.profile.contactEmergency')}
              </div>
              <div className="text-[12px] text-light-outline truncate">
                {t('parent.profile.contactEmergencySub')}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-light-outline shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setShowPrivacyInfo((v) => !v)}
          className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-light-surface-container-low transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-success-container text-on-success-container flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-light-on-surface">{t('parent.profile.privacySafety')}</div>
              <div className="text-[12px] text-light-outline truncate">
                {t('parent.profile.privacySafetySub')}
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 text-light-outline shrink-0 transition-transform ${
              showPrivacyInfo ? 'rotate-90' : ''
            }`}
          />
        </button>

        {showPrivacyInfo && (
          <div className="bg-light-surface-container-low px-5 py-4 text-[12.5px] text-light-outline leading-relaxed">
            Your NEXVIA Parent session is authenticated with a role-scoped JWT. You can view only
            your own linked children, their assigned school bus, real-time bus GPS coordinates,
            assigned route stops, and arrival notifications for {school.name}.
          </div>
        )}
      </section>

      <button
        type="button"
        onClick={onLogout}
        className="min-h-[48px] w-full rounded-2xl bg-light-error-container hover:bg-light-error-container/80 border border-light-error/40 text-light-on-error-container text-[14px] font-bold flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>{t('parent.profile.logout')}</span>
      </button>
    </div>
  );
};

interface ParentEmergencyViewProps {
  school: SchoolConfig;
  activeBus: Bus | null;
  activeDriver: Driver | null;
  activeDevice: GpsDevice | null;
  activeChild: Student | null;
  onBack: () => void;
  onCopySuccess: (msg: string) => void;
  onNavigate: (screen: ParentScreenId) => void;
}

export const ParentEmergencyView: React.FC<ParentEmergencyViewProps> = ({
  school,
  activeBus,
  activeDriver,
  activeDevice,
  activeChild,
  onBack,
  onCopySuccess,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const authorizedList = (school.authorizedCallNumbers || '')
    .split(/[\n,;]+/)
    .map((v) => v.trim())
    .filter(Boolean);

  const handleCopyLocation = async () => {
    const coords =
      activeDevice && activeDevice.lat !== null && activeDevice.lng !== null
        ? `${activeDevice.lat.toFixed(5)}, ${activeDevice.lng.toFixed(5)} (${activeDevice.status} · ${activeDevice.lastUpdate})`
        : 'GPS coordinates currently offline';
    const summary = `NEXVIA Parent Support Info\nSchool: ${school.name}\nStudent: ${
      activeChild?.name || 'N/A'
    }\nBus: ${activeBus?.reg || 'N/A'}\nLast GPS: ${coords}`;
    try {
      await navigator.clipboard.writeText(summary);
      onCopySuccess('Copied bus & student summary to clipboard.');
    } catch {
      onCopySuccess('Copy unavailable in this browser.');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant px-4 py-3 flex items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to profile"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-light-surface-container text-light-on-surface flex items-center justify-center transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-light-on-surface">{t('parent.emergency.title')}</h1>
            <p className="text-[12px] text-light-outline">{school.name}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('live-tracking')}
          className="min-h-[42px] px-3.5 rounded-xl bg-light-primary hover:bg-light-primary-container text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          <Navigation className="w-4 h-4" />
          <span>{t('parent.emergency.liveMap')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* School Transport Desk */}
        <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm flex flex-col gap-3">
          <div className="flex items-center gap-2 text-light-on-surface">
            <SchoolIcon className="w-5 h-5 text-light-primary" />
            <h2 className="text-[16px] font-bold">{t('parent.emergency.schoolOffice')}</h2>
          </div>
          <div className="text-[13.5px] font-semibold text-light-on-surface">{school.name}</div>
          <p className="text-[12.5px] text-light-outline">{school.address}</p>

          <div className="flex flex-col gap-2 pt-2">
            {school.phone ? (
              <a
                href={`tel:${school.phone}`}
                className="min-h-[46px] px-4 rounded-xl bg-[#002550] dark:bg-light-primary hover:opacity-90 text-white text-[13px] font-bold inline-flex items-center justify-center gap-2 transition-opacity"
              >
                <Phone className="w-4 h-4" />
                <span>Call School Desk ({school.phone})</span>
              </a>
            ) : (
              <div className="text-[12.5px] text-light-outline">School phone not configured.</div>
            )}

            {school.email && (
              <a
                href={`mailto:${school.email}`}
                className="min-h-[44px] px-4 rounded-xl bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Mail className="w-4 h-4 text-light-primary" />
                <span>Email {school.email}</span>
              </a>
            )}
          </div>
        </section>

        {/* Assigned Bus & Driver Contact */}
        <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm flex flex-col gap-3">
          <div className="flex items-center gap-2 text-light-on-surface">
            <Users className="w-5 h-5 text-success" />
            <h2 className="text-[16px] font-bold">{t('parent.emergency.assignedDriver')}</h2>
          </div>
          <div className="text-[13.5px] font-semibold text-light-on-surface">
            {activeDriver?.name || 'Driver Assignment Pending'}
          </div>
          <div className="text-[12.5px] text-light-outline">
            Bus: <strong className="font-mono text-light-on-surface">{activeBus?.reg || '—'}</strong>
            {activeChild ? ` · Student: ${activeChild.name}` : ''}
          </div>

          <div className="flex flex-col gap-2 pt-2">
            {activeDriver?.phone ? (
              <a
                href={`tel:${activeDriver.phone}`}
                className="min-h-[46px] px-4 rounded-xl bg-success hover:opacity-90 text-white text-[13px] font-bold inline-flex items-center justify-center gap-2 transition-opacity"
              >
                <Phone className="w-4 h-4" />
                <span>Call Driver ({activeDriver.phone})</span>
              </a>
            ) : (
              <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-3 text-[12.5px] text-light-outline">
                Direct driver phone number is not listed. Use the School Transport Desk button.
              </div>
            )}

            <button
              type="button"
              onClick={handleCopyLocation}
              className="min-h-[44px] px-4 rounded-xl bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Copy className="w-4 h-4 text-light-primary" />
              <span>Copy Live Bus Info &amp; Coordinates</span>
            </button>
          </div>
        </section>
      </div>

      {authorizedList.length > 0 && (
        <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 shadow-sm">
          <h3 className="text-[14px] font-bold uppercase tracking-wider text-light-outline mb-3">
            Authorized Transport Emergency Numbers
          </h3>
          <div className="flex flex-wrap gap-2.5">
            {authorizedList.map((num) => (
              <a
                key={num}
                href={`tel:${num}`}
                className="min-h-[42px] px-4 rounded-xl bg-light-error-container hover:bg-light-error-container/80 border border-light-error/40 text-light-on-error-container font-mono text-[13px] font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{num}</span>
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
