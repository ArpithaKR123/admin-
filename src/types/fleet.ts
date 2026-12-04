export type PageId =
  | 'dashboard'
  | 'school-settings'
  | 'live-tracking'
  | 'buses'
  | 'drivers'
  | 'gps-devices'
  | 'routes'
  | 'bus-stops'
  | 'trips'
  | 'students'
  | 'parents'
  | 'notifications'
  | 'reports'
  | 'settings'
  | 'parent-portal'
  | 'welcome'
  | 'login';

export type GpsConnectionStatus = 'ONLINE' | 'OFFLINE' | 'GPS UNAVAILABLE';
export type TripStatus = 'ACTIVE' | 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
export type ProximityStatus =
  | 'FAR FROM SCHOOL'
  | 'APPROACHING SCHOOL'
  | 'NEAR SCHOOL'
  | 'ARRIVED AT SCHOOL';

export type StopGeofenceStatus = 'UPCOMING' | 'APPROACHING' | 'ARRIVED' | 'COMPLETED';

export interface StopProgressRecord {
  stopKey: string;
  mode: 'pickup' | 'dropoff';
  status: StopGeofenceStatus;
  approachedAt?: string | null;
  arrivedAt?: string | null;
  arrivedAtIso?: string | null;
  arrivedLat?: number | null;
  arrivedLng?: number | null;
  completedAt?: string | null;
  completedAtIso?: string | null;
  completedLat?: number | null;
  completedLng?: number | null;
  lastDistanceMeters?: number | null;
}

export interface SchoolConfig {
  id: number;
  code: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  lat: number;
  lng: number;
  alertRadiusMeters: number;
  stopGeofenceRadiusMeters?: number;
  pollingIntervalSec?: number;
  osrmUrl: string;
  livePollingEnabled?: boolean;
  callsEnabled?: boolean;
  authorizedCallNumbers?: string;
}

export interface CallServiceStatus {
  configured: boolean;
  message: string;
}

export interface SessionUser {
  uid: string;
  email: string;
  name: string;
  role: 'admin' | 'parent';
  parentId?: number;
}

export interface Bus {
  id: number;
  reg: string;
  name: string;
  capacity: number;
  driverId: number | null;
  routeId: number | null;
  gpsDeviceId: number | null;
  distanceMeters?: number | null;
  proximityStatus?: ProximityStatus;
  etaMinutes?: number | null;
}

export interface DriverAssignmentHistory {
  date: string;
  busReg: string;
  note: string;
}

export interface Driver {
  id: number;
  name: string;
  phone: string;
  licenceNo?: string;
  expiryDate?: string;
  assignedBusId: number | null;
  history?: DriverAssignmentHistory[];
}

export interface GpsDevice {
  id: number;
  name: string;
  androidId?: string;
  trackerLink?: string;
  pin?: string;
  busId: number | null;
  driverId: number | null;
  status: GpsConnectionStatus;
  lastUpdate: string;
  lastGpsTimestamp?: string | null;
  lat: number | null;
  lng: number | null;
  battery?: string | null;
  isCharging?: boolean | null;
  accuracy?: string | null;
  accuracyMeters?: number | null;
  speedKmh?: number | null;
  heading?: number | null;
  isRealTrackerLive?: boolean;
}

export interface ResolvedTrackerLocation {
  ok: boolean;
  androidId?: string;
  deviceLabel?: string;
  datetime?: string;
  lat?: number;
  lng?: number;
  battery?: string;
  isCharging?: boolean;
  accuracy?: string;
  error?: string;
}

export interface FleetRoute {
  id: number;
  shortName: string;
  name: string;
  busId: number | null;
}

export interface BusStop {
  id: number;
  name: string;
  routeId: number;
  pickupTime: string;
  dropOffTime?: string | null;
  lat: number;
  lng: number;
  stopOrder: number;
}

export interface Student {
  id: number;
  admissionNo: string;
  name: string;
  className: string;
  homeAddress: string;
  homeLat: number;
  homeLng: number;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  parentId: number;
  busId: number | null;
  routeId: number | null;
  stopId: number | null;
}

export interface Parent {
  id: number;
  name: string;
  phone: string;
  email: string;
  active: boolean;
  inAppAlertsEnabled: boolean;
  pushAlertsEnabled: boolean;
  callConsent: boolean;
}

export interface Trip {
  id: number;
  tripCode: string;
  shift: 'Morning' | 'Afternoon';
  busId: number;
  driverId: number | null;
  routeId: number | null;
  status: TripStatus;
  startedAt: string;
  endedAt?: string | null;
  arrivalAlertSent?: boolean;
  lastProximityStatus?: ProximityStatus;
  lastDistanceMeters?: number | null;
  notes?: string | null;
  startLocation?: { lat: number; lng: number } | null;
  pickedUpStudentIds?: number[];
  droppedOffStudentIds?: number[];
  stopStates?: Record<string, StopProgressRecord>;
  destinationArrivedAt?: string | null;
}

export interface CombinedPickupStudent {
  id: number;
  name: string;
  admissionNo?: string;
  className?: string;
  pickupAddress: string;
  dropOffAddress?: string;
  lat: number;
  lng: number;
  dropOffLat?: number;
  dropOffLng?: number;
  stopId: number | null;
  pickedUp: boolean;
  pickedUpAt: string | null;
  droppedOff: boolean;
  droppedOffAt: string | null;
  isOwnChild?: boolean;
}

export interface CombinedPickupStop {
  order: number;
  stopKey: string;
  label: string;
  lat: number;
  lng: number;
  stopId: number | null;
  pickupTime?: string | null;
  dropOffTime?: string | null;
  stopStatus: StopGeofenceStatus;
  arrivedAt?: string | null;
  arrivedLat?: number | null;
  arrivedLng?: number | null;
  completedAt?: string | null;
  distanceFromBusMeters?: number | null;
  allPickedUp: boolean;
  pickedUpCount: number;
  allDroppedOff: boolean;
  droppedOffCount: number;
  totalStudents: number;
  distanceFromPrevMeters?: number | null;
  durationFromPrevSec?: number | null;
  students: CombinedPickupStudent[];
}

export interface ExcludedPickupStudent {
  studentId: number;
  name: string;
  admissionNo: string;
  reason: string;
}

export interface CombinedBusRouteData {
  busId: number;
  busReg: string;
  busName: string;
  tripId: number | null;
  tripCode: string | null;
  tripStatus: TripStatus | null;
  tripMode: 'pickup' | 'dropoff';
  stopGeofenceRadiusMeters: number;
  busStartLocation: {
    lat: number;
    lng: number;
    source: 'trip_start' | 'live_gps' | 'history';
  } | null;
  liveBusLocation: {
    lat: number;
    lng: number;
    status: GpsConnectionStatus;
    lastUpdate: string;
  } | null;
  schoolDestination: {
    name: string;
    address: string;
    lat: number;
    lng: number;
  };
  orderedStops: CombinedPickupStop[];
  nextStop: CombinedPickupStop | null;
  nextDropOffStop: CombinedPickupStop | null;
  allStopsCompleted: boolean;
  completedStopsCount: number;
  destinationArrivedAt?: string | null;
  allStudentsCollected: boolean;
  allStudentsDroppedOff: boolean;
  totalAssignedStudents: number;
  validAssignedStudents: number;
  pickedUpStudentCount: number;
  droppedOffStudentCount: number;
  excludedStudents: ExcludedPickupStudent[];
  optimizationStatus:
    | 'osrm_trip'
    | 'vrp_applied'
    | 'single_stop'
    | 'direct_to_school'
    | 'fallback_nearest_neighbor'
    | 'no_bus_gps'
    | 'invalid_school';
  optimizationMessage: string | null;
  geometryStatus: 'ok' | 'unavailable';
  coordinates: Array<[number, number]>;
  totalDistanceMeters: number | null;
  totalDurationSec: number | null;
  estimatedArrivalTime?: string | null;
  vrpSummary?: {
    applied: boolean;
    appliedAt: string | null;
    originalDistanceMeters: number | null;
    originalDurationSec: number | null;
    distanceSavedMeters: number | null;
    timeSavedSec: number | null;
    originalCoordinates?: Array<[number, number]>;
  } | null;
  generatedAt: string;
}

export interface VrpStopNode {
  order: number;
  stopKey: string;
  label: string;
  lat: number;
  lng: number;
  stopId: number | null;
  studentCount: number;
  studentIds: number[];
  studentNames: string[];
  legDistanceMeters: number | null;
  legDurationSec: number | null;
  cumulativeDistanceMeters: number | null;
  cumulativeDurationSec: number | null;
  estimatedArrivalTime: string | null;
  stopStatus: StopGeofenceStatus;
}

export interface VrpRouteMetrics {
  stopOrderKeys: string[];
  stops: VrpStopNode[];
  studentIds: number[];
  studentCount: number;
  totalDistanceMeters: number | null;
  totalDurationSec: number | null;
  estimatedArrivalTime: string | null;
  geometryStatus: 'ok' | 'unavailable';
  coordinates: Array<[number, number]>;
}

export interface VrpBusPlan {
  busId: number;
  busReg: string;
  busName: string;
  driverName: string | null;
  capacity: number;
  assignedStudentCount: number;
  capacityUtilizationPct: number;
  hasGps: boolean;
  gpsStatus: GpsConnectionStatus;
  liveBusLocation: {
    lat: number;
    lng: number;
    source: 'live_gps' | 'trip_start' | 'history';
    lastUpdate: string;
  } | null;
  tripId: number | null;
  tripCode: string | null;
  tripStatus: TripStatus | null;
  completionStatus: string;
  completedStopsCount: number;
  totalStopsCount: number;
  pickedUpCount: number;
  originalRoute: VrpRouteMetrics;
  optimizedRoute: VrpRouteMetrics;
  distanceSavedMeters: number | null;
  timeSavedSec: number | null;
  distanceReductionPct: number | null;
  reassignedInCount: number;
  reassignedOutCount: number;
  alreadyApplied: boolean;
  warnings: string[];
}

export interface VrpOptimizationResult {
  scope: 'bus' | 'fleet';
  targetBusId: number | null;
  algorithm: string;
  distanceMatrixSource: 'osrm_table' | 'osrm_fallback_haversine';
  schoolDestination: {
    name: string;
    address: string;
    lat: number;
    lng: number;
  };
  generatedAt: string;
  totalRegisteredStudents: number;
  routableStudentsCount: number;
  excludedStudents: ExcludedPickupStudent[];
  overflowStudents: Array<{
    studentId: number;
    name: string;
    pickupAddress: string;
    reason: string;
  }>;
  summary: {
    busesAnalyzed: number;
    busesWithGps: number;
    originalTotalDistanceMeters: number;
    optimizedTotalDistanceMeters: number;
    distanceSavedMeters: number;
    originalTotalDurationSec: number;
    optimizedTotalDurationSec: number;
    timeSavedSec: number;
    distanceReductionPct: number;
    totalAssignedStudents: number;
    totalFleetCapacity: number;
  };
  busPlans: VrpBusPlan[];
}

export interface AlertNotification {
  id: number;
  audience: 'admin' | 'parent';
  parentId?: number | null;
  studentId?: number | null;
  tripId?: number | null;
  busId?: number | null;
  type: 'approaching' | 'gps_off' | 'licence' | 'trip' | 'stop';
  title: string;
  message: string;
  busReg?: string | null;
  busLocationText?: string | null;
  distanceMeters?: number | null;
  etaMinutes?: number | null;
  channelInApp: boolean;
  channelPush: boolean;
  channelCall: boolean;
  callStatus?: string | null;
  timestamp: string;
  read: boolean;
}

export interface FleetState {
  role: 'admin' | 'parent';
  school: SchoolConfig;
  callServiceStatus?: CallServiceStatus;
  parent?: Parent | null;
  buses: Bus[];
  drivers: Driver[];
  gpsDevices: GpsDevice[];
  routes: FleetRoute[];
  busStops: BusStop[];
  students: Student[];
  parents: Parent[];
  trips: Trip[];
  notifications: AlertNotification[];
}
