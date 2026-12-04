import type {
  CombinedBusRouteData,
  CombinedPickupStop,
  SchoolConfig,
  VrpBusPlan,
} from '../types/fleet';

export function vrpPlanToCombinedRoutePreview(params: {
  plan: VrpBusPlan;
  baseRoute: CombinedBusRouteData | null;
  school: SchoolConfig;
}): CombinedBusRouteData {
  const { plan, baseRoute, school } = params;
  const existingStopMap = new Map(
    (baseRoute?.orderedStops || []).map((st) => [st.stopKey, st])
  );

  const orderedStops: CombinedPickupStop[] = plan.optimizedRoute.stops.map((st) => {
    const prev = existingStopMap.get(st.stopKey);
    return {
      order: st.order,
      stopKey: st.stopKey,
      label: st.label,
      lat: st.lat,
      lng: st.lng,
      stopId: st.stopId,
      pickupTime: prev?.pickupTime ?? st.estimatedArrivalTime ?? null,
      dropOffTime: prev?.dropOffTime ?? null,
      stopStatus: st.stopStatus,
      arrivedAt: prev?.arrivedAt ?? null,
      arrivedLat: prev?.arrivedLat ?? null,
      arrivedLng: prev?.arrivedLng ?? null,
      completedAt: prev?.completedAt ?? null,
      distanceFromBusMeters: prev?.distanceFromBusMeters ?? null,
      allPickedUp: prev?.allPickedUp ?? false,
      pickedUpCount: prev?.pickedUpCount ?? 0,
      allDroppedOff: prev?.allDroppedOff ?? false,
      droppedOffCount: prev?.droppedOffCount ?? 0,
      totalStudents: st.studentCount,
      distanceFromPrevMeters: st.legDistanceMeters,
      durationFromPrevSec: st.legDurationSec,
      students: st.studentIds.map((id, idx) => ({
        id,
        name: st.studentNames[idx] || `Student #${id}`,
        pickupAddress: st.label,
        lat: st.lat,
        lng: st.lng,
        stopId: st.stopId,
        pickedUp: prev?.students.find((s) => s.id === id)?.pickedUp ?? false,
        pickedUpAt: prev?.students.find((s) => s.id === id)?.pickedUpAt ?? null,
        droppedOff: false,
        droppedOffAt: null,
      })),
    };
  });

  const nextStop =
    orderedStops.find((s) => s.stopStatus === 'ARRIVED') ||
    orderedStops.find((s) => s.stopStatus === 'APPROACHING') ||
    orderedStops.find((s) => s.stopStatus !== 'COMPLETED') ||
    null;

  return {
    busId: plan.busId,
    busReg: plan.busReg,
    busName: plan.busName,
    tripId: plan.tripId,
    tripCode: plan.tripCode,
    tripStatus: plan.tripStatus,
    tripMode: 'pickup',
    stopGeofenceRadiusMeters: school.stopGeofenceRadiusMeters || 50,
    busStartLocation: plan.liveBusLocation
      ? {
          lat: plan.liveBusLocation.lat,
          lng: plan.liveBusLocation.lng,
          source: plan.liveBusLocation.source,
        }
      : baseRoute?.busStartLocation ?? null,
    liveBusLocation: plan.liveBusLocation
      ? {
          lat: plan.liveBusLocation.lat,
          lng: plan.liveBusLocation.lng,
          status: plan.gpsStatus,
          lastUpdate: plan.liveBusLocation.lastUpdate,
        }
      : baseRoute?.liveBusLocation ?? null,
    schoolDestination: {
      name: school.name,
      address: school.address,
      lat: school.lat,
      lng: school.lng,
    },
    orderedStops,
    nextStop,
    nextDropOffStop: null,
    allStopsCompleted:
      orderedStops.length > 0 && orderedStops.every((s) => s.stopStatus === 'COMPLETED'),
    completedStopsCount: orderedStops.filter((s) => s.stopStatus === 'COMPLETED').length,
    destinationArrivedAt: baseRoute?.destinationArrivedAt ?? null,
    allStudentsCollected:
      orderedStops.length > 0 && orderedStops.every((s) => s.allPickedUp),
    allStudentsDroppedOff: false,
    totalAssignedStudents: plan.assignedStudentCount,
    validAssignedStudents: plan.assignedStudentCount,
    pickedUpStudentCount: plan.pickedUpCount,
    droppedOffStudentCount: 0,
    excludedStudents: baseRoute?.excludedStudents ?? [],
    optimizationStatus: 'vrp_applied',
    optimizationMessage: 'AI Smart VRP Optimized Pickup Route Preview',
    geometryStatus: plan.optimizedRoute.geometryStatus,
    coordinates: plan.optimizedRoute.coordinates,
    totalDistanceMeters: plan.optimizedRoute.totalDistanceMeters,
    totalDurationSec: plan.optimizedRoute.totalDurationSec,
    estimatedArrivalTime: plan.optimizedRoute.estimatedArrivalTime,
    vrpSummary: {
      applied: plan.alreadyApplied,
      appliedAt: null,
      originalDistanceMeters: plan.originalRoute.totalDistanceMeters,
      originalDurationSec: plan.originalRoute.totalDurationSec,
      distanceSavedMeters: plan.distanceSavedMeters,
      timeSavedSec: plan.timeSavedSec,
      originalCoordinates: plan.originalRoute.coordinates,
    },
    generatedAt: new Date().toISOString(),
  };
}
