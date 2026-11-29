import React, { useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { useLanguage } from '../context/LanguageContext';
import { LanguageSelector } from '../components/LanguageSelector';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { SatelliteMapCanvas } from '../components/SatelliteMapCanvas';
import protectionHeroImg from '../assets/images/school_bus_protection_1795846522884.jpg';
import busProtectionShieldImg from '../assets/images/bus_protection_shield_1795955565013.jpg';
import {
  Mail,
  Lock,
  Phone,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  Bus as BusIcon,
  LayoutDashboard,
  Satellite,
  Building2,
  Users,
  UserCheck,
  Map as MapIcon,
  Route as RouteIcon,
  Bell,
  AlertCircle,
  KeyRound,
} from 'lucide-react';

export const AdminLoginPage: React.FC = () => {
  const {
    setCurrentPage,
    loginAsAdmin,
    setupAdminAccount,
    loginAsParent,
    loginWithGoogle,
    state,
    adminPasswordRequired,
    hasCustomAdminPassword,
    envPasscodeActive,
    publicSchoolName,
  } = useFleet();
  const { t } = useLanguage();

  const [roleTab, setRoleTab] = useState<'admin' | 'parent'>('admin');
  const [adminMode, setAdminMode] = useState<'signin' | 'setup'>('signin');
  const [email, setEmail] = useState(state?.school.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [parentEmail, setParentEmail] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const schoolHeading = state?.school.name || publicSchoolName || 'Single-School Fleet System';
  const showSetupForm = roleTab === 'admin' && !adminPasswordRequired && adminMode === 'setup';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (roleTab === 'parent') {
      setSubmitting(true);
      const res = await loginAsParent(parentEmail, parentPhone);
      if (!res.ok) setErrorMsg(res.error || 'Parent sign in failed.');
      setSubmitting(false);
      return;
    }

    if (showSetupForm) {
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      const res = await setupAdminAccount(email, password);
      if (!res.ok) setErrorMsg(res.error || 'Could not configure admin password.');
      setSubmitting(false);
      return;
    }

    setSubmitting(true);
    const res = await loginAsAdmin(email, adminPasswordRequired ? password : password || undefined);
    if (!res.ok) setErrorMsg(res.error || 'Admin sign in failed.');
    setSubmitting(false);
  };

  return (
    <main className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-light-background">
      <section className="flex flex-col justify-between px-6 py-10 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between gap-3">
          <div>
            {state?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setCurrentPage('dashboard')}
                className="text-[13px] font-semibold text-light-secondary hover:underline"
              >
                {t('auth.backToAdmin')}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <PWAInstallButton variant="login" />
            <LanguageSelector variant="header" />
          </div>
        </div>

        <div className="w-full max-w-md mx-auto flex flex-col gap-5 my-auto py-8">
          <header className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-light-secondary">
              {schoolHeading}
            </span>
            <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
              {roleTab === 'admin' ? t('auth.adminTitle') : t('auth.parentTitle')}
            </h1>
            <p className="text-[14px] text-light-outline">
              {t('auth.subtitle')}
            </p>
          </header>

          {/* Role Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded border border-light-outline-variant bg-white">
            <button
              type="button"
              onClick={() => {
                setRoleTab('admin');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm text-[13px] font-semibold transition-colors ${
                roleTab === 'admin'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{t('auth.adminTab')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRoleTab('parent');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm text-[13px] font-semibold transition-colors ${
                roleTab === 'parent'
                  ? 'bg-light-primary text-white'
                  : 'text-light-on-surface-variant hover:bg-light-surface-container'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>{t('auth.parentTab')}</span>
            </button>
          </div>

          {roleTab === 'admin' && !adminPasswordRequired && !envPasscodeActive && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setAdminMode('signin');
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 rounded border text-[12px] font-semibold transition-colors ${
                  adminMode === 'signin'
                    ? 'border-light-secondary bg-light-secondary-container/40 text-light-primary'
                    : 'border-light-outline-variant bg-white text-light-outline hover:text-light-on-surface'
                }`}
              >
                {t('auth.quickEmailSignIn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdminMode('setup');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded border text-[12px] font-semibold transition-colors ${
                  adminMode === 'setup'
                    ? 'border-light-secondary bg-light-secondary-container/40 text-light-primary'
                    : 'border-light-outline-variant bg-white text-light-outline hover:text-light-on-surface'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{t('auth.setAdminPassword')}</span>
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {roleTab === 'admin' ? (
              <>
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold text-light-on-surface">
                    {t('auth.adminEmail')}
                  </span>
                  <div className="relative flex items-center">
                    <Mail className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder={t('auth.adminEmailPlaceholder')}
                      className="w-full pl-9 pr-4 py-2 rounded border border-light-outline-variant bg-white text-[14px]"
                    />
                  </div>
                </label>

                {(adminPasswordRequired || showSetupForm) && (
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-semibold text-light-on-surface">
                      {showSetupForm ? t('auth.createPassword') : t('auth.adminPassword')}
                    </span>
                    <div className="relative flex items-center">
                      <Lock className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={showSetupForm ? 6 : 1}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setErrorMsg(null);
                        }}
                        placeholder={
                          showSetupForm ? 'Minimum 6 characters' : 'Enter administrator password'
                        }
                        className="w-full pl-9 pr-10 py-2 rounded border border-light-outline-variant bg-white text-[14px]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 text-light-outline hover:text-light-on-surface p-1"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {!showSetupForm && envPasscodeActive && !hasCustomAdminPassword && (
                      <span className="text-[11px] text-light-outline mt-0.5">
                        Haven&apos;t set a manual password yet? Use <strong>Continue with Google (Admin)</strong> below, then set your manual password in <strong>Settings</strong>.
                      </span>
                    )}
                  </label>
                )}

                {showSetupForm && (
                  <label className="flex flex-col gap-1">
                    <span className="text-[12px] font-semibold text-light-on-surface">
                      {t('auth.confirmPassword')}
                    </span>
                    <div className="relative flex items-center">
                      <Lock className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setErrorMsg(null);
                        }}
                        placeholder="Re-enter administrator password"
                        className="w-full pl-9 pr-4 py-2 rounded border border-light-outline-variant bg-white text-[14px]"
                      />
                    </div>
                  </label>
                )}
              </>
            ) : (
              <>
                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold text-light-on-surface">
                    {t('auth.parentEmail')}
                  </span>
                  <div className="relative flex items-center">
                    <Mail className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={parentEmail}
                      onChange={(e) => {
                        setParentEmail(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder={t('auth.parentEmailPlaceholder')}
                      className="w-full pl-9 pr-4 py-2 rounded border border-light-outline-variant bg-white text-[14px]"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[12px] font-semibold text-light-on-surface">
                    {t('auth.parentPhone')}
                  </span>
                  <div className="relative flex items-center">
                    <Phone className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
                    <input
                      type="tel"
                      required
                      value={parentPhone}
                      onChange={(e) => {
                        setParentPhone(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder={t('auth.parentPhonePlaceholder')}
                      className="w-full pl-9 pr-4 py-2 rounded border border-light-outline-variant bg-white text-[14px]"
                    />
                  </div>
                </label>
              </>
            )}

            {errorMsg && (
              <div className="rounded border border-light-error bg-light-error-container text-light-on-error-container p-3 flex items-start gap-2 text-[12px]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-secondary text-white hover:bg-light-primary text-[14px] font-semibold transition-colors disabled:opacity-60"
            >
              <span>
                {submitting
                  ? t('auth.signingIn')
                  : roleTab === 'parent'
                  ? t('auth.signInParentBtn')
                  : showSetupForm
                  ? t('auth.savePasswordSignIn')
                  : t('auth.signInAdminBtn')}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {roleTab === 'admin' && !adminPasswordRequired && !showSetupForm && (
              <button
                type="button"
                disabled={submitting}
                onClick={async () => {
                  setErrorMsg(null);
                  setSubmitting(true);
                  const res = await loginAsAdmin(email || undefined);
                  if (!res.ok) setErrorMsg(res.error || 'Quick sign in failed.');
                  setSubmitting(false);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded border border-light-secondary/40 bg-light-secondary-container/25 text-light-primary hover:bg-light-secondary-container/45 text-[13px] font-semibold transition-colors disabled:opacity-60"
              >
                <span>{t('auth.quickSignInDashboard')}</span>
              </button>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setErrorMsg(null);
                setSubmitting(true);
                const res = await loginWithGoogle(roleTab);
                if (!res.ok) setErrorMsg(res.error || 'Google sign-in failed.');
                setSubmitting(false);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant bg-white text-light-on-surface hover:bg-light-surface-container text-[13px] font-semibold transition-colors disabled:opacity-60"
            >
              <span>
                {roleTab === 'parent'
                  ? t('auth.continueGoogleParent')
                  : t('auth.continueGoogleAdmin')}
              </span>
            </button>

            <div className="flex items-center gap-2 px-3 py-2.5 rounded border border-light-outline-variant bg-white">
              <ShieldCheck className="w-4 h-4 text-success shrink-0" />
              <span className="text-[12px] text-light-on-surface-variant">
                {roleTab === 'parent'
                  ? t('auth.parentScopeNote')
                  : adminPasswordRequired
                  ? t('auth.adminScopeNotePassword')
                  : t('auth.adminScopeNote')}
              </span>
            </div>
          </form>
        </div>

        <footer className="w-full max-w-md mx-auto flex items-center gap-2 text-[12px] text-light-outline pt-4">
          <span>© 2026 NEXVIA Single-School Bus Tracking</span>
        </footer>
      </section>

      <aside className="relative overflow-hidden bg-navy-sidebar text-on-navy-sidebar flex flex-col justify-between p-8 lg:p-12">
        <img
          src={busProtectionShieldImg}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center opacity-50"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-navy-sidebar/90 via-navy-sidebar/65 to-navy-sidebar/50"
        />

        {state && (
          <div className="relative z-10 rounded-md overflow-hidden border border-white/15 bg-light-primary-container aspect-[16/10] w-full">
            <SatelliteMapCanvas
              mode="satellite"
              school={state.school}
              stops={state.busStops}
              buses={state.buses.slice(0, 3).flatMap((bus) => {
                const device = state.gpsDevices.find(
                  (d) => d.busId === bus.id && d.isRealTrackerLive && d.lat !== null && d.lng !== null
                );
                return device ? [{ bus, device }] : [];
              })}
              minHeightClass="h-full"
            />
          </div>
        )}

        <div className="relative z-10 flex flex-col gap-5 my-auto py-8">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-amber-accent text-white flex items-center justify-center shadow-sm">
              <BusIcon className="w-5 h-5" />
            </div>
            <span className="font-headline text-[18px] font-semibold tracking-wider">NEXVIA</span>
          </div>

          <h2 className="font-headline text-[26px] font-bold leading-tight text-white drop-shadow-sm">
            {t('auth.heroTitle')}
          </h2>

          <p className="text-[14px] text-on-navy-sidebar/90 drop-shadow-sm">
            {t('auth.heroDesc')}
          </p>
        </div>

        <div className="relative z-10 border-t border-white/20 pt-4 text-[12px] text-on-navy-sidebar/80">
          PostgreSQL + Socket.IO + OSRM Road Routing + Geofence Alerting
        </div>
      </aside>
    </main>
  );
};

export const WelcomeOverviewPage: React.FC = () => {
  const { state, setCurrentPage } = useFleet();
  const { t } = useLanguage();
  if (!state) return null;

  const onlineCount = state.gpsDevices.filter((d) => d.status === 'ONLINE').length;
  const unreadAlerts = state.notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-light-background text-light-on-background flex flex-col">
      <header className="bg-navy-sidebar text-on-navy-sidebar border-b border-white/10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded bg-amber-accent text-white flex items-center justify-center">
              <BusIcon className="w-5 h-5" />
            </div>
            <span className="font-headline text-[18px] font-semibold tracking-wider whitespace-nowrap">
              NEXVIA
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-[14px] text-on-navy-sidebar/90">
            <button type="button" onClick={() => setCurrentPage('dashboard')} className="hover:text-white whitespace-nowrap">
              {t('admin.nav.dashboard')}
            </button>
            <button type="button" onClick={() => setCurrentPage('live-tracking')} className="hover:text-white whitespace-nowrap">
              {t('welcome.liveMap')}
            </button>
            <button type="button" onClick={() => setCurrentPage('school-settings')} className="hover:text-white whitespace-nowrap">
              {t('admin.nav.schoolSettings')}
            </button>
            <button type="button" onClick={() => setCurrentPage('gps-devices')} className="hover:text-white whitespace-nowrap">
              {t('admin.nav.gpsDevices')}
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />
            <LanguageSelector variant="header" />
            <button
              type="button"
              onClick={() => setCurrentPage('dashboard')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-white hover:bg-amber-accent text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <span>{t('welcome.enterDashboard')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden bg-navy-sidebar text-on-navy-sidebar py-12 lg:py-16 border-b border-white/10">
          <img
            src={protectionHeroImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center opacity-55"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-navy-sidebar/85 via-navy-sidebar/65 to-navy-sidebar/45"
          />
          <div className="relative z-10 max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center gap-6">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-amber-300">
                {state.school.name} · Single-School Fleet Command
              </div>
              <h1 className="font-headline text-[30px] lg:text-[36px] font-bold leading-tight text-white">
                Single-School Bus Tracking &amp; Automatic Arrival Alert System
              </h1>
              <p className="text-[16px] text-on-navy-sidebar/80 leading-relaxed">
                Every bus routes to {state.school.name} with real-world blue OSRM street paths, verified REAL TRACKER GPS telemetry, and automated {state.school.alertRadiusMeters}m arrival alerts for Admins and Parents.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => setCurrentPage('dashboard')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-amber-accent text-white hover:opacity-90 text-[14px] font-semibold transition-opacity"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>{t('welcome.launchDashboard')}</span>
                </button>
                <div className="inline-flex items-center gap-3 px-3.5 py-2 rounded bg-navy-sidebar/80 border border-white/15 text-[12px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                    <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>Protected Transit · {onlineCount} Buses Streaming Live</span>
                  </span>
                  <span className="text-white/30">|</span>
                  <span className="font-mono text-on-navy-sidebar/80 tabular-nums">
                    Safety Zone: {state.school.alertRadiusMeters}m
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-6 py-12 flex flex-col gap-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <article className="bg-white border border-light-outline-variant rounded-lg p-6 flex flex-col gap-2.5">
              <div className="w-10 h-10 rounded bg-light-surface-container flex items-center justify-center text-light-primary">
                <Building2 className="w-5 h-5" />
              </div>
              <h3 className="font-title text-[16px] font-semibold text-light-on-surface">
                Dedicated Single School
              </h3>
              <p className="text-[14px] text-light-on-surface-variant leading-relaxed">
                All buses, routes, drivers, students, and parents connect to {state.school.name} as the fixed campus destination.
              </p>
            </article>

            <article className="bg-white border border-light-outline-variant rounded-lg p-6 flex flex-col gap-2.5">
              <div className="w-10 h-10 rounded bg-light-surface-container flex items-center justify-center text-light-secondary">
                <Satellite className="w-5 h-5" />
              </div>
              <h3 className="font-title text-[16px] font-semibold text-light-on-surface">
                Blue OSRM Road Route
              </h3>
              <p className="text-[14px] text-light-on-surface-variant leading-relaxed">
                Maps draw real road-following OSRM paths from each bus to school without fake straight-line fallbacks.
              </p>
            </article>

            <article className="bg-white border border-light-outline-variant rounded-lg p-6 flex flex-col gap-2.5">
              <div className="w-10 h-10 rounded bg-light-surface-container flex items-center justify-center text-amber-accent">
                <Users className="w-5 h-5" />
              </div>
              <h3 className="font-title text-[16px] font-semibold text-light-on-surface">
                Automatic Arrival Alerts
              </h3>
              <p className="text-[14px] text-light-on-surface-variant leading-relaxed">
                Haversine geofencing triggers deduplicated real-time Socket.IO &amp; optional Twilio voice alerts when a bus enters the school zone.
              </p>
            </article>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-6 pb-12">
          <div className="bg-white border border-light-outline-variant rounded-lg p-6 lg:p-8 flex flex-col gap-4">
            <h2 className="font-headline text-[20px] font-semibold text-light-on-surface">
              {t('welcome.commandModules')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { id: 'live-tracking' as const, label: t('admin.nav.liveTracking'), icon: MapIcon },
                { id: 'school-settings' as const, label: t('admin.nav.schoolSettings'), icon: Building2 },
                { id: 'gps-devices' as const, label: t('admin.nav.gpsDevices'), icon: Satellite },
                { id: 'students' as const, label: t('admin.nav.students'), icon: Users },
                { id: 'routes' as const, label: t('admin.nav.routes'), icon: RouteIcon },
                { id: 'notifications' as const, label: `${t('admin.nav.notifications')} (${unreadAlerts})`, icon: Bell },
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCurrentPage(m.id)}
                    className="flex items-center gap-3 p-3 rounded border border-light-outline-variant hover:border-light-secondary hover:bg-light-surface-container-low text-left transition-colors"
                  >
                    <Icon className="w-5 h-5 text-light-secondary shrink-0" />
                    <span className="font-label text-[13px] font-semibold text-light-on-surface">
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
