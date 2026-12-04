import React from 'react';
import {
  Home,
  Users,
  MapPin,
  Bell,
  User,
  Bus as BusIcon,
  LogOut,
  Radio,
} from 'lucide-react';
import type { Student } from '../../types/fleet';
import type { ParentScreenId } from './parentTypes';
import { useLanguage, type TranslationKey } from '../../context/LanguageContext';
import { LanguageSelector } from '../LanguageSelector';
import { PWAInstallButton } from '../PWAInstallButton';
import { ThemeToggle } from '../ThemeToggle';

interface ParentBottomNavProps {
  activeScreen: ParentScreenId;
  onSelectScreen: (screen: ParentScreenId) => void;
  unreadCount: number;
  isLiveGpsOnline: boolean;
}

export const ParentBottomNav: React.FC<ParentBottomNavProps> = ({
  activeScreen,
  onSelectScreen,
  unreadCount,
  isLiveGpsOnline,
}) => {
  const { t } = useLanguage();
  const isHomeActive = activeScreen === 'dashboard' || activeScreen === 'splash';
  const isChildrenActive = activeScreen === 'children' || activeScreen === 'child-profile';
  const isTrackActive = activeScreen === 'live-tracking';
  const isAlertsActive = activeScreen === 'notifications';
  const isProfileActive =
    activeScreen === 'profile' ||
    activeScreen === 'emergency' ||
    activeScreen === 'trip-details' ||
    activeScreen === 'trip-history' ||
    activeScreen === 'attendance';

  return (
    <nav
      aria-label="Parent mobile navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-light-surface/95 backdrop-blur-xl border-t border-light-outline-variant shadow-[0_-6px_24px_rgba(18,59,112,0.08)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.4)] app-safe-bottom"
    >
      <div className="max-w-lg mx-auto h-16 px-2 grid grid-cols-5 items-center">
        <button
          type="button"
          onClick={() => onSelectScreen('dashboard')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
            isHomeActive ? 'text-light-primary font-bold' : 'text-light-outline font-medium'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="text-[11px] leading-none">{t('parent.nav.home')}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectScreen('children')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
            isChildrenActive ? 'text-light-primary font-bold' : 'text-light-outline font-medium'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-[11px] leading-none">{t('parent.nav.children')}</span>
        </button>

        <div className="relative flex flex-col items-center justify-center -mt-4">
          <button
            type="button"
            aria-label={t('parent.screen.liveTracking')}
            onClick={() => onSelectScreen('live-tracking')}
            className={`relative w-12 h-12 rounded-full flex items-center justify-center text-white shadow-[0_8px_20px_rgba(37,99,235,0.38)] transition-transform active:scale-95 ${
              isTrackActive
                ? 'bg-[#002550] dark:bg-light-primary ring-4 ring-light-primary/25'
                : 'bg-light-primary hover:bg-light-primary-container'
            }`}
          >
            {isLiveGpsOnline && (
              <span className="absolute inset-0 rounded-full bg-[#60A5FA] animate-ping opacity-30 pointer-events-none" />
            )}
            <MapPin className="w-5 h-5 relative z-10" />
          </button>
          <span
            className={`text-[10.5px] leading-none mt-1 ${
              isTrackActive ? 'text-light-primary font-bold' : 'text-light-outline font-semibold'
            }`}
          >
            {t('parent.nav.liveTrack')}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSelectScreen('notifications')}
          className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
            isAlertsActive ? 'text-light-primary font-bold' : 'text-light-outline font-medium'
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
          <span className="text-[11px] leading-none">{t('parent.nav.alerts')}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectScreen('profile')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors ${
            isProfileActive ? 'text-light-primary font-bold' : 'text-light-outline font-medium'
          }`}
        >
          <User className="w-5 h-5" />
          <span className="text-[11px] leading-none">{t('parent.nav.profile')}</span>
        </button>
      </div>
    </nav>
  );
};

interface ParentDesktopSidebarProps {
  activeScreen: ParentScreenId;
  onSelectScreen: (screen: ParentScreenId) => void;
  schoolName: string;
  students: Student[];
  activeChildId: number | null;
  activeBusReg: string | null;
  onSelectChild: (student: Student) => void;
  socketConnected: boolean;
  isLiveGpsOnline: boolean;
  unreadCount: number;
  onLogout: () => void;
}

const SCREEN_LINKS: Array<{ id: ParentScreenId; num: string; labelKey: TranslationKey }> = [
  { id: 'splash', num: '01.', labelKey: 'parent.screen.splash' },
  { id: 'dashboard', num: '02.', labelKey: 'parent.screen.dashboard' },
  { id: 'live-tracking', num: '03.', labelKey: 'parent.screen.liveTracking' },
  { id: 'children', num: '04.', labelKey: 'parent.screen.children' },
  { id: 'child-profile', num: '05.', labelKey: 'parent.screen.childProfile' },
  { id: 'trip-details', num: '06.', labelKey: 'parent.screen.tripDetails' },
  { id: 'attendance', num: '07.', labelKey: 'parent.screen.attendance' },
  { id: 'notifications', num: '08.', labelKey: 'parent.screen.notifications' },
  { id: 'trip-history', num: '09.', labelKey: 'parent.screen.tripHistory' },
  { id: 'profile', num: '10.', labelKey: 'parent.screen.profile' },
  { id: 'emergency', num: '11.', labelKey: 'parent.screen.emergency' },
];

export const ParentDesktopSidebar: React.FC<ParentDesktopSidebarProps> = ({
  activeScreen,
  onSelectScreen,
  schoolName,
  students,
  activeChildId,
  activeBusReg,
  onSelectChild,
  socketConnected,
  isLiveGpsOnline,
  unreadCount,
  onLogout,
}) => {
  const { t } = useLanguage();
  const activeChild = students.find((s) => s.id === activeChildId) || students[0] || null;

  return (
    <aside
      aria-label="Parent Portal navigation"
      className="hidden lg:flex flex-col w-[330px] shrink-0 sticky top-6 self-start bg-light-surface rounded-3xl border border-light-outline-variant shadow-[0_8px_24px_rgba(18,59,112,0.06)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.35)] p-5 gap-5"
    >
      {/* Brand Header */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold tracking-wider uppercase text-light-primary">
            {t('parent.portalLabel')}
          </span>
          <div className="flex items-center gap-1.5">
            <ThemeToggle variant="parent" />
            <LanguageSelector variant="parent-pill" />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[20px] font-bold text-light-on-surface leading-tight">
            {t('parent.appTitle')}
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-light-outline">
            <BusIcon className="w-3.5 h-3.5 text-light-primary" />
            <span>NEXVIA</span>
          </span>
        </div>
        <p className="text-[12.5px] text-light-outline leading-snug">
          Live student transit tracking and guardian notifications for {schoolName}.
        </p>
      </div>

      {/* Screen Switcher Grid */}
      <div>
        <div className="text-[10.5px] font-bold uppercase tracking-wider text-light-outline mb-2">
          {t('parent.screensLabel')}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {SCREEN_LINKS.map((item) => {
            const isActive = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectScreen(item.id)}
                className={`min-h-[42px] px-2.5 py-2 rounded-xl text-left text-[12px] font-semibold transition-colors flex items-center justify-between gap-1 border ${
                  isActive
                    ? 'bg-[#002550] dark:bg-light-primary text-white border-[#002550] dark:border-light-primary shadow-sm'
                    : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:bg-light-surface-container hover:border-light-primary/40'
                }`}
              >
                <span className="truncate">
                  <span className={`mr-1 font-mono text-[10.5px] ${isActive ? 'text-blue-200' : 'text-light-outline'}`}>
                    {item.num}
                  </span>
                  {t(item.labelKey)}
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      isActive ? 'bg-white text-[#002550]' : 'bg-light-error text-white'
                    }`}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Telemetry Source Box */}
      <div className="rounded-2xl bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-light-outline">
            Live Telemetry Source
          </span>
          <Radio className={`w-3.5 h-3.5 ${socketConnected ? 'text-success' : 'text-warning'}`} />
        </div>
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-light-outline">Map Engine</span>
          <span className="font-semibold text-light-on-surface">Leaflet · OSM / Satellite</span>
        </div>
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-light-outline">Active Feed</span>
          <span className="font-bold text-[11px] tracking-wide uppercase tabular-nums">
            <span className={socketConnected ? 'text-light-primary' : 'text-warning'}>
              {socketConnected ? 'SOCKET LIVE' : 'RECONNECTING'}
            </span>
            <span className="text-light-outline mx-1">·</span>
            <span className={isLiveGpsOnline ? 'text-success' : 'text-light-error'}>
              {isLiveGpsOnline ? 'GPS ONLINE' : 'GPS OFFLINE'}
            </span>
          </span>
        </div>
        <p className="text-[11px] text-light-outline leading-snug pt-1 border-t border-light-outline-variant">
          Coordinates stream from the bus REAL TRACKER unit via Socket.IO in real time.
        </p>
      </div>

      {/* Active Student Context Switcher */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-light-outline-variant">
        <div className="min-w-0">
          <div className="text-[10.5px] font-semibold text-light-outline">{t('parent.activeStudentContext')}</div>
          <div className="text-[12.5px] font-bold text-light-on-surface truncate">
            {activeChild ? activeChild.name : 'No students linked'}
            {activeBusReg ? ` · ${activeBusReg}` : ''}
          </div>
        </div>
        {students.length > 0 && (
          <div className="flex flex-wrap gap-1.5 justify-end shrink-0">
            {students.map((stu) => {
              const selected = activeChild?.id === stu.id;
              return (
                <button
                  key={stu.id}
                  type="button"
                  onClick={() => onSelectChild(stu)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold transition-colors ${
                    selected
                      ? 'bg-[#002550] dark:bg-light-primary text-white'
                      : 'bg-light-secondary-container text-light-on-secondary-container hover:bg-light-primary/20'
                  }`}
                >
                  {stu.name.split(' ')[0]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <PWAInstallButton variant="parent" label="Install Parent App" />
        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[44px] rounded-xl border border-light-outline-variant bg-light-surface hover:bg-light-error-container/60 hover:border-light-error/40 hover:text-light-error text-light-on-surface text-[12.5px] font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>{t('parent.switchAccountLogout')}</span>
        </button>
      </div>
    </aside>
  );
};
