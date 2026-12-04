import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type {
  Bus,
  CombinedBusRouteData,
  GpsDevice,
  SchoolConfig,
  Student,
} from '../../types/fleet';
import { haversineMetersClient } from '../../utils/osrm';
import { AlertTriangle } from 'lucide-react';

interface ParentLiveMapProps {
  mode: 'satellite' | 'street';
  school: SchoolConfig;
  bus: Bus | null;
  device: GpsDevice | null;
  activeChild: Student | null;
  combinedRoute: CombinedBusRouteData | null;
  recenterSignal: number;
  zoomDeltaSignal: { seq: number; delta: number };
  minHeightClass?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const ParentLiveMap: React.FC<ParentLiveMapProps> = ({
  mode,
  school,
  bus,
  device,
  activeChild,
  combinedRoute,
  recenterSignal,
  zoomDeltaSignal,
  minHeightClass = 'min-h-[380px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const fittedKeyRef = useRef<string>('');

  const boundsKey = useMemo(() => {
    const devKey = device ? `${device.id}:${device.lat ?? ''},${device.lng ?? ''}` : 'none';
    const routeKey = combinedRoute
      ? `${combinedRoute.busId}:${combinedRoute.tripMode}:${combinedRoute.orderedStops.length}:${combinedRoute.coordinates.length}`
      : 'no-route';
    return `${school.lat.toFixed(4)},${school.lng.toFixed(4)}|${bus?.id ?? ''}|${devKey}|${routeKey}`;
  }, [school.lat, school.lng, bus?.id, device, combinedRoute]);

  const routeUnavailable = useMemo(() => {
    return (
      Boolean(combinedRoute?.busStartLocation || combinedRoute?.liveBusLocation) &&
      combinedRoute?.geometryStatus === 'unavailable'
    );
  }, [combinedRoute]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [school.lat, school.lng],
      zoom: 13,
      zoomControl: false,
      attributionControl: true,
    });

    const tileGroup = L.layerGroup().addTo(map);
    const overlayGroup = L.layerGroup().addTo(map);

    mapRef.current = map;
    tileGroupRef.current = tileGroup;
    overlayGroupRef.current = overlayGroup;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      tileGroupRef.current = null;
      overlayGroupRef.current = null;
    };
  }, [school.lat, school.lng]);

  useEffect(() => {
    const tileGroup = tileGroupRef.current;
    if (!tileGroup) return;

    tileGroup.clearLayers();

    if (mode === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          attribution: 'Satellite © Esri, Maxar, Earthstar Geographics',
        }
      ).addTo(tileGroup);

      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          opacity: 0.72,
        }
      ).addTo(tileGroup);

      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          opacity: 0.9,
        }
      ).addTo(tileGroup);
    } else {
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors',
      }).addTo(tileGroup);
    }
  }, [mode]);

  useEffect(() => {
    const map = mapRef.current;
    const overlayGroup = overlayGroupRef.current;
    if (!map || !overlayGroup) return;

    overlayGroup.clearLayers();
    const allPoints: L.LatLngTuple[] = [];

    // 1. School Geofence Alert Zone
    const schoolPt: L.LatLngTuple = [school.lat, school.lng];
    allPoints.push(schoolPt);
    L.circle(schoolPt, {
      radius: Math.max(100, school.alertRadiusMeters || 500),
      color: '#2563EB',
      weight: 1.5,
      dashArray: '6 6',
      fillColor: '#2563EB',
      fillOpacity: 0.08,
    })
      .bindTooltip(`School Alert Zone (${school.alertRadiusMeters}m)`)
      .addTo(overlayGroup);

    // 2. Combined Continuous Blue OSRM Road Route
    if (combinedRoute && combinedRoute.geometryStatus === 'ok' && combinedRoute.coordinates.length >= 2) {
      combinedRoute.coordinates.forEach((pt) => allPoints.push(pt));

      L.polyline(combinedRoute.coordinates, {
        color: '#FFFFFF',
        weight: 8,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(overlayGroup);

      const distKm =
        combinedRoute.totalDistanceMeters !== null
          ? ` · ${(combinedRoute.totalDistanceMeters / 1000).toFixed(2)} km`
          : '';
      const isDropOff = combinedRoute.tripMode === 'dropoff';
      L.polyline(combinedRoute.coordinates, {
        color: '#2563EB',
        weight: 4.5,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
      })
        .bindTooltip(
          isDropOff
            ? `${escapeHtml(combinedRoute.busReg)} Drop-Off Route from ${escapeHtml(school.name)}${distKm}`
            : `${escapeHtml(combinedRoute.busReg)} Pickup Route → ${escapeHtml(school.name)}${distKm}`,
          { sticky: true }
        )
        .addTo(overlayGroup);
    }

    // 3. Bus Start Location (if distinct from current coordinate)
    if (combinedRoute?.busStartLocation) {
      const startPt: L.LatLngTuple = [
        combinedRoute.busStartLocation.lat,
        combinedRoute.busStartLocation.lng,
      ];
      allPoints.push(startPt);

      const currentLat = device?.lat ?? combinedRoute.liveBusLocation?.lat ?? null;
      const currentLng = device?.lng ?? combinedRoute.liveBusLocation?.lng ?? null;
      const isDistinct =
        currentLat === null ||
        currentLng === null ||
        haversineMetersClient(startPt[0], startPt[1], currentLat, currentLng) > 35;

      if (isDistinct) {
        const startIcon = L.divIcon({
          className: 'nexvia-parent-start-marker',
          html: `
            <div style="display:flex;align-items:center;gap:5px;transform:translate(-10px,-10px);">
              <span style="width:20px;height:20px;border-radius:9999px;background:#10B981;border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.35);display:inline-flex;align-items:center;justify-content:center;color:#FFF;font-size:10px;font-weight:700;">S</span>
              <span style="background:#065F46;color:#FFFFFF;border:1px solid #FFFFFF;border-radius:9999px;padding:1px 8px;font-family:Inter,sans-serif;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.3);">Start</span>
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        L.marker(startPt, { icon: startIcon, zIndexOffset: 220 })
          .bindTooltip(`Route Start (${startPt[0].toFixed(5)}, ${startPt[1].toFixed(5)})`, {
            direction: 'top',
          })
          .addTo(overlayGroup);
      }
    }

    // 4. Numbered Student Pickup / Drop-Off Stops
    const isDropOffMode = combinedRoute?.tripMode === 'dropoff';
    const stopRadius = Math.max(20, combinedRoute?.stopGeofenceRadiusMeters || 50);
    if (combinedRoute && combinedRoute.orderedStops.length > 0) {
      combinedRoute.orderedStops.forEach((stop) => {
        const pt: L.LatLngTuple = [stop.lat, stop.lng];
        allPoints.push(pt);

        const isNext = isDropOffMode
          ? combinedRoute.nextDropOffStop?.stopKey === stop.stopKey
          : combinedRoute.nextStop?.stopKey === stop.stopKey;
        const stopStatus = stop.stopStatus;
        const isCompleted = stopStatus === 'COMPLETED';
        const isArrived = stopStatus === 'ARRIVED';
        const isApproaching = stopStatus === 'APPROACHING';
        const containsActiveChild = activeChild
          ? stop.students.some((s) => s.id === activeChild.id)
          : stop.students.some((s) => s.isOwnChild);

        if (isArrived || containsActiveChild || isNext) {
          L.circle(pt, {
            radius: stopRadius,
            color: isArrived ? '#15803D' : '#2563EB',
            weight: 1.5,
            dashArray: '4 4',
            fillColor: isArrived ? '#15803D' : '#2563EB',
            fillOpacity: isArrived ? 0.16 : 0.08,
          }).addTo(overlayGroup);
        }

        const circleBg = isCompleted
          ? '#10B981'
          : isArrived
          ? '#15803D'
          : containsActiveChild
          ? '#2563EB'
          : isNext || isApproaching
          ? '#0284C7'
          : '#F59E0B';

        const ownNames = stop.students.filter((s) => s.isOwnChild).map((s) => s.name);
        const labelBase =
          ownNames.length > 0
            ? `${ownNames.join(', ')} ${isDropOffMode ? 'Drop-Off' : 'Pickup'}`
            : stop.label;
        const label =
          isArrived || isCompleted || isApproaching ? `${labelBase} · ${stopStatus}` : labelBase;

        const icon = L.divIcon({
          className: 'nexvia-parent-stop-marker',
          html: `
            <div style="display:flex;align-items:center;gap:5px;transform:translate(-11px,-11px);">
              <span style="width:22px;height:22px;border-radius:9999px;background:${circleBg};border:2px solid #FFFFFF;box-shadow:${
                isArrived
                  ? '0 0 0 4px rgba(21,128,61,0.32), 0 2px 6px rgba(0,0,0,0.35)'
                  : containsActiveChild
                  ? '0 0 0 4px rgba(37,99,235,0.28), 0 2px 6px rgba(0,0,0,0.35)'
                  : '0 2px 5px rgba(0,0,0,0.35)'
              };display:inline-flex;align-items:center;justify-content:center;color:#FFFFFF;font-family:Inter,sans-serif;font-size:11px;font-weight:700;flex-shrink:0;">${
                isCompleted ? '✓' : stop.order
              }</span>
              ${
                containsActiveChild || isNext || isArrived
                  ? `<span style="background:${
                      isArrived || isCompleted ? '#ECFDF5' : '#FFFFFF'
                    };color:${
                      isArrived || isCompleted ? '#065F46' : '#002550'
                    };border:1.5px solid ${
                      isArrived || isCompleted ? '#10B981' : '#2563EB'
                    };border-radius:9999px;padding:1px 8px;font-family:Inter,sans-serif;font-size:10.5px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.22);">${escapeHtml(
                      label
                    )}</span>`
                  : ''
              }
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        L.marker(pt, { icon, zIndexOffset: isArrived ? 420 : containsActiveChild ? 390 : 300 })
          .bindTooltip(
            `Stop #${stop.order}: ${escapeHtml(stop.label)}${
              ownNames.length > 0 ? ` (${escapeHtml(ownNames.join(', '))})` : ''
            } · ${stopStatus}${stop.arrivedAt ? ` (${escapeHtml(stop.arrivedAt)})` : ''}`,
            { direction: 'top' }
          )
          .addTo(overlayGroup);
      });
    } else if (
      activeChild &&
      Number.isFinite(activeChild.pickupLat) &&
      Number.isFinite(activeChild.pickupLng) &&
      activeChild.pickupLat !== 0
    ) {
      const useHome =
        isDropOffMode &&
        Number.isFinite(activeChild.homeLat) &&
        Number.isFinite(activeChild.homeLng) &&
        activeChild.homeLat !== 0;
      const childPt: L.LatLngTuple = useHome
        ? [activeChild.homeLat, activeChild.homeLng]
        : [activeChild.pickupLat, activeChild.pickupLng];
      allPoints.push(childPt);
      const childPin = L.divIcon({
        className: 'nexvia-child-stop-pin',
        html: `
          <div style="display:flex;align-items:center;gap:5px;transform:translate(-11px,-11px);">
            <span style="width:22px;height:22px;border-radius:9999px;background:#2563EB;border:2px solid #FFFFFF;box-shadow:0 0 0 4px rgba(37,99,235,0.28), 0 2px 6px rgba(0,0,0,0.35);display:inline-flex;align-items:center;justify-content:center;color:#FFFFFF;font-size:11px;font-weight:700;">${
              isDropOffMode ? 'D' : 'P'
            }</span>
            <span style="background:#FFFFFF;color:#002550;border:1.5px solid #2563EB;border-radius:9999px;padding:1px 8px;font-family:Inter,sans-serif;font-size:10.5px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.22);">${escapeHtml(
              activeChild.name
            )} ${isDropOffMode ? 'Drop-Off' : 'Pickup'}</span>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker(childPt, { icon: childPin, zIndexOffset: 380 })
        .bindTooltip(
          `${isDropOffMode ? 'Drop-Off Home' : 'Pickup Stop'}: ${escapeHtml(
            useHome ? activeChild.homeAddress : activeChild.pickupAddress
          )}`,
          {
            direction: 'top',
          }
        )
        .addTo(overlayGroup);
    }

    // 5. School Destination Marker
    const shortSchool = school.name.length > 24 ? `${school.name.slice(0, 22)}…` : school.name;
    const schoolIcon = L.divIcon({
      className: 'nexvia-parent-school-marker',
      html: `
        <div style="display:flex;align-items:center;gap:6px;transform:translate(-11px,-11px);">
          <span style="width:22px;height:22px;border-radius:9999px;background:#BA1A1A;border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.4);display:inline-flex;align-items:center;justify-content:center;color:#FFF;font-size:10px;font-weight:700;">S</span>
          <span style="background:#002550;color:#FFFFFF;border:1.5px solid #FFFFFF;border-radius:9999px;padding:2px 9px;font-family:Inter,sans-serif;font-size:10.5px;font-weight:700;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.35);">${escapeHtml(
            shortSchool
          )}</span>
        </div>
      `,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
    L.marker(schoolPt, { icon: schoolIcon, zIndexOffset: 260 })
      .bindTooltip(`School Destination: ${escapeHtml(school.name)}`, { direction: 'top' })
      .addTo(overlayGroup);

    // 6. Real GPS Bus Marker (uses real device coordinates or last known combinedRoute GPS)
    const busLat = device?.lat ?? combinedRoute?.liveBusLocation?.lat ?? null;
    const busLng = device?.lng ?? combinedRoute?.liveBusLocation?.lng ?? null;
    const busStatus = device?.status ?? combinedRoute?.liveBusLocation?.status ?? 'OFFLINE';

    if (bus && busLat !== null && busLng !== null && Number.isFinite(busLat) && Number.isFinite(busLng)) {
      const busPt: L.LatLngTuple = [busLat, busLng];
      allPoints.push(busPt);

      const isOnline = busStatus === 'ONLINE';
      const isUnavailable = busStatus === 'GPS UNAVAILABLE';
      const dotBg = isOnline ? '#2563EB' : isUnavailable ? '#BA1A1A' : '#475569';
      const pillBg = isOnline ? '#002550' : isUnavailable ? '#93000A' : '#334155';
      const pulseRing = isOnline
        ? '<span style="position:absolute;inset:-6px;border-radius:9999px;background:rgba(37,99,235,0.32);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></span>'
        : '';

      const busIcon = L.divIcon({
        className: 'nexvia-parent-bus-marker',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;">
            <div style="position:relative;width:30px;height:30px;border-radius:9999px;background:${dotBg};border:3px solid #FFFFFF;box-shadow:0 4px 12px rgba(0,37,80,0.45);display:flex;align-items:center;justify-content:center;color:#FFFFFF;">
              ${pulseRing}
              <span style="position:relative;font-size:12px;font-weight:800;font-family:Inter,sans-serif;">🚌</span>
            </div>
            <span style="margin-top:4px;background:${pillBg};color:#FFFFFF;border:1.5px solid #FFFFFF;border-radius:9999px;padding:1px 8px;font-family:'Source Code Pro',monospace;font-size:10.5px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${escapeHtml(
              bus.reg
            )}${!isOnline ? ' · OFF' : ''}</span>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      L.marker(busPt, { icon: busIcon, zIndexOffset: 650 })
        .bindTooltip(
          `${escapeHtml(bus.reg)} · ${busLat.toFixed(5)}, ${busLng.toFixed(5)} (${busStatus})`,
          { direction: 'top' }
        )
        .addTo(overlayGroup);
    }

    if (allPoints.length > 0 && fittedKeyRef.current !== boundsKey) {
      fittedKeyRef.current = boundsKey;
      map.fitBounds(L.latLngBounds(allPoints), {
        padding: [52, 52],
        maxZoom: 15,
        animate: false,
      });
    }
  }, [school, bus, device, activeChild, combinedRoute, boundsKey]);

  // Recenter action
  useEffect(() => {
    const map = mapRef.current;
    if (!map || recenterSignal === 0) return;
    const pts: L.LatLngTuple[] = [[school.lat, school.lng]];
    const busLat = device?.lat ?? combinedRoute?.liveBusLocation?.lat ?? null;
    const busLng = device?.lng ?? combinedRoute?.liveBusLocation?.lng ?? null;
    if (busLat !== null && busLng !== null) {
      pts.push([busLat, busLng]);
    }
    if (combinedRoute) {
      combinedRoute.orderedStops.forEach((s) => pts.push([s.lat, s.lng]));
    }
    if (pts.length > 0) {
      map.fitBounds(L.latLngBounds(pts), { padding: [52, 52], maxZoom: 15, animate: true });
    }
  }, [recenterSignal, school.lat, school.lng, device?.lat, device?.lng, combinedRoute]);

  // Zoom +/- controls
  useEffect(() => {
    const map = mapRef.current;
    if (!map || zoomDeltaSignal.seq === 0) return;
    if (zoomDeltaSignal.delta > 0) {
      map.zoomIn();
    } else if (zoomDeltaSignal.delta < 0) {
      map.zoomOut();
    }
  }, [zoomDeltaSignal]);

  return (
    <div
      className={`relative w-full ${minHeightClass} overflow-hidden select-none isolate z-0 ${
        mode === 'satellite' ? 'bg-[#172836]' : 'bg-light-surface-container'
      }`}
    >
      <div
        ref={containerRef}
        aria-label="Parent live bus tracking map"
        className={`w-full h-full ${minHeightClass} z-0`}
      />

      {routeUnavailable && (
        <div
          role="status"
          className="absolute bottom-3 left-3 z-[450] inline-flex items-center gap-2 rounded-xl bg-warning-container text-on-warning-container border border-warning/40 px-3 py-1.5 text-[12px] font-semibold shadow-sm"
        >
          <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
          <span>Road route preview unavailable right now — live GPS pins remain active.</span>
        </div>
      )}
    </div>
  );
};
