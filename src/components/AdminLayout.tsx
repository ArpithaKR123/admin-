import React, { useState } from 'react';
import { useFleet } from '../context/FleetContext';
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
    currentPage,
    setCurrentPage,
    logout,
    toastMessage,
  } = useFleet();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!state) return null;

  const unreadCount = state.notifications.filter((n) => !n.read).length;

  const navItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'school-settings', label: 'School Settings', icon: SchoolIcon },
    { id: 'live-tracking', label: 'Live Tracking', icon: MapIcon },
    { id: 'buses', label: 'Buses', icon: BusIcon },
    { id: 'drivers', label: 'Drivers', icon: IdCard },
    { id: 'gps-devices', label: 'GPS Devices', icon: Satellite },
    { id: 'routes', label: 'Routes', icon: RouteIcon },
    { id: 'bus-stops', label: 'Bus Stops', icon: MapPin },
    { id: 'trips', label: 'Trips', icon: Clock },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'parents', label: 'Parents', icon: UserCheck },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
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
    <div className="min-h-screen flex bg-light-background text-light-on-background">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-light-primary/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Persistent Deep Fleet Navy Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden lg:flex'
        } flex-col w-64 shrink-0 min-h-screen bg-navy-sidebar text-on-navy-sidebar justify-between border-r border-navy-sidebar-active`}
      >
        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-center justify-between gap-2 px-2 py-2 border-b border-navy-sidebar-active">
            <button
              type="button"
              onClick={() => handleNavigate('welcome')}
              className="flex items-center gap-2.5 text-left hover:opacity-90 transition-opacity"
            >
              <div className="w-9 h-9 rounded bg-amber-accent text-on-amber-accent flex items-center justify-center shrink-0">
                <BusIcon className="w-5 h-5" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline text-[18px] font-semibold leading-tight text-on-navy-sidebar-active tracking-tight">
                  NEXVIA
                </span>
                <span className="font-label text-[11px] font-semibold text-on-navy-sidebar/75">
                  Single-School Fleet
                </span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close menu"
              className="lg:hidden p-1.5 rounded hover:bg-navy-sidebar-active text-on-navy-sidebar"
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
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded text-left transition-colors duration-150 ${
                    isActive
                      ? 'bg-navy-sidebar-active text-on-navy-sidebar-active font-semibold'
                      : 'text-on-navy-sidebar/90 hover:bg-navy-sidebar-active/70 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    <span className="text-[14px] truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-light-error text-white tabular-nums text-[11px] font-semibold">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/15 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => handleNavigate('welcome')}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-left text-on-navy-sidebar/85 hover:bg-navy-sidebar-active transition-colors text-[14px]"
          >
            <Compass className="w-[18px] h-[18px] shrink-0" />
            <span>Platform Overview</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-left text-on-navy-sidebar/85 hover:bg-navy-sidebar-active transition-colors text-[14px]"
          >
            <LogOut className="w-[18px] h-[18px] shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-light-surface border-b border-light-outline-variant px-6 py-3 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-20">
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

          <div className="flex items-center gap-4">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 text-[12px] font-semibold ${
                socketConnected ? 'text-success' : 'text-warning'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${socketConnected ? 'bg-success' : 'bg-warning'}`}
                aria-hidden="true"
              />
              <span>{socketConnected ? 'Live Socket Connected' : 'Connecting Live Feed'}</span>
            </span>

            <div className="flex items-center gap-2.5 pl-4 border-l border-light-outline-variant">
              <div className="w-8 h-8 rounded-full bg-light-primary text-white flex items-center justify-center text-[12px] font-semibold">
                {initials}
              </div>
              <div className="hidden sm:flex flex-col leading-tight">
                <span className="text-[13px] font-semibold text-light-on-surface">
                  {displayName}
                </span>
                <span className="text-[11px] text-light-outline">System Admin</span>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 flex flex-col gap-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-light-primary text-white px-4 py-2.5 rounded-md shadow-lg border border-navy-sidebar-active text-[13px] font-medium max-w-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};
