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
      <div className="bg-white rounded-2xl border border-[#E2E8F0] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to dashboard"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-[#EFF4FF] text-[#0B1C30] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[19px] font-bold text-[#0B1C30]">{t('parent.alerts.title')}</h1>
            <p className="text-[12px] text-[#64748B] tabular-nums">
              {unreadCount} unread update{unreadCount === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRequestPush}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#F4F7FC] hover:bg-[#EFF4FF] border border-[#DCE9FF] text-[#002550] text-[12px] font-bold inline-flex items-center gap-1.5"
          >
            <BellRing className="w-4 h-4 text-[#2563EB]" />
            <span>{t('parent.alerts.enablePush')}</span>
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#002550] hover:bg-[#123B70] text-white text-[12px] font-bold"
            >
              {t('parent.alerts.markAllRead')} ({unreadCount})
            </button>
          )}
          {readCount > 0 && (
            <button
              type="button"
              onClick={() => onClearNotifications(true)}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#BA1A1A] text-[12px] font-bold inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Read ({readCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="grid grid-cols-3 gap-2 bg-[#EFF4FF] p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`min-h-[44px] rounded-xl text-[12.5px] font-bold transition-colors ${
            filter === 'all'
              ? 'bg-white text-[#002550] shadow-sm'
              : 'text-[#43474F] hover:text-[#002550]'
          }`}
        >
          {t('parent.alerts.all')}
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`min-h-[44px] rounded-xl text-[12.5px] font-bold transition-colors tabular-nums ${
            filter === 'unread'
              ? 'bg-white text-[#002550] shadow-sm'
              : 'text-[#43474F] hover:text-[#002550]'
          }`}
        >
          {t('parent.alerts.unread')} ({unreadCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('emergencies')}
          className={`min-h-[44px] rounded-xl text-[12.5px] font-bold transition-colors ${
            filter === 'emergencies'
              ? 'bg-white text-[#002550] shadow-sm'
              : 'text-[#43474F] hover:text-[#002550]'
          }`}
        >
          {t('parent.alerts.emergencies')}
        </button>
      </div>

      {/* Notifications List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center flex flex-col items-center gap-2 text-[#64748B]">
          <Bell className="w-8 h-8 text-[#94A3B8]" />
          <div className="text-[15px] font-bold text-[#0B1C30]">{t('parent.alerts.empty')}</div>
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
                className={`bg-white rounded-2xl border p-4 shadow-sm flex items-start gap-3.5 transition-opacity ${
                  n.read ? 'border-[#E2E8F0] opacity-75' : 'border-[#BFDBFE]'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isWarning
                      ? 'bg-[#FEF2F2] text-[#BA1A1A]'
                      : isApproaching
                      ? 'bg-[#FFF7ED] text-[#D97706]'
                      : n.type === 'stop'
                      ? 'bg-[#ECFDF5] text-[#10B981]'
                      : 'bg-[#EFF4FF] text-[#2563EB]'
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
                          ? 'text-[#BA1A1A]'
                          : isApproaching
                          ? 'text-[#D97706]'
                          : n.type === 'stop'
                          ? 'text-[#059669]'
                          : 'text-[#2563EB]'
                      }`}
                    >
                      {getNotificationCategoryLabel(n)}
                    </span>
                    <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                      {n.timestamp}
                    </span>
                  </div>

                  <h2 className="text-[15px] font-bold text-[#0B1C30] mt-0.5">{n.title}</h2>
                  <p className="text-[13px] text-[#43474F] mt-1">{n.message}</p>

                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-[#64748B]">
                    {student && (
                      <span>
                        Student: <strong className="text-[#0B1C30]">{student.name}</strong>
                      </span>
                    )}
                    {n.busReg && (
                      <span>
                        Bus: <strong className="font-mono text-[#0B1C30]">{n.busReg}</strong>
                      </span>
                    )}
                    {n.busLocationText && (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                        <MapPin className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>{n.busLocationText}</span>
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() => onMarkRead(n.id)}
                        className="min-h-[38px] px-3 rounded-lg bg-[#EFF4FF] hover:bg-[#DBEAFE] text-[#002550] text-[12px] font-bold inline-flex items-center gap-1.5"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{t('parent.alerts.acknowledge')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete alert: ${n.title}`}
                      onClick={() => onDeleteNotification(n.id)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#BA1A1A] text-[12px] font-bold inline-flex items-center gap-1.5"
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
      <section className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm flex flex-col gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            {t('parent.profile.schoolInfo')}
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-[15px] font-bold text-[#002550]">
            <SchoolIcon className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>{school.name}</span>
          </div>
          <p className="text-[12.5px] text-[#64748B] mt-0.5">{school.address}</p>
        </div>

        <div className="border-t border-[#F1F5F9] pt-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] mb-2.5">
            {t('parent.profile.children')}
          </div>
          {students.length === 0 ? (
            <p className="text-[13px] text-[#64748B]">No children linked yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {students.map((stu) => {
                const bus = buses.find((b) => b.id === stu.busId);
                return (
                  <button
                    key={stu.id}
                    type="button"
                    onClick={() => onSelectChildProfile(stu)}
                    className="w-full min-h-[56px] rounded-xl bg-[#F8FAFF] hover:bg-[#EFF4FF] border border-[#E2E8F0] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-[#DCE9FF] text-[#123B70] text-[12px] font-bold flex items-center justify-center shrink-0">
                        {getInitials(stu.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[14px] font-bold text-[#0B1C30] truncate">
                          {stu.name}
                        </div>
                        <div className="text-[12px] text-[#64748B] truncate">
                          {stu.className} · {bus ? bus.reg : 'Unassigned'}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* App Language Selection Card */}
      <section className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EFF4FF] text-[#2563EB] flex items-center justify-center shrink-0">
            <Languages className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-bold text-[#0B1C30]">{t('lang.appLanguage')}</div>
            <div className="text-[12px] text-[#64748B]">{t('lang.subtitle')}</div>
          </div>
        </div>
        <LanguageSelector variant="card" />
      </section>

      {/* Action Rows */}
      <section className="bg-white rounded-2xl border border-[#E2E8F0] divide-y divide-[#F1F5F9] shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPrefsDrawer((v) => !v)}
          className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFF] transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EFF4FF] text-[#2563EB] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-[#0B1C30]">{t('parent.profile.notifPrefs')}</div>
              <div className="text-[12px] text-[#64748B] truncate">
                {t('parent.profile.notifPrefsSub')}
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${
              showPrefsDrawer ? 'rotate-90' : ''
            }`}
          />
        </button>

        {showPrefsDrawer && (
          <div className="bg-[#F8FAFF] px-5 py-4 flex flex-col gap-3 text-[13px]">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-white border border-[#E2E8F0] p-3">
                <div className="text-[11px] font-semibold text-[#64748B]">In-App Alerts</div>
                <div className="font-bold text-[#0B1C30] mt-0.5">
                  {parent?.inAppAlertsEnabled !== false ? 'Enabled' : 'Disabled'}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-[#E2E8F0] p-3">
                <div className="text-[11px] font-semibold text-[#64748B]">Push Alerts</div>
                <div className="font-bold text-[#0B1C30] mt-0.5">
                  {parent?.pushAlertsEnabled ? 'Enabled' : 'Standard'}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-[#E2E8F0] p-3">
                <div className="text-[11px] font-semibold text-[#64748B]">Voice Call Consent</div>
                <div className="font-bold text-[#0B1C30] mt-0.5">
                  {parent?.callConsent ? 'Authorized' : 'Disabled'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onRequestPush}
                className="min-h-[42px] px-4 rounded-xl bg-[#2563EB] text-white text-[12.5px] font-bold inline-flex items-center gap-1.5"
              >
                <BellRing className="w-4 h-4" />
                <span>Enable Browser Push Notifications</span>
              </button>
              {updateEmailHref && (
                <a
                  href={updateEmailHref}
                  className="min-h-[42px] px-4 rounded-xl bg-white border border-[#E2E8F0] text-[#002550] text-[12.5px] font-bold inline-flex items-center gap-1.5"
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
          className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFF] transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EFF4FF] text-[#123B70] flex items-center justify-center shrink-0">
              <Headset className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-[#0B1C30]">
                {t('parent.profile.contactEmergency')}
              </div>
              <div className="text-[12px] text-[#64748B] truncate">
                {t('parent.profile.contactEmergencySub')}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setShowPrivacyInfo((v) => !v)}
          className="w-full min-h-[60px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFF] transition-colors"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#EFF4FF] text-[#10B981] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold text-[#0B1C30]">{t('parent.profile.privacySafety')}</div>
              <div className="text-[12px] text-[#64748B] truncate">
                {t('parent.profile.privacySafetySub')}
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${
              showPrivacyInfo ? 'rotate-90' : ''
            }`}
          />
        </button>

        {showPrivacyInfo && (
          <div className="bg-[#F8FAFF] px-5 py-4 text-[12.5px] text-[#43474F] leading-relaxed">
            Your NEXVIA Parent session is authenticated with a role-scoped JWT. You can view only
            your own linked children, their assigned school bus, real-time bus GPS coordinates,
            assigned route stops, and arrival notifications for {school.name}.
          </div>
        )}
      </section>

      <button
        type="button"
        onClick={onLogout}
        className="min-h-[48px] w-full rounded-2xl bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#BA1A1A] text-[14px] font-bold flex items-center justify-center gap-2 transition-colors"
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
      <div className="bg-white rounded-2xl border border-[#E2E8F0] px-4 py-3 flex items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to profile"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-[#EFF4FF] text-[#0B1C30] flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-[#0B1C30]">{t('parent.emergency.title')}</h1>
            <p className="text-[12px] text-[#64748B]">{school.name}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('live-tracking')}
          className="min-h-[42px] px-3.5 rounded-xl bg-[#2563EB] text-white text-[12.5px] font-bold inline-flex items-center gap-1.5"
        >
          <Navigation className="w-4 h-4" />
          <span>{t('parent.emergency.liveMap')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* School Transport Desk */}
        <section className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm flex flex-col gap-3">
          <div className="flex items-center gap-2 text-[#002550]">
            <SchoolIcon className="w-5 h-5 text-[#2563EB]" />
            <h2 className="text-[16px] font-bold">{t('parent.emergency.schoolOffice')}</h2>
          </div>
          <div className="text-[13.5px] font-semibold text-[#0B1C30]">{school.name}</div>
          <p className="text-[12.5px] text-[#64748B]">{school.address}</p>

          <div className="flex flex-col gap-2 pt-2">
            {school.phone ? (
              <a
                href={`tel:${school.phone}`}
                className="min-h-[46px] px-4 rounded-xl bg-[#002550] hover:bg-[#123B70] text-white text-[13px] font-bold inline-flex items-center justify-center gap-2"
              >
                <Phone className="w-4 h-4" />
                <span>Call School Desk ({school.phone})</span>
              </a>
            ) : (
              <div className="text-[12.5px] text-[#64748B]">School phone not configured.</div>
            )}

            {school.email && (
              <a
                href={`mailto:${school.email}`}
                className="min-h-[44px] px-4 rounded-xl bg-[#F4F7FC] hover:bg-[#EFF4FF] border border-[#DCE9FF] text-[#002550] text-[13px] font-semibold inline-flex items-center justify-center gap-2"
              >
                <Mail className="w-4 h-4 text-[#2563EB]" />
                <span>Email {school.email}</span>
              </a>
            )}
          </div>
        </section>

        {/* Assigned Bus & Driver Contact */}
        <section className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm flex flex-col gap-3">
          <div className="flex items-center gap-2 text-[#002550]">
            <Users className="w-5 h-5 text-[#10B981]" />
            <h2 className="text-[16px] font-bold">{t('parent.emergency.assignedDriver')}</h2>
          </div>
          <div className="text-[13.5px] font-semibold text-[#0B1C30]">
            {activeDriver?.name || 'Driver Assignment Pending'}
          </div>
          <div className="text-[12.5px] text-[#64748B]">
            Bus: <strong className="font-mono text-[#0B1C30]">{activeBus?.reg || '—'}</strong>
            {activeChild ? ` · Student: ${activeChild.name}` : ''}
          </div>

          <div className="flex flex-col gap-2 pt-2">
            {activeDriver?.phone ? (
              <a
                href={`tel:${activeDriver.phone}`}
                className="min-h-[46px] px-4 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-[13px] font-bold inline-flex items-center justify-center gap-2"
              >
                <Phone className="w-4 h-4" />
                <span>Call Driver ({activeDriver.phone})</span>
              </a>
            ) : (
              <div className="rounded-xl bg-[#F8FAFF] border border-[#E2E8F0] p-3 text-[12.5px] text-[#64748B]">
                Direct driver phone number is not listed. Use the School Transport Desk button.
              </div>
            )}

            <button
              type="button"
              onClick={handleCopyLocation}
              className="min-h-[44px] px-4 rounded-xl bg-[#F4F7FC] hover:bg-[#EFF4FF] border border-[#DCE9FF] text-[#002550] text-[13px] font-semibold inline-flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4 text-[#2563EB]" />
              <span>Copy Live Bus Info &amp; Coordinates</span>
            </button>
          </div>
        </section>
      </div>

      {authorizedList.length > 0 && (
        <section className="bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-sm">
          <h3 className="text-[14px] font-bold uppercase tracking-wider text-[#64748B] mb-3">
            Authorized Transport Emergency Numbers
          </h3>
          <div className="flex flex-wrap gap-2.5">
            {authorizedList.map((num) => (
              <a
                key={num}
                href={`tel:${num}`}
                className="min-h-[42px] px-4 rounded-xl bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#BA1A1A] font-mono text-[13px] font-bold inline-flex items-center gap-2"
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
