/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { FleetProvider, useFleet } from './context/FleetContext';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ThemedPageBackdrop } from './components/ThemedPageBackdrop';
import { AdminLayout } from './components/AdminLayout';
import { AdminLoginPage, WelcomeOverviewPage } from './pages/AuthPages';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { LiveTrackingPage } from './pages/LiveTrackingPage';
import { SchoolSettingsPage, BusManagementPage } from './pages/SchoolsAndBusesPages';
import { DriverManagementPage, GpsDeviceManagementPage } from './pages/DriversAndGpsPages';
import {
  RouteManagementPage,
  BusStopManagementPage,
  TripManagementPage,
} from './pages/RoutesStopsTripsPages';
import { StudentManagementPage, ParentManagementPage } from './pages/StudentsParentsPages';
import { NotificationsPage, ReportsPage, SettingsPage } from './pages/OpsUtilityPages';
import { ParentPortalPage } from './pages/ParentPortalPage';

const FleetRouter: React.FC = () => {
  const { currentPage, loading, state, user, toastMessage } = useFleet();

  if (loading) {
    return (
      <div className="relative min-h-screen flex items-center justify-center bg-light-background text-light-on-surface text-[14px] font-medium">
        <ThemedPageBackdrop />
        <div className="relative z-10 px-6 py-4 rounded-xl bg-light-surface/95 border border-light-outline-variant shadow-lg text-light-on-surface">
          Loading NEXVIA Single-School Fleet Command...
        </div>
      </div>
    );
  }

  if (currentPage === 'login' || !state || !user) {
    return (
      <>
        <AdminLoginPage />
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 bg-[#172033] dark:bg-light-surface text-[#F9FAFB] px-4 py-2.5 rounded-md shadow-lg border border-light-outline-variant text-[13px] font-medium"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  if (user.role === 'parent' || currentPage === 'parent-portal') {
    return <ParentPortalPage />;
  }

  if (currentPage === 'welcome') {
    return (
      <>
        <WelcomeOverviewPage />
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 bg-[#172033] dark:bg-light-surface text-[#F9FAFB] px-4 py-2.5 rounded-md shadow-lg border border-light-outline-variant text-[13px] font-medium"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  }

  return (
    <AdminLayout>
      {currentPage === 'dashboard' && <AdminDashboardPage />}
      {currentPage === 'live-tracking' && <LiveTrackingPage />}
      {currentPage === 'school-settings' && <SchoolSettingsPage />}
      {currentPage === 'buses' && <BusManagementPage />}
      {currentPage === 'drivers' && <DriverManagementPage />}
      {currentPage === 'gps-devices' && <GpsDeviceManagementPage />}
      {currentPage === 'routes' && <RouteManagementPage />}
      {currentPage === 'bus-stops' && <BusStopManagementPage />}
      {currentPage === 'trips' && <TripManagementPage />}
      {currentPage === 'students' && <StudentManagementPage />}
      {currentPage === 'parents' && <ParentManagementPage />}
      {currentPage === 'notifications' && <NotificationsPage />}
      {currentPage === 'reports' && <ReportsPage />}
      {currentPage === 'settings' && <SettingsPage />}
    </AdminLayout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <FleetProvider>
            <FleetRouter />
            <OfflineIndicator />
          </FleetProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
