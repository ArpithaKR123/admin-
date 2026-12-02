import React from 'react';
import {
  GpsConnectionStatus,
  ProximityStatus,
  StopGeofenceStatus,
  TripStatus,
} from '../types/fleet';
import { WifiOff, CheckCircle2, Clock, XCircle, Radio, Navigation, MapPin } from 'lucide-react';

export const GpsStatusBadge: React.FC<{ status: GpsConnectionStatus }> = ({ status }) => {
  if (status === 'ONLINE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[11px] font-semibold whitespace-nowrap">
        <Radio className="w-3 h-3 text-success" aria-hidden="true" />
        <span>ONLINE</span>
      </span>
    );
  }
  if (status === 'GPS UNAVAILABLE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-[11px] font-semibold whitespace-nowrap">
        <WifiOff className="w-3 h-3 text-light-error" aria-hidden="true" />
        <span>GPS UNAVAILABLE</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-offline-container text-on-offline-container font-label text-[11px] font-semibold whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-offline" aria-hidden="true" />
      <span>OFFLINE</span>
    </span>
  );
};

export const TripStatusBadge: React.FC<{ status: TripStatus }> = ({ status }) => {
  if (status === 'ACTIVE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[11px] font-semibold whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 text-success" aria-hidden="true" />
        <span>ACTIVE</span>
      </span>
    );
  }
  if (status === 'SCHEDULED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-[11px] font-semibold whitespace-nowrap">
        <Clock className="w-3 h-3 text-warning" aria-hidden="true" />
        <span>SCHEDULED</span>
      </span>
    );
  }
  if (status === 'CANCELLED') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-[11px] font-semibold whitespace-nowrap">
        <XCircle className="w-3 h-3 text-light-error" aria-hidden="true" />
        <span>CANCELLED</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-offline-container text-on-offline-container font-label text-[11px] font-semibold whitespace-nowrap">
      <span>COMPLETED</span>
    </span>
  );
};

export const ProximityBadge: React.FC<{ status: ProximityStatus }> = ({ status }) => {
  if (status === 'ARRIVED AT SCHOOL') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success text-white font-label text-[11px] font-semibold whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
        <span>ARRIVED AT SCHOOL</span>
      </span>
    );
  }
  if (status === 'NEAR SCHOOL') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container border border-warning/40 font-label text-[11px] font-semibold whitespace-nowrap">
        <Navigation className="w-3 h-3 text-warning" aria-hidden="true" />
        <span>NEAR SCHOOL</span>
      </span>
    );
  }
  if (status === 'APPROACHING SCHOOL') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-[11px] font-semibold whitespace-nowrap">
        <span>APPROACHING SCHOOL</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-offline-container text-on-offline-container font-label text-[11px] font-semibold whitespace-nowrap">
      <span>FAR FROM SCHOOL</span>
    </span>
  );
};

export const StopGeofenceStatusBadge: React.FC<{ status: StopGeofenceStatus }> = ({ status }) => {
  if (status === 'COMPLETED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-success-container text-on-success-container font-label text-[10px] font-bold tracking-wide whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 text-success" aria-hidden="true" />
        <span>COMPLETED</span>
      </span>
    );
  }
  if (status === 'ARRIVED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-success text-white font-label text-[10px] font-bold tracking-wide whitespace-nowrap">
        <MapPin className="w-3 h-3" aria-hidden="true" />
        <span>ARRIVED</span>
      </span>
    );
  }
  if (status === 'APPROACHING') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container border border-light-secondary/30 font-label text-[10px] font-bold tracking-wide whitespace-nowrap">
        <Navigation className="w-3 h-3 text-light-secondary" aria-hidden="true" />
        <span>APPROACHING</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-light-surface-container text-light-outline border border-light-outline-variant font-label text-[10px] font-bold tracking-wide whitespace-nowrap">
      <Clock className="w-3 h-3" aria-hidden="true" />
      <span>UPCOMING</span>
    </span>
  );
};
