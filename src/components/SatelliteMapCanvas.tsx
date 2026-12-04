import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Bus,
  BusStop,
  CombinedBusRouteData,
  GpsDevice,
  SchoolConfig,
} from '../types/fleet';
import {
  fetchOsrmRoadPath,
  getCachedOsrmResult,
  haversineMetersClient,
  LatLngTuple,
} from '../utils/osrm';
import { AlertTriangle } from 'lucide-react';

interface SatelliteMapCanvasProps {
  mode?: 'satellite' | 'street';
  zoom?: number;
  school: SchoolConfig;
  stops?: BusStop[];
  buses?: Array<{
    bus: Bus;
    device: GpsDevice;
  }>;
  selectedBusId?: number | null;
  combinedRoute?: CombinedBusRouteData | null;
  originalRouteCoords?: Array<[number, number]>;
  showOriginalComparison?: boolean;
  onSelectBus?: (busId: number) => void;
  onPickLocation?: (lat: number, lng: number) => void;
  showAllBusRoutes?: boolean;
  suppressDirectBusFallback?: boolean;
  minHeightClass?: string;
  osrmUrl?: string;
  focusBusTrigger?: number;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const SatelliteMapCanvas: React.FC<SatelliteMapCanvasProps> = ({
  mode = 'satellite',
  zoom = 1,
  school,
  stops = [],
  buses = [],
  selectedBusId,
  combinedRoute = null,
  originalRouteCoords = [],
  showOriginalComparison = false,
  onSelectBus,
  onPickLocation,
  showAllBusRoutes = false,
  suppressDirectBusFallback = false,
  minHeightClass = 'min-h-[360px]',
  osrmUrl,
  focusBusTrigger = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const fittedKeyRef = useRef<string>('');
  const onSelectBusRef = useRef(onSelectBus);
  const onPickLocationRef = useRef(onPickLocation);
  onSelectBusRef.current = onSelectBus;
  onPickLocationRef.current = onPickLocation;

  const effectiveOsrmUrl = osrmUrl || school.osrmUrl || 'https://router.project-osrm.org';
  const [osrmRevision, setOsrmRevision] = useState(0);

  // Only fall back to 2-point bus->school OSRM fetch when combinedRoute is not active for the selected bus
  const lastRouteOriginRef = useRef<Map<number, LatLngTuple>>(new Map());

  const busToSchoolRoutes = useMemo(() => {
    if (suppressDirectBusFallback) return [];
    const validBuses = buses.filter(
      ({ device }) =>
        device.lat !== null &&
        device.lng !== null &&
        Number.isFinite(device.lat) &&
        Number.isFinite(device.lng)
    );

    const targetBuses = showAllBusRoutes
      ? validBuses
      : selectedBusId
      ? validBuses.filter(({ bus }) => bus.id === selectedBusId)
      : validBuses.slice(0, 1);

    return targetBuses
      .filter(({ bus }) => !(combinedRoute && combinedRoute.busId === bus.id))
      .map(({ bus, device }) => {
        const curLat = device.lat!;
        const curLng = device.lng!;
        const prev = lastRouteOriginRef.current.get(bus.id);
        let origin: LatLngTuple = [curLat, curLng];
        if (prev && haversineMetersClient(prev[0], prev[1], curLat, curLng) < 60) {
          origin = prev;
        } else {
          lastRouteOriginRef.current.set(bus.id, origin);
        }

        const points: LatLngTuple[] = [origin, [school.lat, school.lng]];
        return { bus, device, points };
      });
  }, [
    buses,
    selectedBusId,
    showAllBusRoutes,
    suppressDirectBusFallback,
    school.lat,
    school.lng,
    combinedRoute,
  ]);

  const boundsKey = useMemo(() => {
    const busKey = buses.map((b) => `${b.bus.id}:${b.device.lat ?? ''}`).join(',');
    const combinedKey = combinedRoute
      ? `${combinedRoute.busId}:${combinedRoute.tripMode}:${combinedRoute.orderedStops
          .map((s) => s.stopKey)
          .join(',')}:${combinedRoute.coordinates.length}`
      : '';
    return `${school.lat.toFixed(4)},${school.lng.toFixed(4)}|${selectedBusId ?? ''}|${busKey}|${combinedKey}`;
  }, [buses, school.lat, school.lng, selectedBusId, combinedRoute]);

  useEffect(() => {
    let cancelled = false;
    busToSchoolRoutes.forEach(({ points }) => {
      if (getCachedOsrmResult(points, effectiveOsrmUrl)) return;
      fetchOsrmRoadPath(points, effectiveOsrmUrl).then(() => {
        if (!cancelled) {
          setOsrmRevision((v) => v + 1);
        }
      });
    });
    return () => {
      cancelled = true;
    };
  }, [busToSchoolRoutes, effectiveOsrmUrl]);

  const routeUnavailable = useMemo(() => {
    if (combinedRoute) {
      return (
        Boolean(combinedRoute.busStartLocation || combinedRoute.liveBusLocation) &&
        combinedRoute.geometryStatus === 'unavailable'
      );
    }
    return busToSchoolRoutes.some(({ points }) => {
      const res = getCachedOsrmResult(points, effectiveOsrmUrl);
      return res?.status === 'unavailable';
    });
  }, [combinedRoute, busToSchoolRoutes, effectiveOsrmUrl, osrmRevision]);

  // Initialize Leaflet map once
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

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onPickLocationRef.current) {
        onPickLocationRef.current(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      }
    });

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
  }, []);

  // Switch between Satellite Imagery (Esri World Imagery + Labels) and Street Map (OpenStreetMap)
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

  // Render ONE continuous Blue OSRM Road Route, Bus Start Marker, Numbered Student Pickup Markers, School, and Live Buses
  useEffect(() => {
    const map = mapRef.current;
    const overlayGroup = overlayGroupRef.current;
    if (!map || !overlayGroup) return;

    overlayGroup.clearLayers();
    const allPoints: L.LatLngTuple[] = [];

    // 1. School Geofence Radius Ring
    const schoolPt: L.LatLngTuple = [school.lat, school.lng];
    allPoints.push(schoolPt);
    L.circle(schoolPt, {
      radius: Math.max(100, school.alertRadiusMeters || 500),
      color: '#0284C7',
      weight: 1.5,
      dashArray: '6 6',
      fillColor: '#0284C7',
      fillOpacity: 0.08,
    })
      .bindTooltip(`School Arrival Alert Zone (${school.alertRadiusMeters}m)`)
      .addTo(overlayGroup);

    // 2a. Optional Original Route Comparison Polyline (road-following dashed amber)
    if (showOriginalComparison && originalRouteCoords.length >= 2) {
      originalRouteCoords.forEach((pt) => allPoints.push(pt));
      L.polyline(originalRouteCoords, {
        color: '#FFFFFF',
        weight: 6,
        opacity: 0.55,
        dashArray: '8 8',
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(overlayGroup);

      L.polyline(originalRouteCoords, {
        color: '#F59E0B',
        weight: 3.5,
        opacity: 0.92,
        dashArray: '8 8',
        lineCap: 'round',
        lineJoin: 'round',
      })
        .bindTooltip('Original Route (Before Optimization)', { sticky: true })
        .addTo(overlayGroup);
    }

    // 2. Single Continuous Combined Blue Road Route (NO straight-line fallback if OSRM unavailable)
    if (combinedRoute) {
      if (combinedRoute.geometryStatus === 'ok' && combinedRoute.coordinates.length >= 2) {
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
        L.polyline(combinedRoute.coordinates, {
          color: '#0284C7',
          weight: 4.5,
          opacity: 1,
          lineCap: 'round',
          lineJoin: 'round',
        })
          .bindTooltip(
            combinedRoute.tripMode === 'dropoff'
              ? `${escapeHtml(combinedRoute.busReg)} Combined Drop-Off Route${distKm}`
              : `${escapeHtml(combinedRoute.busReg)} ${
                  combinedRoute.optimizationStatus === 'vrp_applied' ? 'VRP Optimized' : 'Combined'
                } Pickup Route → ${escapeHtml(school.name)}${distKm}`,
            { sticky: true }
          )
          .addTo(overlayGroup);
      }
    } else {
      busToSchoolRoutes.forEach(({ bus, points }) => {
        const result = getCachedOsrmResult(points, effectiveOsrmUrl);
        if (result && result.status === 'ok' && result.coordinates.length >= 2) {
          result.coordinates.forEach((pt) => allPoints.push(pt));

          L.polyline(result.coordinates, {
            color: '#FFFFFF',
            weight: 7.5,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(overlayGroup);

          L.polyline(result.coordinates, {
            color: '#0284C7',
            weight: 4.5,
            opacity: 1,
            lineCap: 'round',
            lineJoin: 'round',
          })
            .bindTooltip(`${escapeHtml(bus.reg)} → ${escapeHtml(school.name)} (OSRM Road Route)`, {
              sticky: true,
            })
            .addTo(overlayGroup);
        }
      });
    }

    // 3. Bus Starting Location marker (when distinct or when combinedRoute active)
    if (combinedRoute?.busStartLocation) {
      const startPt: L.LatLngTuple = [
        combinedRoute.busStartLocation.lat,
        combinedRoute.busStartLocation.lng,
      ];
      allPoints.push(startPt);

      const livePt = combinedRoute.liveBusLocation;
      const isDistinctFromLive =
        !livePt ||
        haversineMetersClient(startPt[0], startPt[1], livePt.lat, livePt.lng) > 35;

      if (isDistinctFromLive) {
        const startIcon = L.divIcon({
          className: 'nexvia-bus-start-marker',
          html: `
            <div style="display:flex;align-items:center;gap:5px;transform:translate(-10px,-10px);">
              <span style="width:18px;height:18px;border-radius:9999px;background:#334155;border:2px solid #FFFFFF;box-shadow:0 2px 5px rgba(0,0,0,0.4);display:inline-flex;align-items:center;justify-content:center;color:#FFF;font-size:9px;font-weight:700;">B</span>
              <span style="background:#334155;color:#FFFFFF;border:1px solid #FFFFFF;border-radius:4px;padding:1px 6px;font-family:'Red Hat Text',sans-serif;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 5px rgba(0,0,0,0.35);">Bus Start</span>
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        L.marker(startPt, { icon: startIcon, zIndexOffset: 220 })
          .bindTooltip(
            `Bus Starting Location (${startPt[0].toFixed(5)}, ${startPt[1].toFixed(5)})`,
            { direction: 'top' }
          )
          .addTo(overlayGroup);
      }
    }

    // 4. Numbered Student Pickup / Drop-Off Stop Markers (from combinedRoute) OR generic stops
    if (combinedRoute && combinedRoute.orderedStops.length > 0) {
      const isDropOff = combinedRoute.tripMode === 'dropoff';
      const stopRadius = Math.max(20, combinedRoute.stopGeofenceRadiusMeters || 50);
      combinedRoute.orderedStops.forEach((stop) => {
        const pt: L.LatLngTuple = [stop.lat, stop.lng];
        allPoints.push(pt);

        const isNext =
          (isDropOff ? combinedRoute.nextDropOffStop?.stopKey : combinedRoute.nextStop?.stopKey) ===
          stop.stopKey;
        const stopStatus = stop.stopStatus;
        const isCompleted = stopStatus === 'COMPLETED';
        const isArrived = stopStatus === 'ARRIVED';
        const isApproaching = stopStatus === 'APPROACHING';
        const circleBg = isCompleted
          ? '#15803D'
          : isArrived
          ? '#16A34A'
          : isNext || isApproaching
          ? '#0284C7'
          : '#B45309';

        if (isArrived || isNext) {
          L.circle(pt, {
            radius: stopRadius,
            color: isArrived ? '#16A34A' : '#0284C7',
            weight: 1.5,
            dashArray: '4 4',
            fillColor: isArrived ? '#16A34A' : '#0284C7',
            fillOpacity: isArrived ? 0.16 : 0.08,
          }).addTo(overlayGroup);
        }

        const isParentScoped = stop.students.some((s) => s.isOwnChild !== undefined);
        const authorizedNames = isParentScoped
          ? stop.students.filter((s) => s.isOwnChild).map((s) => s.name)
          : stop.students.map((s) => s.name);

        let badgeLabel = '';
        if (authorizedNames.length > 0) {
          const previewNames = authorizedNames.slice(0, 2).join(', ');
          const extra = authorizedNames.length > 2 ? ` +${authorizedNames.length - 2}` : '';
          badgeLabel = `${previewNames}${extra}`;
        } else {
          badgeLabel = stop.label || (isDropOff ? 'Drop-Off Stop' : 'Pickup Stop');
        }

        const pillText = isCompleted
          ? `${stop.order}. ${badgeLabel} · COMPLETED`
          : isArrived
          ? `${stop.order}. ${badgeLabel} · ARRIVED`
          : isApproaching
          ? `${stop.order}. ${badgeLabel} · APPROACHING`
          : isNext
          ? `Next #${stop.order}: ${badgeLabel}`
          : `${stop.order}. ${badgeLabel}`;

        const icon = L.divIcon({
          className: 'nexvia-pickup-stop-marker',
          html: `
            <div style="display:flex;align-items:center;gap:5px;transform:translate(-11px,-11px);pointer-events:auto;">
              <span style="width:22px;height:22px;border-radius:9999px;background:${circleBg};border:2px solid #FFFFFF;box-shadow:${
            isArrived
              ? '0 0 0 4px rgba(22,163,74,0.35), 0 2px 6px rgba(0,0,0,0.45)'
              : isNext
              ? '0 0 0 3px rgba(2,132,199,0.35), 0 2px 6px rgba(0,0,0,0.45)'
              : '0 2px 5px rgba(0,0,0,0.4)'
          };display:inline-flex;align-items:center;justify-content:center;color:#FFFFFF;font-family:'Source Code Pro',monospace;font-size:11px;font-weight:700;flex-shrink:0;">${
            isCompleted ? '✓' : stop.order
          }</span>
              <span style="background:${
                isArrived || isCompleted ? '#F0FDF4' : '#FFFFFF'
              };color:${isArrived || isCompleted ? '#166534' : '#1B1C1E'};border:1px solid ${
            isArrived || isCompleted ? '#86EFAC' : isNext || isApproaching ? '#0284C7' : '#CBD5E1'
          };border-radius:4px;padding:1px 6px;font-family:'Red Hat Text',sans-serif;font-size:10.5px;font-weight:600;white-space:nowrap;box-shadow:0 2px 5px rgba(0,0,0,0.28);">${escapeHtml(
            pillText
          )}</span>
            </div>
          `,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const tooltipStudents =
          authorizedNames.length > 0
            ? authorizedNames.join(', ')
            : `${stop.totalStudents} assigned student(s)`;
        const arrivedSuffix = stop.arrivedAt ? ` · Arrived ${stop.arrivedAt}` : '';

        L.marker(pt, { icon, zIndexOffset: isArrived ? 410 : isNext ? 380 : 300 })
          .bindTooltip(
            `${isDropOff ? 'Drop-Off' : 'Stop'} #${stop.order}: ${escapeHtml(stop.label)} · ${escapeHtml(
              tooltipStudents
            )} (${stopStatus}${escapeHtml(arrivedSuffix)})`,
            { direction: 'top' }
          )
          .addTo(overlayGroup);
      });
    } else if (!combinedRoute && !suppressDirectBusFallback) {
      stops.forEach((st) => {
        const pt: L.LatLngTuple = [st.lat, st.lng];
        allPoints.push(pt);
        L.circleMarker(pt, {
          radius: 5.5,
          fillColor: '#B45309',
          fillOpacity: 1,
          color: '#FFFFFF',
          weight: 2,
        })
          .bindTooltip(
            `Stop ${st.stopOrder}: ${escapeHtml(st.name)} (${escapeHtml(st.pickupTime)})`,
            { direction: 'top' }
          )
          .addTo(overlayGroup);
      });
    }

    // 5. Single Configured School Destination Marker
    const shortName = school.name.length > 26 ? `${school.name.slice(0, 24)}…` : school.name;
    const schoolIcon = L.divIcon({
      className: 'nexvia-school-marker',
      html: `
        <div style="display:flex;align-items:center;gap:6px;transform:translate(-10px,-12px);pointer-events:auto;">
          <span style="width:20px;height:20px;border-radius:9999px;background:#001229;border:2.5px solid #FFFFFF;box-shadow:0 2px 6px rgba(0,0,0,0.45);display:inline-flex;align-items:center;justify-content:center;color:#FFF;font-size:10px;font-weight:700;flex-shrink:0;">S</span>
          <span style="background:#001229;color:#FFFFFF;border:1.5px solid #FFFFFF;border-radius:4px;padding:2px 8px;font-family:'Red Hat Text',sans-serif;font-size:11px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.4);">${escapeHtml(
            shortName
          )}</span>
        </div>
      `,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });

    L.marker(schoolPt, { icon: schoolIcon, zIndexOffset: 260 })
      .bindTooltip(`Final Destination: ${escapeHtml(school.name)} — ${escapeHtml(school.address)}`, {
        direction: 'top',
      })
      .addTo(overlayGroup);

    // 6. Live Bus Markers
    buses.forEach(({ bus, device }) => {
      if (device.lat === null || device.lng === null) return;
      const pt: L.LatLngTuple = [device.lat, device.lng];
      allPoints.push(pt);

      const isSelected = bus.id === selectedBusId;
      const isOnline = device.status === 'ONLINE';
      const isUnavail = device.status === 'GPS UNAVAILABLE';
      const dotColor = isOnline ? '#15803D' : isUnavail ? '#BA1A1A' : '#475569';
      const labelText = isUnavail ? `${bus.reg} (OFF)` : bus.reg;
      const badgeBg = isUnavail ? '#FFDAD6' : '#FFFFFF';
      const badgeText = isUnavail ? '#93000A' : '#1B1C1E';
      const badgeBorder = isSelected ? '#0284C7' : isUnavail ? '#BA1A1A' : '#CBD5E1';
      const ringShadow = isSelected
        ? '0 0 0 4px rgba(2,132,199,0.45), 0 2px 6px rgba(0,0,0,0.45)'
        : '0 2px 6px rgba(0,0,0,0.45)';

      const icon = L.divIcon({
        className: 'nexvia-bus-marker',
        html: `
          <div style="display:flex;align-items:center;gap:6px;transform:translate(-11px,-12px);cursor:pointer;">
            <span style="width:20px;height:20px;border-radius:9999px;background:${dotColor};border:2.5px solid #FFFFFF;box-shadow:${ringShadow};display:inline-block;flex-shrink:0;"></span>
            <span style="background:${badgeBg};color:${badgeText};border:${
          isSelected ? '1.5px' : '1px'
        } solid ${badgeBorder};border-radius:4px;padding:2px 7px;font-family:'Source Code Pro',monospace;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${escapeHtml(
          labelText
        )}</span>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker(pt, {
        icon,
        zIndexOffset: isSelected ? 600 : 400,
      })
        .bindTooltip(
          `${escapeHtml(bus.reg)} · ${device.lat.toFixed(5)}, ${device.lng.toFixed(5)}${
            bus.distanceMeters !== null && bus.distanceMeters !== undefined
              ? ` · ${bus.distanceMeters}m to school`
              : ''
          }${device.battery ? ` · Battery ${device.battery}` : ''}`,
          { direction: 'top' }
        )
        .addTo(overlayGroup);

      marker.on('click', () => {
        if (onSelectBusRef.current) {
          onSelectBusRef.current(bus.id);
        }
      });
    });

    // Auto-zoom & fit bus(es), pickup stops, and school inside the map
    if (allPoints.length > 0 && fittedKeyRef.current !== boundsKey && focusBusTrigger === 0) {
      fittedKeyRef.current = boundsKey;
      const bounds = L.latLngBounds(allPoints);
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15, animate: false });
    }
  }, [
    combinedRoute,
    originalRouteCoords,
    showOriginalComparison,
    busToSchoolRoutes,
    stops,
    school,
    buses,
    selectedBusId,
    boundsKey,
    effectiveOsrmUrl,
    osrmRevision,
    focusBusTrigger,
  ]);

  // Focus on selected bus, stops & school
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusBusTrigger || !selectedBusId) return;
    const pts: L.LatLngTuple[] = [[school.lat, school.lng]];
    const match = buses.find((b) => b.bus.id === selectedBusId);
    if (match && match.device.lat !== null && match.device.lng !== null) {
      pts.push([match.device.lat, match.device.lng]);
    }
    if (combinedRoute) {
      combinedRoute.orderedStops.forEach((st) => pts.push([st.lat, st.lng]));
      if (combinedRoute.busStartLocation) {
        pts.push([combinedRoute.busStartLocation.lat, combinedRoute.busStartLocation.lng]);
      }
    }
    if (pts.length > 0) {
      map.fitBounds(L.latLngBounds(pts), { padding: [54, 54], maxZoom: 16, animate: true });
    }
  }, [focusBusTrigger]);

  // Respond to zoom controls
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (zoom <= 1) {
      const pts: L.LatLngTuple[] = [
        [school.lat, school.lng],
        ...buses
          .filter(({ device }) => device.lat !== null && device.lng !== null)
          .map(({ device }) => [device.lat!, device.lng!] as L.LatLngTuple),
        ...(combinedRoute
          ? combinedRoute.orderedStops.map((s) => [s.lat, s.lng] as L.LatLngTuple)
          : []),
      ];
      if (pts.length > 0) {
        map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 15 });
      }
    } else {
      const targetZoom = Math.min(18, Math.round(12 + (zoom - 1) * 5));
      map.setZoom(targetZoom);
    }
  }, [zoom]);

  return (
    <div
      className={`relative w-full ${minHeightClass} overflow-hidden select-none isolate z-0 ${
        mode === 'satellite' ? 'bg-[#172836]' : 'bg-[#EFF0F9]'
      } ${onPickLocation ? 'cursor-crosshair' : ''}`}
    >
      <div
        ref={containerRef}
        aria-label="Interactive fleet map"
        className={`w-full h-full ${minHeightClass} z-0`}
      />

      {routeUnavailable && (
        <div
          role="status"
          className="absolute top-3 left-3 z-[500] inline-flex items-center gap-2 rounded bg-warning-container text-on-warning-container border border-warning/50 px-3 py-1.5 text-[12px] font-semibold shadow"
        >
          <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
          <span>Route unavailable — OSRM road path could not be retrieved</span>
        </div>
      )}
    </div>
  );
};
