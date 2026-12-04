import React from 'react';
import {
  ArrowLeft,
  Bus as BusIcon,
  CheckCircle2,
  ChevronRight,
  Clock,
  Headset,
  MapPin,
  Navigation,
  Phone,
  School as SchoolIcon,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  Bus,
  BusStop,
  CombinedBusRouteData,
  Driver,
  FleetRoute,
  SchoolConfig,
  Student,
  Trip,
} from '../../types/fleet';
import {
  getInitials,
  isChildDroppedOffInTrip,
  isChildPickedUpInTrip,
  type ParentScreenId,
} from './parentTypes';

interface ParentChildrenListViewProps {
  school: SchoolConfig;
  students: Student[];
  buses: Bus[];
  routes: FleetRoute[];
  busStops: BusStop[];
  trips: Trip[];
  combinedRoute: CombinedBusRouteData | null;
  onViewProfile: (student: Student) => void;
  onTrackChildBus: (student: Student) => void;
  onOpenEmergency: () => void;
}

export const ParentChildrenListView: React.FC<ParentChildrenListViewProps> = ({
  school,
  students,
  buses,
  routes,
  busStops,
  trips,
  combinedRoute,
  onViewProfile,
  onTrackChildBus,
  onOpenEmergency,
}) => {
  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant px-5 py-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div>
          <h1 className="text-[20px] font-bold text-light-on-surface">My Children</h1>
          <p className="text-[12.5px] text-light-outline tabular-nums">
            {students.length} registered student{students.length === 1 ? '' : 's'} · {school.name}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenEmergency}
          className="min-h-[44px] px-4 rounded-xl bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          <Headset className="w-4 h-4 text-light-primary" />
          <span>School Desk</span>
        </button>
      </div>

      {students.length === 0 ? (
        <div className="bg-light-surface rounded-2xl border border-light-outline-variant p-8 text-center text-[13.5px] text-light-outline">
          No students are currently linked to your parent account.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {students.map((stu) => {
            const bus = buses.find((b) => b.id === stu.busId) || null;
            const route =
              routes.find((r) => r.id === stu.routeId) ||
              (bus?.routeId ? routes.find((r) => r.id === bus.routeId) : null) ||
              null;
            const stop = busStops.find((s) => s.id === stu.stopId) || null;
            const trip =
              trips.find((t) => t.busId === stu.busId && t.status === 'ACTIVE') ||
              trips.find((t) => t.busId === stu.busId) ||
              null;
            const pickupState = isChildPickedUpInTrip(
              stu.id,
              trip,
              combinedRoute?.busId === stu.busId ? combinedRoute : null
            );
            const dropOffState = isChildDroppedOffInTrip(
              stu.id,
              trip,
              combinedRoute?.busId === stu.busId ? combinedRoute : null
            );

            return (
              <article
                key={stu.id}
                className="bg-light-surface rounded-2xl border border-light-outline-variant shadow-sm p-5 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-13 h-13 rounded-2xl bg-light-secondary-container border border-light-primary/25 text-light-on-secondary-container font-bold text-[16px] flex items-center justify-center shrink-0">
                      {getInitials(stu.name)}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-[17px] font-bold text-light-on-surface truncate">{stu.name}</h2>
                      <p className="text-[12.5px] text-light-outline truncate">
                        {stu.admissionNo} · {stu.className}
                      </p>
                      <p className="text-[12px] text-light-outline truncate">{school.name}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label={`Open profile for ${stu.name}`}
                    onClick={() => onViewProfile(stu)}
                    className="w-10 h-10 rounded-full hover:bg-light-surface-container text-light-outline flex items-center justify-center shrink-0 transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>

                <div className="border-t border-light-outline-variant pt-3 flex flex-col gap-2 text-[12.5px]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-light-outline">
                      <BusIcon className="w-4 h-4 text-light-primary" />
                      <span>Assigned Bus</span>
                    </span>
                    <span className="font-bold font-mono text-light-on-surface text-right">
                      {bus ? `${bus.reg}${route ? ` · ${route.shortName}` : ''}` : 'Unassigned'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-light-outline">
                      <MapPin className="w-4 h-4 text-success" />
                      <span>Pickup Stop</span>
                    </span>
                    <span className="font-semibold text-light-on-surface text-right truncate max-w-[60%]">
                      {stop?.name || stu.pickupAddress || 'Configured Pickup Stop'}
                      {stop?.pickupTime ? ` · ${stop.pickupTime}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-light-outline">
                      <SchoolIcon className="w-4 h-4 text-warning" />
                      <span>Drop-off Stop (Home)</span>
                    </span>
                    <span className="font-semibold text-light-on-surface text-right truncate max-w-[60%]">
                      {stu.homeAddress || stop?.name || 'Configured Home Drop-Off'}
                      {stop?.dropOffTime ? ` · ${stop.dropOffTime}` : ''}
                    </span>
                  </div>
                  {(pickupState.pickedUp || dropOffState.droppedOff) && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {pickupState.pickedUp && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-container text-on-success-container text-[11.5px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            Picked Up{pickupState.pickedUpAt ? ` · ${pickupState.pickedUpAt}` : ''}
                          </span>
                        </div>
                      )}
                      {dropOffState.droppedOff && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[11.5px] font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            Dropped Off{dropOffState.droppedOffAt ? ` · ${dropOffState.droppedOffAt}` : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onViewProfile(stu)}
                    className="min-h-[44px] px-3 rounded-xl bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant text-light-on-surface text-[13px] font-bold transition-colors"
                  >
                    View Full Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => onTrackChildBus(stu)}
                    className="min-h-[44px] px-3 rounded-xl bg-light-primary hover:bg-light-primary-container text-white text-[13px] font-bold transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>Track Bus</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface ParentChildProfileViewProps {
  school: SchoolConfig;
  student: Student | null;
  bus: Bus | null;
  driver: Driver | null;
  route: FleetRoute | null;
  stop: BusStop | null;
  trip: Trip | null;
  combinedRoute: CombinedBusRouteData | null;
  onBack: () => void;
  onNavigate: (screen: ParentScreenId) => void;
}

export const ParentChildProfileView: React.FC<ParentChildProfileViewProps> = ({
  school,
  student,
  bus,
  driver,
  route,
  stop,
  trip,
  combinedRoute,
  onBack,
  onNavigate,
}) => {
  if (!student) {
    return (
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant p-8 text-center text-[13.5px] text-light-outline">
        Select a child from My Children to view their complete profile.
      </div>
    );
  }

  const pickupState = isChildPickedUpInTrip(student.id, trip, combinedRoute);
  const dropOffState = isChildDroppedOffInTrip(student.id, trip, combinedRoute);

  return (
    <div className="flex flex-col gap-5">
      {/* Top Bar */}
      <div className="bg-light-surface rounded-2xl border border-light-outline-variant px-4 py-3 flex items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Back to My Children"
            onClick={onBack}
            className="w-11 h-11 rounded-full hover:bg-light-surface-container text-light-on-surface flex items-center justify-center transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[18px] font-bold text-light-on-surface">Child Profile</h1>
            <p className="text-[12px] text-light-outline">
              {student.admissionNo} · {school.name}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('live-tracking')}
          className="min-h-[44px] px-4 rounded-xl bg-light-primary hover:bg-light-primary-container text-white text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          <Navigation className="w-4 h-4" />
          <span>Track Bus</span>
        </button>
      </div>

      {/* Hero Student Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-[#002550] to-[#123B70] text-white p-6 shadow-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-white/15 border border-white/25 text-[20px] font-bold flex items-center justify-center shrink-0">
            {getInitials(student.name)}
          </div>
          <div className="min-w-0">
            <h2 className="text-[22px] font-bold truncate">{student.name}</h2>
            <p className="text-[13px] text-[#D6E3FF]">
              {student.className} · Admission {student.admissionNo}
            </p>
            <p className="text-[12px] text-[#93C5FD] mt-0.5">{school.name}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/15 border border-white/20 text-[12.5px] font-bold">
            <UserCheck className="w-4 h-4 text-[#FBBF24]" />
            <span>
              {pickupState.pickedUp
                ? `Picked Up${pickupState.pickedUpAt ? ` (${pickupState.pickedUpAt})` : ''}`
                : 'Scheduled for Pickup'}
            </span>
          </div>
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/15 border border-white/20 text-[12.5px] font-bold">
            <CheckCircle2 className="w-4 h-4 text-[#93C5FD]" />
            <span>
              {dropOffState.droppedOff
                ? `Dropped Off${dropOffState.droppedOffAt ? ` (${dropOffState.droppedOffAt})` : ''}`
                : 'Drop-Off Pending'}
            </span>
          </div>
        </div>
      </section>

      {/* Details Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 flex flex-col gap-3">
          <h3 className="text-[14px] font-bold uppercase tracking-wider text-light-outline">
            Pickup &amp; Drop-Off Details
          </h3>
          <div className="flex flex-col gap-2.5 text-[13px]">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-light-primary shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-light-on-surface">Assigned Pickup Location</div>
                <div className="text-light-outline">
                  {stop?.name ? `${stop.name} · ` : ''}
                  {student.pickupAddress || 'School Pickup Point'}
                </div>
                {Number.isFinite(student.pickupLat) && Number.isFinite(student.pickupLng) && (
                  <div className="font-mono text-[11.5px] text-light-outline mt-0.5 tabular-nums">
                    {student.pickupLat.toFixed(5)}, {student.pickupLng.toFixed(5)}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-start gap-2.5 pt-2 border-t border-light-outline-variant">
              <Clock className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-light-on-surface">Scheduled Stop Times</div>
                <div className="text-light-outline tabular-nums">
                  Pickup: {stop?.pickupTime || 'Route schedule'} · Drop-Off:{' '}
                  {stop?.dropOffTime || 'Afternoon schedule'}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 pt-2 border-t border-light-outline-variant">
              <ShieldCheck className="w-4 h-4 text-success shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-light-on-surface">Drop-Off / Home Address</div>
                <div className="text-light-outline">{student.homeAddress || 'On file with school'}</div>
                {Number.isFinite(student.homeLat) &&
                  Number.isFinite(student.homeLng) &&
                  student.homeLat !== 0 && (
                    <div className="font-mono text-[11.5px] text-light-outline mt-0.5 tabular-nums">
                      {student.homeLat.toFixed(5)}, {student.homeLng.toFixed(5)}
                    </div>
                  )}
              </div>
            </div>
          </div>
        </section>

        <section className="bg-light-surface rounded-2xl border border-light-outline-variant p-5 flex flex-col gap-3">
          <h3 className="text-[14px] font-bold uppercase tracking-wider text-light-outline">
            Transport &amp; Driver Assignment
          </h3>
          <div className="flex flex-col gap-2.5 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="text-light-outline">Assigned Bus</span>
              <span className="font-mono font-bold text-light-on-surface">
                {bus ? `${bus.reg} (${bus.name})` : 'Unassigned'}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
              <span className="text-light-outline">Assigned Route</span>
              <span className="font-semibold text-light-on-surface">
                {route ? `${route.shortName} — ${route.name}` : 'School Route'}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
              <span className="text-light-outline">Driver</span>
              <span className="font-semibold text-light-on-surface">
                {driver?.name || 'Pending Driver'}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
              <span className="text-light-outline">Driver Contact</span>
              {driver?.phone ? (
                <a
                  href={`tel:${driver.phone}`}
                  className="inline-flex items-center gap-1 font-mono font-semibold text-success hover:underline"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{driver.phone}</span>
                </a>
              ) : (
                <span className="text-light-outline">Not listed</span>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
