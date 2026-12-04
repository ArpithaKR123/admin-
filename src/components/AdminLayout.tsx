import React, { useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { useLanguage } from '../context/LanguageContext';
import { LanguageSelector } from './LanguageSelector';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeToggle } from './ThemeToggle';
import { ThemedPageBackdrop } from './ThemedPageBackdrop';
import { PageId } from '../types/fleet';
import {
  LayoutDashboard,
  School as SchoolIcon,
  Map as MapIcon,
  Bus as BusIcon,
  IdCard,
  Satellite,
  Route as RouteIcon,
  MapPin,
  Clock,
  Users,
  UserCheck,
  Bell,
  BarChart3,
  Settings as SettingsIcon,
  LogOut,
  Menu,
  X,
  Compass,
  Cloud,
  CloudOff,
  Wifi,
  WifiOff,
} from 'lucide-react';

interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export const AdminLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    state,
    user,
    socketConnected,
    cloudSyncConnected,
    cloudSyncBusy,
    cloudSyncEmail,
    cloudSyncError,
    connectCloudSync,
    currentPage,
    setCurrentPage,
    logout,
    toastMessage,
    dismissToast,
    urgentAlert,
    dismissUrgentAlert,
    onlineAlert,
    dismissOnlineAlert,
    setSelectedBusId,
  } = useFleet();
  const { t } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  if (!state) return null;

  const unreadCount = state.notifications.filter((n) => !n.read).length;

  const navItems: NavItem[] = [
    { id: 'dashboard', label: t('admin.nav.dashboard'), icon: LayoutDashboard },
    { id: 'school-settings', label: t('admin.nav.schoolSettings'), icon: SchoolIcon },
    { id: 'live-tracking', label: t('admin.nav.liveTracking'), icon: MapIcon },
    { id: 'buses', label: t('admin.nav.buses'), icon: BusIcon },
    { id: 'drivers', label: t('admin.nav.drivers'), icon: IdCard },
    { id: 'gps-devices', label: t('admin.nav.gpsDevices'), icon: Satellite },
    { id: 'routes', label: t('admin.nav.routes'), icon: RouteIcon },
    { id: 'bus-stops', label: t('admin.nav.busStops'), icon: MapPin },
    { id: 'trips', label: t('admin.nav.trips'), icon: Clock },
    { id: 'students', label: t('admin.nav.students'), icon: Users },
    { id: 'parents', label: t('admin.nav.parents'), icon: UserCheck },
    { id: 'notifications', label: t('admin.nav.notifications'), icon: Bell, badge: unreadCount },
    { id: 'reports', label: t('admin.nav.reports'), icon: BarChart3 },
    { id: 'settings', label: t('admin.nav.settings'), icon: SettingsIcon },
  ];

  const handleNavigate = (id: PageId) => {
    setCurrentPage(id);
    setMobileMenuOpen(false);
  };

  const displayName = user?.name || 'School Administrator';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="relative min-h-screen flex bg-light-background text-light-on-background">
      <ThemedPageBackdrop />

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Persistent Sidebar Styled to Attached Smart School Bus Visual */}
      <aside
        data-nx-sidebar="true"
        className={`${
          mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden lg:flex relative z-10'
        } relative overflow-hidden flex-col w-64 shrink-0 min-h-screen bg-[#051822] text-[#E6F4FA] justify-between border-r border-[#17465C] shadow-lg`}
      >
        <div className="absolute inset-0 pointer-events-none select-none" aria-hidden="true">
          <img
            src="/assets/aistudio/30e0526855959f629396058ac463bc26_934b48df.jpg"
            alt=""
            className="w-full h-full object-cover object-center opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#04141D]/92 via-[#07212F]/82 to-[#031018]/94" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_45%,rgba(56,189,248,0.12),transparent_65%)]" />
        </div>

        <div className="relative z-10 flex flex-col gap-4 p-4 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 px-2 py-2 border-b border-[#38BDF8]/20">
            <button
              type="button"
              onClick={() => handleNavigate('welcome')}
              className="flex items-center gap-2.5 text-left hover:opacity-90 transition-opacity"
            >
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#F59E0B] to-[#D97706] text-[#04141D] flex items-center justify-center shrink-0 shadow-[0_0_14px_rgba(245,158,11,0.35)] border border-[#FDE68A]/50">
                <BusIcon className="w-5 h-5" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-[18px] font-bold leading-tight text-white tracking-tight">
                  NEXVIA
                </span>
                <span className="font-label text-[11px] font-semibold text-[#7DD3FC]">
                  {t('admin.subtitle')}
                </span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              className="lg:hidden p-1.5 rounded hover:bg-white/10 text-[#BAE6FD]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav aria-label="Admin Navigation" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left transition-all duration-150 ${
                    isActive
                      ? 'bg-gradient-to-r from-[#0B2942]/95 via-[#092136]/95 to-[#061524]/95 text-[#FDE68A] border border-[#F59E0B]/75 font-semibold shadow-[0_0_16px_rgba(56,189,248,0.18)]'
                      : 'text-[#D6ECF7]/90 border border-transparent hover:bg-[#0D3247]/70 hover:border-[#38BDF8]/30 hover:text-white font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 ${
                        isActive ? 'text-[#FBBF24]' : 'text-[#7DD3FC]'
                      }`}
                    />
                    <span className="text-[14px] truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full tabular-nums text-[11px] font-semibold ${
                        isActive
                          ? 'bg-[#F59E0B] text-[#04141D]'
                          : 'bg-light-error text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="relative z-10 p-4 border-t border-[#38BDF8]/20 bg-[#031018]/65 backdrop-blur-xs flex flex-col gap-1">
          <button
            type="button"
            onClick={() => handleNavigate('welcome')}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left text-[#D6ECF7] hover:bg-[#0D3247]/70 hover:text-white transition-colors text-[14px] font-medium"
          >
            <Compass className="w-[18px] h-[18px] shrink-0 text-[#7DD3FC]" />
            <span>{t('admin.platformOverview')}</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left text-[#FECACA] hover:bg-red-950/60 hover:text-white transition-colors text-[14px] font-medium"
          >
            <LogOut className="w-[18px] h-[18px] shrink-0 text-[#FCA5A5]" />
            <span>{t('admin.logout')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        <header className="bg-light-surface border-b border-light-outline-variant px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sm:gap-4 sticky top-0 z-20 shadow-2xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface text-light-on-surface"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <SchoolIcon className="w-4 h-4 text-light-primary shrink-0" />
              <div className="flex flex-col min-w-0">
                <span className="font-title text-[14px] font-semibold text-light-on-surface truncate">
                  {state.school.name}
                </span>
                <span className="font-mono text-[11px] text-light-outline tabular-nums truncate">
                  Alert Radius: {state.school.alertRadiusMeters}m · {state.school.lat.toFixed(4)},{' '}
                  {state.school.lng.toFixed(4)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
            <ThemeToggle variant="header" />
            <PWAInstallButton variant="header" />
            <LanguageSelector variant="header" />

            {cloudSyncConnected ? (
              <span
                title={`Saved to Cloud Firestore (${cloudSyncEmail || 'Google Admin'})`}
                className="hidden md:inline-flex items-center gap-1.5 text-[12px] font-semibold text-success"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{cloudSyncBusy ? t('admin.syncingCloud') : t('admin.cloudSaved')}</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={cloudSyncBusy}
                onClick={() => void connectCloudSync()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-primary/35 bg-light-secondary-container/45 text-light-on-secondary-container hover:bg-light-secondary-container/75 text-[12px] font-semibold transition-colors disabled:opacity-60"
              >
                <CloudOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {cloudSyncBusy ? t('admin.connecting') : t('admin.enableCloudSync')}
                </span>
              </button>
            )}

            <span
              className={`hidden sm:inline-flex items-center gap-1.5 text-[12px] font-semibold ${
                socketConnected ? 'text-success' : 'text-light-error'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-success' : 'bg-light-error'}`}
                aria-hidden="true"
              />
              <span>{socketConnected ? t('admin.socketConnected') : 'Server Disconnected'}</span>
            </span>

            <div className="flex items-center gap-2.5 pl-2.5 sm:pl-3 border-l border-light-outline-variant">
              <div className="w-8 h-8 rounded-full bg-light-primary text-white flex items-center justify-center text-[12px] font-semibold">
                {initials}
              </div>
              <div className="hidden sm:flex flex-col leading-tight">
                <span className="text-[13px] font-semibold text-light-on-surface">
                  {displayName}
                </span>
                <span className="text-[11px] text-light-outline">{t('admin.systemAdmin')}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-6 flex flex-col gap-6 max-w-[1600px] w-full mx-auto">
          {!cloudSyncConnected && !bannerDismissed && (
            <div
              className={`rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3 border shadow-xs ${
                cloudSyncError
                  ? 'bg-light-error-container border-light-error/40 text-light-on-error-container'
                  : 'bg-warning-container border-warning/40 text-on-warning-container'
              }`}
            >
              <div className="flex items-center gap-2.5 text-[13px]">
                <Cloud
                  className={`w-4 h-4 shrink-0 ${
                    cloudSyncError ? 'text-light-error' : 'text-warning'
                  }`}
                />
                <span>
                  {cloudSyncError
                    ? cloudSyncError
                    : 'Connect Google Cloud Sync once to permanently save and auto-restore your school, buses, drivers, students, parents, and routes across restarts.'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={cloudSyncBusy}
                  onClick={() => void connectCloudSync()}
                  className="px-3 py-1.5 rounded bg-light-primary hover:bg-light-primary-container text-white text-[12px] font-semibold disabled:opacity-60"
                >
                  {cloudSyncBusy
                    ? t('admin.connecting')
                    : cloudSyncError
                    ? t('admin.retryCloudSync')
                    : t('admin.saveToCloud')}
                </button>
                <button
                  type="button"
                  onClick={() => setBannerDismissed(true)}
                  aria-label="Dismiss cloud sync reminder"
                  className="p-1 opacity-75 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile App Bottom Tab Bar for Admin Console */}
      <nav
        aria-label="Admin mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-light-surface/95 backdrop-blur-xl border-t border-light-outline-variant shadow-[0_-6px_24px_rgba(15,39,68,0.12)] app-safe-bottom"
      >
        <div className="max-w-lg mx-auto h-16 px-2 grid grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              currentPage === 'dashboard'
                ? 'text-light-primary font-bold'
                : 'text-light-outline font-medium'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10.5px] leading-none truncate">{t('admin.nav.dashboard')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('live-tracking')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              currentPage === 'live-tracking'
                ? 'text-light-primary font-bold'
                : 'text-light-outline font-medium'
            }`}
          >
            <MapIcon className="w-5 h-5" />
            <span className="text-[10.5px] leading-none truncate">Live Map</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('trips')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              currentPage === 'trips'
                ? 'text-light-primary font-bold'
                : 'text-light-outline font-medium'
            }`}
          >
            <Clock className="w-5 h-5" />
            <span className="text-[10.5px] leading-none truncate">{t('admin.nav.trips')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('notifications')}
            className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              currentPage === 'notifications'
                ? 'text-light-primary font-bold'
                : 'text-light-outline font-medium'
            }`}
          >
            <div className="relative">
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-light-error text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </div>
            <span className="text-[10.5px] leading-none truncate">Alerts</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
              mobileMenuOpen
                ? 'text-light-primary font-bold'
                : 'text-light-outline font-medium'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10.5px] leading-none truncate">More</span>
          </button>
        </div>
      </nav>

      {urgentAlert && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-50 bg-light-error-container text-light-on-error-container px-4 py-3.5 rounded-lg shadow-xl border-2 border-light-error max-w-md w-[calc(100vw-2rem)] sm:w-auto flex items-start gap-3"
        >
          <div className="w-8 h-8 rounded-md bg-light-error/15 text-light-error flex items-center justify-center shrink-0 mt-0.5">
            <WifiOff className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <p className="font-title text-[13px] font-bold leading-snug">
                {urgentAlert.title}
              </p>
              <button
                type="button"
                onClick={dismissUrgentAlert}
                aria-label="Dismiss offline location alert"
                className="p-0.5 rounded text-light-on-error-container/80 hover:bg-light-error/15 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[12.5px] opacity-90 mt-1 leading-relaxed">
              {urgentAlert.message}
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  handleNavigate('notifications');
                  dismissUrgentAlert();
                }}
                className="px-2.5 py-1 rounded bg-light-error text-white text-[12px] font-semibold hover:opacity-95"
              >
                Open Alerts
              </button>
              <button
                type="button"
                onClick={dismissUrgentAlert}
                className="px-2.5 py-1 rounded border border-light-error/40 bg-light-surface text-light-on-surface text-[12px] font-medium hover:bg-light-surface-container"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {onlineAlert && !urgentAlert && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-50 bg-success-container text-on-success-container px-4 py-3.5 rounded-lg shadow-xl border-2 border-success max-w-md w-[calc(100vw-2rem)] sm:w-auto flex items-start gap-3"
        >
          <div className="w-8 h-8 rounded-md bg-success/15 text-success flex items-center justify-center shrink-0 mt-0.5">
            <Wifi className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <p className="font-title text-[13px] font-bold leading-snug">
                {onlineAlert.title}
              </p>
              <button
                type="button"
                onClick={dismissOnlineAlert}
                aria-label="Dismiss online location notification"
                className="p-0.5 rounded text-on-success-container/80 hover:bg-success/15 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[12.5px] opacity-90 mt-1 leading-relaxed">
              {onlineAlert.message}
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (onlineAlert.busId) setSelectedBusId(onlineAlert.busId);
                  handleNavigate('live-tracking');
                  dismissOnlineAlert();
                }}
                className="px-2.5 py-1 rounded bg-success text-white text-[12px] font-semibold hover:opacity-95"
              >
                Live Map
              </button>
              <button
                type="button"
                onClick={() => {
                  handleNavigate('notifications');
                  dismissOnlineAlert();
                }}
                className="px-2.5 py-1 rounded border border-success/40 bg-light-surface text-light-on-surface text-[12px] font-medium hover:bg-light-surface-container"
              >
                Open Alerts
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && !urgentAlert && !onlineAlert && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-50 bg-[#172033] dark:bg-light-surface text-[#F9FAFB] px-4 py-2.5 rounded-md shadow-lg border border-light-outline-variant text-[13px] font-medium max-w-md flex items-center gap-3"
        >
          <span className="flex-1">{toastMessage}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="p-0.5 rounded hover:bg-white/15 text-white/80 hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
