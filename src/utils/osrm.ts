export type LatLngTuple = [number, number];

export interface OsrmRouteResult {
  status: 'ok' | 'unavailable';
  coordinates: LatLngTuple[];
  distanceMeters?: number;
  durationSec?: number;
}

const osrmCache = new Map<string, OsrmRouteResult>();
const osrmInFlight = new Map<string, Promise<OsrmRouteResult>>();

export function haversineMetersClient(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function getOsrmCacheKey(points: LatLngTuple[], osrmBaseUrl: string): string {
  const normalizedBase = (osrmBaseUrl || 'https://router.project-osrm.org').replace(/\/+$/, '');
  const coords = points.map(([lat, lng]) => `${lng.toFixed(4)},${lat.toFixed(4)}`).join(';');
  return `${normalizedBase}|${coords}`;
}

export function getCachedOsrmResult(
  points: LatLngTuple[],
  osrmBaseUrl = 'https://router.project-osrm.org'
): OsrmRouteResult | null {
  if (points.length < 2) return null;
  return osrmCache.get(getOsrmCacheKey(points, osrmBaseUrl)) ?? null;
}

export async function fetchOsrmRoadPath(
  points: LatLngTuple[],
  osrmBaseUrl = 'https://router.project-osrm.org'
): Promise<OsrmRouteResult> {
  if (points.length < 2) {
    return { status: 'unavailable', coordinates: [] };
  }

  const normalizedBase = (osrmBaseUrl || 'https://router.project-osrm.org').replace(/\/+$/, '');
  const key = getOsrmCacheKey(points, normalizedBase);

  const cached = osrmCache.get(key);
  if (cached) return cached;

  const existing = osrmInFlight.get(key);
  if (existing) return existing;

  const coordStr = points.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(';');
  const url = `${normalizedBase}/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;

  const promise = (async (): Promise<OsrmRouteResult> => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
      if (!res.ok) {
        const fail: OsrmRouteResult = { status: 'unavailable', coordinates: [] };
        osrmCache.set(key, fail);
        return fail;
      }
      const data = (await res.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: {
            coordinates?: Array<[number, number]>;
          };
        }>;
      };

      const route0 = data?.routes?.[0];
      const coords = route0?.geometry?.coordinates;
      if (data?.code === 'Ok' && Array.isArray(coords) && coords.length >= 2) {
        const latLngs: LatLngTuple[] = coords.map(([lng, lat]) => [lat, lng]);
        const result: OsrmRouteResult = {
          status: 'ok',
          coordinates: latLngs,
          distanceMeters: route0?.distance ? Math.round(route0.distance) : undefined,
          durationSec: route0?.duration ? Math.round(route0.duration) : undefined,
        };
        osrmCache.set(key, result);
        return result;
      }

      const unavailable: OsrmRouteResult = { status: 'unavailable', coordinates: [] };
      osrmCache.set(key, unavailable);
      return unavailable;
    } catch {
      const unavailable: OsrmRouteResult = { status: 'unavailable', coordinates: [] };
      osrmCache.set(key, unavailable);
      return unavailable;
    } finally {
      osrmInFlight.delete(key);
    }
  })();

  osrmInFlight.set(key, promise);
  return promise;
}
