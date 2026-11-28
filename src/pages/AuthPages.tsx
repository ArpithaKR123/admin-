import React, { useState } from 'react';
import { useFleet } from '../context/FleetContext';
import { SatelliteMapCanvas } from '../components/SatelliteMapCanvas';
import protectionHeroImg from '../assets/images/school_bus_protection_1795846522884.jpg';
import {
  Mail,
  ArrowRight,
  ShieldCheck,
  Bus as BusIcon,
  LayoutDashboard,
  Satellite,
  Building2,
  Users,
  Map as MapIcon,
  Route as RouteIcon,
  Bell,
  AlertCircle,
} from 'lucide-react';

export const AdminLoginPage: React.FC = () => {
  const { setCurrentPage, loginAsAdmin, loginWithGoogle, state } = useFleet();
  const [email, setEmail] = useState(state?.school.email || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const res = await loginAsAdmin(email);
    if (!res.ok) setErrorMsg(res.error || 'Admin sign in failed.');
    setSubmitting(false);
  };

  return (
    <main className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-light-background">
      <section className="flex flex-col justify-between px-6 py-10 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between">
          {state?.role === 'admin' && (
            <button
              type="button"
              onClick={() => setCurrentPage('dashboard')}
              className="text-[13px] font-semibold text-light-secondary hover:underline"
            >
              Back to Admin Console
            </button>
          )}
        </div>

        <div className="w-full max-w-md mx-auto flex flex-col gap-6 my-auto py-8">
          <header className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-light-secondary">
              {state?.school.name || 'Single-School Fleet System'}
            </span>
            <h1 className="font-headline text-[24px] font-bold text-light-on-surface">
              Sign in to NEXVIA Admin
            </h1>
            <p className="text-[14px] text-light-outline">
              Single-School Bus Tracking &amp; Automatic Arrival Alert Console.
            </p>
          </header>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-semibold text-light-on-surface">
                Administrator Email
              </span>
              <div className="relative flex items-center">
                <Mail className="w-4 h-4 text-light-outline absolute left-3 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter administrator email"
                  className="w-full pl-9 pr-4 py-2 rounded border border-light-outline-variant bg-white text-[14px]"
                />
              </div>
            </label>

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
              <span>{submitting ? 'Signing in...' : 'Sign in to Admin Console'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setErrorMsg(null);
                setSubmitting(true);
                const res = await loginWithGoogle('admin');
                if (!res.ok) setErrorMsg(res.error || 'Google sign-in failed.');
                setSubmitting(false);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant bg-white text-light-on-surface hover:bg-light-surface-container text-[13px] font-semibold transition-colors disabled:opacity-60"
            >
              <span>Continue with Google (Admin)</span>
            </button>

            <div className="flex items-center gap-2 px-3 py-2.5 rounded border border-light-outline-variant bg-white">
              <ShieldCheck className="w-4 h-4 text-success shrink-0" />
              <span className="text-[12px] text-light-on-surface-variant">
                Single-school command access with PostgreSQL persistence.
              </span>
            </div>
          </form>
        </div>

        <footer className="w-full max-w-md mx-auto flex items-center gap-2 text-[12px] text-light-outline pt-4">
          <span>© 2026 NEXVIA Single-School Bus Tracking</span>
        </footer>
      </section>

      <aside className="bg-navy-sidebar text-on-navy-sidebar flex flex-col justify-between p-8 lg:p-12">
        {state && (
          <div className="rounded-md overflow-hidden border border-white/15 bg-light-primary-container aspect-[16/10] w-full">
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

        <div className="flex flex-col gap-5 my-auto py-8">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-amber-accent text-white flex items-center justify-center">
              <BusIcon className="w-5 h-5" />
            </div>
            <span className="font-headline text-[18px] font-semibold tracking-wider">NEXVIA</span>
          </div>

          <h2 className="font-headline text-[26px] font-bold leading-tight text-white">
            Single-School Bus Tracking &amp; Automatic Arrival Alert System
          </h2>

          <p className="text-[14px] text-on-navy-sidebar/80">
            Live REAL TRACKER GPS coordinates, real-world OSRM blue road routes to school, and instant arrival alerts when a bus enters the school geofence.
          </p>
        </div>

        <div className="border-t border-white/15 pt-4 text-[12px] text-on-navy-sidebar/70">
          PostgreSQL + Socket.IO + OSRM Road Routing + Geofence Alerting
        </div>
      </aside>
    </main>
  );
};

export const WelcomeOverviewPage: React.FC = () => {
  const { state, setCurrentPage } = useFleet();
  if (!state) return null;

  const onlineCount = state.gpsDevices.filter((d) => d.status === 'ONLINE').length;
  const unreadAlerts = state.notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-light-background text-light-on-background flex flex-col">
      <header className="bg-navy-sidebar text-on-navy-sidebar border-b border-white/10">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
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
              Dashboard
            </button>
            <button type="button" onClick={() => setCurrentPage('live-tracking')} className="hover:text-white whitespace-nowrap">
              Live Map
            </button>
            <button type="button" onClick={() => setCurrentPage('school-settings')} className="hover:text-white whitespace-nowrap">
              School Settings
            </button>
            <button type="button" onClick={() => setCurrentPage('gps-devices')} className="hover:text-white whitespace-nowrap">
              GPS Devices
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setCurrentPage('dashboard')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-white hover:bg-amber-accent text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <span>Enter Dashboard</span>
            <ArrowRight className="w-4 h-4" />
          </button>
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
                  <span>Launch Admin Dashboard</span>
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
              Command Modules
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { id: 'live-tracking' as const, label: 'Live Tracking', icon: MapIcon },
                { id: 'school-settings' as const, label: 'School Settings', icon: Building2 },
                { id: 'gps-devices' as const, label: 'GPS Devices', icon: Satellite },
                { id: 'students' as const, label: 'Students', icon: Users },
                { id: 'routes' as const, label: 'Routes', icon: RouteIcon },
                { id: 'notifications' as const, label: `Alerts (${unreadAlerts})`, icon: Bell },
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
