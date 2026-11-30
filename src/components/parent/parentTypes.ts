import type {
  AlertNotification,
  Bus,
  BusStop,
  CombinedBusRouteData,
  Driver,
  FleetRoute,
  GpsDevice,
  Student,
  Trip,
} from '../../types/fleet';

export type ParentScreenId =
  | 'splash'
  | 'dashboard'
  | 'live-tracking'
  | 'children'
  | 'child-profile'
  | 'trip-details'
  | 'attendance'
  | 'notifications'
  | 'trip-history'
  | 'profile'
  | 'emergency';

export interface ActiveChildContext {
  student: Student;
  bus: Bus | null;
  driver: Driver | null;
  device: GpsDevice | null;
  route: FleetRoute | null;
  stop: BusStop | null;
  activeTrip: Trip | null;
  latestTrip: Trip | null;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NX';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function formatDistanceLabel(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) {
    return 'Unavailable';
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatDurationLabel(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'}`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export function isEmergencyNotification(n: AlertNotification): boolean {
  return n.type === 'gps_off' || n.type === 'licence' || n.type === 'approaching';
}

export function getNotificationCategoryLabel(n: AlertNotification): string {
  switch (n.type) {
    case 'approaching':
      return n.title.toLowerCase().includes('near ')
        ? 'APPROACHING SCHOOL'
        : 'ARRIVING AT STOP (≤5 MIN)';
    case 'gps_off':
      return 'GPS ALERT';
    case 'licence':
      return 'SAFETY NOTICE';
    case 'stop':
      return n.title.toLowerCase().includes('dropped off')
        ? 'CHILD DROPPED OFF'
        : 'CHILD BOARDED';
    case 'trip':
      return 'TRIP UPDATE';
    default:
      return 'ALERT';
  }
}

export function isChildPickedUpInTrip(
  studentId: number,
  trip: Trip | null,
  combinedRoute: CombinedBusRouteData | null
): { pickedUp: boolean; pickedUpAt: string | null } {
  if (combinedRoute) {
    for (const stop of combinedRoute.orderedStops) {
      const match = stop.students.find((s) => s.id === studentId);
      if (match) {
        return { pickedUp: match.pickedUp, pickedUpAt: match.pickedUpAt };
      }
    }
  }
  if (trip?.pickedUpStudentIds?.includes(studentId)) {
    return { pickedUp: true, pickedUpAt: null };
  }
  return { pickedUp: false, pickedUpAt: null };
}

export function isChildDroppedOffInTrip(
  studentId: number,
  trip: Trip | null,
  combinedRoute: CombinedBusRouteData | null
): { droppedOff: boolean; droppedOffAt: string | null } {
  if (combinedRoute) {
    for (const stop of combinedRoute.orderedStops) {
      const match = stop.students.find((s) => s.id === studentId);
      if (match) {
        return { droppedOff: Boolean(match.droppedOff), droppedOffAt: match.droppedOffAt ?? null };
      }
    }
  }
  if (trip?.droppedOffStudentIds?.includes(studentId)) {
    return { droppedOff: true, droppedOffAt: null };
  }
  return { droppedOff: false, droppedOffAt: null };
}
