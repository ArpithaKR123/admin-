export type ProximityStatus =
  | 'FAR FROM SCHOOL'
  | 'APPROACHING SCHOOL'
  | 'NEAR SCHOOL'
  | 'ARRIVED AT SCHOOL';

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function classifyProximity(distanceMeters: number, alertRadiusMeters: number): ProximityStatus {
  const radius = Math.max(100, alertRadiusMeters || 500);
  if (distanceMeters <= Math.min(100, Math.round(radius * 0.25))) {
    return 'ARRIVED AT SCHOOL';
  }
  if (distanceMeters <= radius) {
    return 'NEAR SCHOOL';
  }
  if (distanceMeters <= Math.max(radius * 3, 2000)) {
    return 'APPROACHING SCHOOL';
  }
  return 'FAR FROM SCHOOL';
}

export function estimateEtaMinutes(distanceMeters: number): number {
  if (distanceMeters <= 80) return 0;
  // Average urban school bus speed ~24 km/h (400 m/min)
  return Math.max(1, Math.round(distanceMeters / 400));
}

export function isFreshGpsTimestamp(
  isoTimestamp: string | null | undefined,
  maxAgeMs = 5 * 60 * 1000
): boolean {
  if (!isoTimestamp) return false;
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) return false;
  return Date.now() - parsed <= maxAgeMs;
}
