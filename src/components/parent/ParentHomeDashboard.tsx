import React, { useState } from 'react';
import {
  Bell,
  Bus as BusIcon,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  Navigation,
  Phone,
  ShieldCheck,
  Sparkles,
  Sun,
  Moon,
  ArrowRight,
  FileText,
  Radio,
  Wifi,
} from 'lucide-react';
import type {
  AlertNotification,
  CombinedBusRouteData,
  Parent,
  SchoolConfig,
  SessionUser,
  Student,
} from '../../types/fleet';
import {
  getInitials,
  getTimeGreeting,
  isChildDroppedOffInTrip,
  isChildPickedUpInTrip,
  type ActiveChildContext,
  type ParentScreenId,
} from './parentTypes';
import { useLanguage } from '../../context/LanguageContext';
import parentHeroBusBg from '../../assets/images/parent_hero_bus_bg_1795956628781.jpg';

interface ParentSplashViewProps {
  school: SchoolConfig;
  parent: Parent | null | undefined;
  user: SessionUser;
  socketConnected: boolean;
  onContinue: (target: ParentScreenId) => void;
}

export const ParentSplashView: React.FC<ParentSplashViewProps> = ({
  school,
  parent,
  user,
  socketConnected,
  onContinue,
}) => {
  return (
    <div className="relative rounded-3xl overflow-hidden bg-[#002550] text-white shadow-[0_16px_36px_rgba(18,59,112,0.18)] min-h-[540px] flex flex-col justify-between p-6 sm:p-8">
      <div className="absolute inset-0 pointer-events-none">
        <img
          src="/assets/aistudio/screen_dcc69765.png"
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#002550]/85 via-[#0F2744]/80 to-[#00174B]/95" />
      </div>

      {/* Top Status Badges */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 backdrop-blur-md text-[11px] font-bold tracking-wider uppercase">
          <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
          <span>Safeguard Fleet Network</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-[#D6E3FF]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#93C5FD]" />
          <span>Role-Scoped JWT</span>
        </span>
      </div>

      {/* Center Emblem */}
      <div className="relative z-10 my-8 flex flex-col items-center text-center max-w-md mx-auto">
        <div className="relative w-24 h-24 rounded-full p-1 bg-gradient-to-b from-white/75 to-white/10 shadow-[0_0_32px_rgba(56,189,248,0.3)] mb-5">
          <div className="w-full h-full rounded-full bg-[#072D7C] flex items-center justify-center border border-white/20">
            <BusIcon className="w-11 h-11 text-[#FBBF24]" />
          </div>
          <span className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-[#2563EB] border-2 border-white flex items-center justify-center">
            <CheckCircle2 className="w-4 h-4 text-white" />
          </span>
        </div>

        <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-wider uppercase">
          NEXVIA
        </h1>
        <p className="mt-1 text-[14px] font-semibold text-[#D6E3FF]">
          Smart School Bus Tracking &amp; Child Safety
        </p>
        <p className="mt-2 text-[12.5px] text-white/75">
          Connected to <strong className="text-white">{school.name}</strong> for Guardian{' '}
          <strong className="text-white">{parent?.name || user.name}</strong>.
        </p>
      </div>

      {/* Connection Status Card & CTAs */}
      <div className="relative z-10 max-w-md w-full mx-auto flex flex-col gap-3">
        <div className="rounded-2xl bg-[#1044A3]/60 backdrop-blur-md border border-white/15 p-4">
          <div className="flex items-center justify-between text-[12px] font-bold mb-2">
            <span className="inline-flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  socketConnected ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
                }`}
              />
              <span>
                {socketConnected ? 'Safe Transit Link Established' : 'Synchronizing Live Link...'}
              </span>
            </span>
            <span className="text-[#FBBF24] tabular-nums">{socketConnected ? 'LIVE' : 'SYNC'}</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#00174B]/70 overflow-hidden mb-3">
            <div
              className={`h-full rounded-full ${
                socketConnected
                  ? 'w-full bg-gradient-to-r from-[#F59E0B] to-[#FDE047]'
                  : 'w-2/3 bg-[#38BDF8]'
              }`}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#D6E3FF] border-t border-white/10 pt-2">
            <span className="inline-flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-[#93C5FD]" />
              <span>Real Tracker GPS Sync</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#93C5FD]" />
              <span>Guardian Verified</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onContinue('dashboard')}
            className="min-h-[48px] px-4 rounded-xl bg-white text-[#002550] font-bold text-[13.5px] flex items-center justify-center gap-2 hover:bg-[#EFF4FF] transition-colors"
          >
            <span>Open Dashboard</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onContinue('live-tracking')}
            className="min-h-[48px] px-4 rounded-xl bg-[#2563EB] text-white font-bold text-[13.5px] flex items-center justify-center gap-2 hover:bg-[#1D4ED8] transition-colors"
          >
            <Navigation className="w-4 h-4" />
            <span>Live Bus Map</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface ParentHomeDashboardProps {
  school: SchoolConfig;
  parent: Parent | null | undefined;
  user: SessionUser;
  students: Student[];
  activeContext: ActiveChildContext | null;
  combinedRoute: CombinedBusRouteData | null;
  routeMode: 'pickup' | 'dropoff';
  onChangeRouteMode: (mode: 'pickup' | 'dropoff') => void;
  notifications: AlertNotification[];
  socketConnected: boolean;
  onSelectChild: (student: Student) => void;
  onNavigate: (screen: ParentScreenId) => void;
}

export const ParentHomeDashboard: React.FC<ParentHomeDashboardProps> = ({
  school,
  parent,
  user,
  students,
  activeContext,
  combinedRoute,
  routeMode,
  onChangeRouteMode,
  notifications,
  socketConnected,
  onSelectChild,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const shiftFilter: 'Morning' | 'Afternoon' = routeMode === 'dropoff' ? 'Afternoon' : 'Morning';

  const guardianName = parent?.name || user.name;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const activeChild = activeContext?.student || null;
  const activeBus = activeContext?.bus || null;
  const activeDriver = activeContext?.driver || null;
  const activeDevice = activeContext?.device || null;
  const activeRoute = activeContext?.route || null;
  const activeStop = activeContext?.stop || null;
  const activeTrip = activeContext?.activeTrip || activeContext?.latestTrip || null;

  const isGpsOnline = Boolean(
    activeDevice &&
      activeDevice.status === 'ONLINE' &&
      activeDevice.lat !== null &&
      activeDevice.lng !== null
  );

  const pickupState = activeChild
    ? isChildPickedUpInTrip(activeChild.id, activeTrip, combinedRoute)
    : { pickedUp: false, pickedUpAt: null };

  const dropOffState = activeChild
    ? isChildDroppedOffInTrip(activeChild.id, activeTrip, combinedRoute)
    : { droppedOff: false, droppedOffAt: null };

  const contactPhone = activeDriver?.phone || school.phone || '';
  const contactLabel = activeDriver?.phone ? t('parent.home.callDriver') : t('parent.home.callSchoolDesk');

  const recentFeed = notifications.slice(0, 4);

  return (
    <div className="flex flex-col gap-5">
      {/* Top Greeting Hero Banner with Child Switcher */}
      <section className="relative rounded-3xl overflow-hidden bg-[#002550] text-white shadow-[0_8px_24px_rgba(18,59,112,0.14)] p-5 sm:p-6">
        <div className="absolute inset-0 pointer-events-none">
          <img
            src={parentHeroBusBg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-75"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#002550]/85 via-[#0F2D59]/60 to-[#002550]/35"
          />
        </div>

        <div className="relative z-10 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-full bg-white/15 border border-white/25 flex items-center justify-center text-[16px] font-bold text-white shrink-0">
                {getInitials(guardianName)}
              </div>
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[#BFDBFE]">
                  {getTimeGreeting()},
                </div>
                <h1 className="text-[20px] sm:text-[22px] font-bold text-white truncate leading-tight">
                  {guardianName}
                </h1>
                <div className="text-[11.5px] text-[#D6E3FF]/85 truncate">
                  {school.name} · {socketConnected ? t('parent.home.liveAlertsConnected') : 'Server Disconnected'}
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-label={`Notifications (${unreadCount} unread)`}
              onClick={() => onNavigate('notifications')}
              className="relative w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white shrink-0 transition-colors"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#BA1A1A] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>

          {/* Child Switcher Pills */}
          {students.length > 0 && (
            <div
              role="tablist"
              aria-label="Select child"
              className="flex items-center gap-2 overflow-x-auto pb-0.5"
            >
              {students.map((stu) => {
                const isSelected = activeChild?.id === stu.id;
                return (
                  <button
                    key={stu.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectChild(stu)}
                    className={`min-h-[44px] shrink-0 flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full text-left transition-colors ${
                      isSelected
                        ? 'bg-white text-[#002550] shadow-md'
                        : 'bg-[#1E3A5F]/85 text-white border border-white/15 hover:bg-[#1E3A5F]'
                    }`}
                  >
                    <span
                      className={`w-7 h-7 rounded-full text-[11px] font-bold flex items-center justify-center ${
                        isSelected ? 'bg-[#EFF4FF] text-[#123B70]' : 'bg-white/15 text-white'
                      }`}
                    >
                      {getInitials(stu.name)}
                    </span>
                    <span className="text-[12.5px] font-semibold whitespace-nowrap">
                      {stu.name.split(' ')[0]} · {stu.className}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {students.length === 0 ? (
        <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-8 text-center flex flex-col items-center gap-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-light-secondary-container text-light-primary flex items-center justify-center">
            <BusIcon className="w-6 h-6" />
          </div>
          <h2 className="text-[17px] font-bold text-light-on-surface">No Students Linked Yet</h2>
          <p className="text-[13px] text-light-outline max-w-md">
            Your parent account is active, but no student records are currently assigned by{' '}
            {school.name}. Contact the school transport office to link your child.
          </p>
          {school.phone && (
            <a
              href={`tel:${school.phone}`}
              className="min-h-[44px] px-4 rounded-xl bg-light-primary hover:bg-light-primary-container text-white text-[13px] font-semibold inline-flex items-center gap-2"
            >
              <Phone className="w-4 h-4" />
              <span>Call School Office ({school.phone})</span>
            </a>
          )}
        </section>
      ) : (
        activeChild && (
          <>
            {/* Active Child Card + Active Journey Card */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              {/* Active Child Card */}
              <section className="xl:col-span-6 bg-light-surface rounded-2xl border border-light-outline-variant shadow-[0_2px_10px_rgba(18,59,112,0.04)] dark:shadow-none p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-14 h-14 rounded-2xl bg-light-secondary-container border border-light-primary/25 text-light-on-secondary-container font-bold text-[18px] flex items-center justify-center shrink-0">
                      {getInitials(activeChild.name)}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-[18px] font-bold text-light-on-surface truncate">
                        {activeChild.name}
                      </h2>
                      <p className="text-[12.5px] text-light-outline truncate">
                        {activeChild.admissionNo} · {activeChild.className}
                      </p>
                      <p className="text-[12px] text-light-outline truncate">{school.name}</p>
                      <div className="mt-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-light-primary">
                        <BusIcon className="w-3.5 h-3.5 text-light-primary" />
                        <span>
                          {activeBus ? activeBus.reg : 'Bus Unassigned'}
                          {activeRoute ? ` · ${activeRoute.shortName}` : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate('child-profile')}
                    className="min-h-[40px] px-2.5 rounded-lg text-[12.5px] font-semibold text-light-primary hover:bg-light-surface-container inline-flex items-center gap-0.5 shrink-0"
                  >
                    <span>{t('parent.nav.profile')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Pickup & Drop-Off Summary Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-light-outline-variant text-center">
                  <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/60 p-2.5">
                    <div className="text-[11px] font-medium text-light-outline">Pickup</div>
                    <div className="mt-0.5 text-[13px] font-bold text-light-on-surface tabular-nums">
                      {activeStop?.pickupTime || t('parent.home.scheduled')}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] font-bold ${
                        pickupState.pickedUp ? 'text-success' : 'text-light-outline'
                      }`}
                    >
                      {pickupState.pickedUp
                        ? `Picked Up${pickupState.pickedUpAt ? ` · ${pickupState.pickedUpAt}` : ''}`
                        : t('parent.home.awaitingPickup')}
                    </div>
                  </div>
                  <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/60 p-2.5">
                    <div className="text-[11px] font-medium text-light-outline">Drop-Off</div>
                    <div className="mt-0.5 text-[13px] font-bold text-light-on-surface tabular-nums">
                      {activeStop?.dropOffTime || 'Afternoon'}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] font-bold ${
                        dropOffState.droppedOff ? 'text-success' : 'text-light-outline'
                      }`}
                    >
                      {dropOffState.droppedOff
                        ? `Dropped Off${dropOffState.droppedOffAt ? ` · ${dropOffState.droppedOffAt}` : ''}`
                        : 'Pending Drop-Off'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/60 p-2.5">
                    <div className="text-[11px] font-medium text-light-outline">{t('parent.home.estArrival')}</div>
                    <div className="mt-0.5 text-[13.5px] font-bold text-light-primary tabular-nums">
                      {isGpsOnline &&
                      activeBus?.etaMinutes !== null &&
                      activeBus?.etaMinutes !== undefined
                        ? `${activeBus.etaMinutes} min`
                        : routeMode === 'pickup' && combinedRoute?.estimatedArrivalTime
                        ? combinedRoute.estimatedArrivalTime
                        : t('parent.home.unavailable')}
                    </div>
                    <div className="mt-0.5 text-[11px] text-light-outline">
                      {routeMode === 'dropoff' ? 'To Drop-Off' : 'To Campus'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant/60 p-2.5">
                    <div className="text-[11px] font-medium text-light-outline">{t('parent.home.today')}</div>
                    <div
                      className={`mt-0.5 text-[12.5px] font-bold ${
                        dropOffState.droppedOff || pickupState.pickedUp
                          ? 'text-success'
                          : 'text-light-on-surface'
                      }`}
                    >
                      {dropOffState.droppedOff
                        ? 'Dropped Off'
                        : pickupState.pickedUp
                        ? t('parent.home.pickedUp')
                        : activeTrip?.status === 'COMPLETED'
                        ? t('parent.home.tripCompleted')
                        : t('parent.home.awaitingPickup')}
                    </div>
                    <div className="mt-0.5 text-[11px] text-light-outline truncate">
                      {activeChild.homeAddress || activeChild.pickupAddress || 'Assigned Stop'}
                    </div>
                  </div>
                </div>
              </section>

              {/* Active Journey Card */}
              <section className="xl:col-span-6 bg-light-surface rounded-2xl border border-light-outline-variant shadow-[0_2px_10px_rgba(18,59,112,0.04)] dark:shadow-none p-5 flex flex-col justify-between gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Shift / Mode Toggle */}
                  <div className="inline-flex rounded-full bg-light-surface-container p-1 border border-light-outline-variant">
                    <button
                      type="button"
                      onClick={() => onChangeRouteMode('pickup')}
                      className={`px-3 py-1 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                        shiftFilter === 'Morning'
                          ? 'bg-light-surface text-light-on-surface shadow-xs'
                          : 'text-light-outline hover:text-light-on-surface'
                      }`}
                    >
                      <Sun className="w-3.5 h-3.5 text-warning" />
                      <span>{t('parent.home.morning')} · Pickup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeRouteMode('dropoff')}
                      className={`px-3 py-1 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1 transition-colors ${
                        shiftFilter === 'Afternoon'
                          ? 'bg-light-surface text-light-on-surface shadow-xs'
                          : 'text-light-outline hover:text-light-on-surface'
                      }`}
                    >
                      <Moon className="w-3.5 h-3.5 text-light-primary" />
                      <span>{t('parent.home.afternoon')} · Drop-Off</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate('live-tracking')}
                    className="min-h-[42px] px-4 rounded-xl bg-light-primary hover:bg-light-primary-container text-white text-[13px] font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>{t('parent.home.trackNow')}</span>
                  </button>
                </div>

                <div>
                  <div className="text-[12.5px] font-semibold text-light-primary">
                    {activeTrip
                      ? `${activeTrip.shift} ${routeMode === 'dropoff' ? 'Drop-Off' : 'Pickup'} Journey (${activeTrip.tripCode})`
                      : `${shiftFilter} ${routeMode === 'dropoff' ? 'Drop-Off' : 'Pickup'} Journey`}
                  </div>
                  <div className="mt-0.5 text-[16px] font-bold">
                    {activeTrip?.status === 'ACTIVE' ? (
                      <span className={isGpsOnline ? 'text-success' : 'text-warning'}>
                        In Progress · {isGpsOnline ? 'GPS Live' : 'GPS Offline'}
                      </span>
                    ) : activeTrip ? (
                      <span className="text-light-on-surface">
                        {activeTrip.status} · {isGpsOnline ? 'GPS Live' : 'GPS Offline'}
                      </span>
                    ) : (
                      <span className={isGpsOnline ? 'text-success' : 'text-light-outline'}>
                        {isGpsOnline ? 'GPS Live · Standby' : 'Awaiting Active Trip'}
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-light-outline">
                    <span>
                      Driver:{' '}
                      <strong className="text-light-on-surface">
                        {activeDriver?.name || 'Not Assigned'}
                      </strong>
                    </span>
                    <span>
                      Bus Reg:{' '}
                      <strong className="font-mono text-light-on-surface">
                        {activeBus?.reg || '—'}
                      </strong>
                    </span>
                  </div>

                  <div className="mt-1.5 inline-flex items-center gap-1.5 text-[12px] text-light-outline">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      GPS Status:{' '}
                      {isGpsOnline && activeDevice
                        ? `Live (${activeDevice.lastUpdate})`
                        : activeDevice?.lastUpdate
                        ? `Last recorded: ${activeDevice.lastUpdate}`
                        : 'Waiting for Real Tracker GPS'}
                    </span>
                  </div>

                  {combinedRoute && combinedRoute.orderedStops.length > 0 && (
                    <div className="mt-2 rounded-xl bg-light-surface-container-low border border-light-outline-variant px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-light-on-surface truncate">
                        {(() => {
                          const arrivedStop = combinedRoute.orderedStops.find(
                            (s) => s.stopStatus === 'ARRIVED'
                          );
                          const nextTarget =
                            routeMode === 'dropoff'
                              ? combinedRoute.nextDropOffStop
                              : combinedRoute.nextStop;
                          if (arrivedStop) {
                            return `Arrived at Stop #${arrivedStop.order}: ${arrivedStop.label}${
                              arrivedStop.arrivedAt ? ` (${arrivedStop.arrivedAt})` : ''
                            }`;
                          }
                          if (combinedRoute.allStopsCompleted) {
                            return routeMode === 'dropoff'
                              ? 'All drop-off stops completed'
                              : combinedRoute.destinationArrivedAt
                              ? `Arrived at ${school.name} (${combinedRoute.destinationArrivedAt})`
                              : `All stops completed · Heading to ${school.name}`;
                          }
                          if (nextTarget) {
                            return `Next Stop #${nextTarget.order}: ${nextTarget.label}`;
                          }
                          return 'Scheduled stops active';
                        })()}
                      </span>
                      <span className="font-mono text-[11px] font-bold text-light-primary shrink-0 tabular-nums inline-flex items-center gap-1.5">
                        {(combinedRoute.vrpSummary?.applied ||
                          combinedRoute.optimizationStatus === 'vrp_applied') && (
                          <span className="px-1.5 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container text-[9.5px] uppercase tracking-wider">
                            VRP
                          </span>
                        )}
                        <span>
                          {combinedRoute.completedStopsCount}/{combinedRoute.orderedStops.length} Stops
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                {contactPhone ? (
                  <a
                    href={`tel:${contactPhone}`}
                    className="min-h-[44px] w-full rounded-xl border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-success text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                    <span>{contactLabel}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('emergency')}
                    className="min-h-[44px] w-full rounded-xl border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container text-light-primary text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                    <span>{t('parent.home.viewEmergency')}</span>
                  </button>
                )}
              </section>
            </div>

            {/* 2x2 Commute Actions Grid */}
            <section className="relative rounded-3xl overflow-hidden p-4 sm:p-5 bg-[#0F2744]">
              <div className="absolute inset-0 pointer-events-none">
                <img
                  src="/assets/aistudio/screen_dcc69765.png"
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-35"
                />
                <div className="absolute inset-0 bg-[#0B1C30]/70" />
              </div>

              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('live-tracking')}
                  className="min-h-[76px] rounded-2xl bg-[#123B70]/90 hover:bg-[#1E40AF] border border-white/15 p-3.5 text-left flex items-center gap-3 text-white transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5 text-[#93C5FD]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold truncate">{t('parent.home.trackMyBus')}</div>
                    <div className="text-[11.5px] text-[#D6E3FF] truncate">{t('parent.home.liveRouteMap')}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('trip-details')}
                  className="min-h-[76px] rounded-2xl bg-light-surface/95 hover:bg-light-surface border border-light-outline-variant/60 p-3.5 text-left flex items-center gap-3 text-light-on-surface shadow-sm transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-light-secondary-container text-light-primary flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold truncate">{t('parent.screen.tripDetails')}</div>
                    <div className="text-[11.5px] text-light-outline truncate">{t('parent.home.stopsTimeline')}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="min-h-[76px] rounded-2xl bg-light-surface/95 hover:bg-light-surface border border-light-outline-variant/60 p-3.5 text-left flex items-center gap-3 text-light-on-surface shadow-sm transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-success-container text-on-success-container flex items-center justify-center shrink-0">
                    <CalendarDays className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold truncate">{t('parent.home.attendance')}</div>
                    <div className="text-[11.5px] text-light-outline truncate">{t('parent.home.boardingLogs')}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('notifications')}
                  className="min-h-[76px] rounded-2xl bg-light-surface/95 hover:bg-light-surface border border-light-outline-variant/60 p-3.5 text-left flex items-center gap-3 text-light-on-surface shadow-sm transition-colors"
                >
                  <div className="w-10 h-10 rounded-xl bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                    <Bell className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold truncate">{t('parent.alerts.title')}</div>
                    <div className="text-[11.5px] text-light-outline truncate tabular-nums">
                      {unreadCount} unread alert{unreadCount === 1 ? '' : 's'}
                    </div>
                  </div>
                </button>
              </div>
            </section>

            {/* Recent Activities Feed */}
            <section className="bg-light-surface rounded-2xl border border-light-outline-variant shadow-[0_2px_10px_rgba(18,59,112,0.04)] dark:shadow-none p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-light-primary" />
                  <h2 className="text-[16px] font-bold text-light-on-surface">{t('parent.home.recentActivities')}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('notifications')}
                  className="text-[12.5px] font-semibold text-light-primary hover:underline inline-flex items-center gap-0.5"
                >
                  <span>{t('parent.home.viewAll')}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {recentFeed.length === 0 ? (
                <div className="rounded-xl bg-light-surface-container-low border border-light-outline-variant p-4 text-[13px] text-light-outline">
                  No recent bus or boarding alerts yet. Live Socket.IO updates for{' '}
                  {activeChild.name}&apos;s route will appear here automatically.
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant">
                  {recentFeed.map((item) => (
                    <div key={item.id} className="py-3 first:pt-1 last:pb-1 flex items-start gap-3">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          item.type === 'gps_off'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : item.type === 'approaching'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {item.type === 'trip' && item.title.startsWith('GPS Location Online') ? (
                          <Wifi className="w-4 h-4" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-[13.5px] font-bold text-light-on-surface truncate">
                            {item.title}
                          </div>
                          <span className="text-[11px] font-mono text-light-outline shrink-0 tabular-nums">
                            {item.timestamp}
                          </span>
                        </div>
                        <p className="text-[12.5px] text-light-outline mt-0.5 line-clamp-2">
                          {item.message}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )
      )}
    </div>
  );
};
