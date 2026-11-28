import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { and, eq, inArray, like, or } from 'drizzle-orm';
import { closeDb, db, ensureDbReady } from './src/db/index.ts';
import {
  buses,
  busStops,
  drivers,
  gpsDevices,
  gpsLocationHistory,
  notifications,
  parents,
  routes,
  schoolConfig,
  students,
  trips,
  tripStopAlerts,
  users,
} from './src/db/schema.ts';
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifySessionToken,
  type SessionUser,
} from './src/server/auth.ts';
import { ensureSeeded, seedSingleSchoolDatabase } from './src/server/seed.ts';
import {
  buildScopedFleetState,
  ensureTrackerPollingLoop,
  evaluateBusGeofenceAndAlert,
  getSingletonSchool,
  setSocketIO,
  syncDeviceAndEvaluate,
} from './src/server/fleetService.ts';
import { resolveRealTracker } from './src/server/tracker.ts';
import { getCallServiceStatus } from './src/server/twilio.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import {
  buildCombinedBusRoute,
  invalidateCombinedRouteCache,
  isValidCoordinate,
  parseTripProgressNotes,
  serializeTripProgressNotes,
} from './src/server/combinedRoute.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*' },
  });
  setSocketIO(io);

  // Socket.IO room scoping so parent notifications NEVER leak across accounts
  io.use((socket, next) => {
    const token =
      typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
    const user = token ? verifySessionToken(token) : null;
    if (!user) {
      next(new Error('Unauthorized socket connection'));
      return;
    }
    socket.data.user = user;
    next();
  });

  io.on('connection', async (socket) => {
    const user = socket.data.user as SessionUser;
    if (user.role === 'admin') {
      socket.join('admin');
    } else if (user.role === 'parent' && user.parentId) {
      socket.join(`parent:${user.parentId}`);
      try {
        const kids = await db
          .select({ busId: students.busId })
          .from(students)
          .where(eq(students.parentId, user.parentId));
        kids.forEach((k) => {
          if (k.busId) socket.join(`bus:${k.busId}`);
        });
      } catch {
        // Ignore room lookup failure
      }
    }
  });

  app.use(express.json({ limit: '256kb' }));
  app.use(optionalAuth);

  app.use('/api', async (req, res, next) => {
    if (req.path === '/health' || req.path === '/tracker/resolve') {
      next();
      return;
    }
    try {
      await ensureDbReady();
      next();
    } catch (err) {
      console.error('Database initialization error:', err);
      res.status(500).json({ ok: false, error: 'Database initialization failed.' });
    }
  });

  // Healthcheck
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, callServiceStatus: getCallServiceStatus() });
  });

  // REAL TRACKER Link + PIN verification (preserved & enhanced with DB history/geofence sync)
  app.post('/api/tracker/resolve', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      trackerLink?: unknown;
      pin?: unknown;
      deviceId?: unknown;
    };
    const trackerLink = typeof body.trackerLink === 'string' ? body.trackerLink.trim() : '';
    const enteredPin = typeof body.pin === 'string' ? body.pin.trim() : '';

    const result = await resolveRealTracker(trackerLink, enteredPin);
    if (!result.ok) {
      res.status(result.statusCode || 400).json(result);
      return;
    }

    res.json(result);
  });

  // Role-based Login (Admin or Parent-only)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      await ensureTrackerPollingLoop();

      const body = (req.body || {}) as {
        role?: 'admin' | 'parent';
        email?: string;
        phone?: string;
      };

      const role = body.role === 'parent' ? 'parent' : 'admin';
      const email = (body.email || '').trim().toLowerCase();

      if (role === 'parent') {
        const phoneDigits = (body.phone || '').replace(/\D/g, '');
        if (!email) {
          res.status(400).json({ ok: false, error: 'Parent email address is required.' });
          return;
        }
        const matchedParents = await db
          .select()
          .from(parents)
          .where(eq(parents.email, email))
          .limit(1);
        const parent = matchedParents[0];
        if (!parent) {
          res.status(401).json({
            ok: false,
            error: 'No registered parent account found for that email.',
          });
          return;
        }
        if (!parent.active) {
          res.status(403).json({
            ok: false,
            error: 'This parent account is deactivated. Contact school administration.',
          });
          return;
        }
        if (phoneDigits) {
          const storedDigits = parent.phone.replace(/\D/g, '');
          if (!storedDigits.endsWith(phoneDigits.slice(-6))) {
            res.status(401).json({
              ok: false,
              error: 'Phone number does not match registered parent record.',
            });
            return;
          }
        }

        const uid = `parent-${parent.id}`;
        await db
          .insert(users)
          .values({
            uid,
            email: parent.email,
            name: parent.name,
            role: 'parent',
          })
          .onConflictDoNothing();

        const user: SessionUser = {
          uid,
          email: parent.email,
          name: parent.name,
          role: 'parent',
          parentId: parent.id,
        };
        const token = signSessionToken(user);
        res.json({ ok: true, token, user });
        return;
      }

      // Admin login
      const school = await getSingletonSchool();
      const adminEmail =
        email || school?.email || (process.env.ADMIN_EMAIL || 'admin@school.edu').toLowerCase();
      const user: SessionUser = {
        uid: 'admin-primary',
        email: adminEmail,
        name: 'School Administrator',
        role: 'admin',
      };
      const token = signSessionToken(user);
      res.json({ ok: true, token, user });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Firebase Auth Google Sign-In verification endpoint
  app.post('/api/auth/google', async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      await ensureTrackerPollingLoop();

      const body = (req.body || {}) as {
        idToken?: unknown;
        preferredRole?: 'admin' | 'parent';
      };
      const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
      if (!idToken) {
        res.status(400).json({ ok: false, error: 'Firebase ID token is required.' });
        return;
      }

      const decoded = await adminAuth.verifyIdToken(idToken);
      const email = (decoded.email || '').trim().toLowerCase();
      const displayName = decoded.name || email || 'Verified User';
      if (!email) {
        res.status(400).json({ ok: false, error: 'Verified Google account has no email.' });
        return;
      }

      const matchedParents = await db
        .select()
        .from(parents)
        .where(eq(parents.email, email))
        .limit(1);
      const matchedParent = matchedParents[0];

      let resolvedRole: 'admin' | 'parent' = 'admin';
      let parentId: number | undefined;

      if (body.preferredRole === 'parent') {
        if (!matchedParent) {
          res.status(403).json({
            ok: false,
            error: 'No registered parent account matches your Google email.',
          });
          return;
        }
        if (!matchedParent.active) {
          res.status(403).json({
            ok: false,
            error: 'This parent account is deactivated. Contact school administration.',
          });
          return;
        }
        resolvedRole = 'parent';
        parentId = matchedParent.id;
      } else if (matchedParent && matchedParent.active) {
        resolvedRole = 'parent';
        parentId = matchedParent.id;
      }

      await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          name: displayName,
          role: resolvedRole,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, name: displayName, role: resolvedRole },
        });

      const user: SessionUser = {
        uid: decoded.uid,
        email,
        name: matchedParent ? matchedParent.name : displayName,
        role: resolvedRole,
        parentId,
      };
      const token = signSessionToken(user);
      res.json({ ok: true, token, user });
    } catch (err) {
      console.error('Google auth verification error:', err);
      res.status(401).json({ ok: false, error: 'Invalid or expired Google sign-in token.' });
    }
  });

  // Preview/initial bootstrap for Parent Demo accounts list on Login screen (names/emails only, no sensitive data)
  app.get('/api/auth/parent-directory-hint', async (_req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const rows = await db
        .select({ id: parents.id, name: parents.name, email: parents.email, active: parents.active })
        .from(parents);
      res.json({ ok: true, parents: rows.filter((p) => p.active) });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
    res.json({ ok: true, user: req.user });
  });

  // Scoped Fleet State (Admin sees single-school full fleet; Parent sees ONLY own children & bus)
  app.get('/api/fleet/state', requireAuth, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      await ensureTrackerPollingLoop();
      const data = await buildScopedFleetState(req.user!);
      res.json({ ok: true, ...data });
    } catch (err) {
      console.error('State load error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Update Single-School Configuration (Singleton)
  app.put('/api/school', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const b = (req.body || {}) as Record<string, unknown>;
      const current = await getSingletonSchool();
      if (!current) {
        res.status(404).json({ ok: false, error: 'School configuration missing.' });
        return;
      }

      const lat = typeof b.lat === 'number' && Number.isFinite(b.lat) ? b.lat : current.lat;
      const lng = typeof b.lng === 'number' && Number.isFinite(b.lng) ? b.lng : current.lng;
      const alertRadiusMeters =
        typeof b.alertRadiusMeters === 'number' && Number.isFinite(b.alertRadiusMeters)
          ? Math.max(100, Math.min(5000, Math.round(b.alertRadiusMeters)))
          : current.alertRadiusMeters;
      const pollingIntervalSec =
        typeof b.pollingIntervalSec === 'number' && Number.isFinite(b.pollingIntervalSec)
          ? Math.max(5, Math.min(120, Math.round(b.pollingIntervalSec)))
          : current.pollingIntervalSec;

      const [updated] = await db
        .update(schoolConfig)
        .set({
          name: typeof b.name === 'string' && b.name.trim() ? b.name.trim() : current.name,
          address:
            typeof b.address === 'string' && b.address.trim() ? b.address.trim() : current.address,
          phone: typeof b.phone === 'string' && b.phone.trim() ? b.phone.trim() : current.phone,
          email: typeof b.email === 'string' && b.email.trim() ? b.email.trim() : current.email,
          lat,
          lng,
          alertRadiusMeters,
          pollingIntervalSec,
          osrmUrl:
            typeof b.osrmUrl === 'string' && b.osrmUrl.trim() ? b.osrmUrl.trim() : current.osrmUrl,
          livePollingEnabled:
            typeof b.livePollingEnabled === 'boolean'
              ? b.livePollingEnabled
              : current.livePollingEnabled,
          callsEnabled:
            typeof b.callsEnabled === 'boolean' ? b.callsEnabled : current.callsEnabled,
          authorizedCallNumbers:
            typeof b.authorizedCallNumbers === 'string'
              ? b.authorizedCallNumbers.trim()
              : current.authorizedCallNumbers,
          updatedAt: new Date(),
        })
        .where(eq(schoolConfig.singletonKey, 'primary'))
        .returning();

      await ensureTrackerPollingLoop();
      res.json({ ok: true, school: updated, callServiceStatus: getCallServiceStatus() });
    } catch (err) {
      console.error('Update school error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Register Bus (automatically belongs to single configured school)
  app.post('/api/buses', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const b = (req.body || {}) as Record<string, unknown>;
      const reg = typeof b.reg === 'string' ? b.reg.trim().toUpperCase() : '';
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      if (!reg || !name) {
        res.status(400).json({ ok: false, error: 'Bus registration and name are required.' });
        return;
      }

      const driverId = typeof b.driverId === 'number' && b.driverId > 0 ? b.driverId : null;
      const routeId = typeof b.routeId === 'number' && b.routeId > 0 ? b.routeId : null;
      const gpsDeviceId =
        typeof b.gpsDeviceId === 'number' && b.gpsDeviceId > 0 ? b.gpsDeviceId : null;

      // Keep 1:1 assignments clean before linking to the new bus
      if (driverId) {
        await db.update(buses).set({ driverId: null }).where(eq(buses.driverId, driverId));
      }
      if (routeId) {
        await db.update(buses).set({ routeId: null }).where(eq(buses.routeId, routeId));
      }
      if (gpsDeviceId) {
        await db.update(buses).set({ gpsDeviceId: null }).where(eq(buses.gpsDeviceId, gpsDeviceId));
      }

      const [created] = await db
        .insert(buses)
        .values({
          reg,
          name,
          capacity: typeof b.capacity === 'number' ? Math.max(10, b.capacity) : 40,
          driverId,
          routeId,
          gpsDeviceId,
        })
        .returning();

      if (driverId) {
        const [drv] = await db.select().from(drivers).where(eq(drivers.id, driverId)).limit(1);
        if (drv) {
          let history: Array<{ date: string; busReg: string; note: string }> = [];
          try {
            history = JSON.parse(drv.historyJson || '[]');
          } catch {
            history = [];
          }
          history = [
            {
              date: new Date().toISOString().slice(0, 10),
              busReg: created.reg,
              note: `Assigned to ${created.name} during bus registration`,
            },
            ...history,
          ];
          await db
            .update(drivers)
            .set({ assignedBusId: created.id, historyJson: JSON.stringify(history) })
            .where(eq(drivers.id, driverId));
        }
      }

      if (routeId) {
        await db.update(routes).set({ busId: created.id }).where(eq(routes.id, routeId));
      }

      if (gpsDeviceId) {
        await db
          .update(gpsDevices)
          .set({
            busId: created.id,
            ...(driverId ? { driverId } : {}),
          })
          .where(eq(gpsDevices.id, gpsDeviceId));
      }

      res.json({ ok: true, bus: created });
    } catch (err) {
      console.error('Create bus error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed (check duplicate plate).' });
    }
  });

  // Delete Bus (cleanly unlinks drivers/routes/students/GPS and removes trips/alerts for that bus)
  app.delete('/api/buses/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const busId = Number(req.params.id);
      if (!Number.isInteger(busId) || busId <= 0) {
        res.status(400).json({ ok: false, error: 'Valid bus ID is required.' });
        return;
      }

      const [busRow] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
      if (!busRow) {
        res.status(404).json({ ok: false, error: 'Bus not found.' });
        return;
      }

      const deleteGps = req.query.deleteGps === 'true';

      await db.update(drivers).set({ assignedBusId: null }).where(eq(drivers.assignedBusId, busId));
      await db.update(routes).set({ busId: null }).where(eq(routes.busId, busId));
      await db.update(students).set({ busId: null }).where(eq(students.busId, busId));

      await db.delete(tripStopAlerts).where(eq(tripStopAlerts.busId, busId));
      await db.delete(trips).where(eq(trips.busId, busId));
      await db.delete(notifications).where(eq(notifications.busId, busId));
      await db.delete(gpsLocationHistory).where(eq(gpsLocationHistory.busId, busId));

      if (deleteGps) {
        await db.delete(gpsDevices).where(eq(gpsDevices.busId, busId));
      } else {
        await db.update(gpsDevices).set({ busId: null }).where(eq(gpsDevices.busId, busId));
      }

      await db.delete(buses).where(eq(buses.id, busId));

      io.to('admin').emit('fleet:bus_deleted', { busId });
      io.to(`bus:${busId}`).emit('fleet:bus_deleted', { busId });

      res.json({ ok: true, deletedBusId: busId, deletedReg: busRow.reg });
    } catch (err) {
      console.error('Delete bus error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed while deleting bus.' });
    }
  });

  // Drivers
  app.post('/api/drivers', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const b = (req.body || {}) as Record<string, unknown>;
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      const licenceNo = typeof b.licenceNo === 'string' ? b.licenceNo.trim().toUpperCase() : '';
      if (!name || !licenceNo) {
        res.status(400).json({ ok: false, error: 'Driver name and licence number required.' });
        return;
      }
      const assignedBusId =
        typeof b.assignedBusId === 'number' && b.assignedBusId > 0 ? b.assignedBusId : null;
      let busReg = 'Unassigned';
      if (assignedBusId) {
        const [busRow] = await db.select().from(buses).where(eq(buses.id, assignedBusId)).limit(1);
        if (busRow) busReg = busRow.reg;
      }
      const today = new Date().toISOString().slice(0, 10);
      const history = [{ date: today, busReg, note: 'Initial driver onboarding' }];

      if (assignedBusId) {
        await db
          .update(drivers)
          .set({ assignedBusId: null })
          .where(eq(drivers.assignedBusId, assignedBusId));
      }

      const [created] = await db
        .insert(drivers)
        .values({
          name,
          phone: typeof b.phone === 'string' ? b.phone.trim() : '',
          licenceNo,
          expiryDate: typeof b.expiryDate === 'string' ? b.expiryDate : '2028-06-30',
          assignedBusId,
          historyJson: JSON.stringify(history),
        })
        .returning();

      if (assignedBusId) {
        await db.update(buses).set({ driverId: created.id }).where(eq(buses.id, assignedBusId));
        await db
          .update(gpsDevices)
          .set({ driverId: created.id })
          .where(eq(gpsDevices.busId, assignedBusId));
      }

      res.json({ ok: true, driver: { ...created, history } });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.post('/api/drivers/:id/reassign', requireAdmin, async (req: Request, res: Response) => {
    try {
      const driverId = Number(req.params.id);
      const b = (req.body || {}) as Record<string, unknown>;
      const newBusId =
        typeof b.newBusId === 'number' && Number.isInteger(b.newBusId) && b.newBusId > 0
          ? b.newBusId
          : null;
      const note =
        typeof b.note === 'string' && b.note.trim() ? b.note.trim() : 'Reassigned by Admin';
      const [drv] = await db.select().from(drivers).where(eq(drivers.id, driverId)).limit(1);
      if (!drv) {
        res.status(404).json({ ok: false, error: 'Driver not found.' });
        return;
      }

      let busReg = 'Unassigned';
      if (newBusId) {
        const [busRow] = await db.select().from(buses).where(eq(buses.id, newBusId)).limit(1);
        if (!busRow) {
          res.status(404).json({ ok: false, error: 'Bus not found.' });
          return;
        }
        busReg = busRow.reg;
      }

      // Clear previous links on both driver and target bus
      await db.update(buses).set({ driverId: null }).where(eq(buses.driverId, driverId));
      await db.update(gpsDevices).set({ driverId: null }).where(eq(gpsDevices.driverId, driverId));
      if (newBusId) {
        await db.update(drivers).set({ assignedBusId: null }).where(eq(drivers.assignedBusId, newBusId));
      }

      let history: Array<{ date: string; busReg: string; note: string }> = [];
      try {
        history = JSON.parse(drv.historyJson || '[]');
      } catch {
        history = [];
      }
      history = [
        { date: new Date().toISOString().slice(0, 10), busReg, note },
        ...history,
      ];
      await db
        .update(drivers)
        .set({ assignedBusId: newBusId, historyJson: JSON.stringify(history) })
        .where(eq(drivers.id, driverId));

      if (newBusId) {
        await db.update(buses).set({ driverId }).where(eq(buses.id, newBusId));
        await db.update(gpsDevices).set({ driverId }).where(eq(gpsDevices.busId, newBusId));
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Register or attach REAL TRACKER GPS device (verifies link + PIN, never uses fake location)
  app.post('/api/gps-devices/track-phone', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const b = (req.body || {}) as {
        trackerLink?: string;
        pin?: string;
        busId?: number | null;
        driverId?: number | null;
        name?: string;
      };
      const trackerLink = (b.trackerLink || '').trim();
      const pin = (b.pin || '').trim();

      const resolved = await resolveRealTracker(trackerLink, pin);
      if (!resolved.ok || resolved.lat === undefined || resolved.lng === undefined) {
        res.status(resolved.statusCode || 400).json(resolved);
        return;
      }

      const label = (b.name || resolved.deviceLabel || 'Tracked Phone').trim();
      const androidId = (resolved.androidId || `RT-${Date.now()}`).toUpperCase();
      const lastUpdate = `${resolved.datetime || 'Live'} (${resolved.accuracy || '±GPS'})`;
      const nowIso = resolved.isoTimestamp || new Date().toISOString();

      let targetBusId = b.busId ?? null;
      let existingDevice: typeof gpsDevices.$inferSelect | undefined;

      if (targetBusId) {
        const found = await db
          .select()
          .from(gpsDevices)
          .where(eq(gpsDevices.busId, targetBusId))
          .limit(1);
        existingDevice = found[0];
      }
      if (!existingDevice) {
        const foundByLink = await db
          .select()
          .from(gpsDevices)
          .where(eq(gpsDevices.trackerLink, trackerLink))
          .limit(1);
        existingDevice = foundByLink[0];
        if (existingDevice && !targetBusId) targetBusId = existingDevice.busId;
      }

      if (!targetBusId) {
        // Create a dedicated bus for this live tracked phone under the single school
        const [firstDriver] = await db.select().from(drivers).limit(1);
        const [firstRoute] = await db.select().from(routes).limit(1);
        const assignedDrvId = b.driverId ?? firstDriver?.id ?? null;
        const [createdBus] = await db
          .insert(buses)
          .values({
            reg: `${label.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'LIVE'}-${String(
              Date.now()
            ).slice(-4)}`,
            name: `${label} (Live Phone)`,
            capacity: 36,
            driverId: assignedDrvId,
            routeId: firstRoute?.id ?? null,
          })
          .returning();
        targetBusId = createdBus.id;
        if (assignedDrvId) {
          await db
            .update(drivers)
            .set({ assignedBusId: targetBusId })
            .where(eq(drivers.id, assignedDrvId));
        }
        if (firstRoute?.id) {
          await db
            .update(routes)
            .set({ busId: targetBusId })
            .where(eq(routes.id, firstRoute.id));
        }
      }

      let savedDevice: typeof gpsDevices.$inferSelect;
      if (existingDevice) {
        const [updated] = await db
          .update(gpsDevices)
          .set({
            name: label,
            androidId,
            trackerLink,
            pin,
            busId: targetBusId,
            driverId: b.driverId ?? existingDevice.driverId,
            status: 'ONLINE',
            lastUpdate,
            lastGpsTimestamp: nowIso,
            lat: resolved.lat,
            lng: resolved.lng,
            battery: resolved.battery ?? null,
            isCharging: resolved.isCharging ?? null,
            accuracy: resolved.accuracy ?? null,
            accuracyMeters: resolved.accuracyMeters ?? null,
            isRealTrackerLive: true,
          })
          .where(eq(gpsDevices.id, existingDevice.id))
          .returning();
        savedDevice = updated;
      } else {
        const [created] = await db
          .insert(gpsDevices)
          .values({
            name: label,
            androidId,
            trackerLink,
            pin,
            busId: targetBusId,
            driverId: b.driverId ?? null,
            status: 'ONLINE',
            lastUpdate,
            lastGpsTimestamp: nowIso,
            lat: resolved.lat,
            lng: resolved.lng,
            battery: resolved.battery ?? null,
            isCharging: resolved.isCharging ?? null,
            accuracy: resolved.accuracy ?? null,
            accuracyMeters: resolved.accuracyMeters ?? null,
            isRealTrackerLive: true,
          })
          .returning();
        savedDevice = created;
      }

      await db
        .update(buses)
        .set({
          gpsDeviceId: savedDevice.id,
          ...(b.driverId ? { driverId: b.driverId } : {}),
        })
        .where(eq(buses.id, targetBusId));
      if (b.driverId) {
        await db
          .update(drivers)
          .set({ assignedBusId: targetBusId })
          .where(eq(drivers.id, b.driverId));
      }

      await db.insert(gpsLocationHistory).values({
        gpsDeviceId: savedDevice.id,
        busId: targetBusId,
        lat: resolved.lat,
        lng: resolved.lng,
        accuracyMeters: resolved.accuracyMeters ?? null,
        battery: resolved.battery ?? null,
        recordedAt: nowIso,
      });

      const proximity = await evaluateBusGeofenceAndAlert({
        busId: targetBusId,
        lat: resolved.lat,
        lng: resolved.lng,
        gpsStatus: 'ONLINE',
        lastGpsTimestamp: nowIso,
      });

      res.json({
        ok: true,
        busId: targetBusId,
        device: savedDevice,
        resolved,
        proximity,
      });
    } catch (err) {
      console.error('Track phone error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.patch('/api/gps-devices/:id/assign', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const b = (req.body || {}) as { busId?: number | null; driverId?: number | null };
      const busId = typeof b.busId === 'number' && b.busId > 0 ? b.busId : null;
      const driverId = typeof b.driverId === 'number' && b.driverId > 0 ? b.driverId : null;

      const [existing] = await db.select().from(gpsDevices).where(eq(gpsDevices.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'GPS device not found.' });
        return;
      }

      // Unlink any bus previously pointing to this device
      await db.update(buses).set({ gpsDeviceId: null }).where(eq(buses.gpsDeviceId, id));
      if (busId) {
        await db.update(gpsDevices).set({ busId: null }).where(eq(gpsDevices.busId, busId));
      }

      const [updated] = await db
        .update(gpsDevices)
        .set({ busId, driverId })
        .where(eq(gpsDevices.id, id))
        .returning();

      if (busId) {
        await db
          .update(buses)
          .set({
            gpsDeviceId: id,
            ...(driverId ? { driverId } : {}),
          })
          .where(eq(buses.id, busId));
        if (driverId) {
          await db
            .update(drivers)
            .set({ assignedBusId: busId })
            .where(eq(drivers.id, driverId));
        }
      }

      res.json({ ok: true, device: updated });
    } catch (err) {
      console.error('Assign GPS device error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.patch('/api/gps-devices/:id/status', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const status = String((req.body as { status?: string })?.status || 'OFFLINE');
      const [updated] = await db
        .update(gpsDevices)
        .set({
          status,
          lastUpdate: status === 'ONLINE' ? 'Just now (±6m)' : `${status} (Manual)`,
          lastGpsTimestamp: status === 'ONLINE' ? new Date().toISOString() : undefined,
        })
        .where(eq(gpsDevices.id, id))
        .returning();
      res.json({ ok: true, device: updated });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.post('/api/gps-devices/:id/sync', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const result = await syncDeviceAndEvaluate(id);
      if (!result.ok) {
        res.status(502).json(result);
        return;
      }
      res.json(result);
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Admin GPS Position Update & Geofence Evaluation (for testing/live telemetry ingestion)
  app.post('/api/buses/:id/gps-telemetry', requireAdmin, async (req: Request, res: Response) => {
    try {
      const busId = Number(req.params.id);
      const b = (req.body || {}) as {
        lat?: number;
        lng?: number;
        accuracyMeters?: number;
        battery?: string;
      };
      if (typeof b.lat !== 'number' || typeof b.lng !== 'number') {
        res.status(400).json({ ok: false, error: 'Valid lat and lng are required.' });
        return;
      }

      const [dev] = await db.select().from(gpsDevices).where(eq(gpsDevices.busId, busId)).limit(1);
      if (!dev) {
        res.status(404).json({ ok: false, error: 'No GPS device paired with this bus.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const acc = b.accuracyMeters ? `±${Math.round(b.accuracyMeters)}m` : dev.accuracy || '±6m';
      const [updated] = await db
        .update(gpsDevices)
        .set({
          lat: b.lat,
          lng: b.lng,
          status: 'ONLINE',
          lastGpsTimestamp: nowIso,
          lastUpdate: `${nowIso.slice(11, 19)} (${acc})`,
          battery: b.battery || dev.battery,
          accuracy: acc,
          accuracyMeters: b.accuracyMeters ?? dev.accuracyMeters ?? 6,
        })
        .where(eq(gpsDevices.id, dev.id))
        .returning();

      await db.insert(gpsLocationHistory).values({
        gpsDeviceId: dev.id,
        busId,
        lat: b.lat,
        lng: b.lng,
        accuracyMeters: b.accuracyMeters ?? 6,
        battery: updated.battery,
        recordedAt: nowIso,
      });

      const proximity = await evaluateBusGeofenceAndAlert({
        busId,
        lat: b.lat,
        lng: b.lng,
        gpsStatus: 'ONLINE',
        lastGpsTimestamp: nowIso,
      });

      const gpsPayload = {
        deviceId: updated.id,
        busId,
        lat: updated.lat,
        lng: updated.lng,
        battery: updated.battery,
        accuracy: updated.accuracy,
        status: updated.status,
        lastUpdate: updated.lastUpdate,
        lastGpsTimestamp: updated.lastGpsTimestamp,
        proximityStatus: proximity.proximityStatus,
        distanceMeters: proximity.distanceMeters,
        etaMinutes: proximity.etaMinutes,
      };
      io.to('admin').emit('fleet:gps_update', gpsPayload);
      io.to(`bus:${busId}`).emit('fleet:gps_update', gpsPayload);
      invalidateCombinedRouteCache(busId);

      res.json({ ok: true, device: updated, proximity });
    } catch (err) {
      console.error('GPS telemetry update error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Single Combined School Bus Pickup Route (Admin + Authorized Parent only)
  app.get('/api/buses/:id/combined-route', requireAuth, async (req: Request, res: Response) => {
    try {
      const busId = Number(req.params.id);
      if (!Number.isInteger(busId) || busId <= 0) {
        res.status(400).json({ ok: false, error: 'Valid bus ID required.' });
        return;
      }
      const school = await getSingletonSchool();
      if (!school) {
        res.status(500).json({ ok: false, error: 'School configuration not initialized.' });
        return;
      }

      const result = await buildCombinedBusRoute({
        busId,
        school: {
          name: school.name,
          address: school.address,
          lat: school.lat,
          lng: school.lng,
          osrmUrl: school.osrmUrl,
        },
        user: req.user!,
      });

      if (!result.ok) {
        res.status(result.statusCode || 400).json(result);
        return;
      }
      res.json({ ok: true, route: result.route });
    } catch (err) {
      console.error('Combined route generation error:', err);
      res.status(500).json({ ok: false, error: 'Could not generate combined pickup route.' });
    }
  });

  // Routes & Stops (all terminate at the single school)
  app.post('/api/routes', requireAdmin, async (req: Request, res: Response) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      if (!name) {
        res.status(400).json({ ok: false, error: 'Route name required.' });
        return;
      }
      const shortName =
        typeof b.shortName === 'string' && b.shortName.trim()
          ? b.shortName.trim()
          : name.split('—')[0].trim();
      const busId = typeof b.busId === 'number' && b.busId > 0 ? b.busId : null;
      if (busId) {
        await db.update(routes).set({ busId: null }).where(eq(routes.busId, busId));
      }
      const [created] = await db
        .insert(routes)
        .values({
          name,
          shortName,
          busId,
        })
        .returning();
      if (busId) {
        await db.update(buses).set({ routeId: created.id }).where(eq(buses.id, busId));
      }
      res.json({ ok: true, route: created });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.put('/api/routes/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid route ID required.' });
        return;
      }
      const [current] = await db.select().from(routes).where(eq(routes.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Route not found.' });
        return;
      }
      const b = (req.body || {}) as Record<string, unknown>;
      const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : current.name;
      const shortName =
        typeof b.shortName === 'string' && b.shortName.trim()
          ? b.shortName.trim()
          : name.split('—')[0].trim();
      const busId =
        b.busId === null
          ? null
          : typeof b.busId === 'number' && b.busId > 0
          ? b.busId
          : current.busId;

      await db.update(buses).set({ routeId: null }).where(eq(buses.routeId, id));
      if (busId) {
        await db.update(routes).set({ busId: null }).where(eq(routes.busId, busId));
      }

      const [updated] = await db
        .update(routes)
        .set({ name, shortName, busId })
        .where(eq(routes.id, id))
        .returning();

      if (busId) {
        await db.update(buses).set({ routeId: id }).where(eq(buses.id, busId));
      }
      invalidateCombinedRouteCache();

      res.json({ ok: true, route: updated });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.delete('/api/routes/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid route ID required.' });
        return;
      }
      const [current] = await db.select().from(routes).where(eq(routes.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Route not found.' });
        return;
      }

      const routeStops = await db
        .select({ id: busStops.id })
        .from(busStops)
        .where(eq(busStops.routeId, id));
      const stopIds = routeStops.map((s) => s.id);

      await db.update(buses).set({ routeId: null }).where(eq(buses.routeId, id));
      await db.update(trips).set({ routeId: null }).where(eq(trips.routeId, id));
      await db.update(students).set({ routeId: null }).where(eq(students.routeId, id));
      if (stopIds.length > 0) {
        await db.update(students).set({ stopId: null }).where(inArray(students.stopId, stopIds));
        await db
          .update(tripStopAlerts)
          .set({ stopId: null })
          .where(inArray(tripStopAlerts.stopId, stopIds));
        await db.delete(busStops).where(eq(busStops.routeId, id));
      }

      await db.delete(routes).where(eq(routes.id, id));
      invalidateCombinedRouteCache();
      res.json({ ok: true, deletedRouteId: id });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed while deleting route.' });
    }
  });

  app.post('/api/bus-stops', requireAdmin, async (req: Request, res: Response) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      const routeId = Number(b.routeId);
      if (!name || !routeId) {
        res.status(400).json({ ok: false, error: 'Stop name and routeId required.' });
        return;
      }
      const existing = await db.select().from(busStops).where(eq(busStops.routeId, routeId));
      const school = await getSingletonSchool();
      const [created] = await db
        .insert(busStops)
        .values({
          name,
          routeId,
          pickupTime: typeof b.pickupTime === 'string' ? b.pickupTime.trim() : '07:00 AM',
          lat: typeof b.lat === 'number' && Number.isFinite(b.lat) ? b.lat : (school?.lat ?? 0),
          lng: typeof b.lng === 'number' && Number.isFinite(b.lng) ? b.lng : (school?.lng ?? 0),
          stopOrder: existing.length + 1,
        })
        .returning();
      invalidateCombinedRouteCache();
      res.json({ ok: true, stop: created });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Students & Parents
  app.post('/api/students', requireAdmin, async (req: Request, res: Response) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const admissionNo = typeof b.admissionNo === 'string' ? b.admissionNo.trim().toUpperCase() : '';
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      const parentId = Number(b.parentId);
      if (!admissionNo || !name || !parentId) {
        res.status(400).json({ ok: false, error: 'Admission No, Name, and Parent are required.' });
        return;
      }
      let busId = typeof b.busId === 'number' && b.busId > 0 ? b.busId : null;
      let routeId = typeof b.routeId === 'number' && b.routeId > 0 ? b.routeId : null;
      const stopId = typeof b.stopId === 'number' && b.stopId > 0 ? b.stopId : null;

      let stopRow: typeof busStops.$inferSelect | undefined;
      if (stopId) {
        const [foundStop] = await db
          .select()
          .from(busStops)
          .where(eq(busStops.id, stopId))
          .limit(1);
        stopRow = foundStop;
        if (stopRow && !routeId) {
          routeId = stopRow.routeId;
        }
      }

      if (busId && !routeId) {
        const [busRow] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
        if (busRow?.routeId) {
          routeId = busRow.routeId;
        } else {
          const [routeRow] = await db
            .select()
            .from(routes)
            .where(eq(routes.busId, busId))
            .limit(1);
          routeId = routeRow?.id ?? null;
        }
      } else if (!busId && routeId) {
        const [routeRow] = await db.select().from(routes).where(eq(routes.id, routeId)).limit(1);
        if (routeRow?.busId) {
          busId = routeRow.busId;
        } else {
          const [busRow] = await db
            .select()
            .from(buses)
            .where(eq(buses.routeId, routeId))
            .limit(1);
          busId = busRow?.id ?? null;
        }
      }

      const school = await getSingletonSchool();
      const defaultLat = stopRow?.lat ?? school?.lat ?? 0;
      const defaultLng = stopRow?.lng ?? school?.lng ?? 0;
      const homeLat =
        typeof b.homeLat === 'number' && Number.isFinite(b.homeLat) ? b.homeLat : defaultLat;
      const homeLng =
        typeof b.homeLng === 'number' && Number.isFinite(b.homeLng) ? b.homeLng : defaultLng;
      const pickupLat =
        typeof b.pickupLat === 'number' && Number.isFinite(b.pickupLat)
          ? b.pickupLat
          : (stopRow?.lat ?? homeLat);
      const pickupLng =
        typeof b.pickupLng === 'number' && Number.isFinite(b.pickupLng)
          ? b.pickupLng
          : (stopRow?.lng ?? homeLng);
      const pickupAddress =
        typeof b.pickupAddress === 'string' && b.pickupAddress.trim()
          ? b.pickupAddress.trim()
          : (stopRow?.name || 'Assigned Stop');

      const [created] = await db
        .insert(students)
        .values({
          admissionNo,
          name,
          className: typeof b.className === 'string' ? b.className.trim() : 'Grade 1',
          homeAddress:
            typeof b.homeAddress === 'string' && b.homeAddress.trim()
              ? b.homeAddress.trim()
              : stopRow?.name || school?.address || '',
          homeLat,
          homeLng,
          pickupAddress,
          pickupLat,
          pickupLng,
          parentId,
          busId,
          routeId,
          stopId,
        })
        .returning();
      if (busId) invalidateCombinedRouteCache(busId);
      res.json({ ok: true, student: created });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.put('/api/students/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid student ID required.' });
        return;
      }
      const [current] = await db.select().from(students).where(eq(students.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Student not found.' });
        return;
      }

      const b = (req.body || {}) as Record<string, unknown>;
      const admissionNo =
        typeof b.admissionNo === 'string' && b.admissionNo.trim()
          ? b.admissionNo.trim().toUpperCase()
          : current.admissionNo;
      const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : current.name;
      const className =
        typeof b.className === 'string' && b.className.trim()
          ? b.className.trim()
          : current.className;
      const parentId =
        typeof b.parentId === 'number' && b.parentId > 0 ? b.parentId : current.parentId;
      let busId =
        b.busId === null
          ? null
          : typeof b.busId === 'number' && b.busId > 0
          ? b.busId
          : current.busId;
      const stopId =
        b.stopId === null
          ? null
          : typeof b.stopId === 'number' && b.stopId > 0
          ? b.stopId
          : current.stopId;
      let routeId =
        b.routeId === null
          ? null
          : typeof b.routeId === 'number' && b.routeId > 0
          ? b.routeId
          : null;

      let stopRow: typeof busStops.$inferSelect | undefined;
      if (stopId) {
        const [foundStop] = await db
          .select()
          .from(busStops)
          .where(eq(busStops.id, stopId))
          .limit(1);
        stopRow = foundStop;
        if (stopRow && !routeId) routeId = stopRow.routeId;
      }

      if (busId && !routeId) {
        const [busRow] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
        if (busRow?.routeId) {
          routeId = busRow.routeId;
        } else {
          const [routeRow] = await db
            .select()
            .from(routes)
            .where(eq(routes.busId, busId))
            .limit(1);
          routeId = routeRow?.id ?? null;
        }
      } else if (!busId && routeId) {
        const [routeRow] = await db.select().from(routes).where(eq(routes.id, routeId)).limit(1);
        if (routeRow?.busId) {
          busId = routeRow.busId;
        } else {
          const [busRow] = await db
            .select()
            .from(buses)
            .where(eq(buses.routeId, routeId))
            .limit(1);
          busId = busRow?.id ?? null;
        }
      }

      const homeLat =
        typeof b.homeLat === 'number' && Number.isFinite(b.homeLat) ? b.homeLat : current.homeLat;
      const homeLng =
        typeof b.homeLng === 'number' && Number.isFinite(b.homeLng) ? b.homeLng : current.homeLng;
      const homeAddress =
        typeof b.homeAddress === 'string' && b.homeAddress.trim()
          ? b.homeAddress.trim()
          : current.homeAddress;

      const pickupLat =
        typeof b.pickupLat === 'number' && Number.isFinite(b.pickupLat)
          ? b.pickupLat
          : stopRow?.lat ?? current.pickupLat;
      const pickupLng =
        typeof b.pickupLng === 'number' && Number.isFinite(b.pickupLng)
          ? b.pickupLng
          : stopRow?.lng ?? current.pickupLng;
      const pickupAddress =
        typeof b.pickupAddress === 'string' && b.pickupAddress.trim()
          ? b.pickupAddress.trim()
          : stopRow?.name || current.pickupAddress;

      const [updated] = await db
        .update(students)
        .set({
          admissionNo,
          name,
          className,
          homeAddress,
          homeLat,
          homeLng,
          pickupAddress,
          pickupLat,
          pickupLng,
          parentId,
          busId,
          routeId,
          stopId,
        })
        .where(eq(students.id, id))
        .returning();

      if (current.busId) invalidateCombinedRouteCache(current.busId);
      if (busId) invalidateCombinedRouteCache(busId);
      res.json({ ok: true, student: updated });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed while updating student.' });
    }
  });

  app.delete('/api/students/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid student ID required.' });
        return;
      }
      const [current] = await db.select().from(students).where(eq(students.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Student not found.' });
        return;
      }

      await db.delete(tripStopAlerts).where(eq(tripStopAlerts.studentId, id));
      await db.delete(notifications).where(eq(notifications.studentId, id));
      await db.delete(students).where(eq(students.id, id));
      if (current.busId) invalidateCombinedRouteCache(current.busId);
      res.json({ ok: true, deletedStudentId: id });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed while deleting student.' });
    }
  });

  app.post('/api/parents', requireAdmin, async (req: Request, res: Response) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
      const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
      if (!name || !email) {
        res.status(400).json({ ok: false, error: 'Parent name and email required.' });
        return;
      }
      const [created] = await db
        .insert(parents)
        .values({
          name,
          phone,
          email,
          active: true,
          inAppAlertsEnabled:
            typeof b.inAppAlertsEnabled === 'boolean' ? b.inAppAlertsEnabled : true,
          pushAlertsEnabled:
            typeof b.pushAlertsEnabled === 'boolean' ? b.pushAlertsEnabled : true,
          callConsent: typeof b.callConsent === 'boolean' ? b.callConsent : false,
        })
        .returning();
      res.json({ ok: true, parent: created });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.patch('/api/parents/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid parent ID required.' });
        return;
      }
      const b = (req.body || {}) as Record<string, unknown>;
      const [current] = await db.select().from(parents).where(eq(parents.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Parent not found.' });
        return;
      }
      const nextName = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : current.name;
      const nextEmail =
        typeof b.email === 'string' && b.email.trim()
          ? b.email.trim().toLowerCase()
          : current.email;
      const nextPhone = typeof b.phone === 'string' ? b.phone.trim() : current.phone;

      const [updated] = await db
        .update(parents)
        .set({
          name: nextName,
          phone: nextPhone,
          email: nextEmail,
          active: typeof b.active === 'boolean' ? b.active : current.active,
          inAppAlertsEnabled:
            typeof b.inAppAlertsEnabled === 'boolean'
              ? b.inAppAlertsEnabled
              : current.inAppAlertsEnabled,
          pushAlertsEnabled:
            typeof b.pushAlertsEnabled === 'boolean'
              ? b.pushAlertsEnabled
              : current.pushAlertsEnabled,
          callConsent: typeof b.callConsent === 'boolean' ? b.callConsent : current.callConsent,
        })
        .where(eq(parents.id, id))
        .returning();

      await db
        .update(users)
        .set({ name: nextName, email: nextEmail })
        .where(eq(users.uid, `parent-${id}`));

      res.json({ ok: true, parent: updated });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.delete('/api/parents/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid parent ID required.' });
        return;
      }
      const [current] = await db.select().from(parents).where(eq(parents.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Parent not found.' });
        return;
      }

      await db.delete(tripStopAlerts).where(eq(tripStopAlerts.parentId, id));
      await db.delete(notifications).where(eq(notifications.parentId, id));
      await db.delete(students).where(eq(students.parentId, id));
      await db.delete(users).where(eq(users.uid, `parent-${id}`));
      await db.delete(parents).where(eq(parents.id, id));

      res.json({ ok: true, deletedParentId: id });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed while deleting parent.' });
    }
  });

  // Trips (creating/starting a trip resets arrivalAlertSent & captures starting GPS)
  app.post('/api/trips', requireAdmin, async (req: Request, res: Response) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const busId = Number(b.busId);
      const [busRow] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
      if (!busRow) {
        res.status(400).json({ ok: false, error: 'Valid busId is required.' });
        return;
      }
      const all = await db.select().from(trips);
      const tripCode = `TR-${412 + all.length}`;
      const status = b.status === 'ACTIVE' ? 'ACTIVE' : 'SCHEDULED';
      const now = new Date();
      const startedAt = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

      let startLat: number | undefined;
      let startLng: number | undefined;
      const [dev] = await db
        .select()
        .from(gpsDevices)
        .where(eq(gpsDevices.busId, busRow.id))
        .limit(1);
      if (dev && typeof dev.lat === 'number' && typeof dev.lng === 'number' && isValidCoordinate(dev.lat, dev.lng)) {
        startLat = dev.lat;
        startLng = dev.lng;
      }

      const notesJson = serializeTripProgressNotes({
        startLat,
        startLng,
        pickedUp: {},
      });

      const [created] = await db
        .insert(trips)
        .values({
          tripCode,
          shift: b.shift === 'Afternoon' ? 'Afternoon' : 'Morning',
          busId: busRow.id,
          driverId: busRow.driverId,
          routeId: busRow.routeId,
          status,
          startedAt,
          arrivalAlertSent: false,
          lastProximityStatus: 'FAR FROM SCHOOL',
          notes: notesJson,
        })
        .returning();
      invalidateCombinedRouteCache(busRow.id);
      res.json({ ok: true, trip: created });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.patch('/api/trips/:id/status', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const [current] = await db.select().from(trips).where(eq(trips.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Trip not found.' });
        return;
      }
      const status = String((req.body as { status?: string })?.status || 'ACTIVE');

      let nextNotes = current.notes;
      if (status === 'ACTIVE') {
        const progress = parseTripProgressNotes(current.notes);
        if (!isValidCoordinate(progress.startLat, progress.startLng)) {
          const [dev] = await db
            .select()
            .from(gpsDevices)
            .where(eq(gpsDevices.busId, current.busId))
            .limit(1);
          if (dev && typeof dev.lat === 'number' && typeof dev.lng === 'number' && isValidCoordinate(dev.lat, dev.lng)) {
            progress.startLat = dev.lat;
            progress.startLng = dev.lng;
            nextNotes = serializeTripProgressNotes(progress);
          }
        }
      }

      const [updated] = await db
        .update(trips)
        .set({
          status,
          arrivalAlertSent: status === 'ACTIVE' ? false : undefined,
          endedAt: status === 'COMPLETED' ? new Date().toTimeString().slice(0, 8) : undefined,
          notes: nextNotes,
        })
        .where(eq(trips.id, id))
        .returning();
      invalidateCombinedRouteCache(current.busId);
      res.json({ ok: true, trip: updated });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Confirm or undo student pickup collection on a trip
  app.post('/api/trips/:id/pickup-confirm', requireAdmin, async (req: Request, res: Response) => {
    try {
      const tripId = Number(req.params.id);
      if (!Number.isInteger(tripId) || tripId <= 0) {
        res.status(400).json({ ok: false, error: 'Valid trip ID required.' });
        return;
      }
      const [trip] = await db.select().from(trips).where(eq(trips.id, tripId)).limit(1);
      if (!trip) {
        res.status(404).json({ ok: false, error: 'Trip not found.' });
        return;
      }

      const b = (req.body || {}) as { studentIds?: unknown; collected?: unknown };
      const rawIds = Array.isArray(b.studentIds) ? b.studentIds : [];
      const studentIds = rawIds
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (studentIds.length === 0) {
        res.status(400).json({ ok: false, error: 'At least one valid studentId is required.' });
        return;
      }
      const collected = b.collected !== false;

      const busStudents = await db
        .select()
        .from(students)
        .where(and(eq(students.busId, trip.busId), inArray(students.id, studentIds)));
      if (busStudents.length === 0) {
        res.status(400).json({
          ok: false,
          error: 'No matching students assigned to this trip bus.',
        });
        return;
      }

      const progress = parseTripProgressNotes(trip.notes);
      if (!isValidCoordinate(progress.startLat, progress.startLng)) {
        const [dev] = await db
          .select()
          .from(gpsDevices)
          .where(eq(gpsDevices.busId, trip.busId))
          .limit(1);
        if (dev && typeof dev.lat === 'number' && typeof dev.lng === 'number' && isValidCoordinate(dev.lat, dev.lng)) {
          progress.startLat = dev.lat;
          progress.startLng = dev.lng;
        }
      }
      const pickedUp = { ...(progress.pickedUp || {}) };
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

      for (const stu of busStudents) {
        if (collected) {
          pickedUp[String(stu.id)] = {
            pickedUpAt: timeStr,
            confirmedBy: req.user?.name || 'Driver / Dispatch',
          };
        } else {
          delete pickedUp[String(stu.id)];
        }
      }
      progress.pickedUp = pickedUp;

      await db
        .update(trips)
        .set({ notes: serializeTripProgressNotes(progress) })
        .where(eq(trips.id, tripId));

      invalidateCombinedRouteCache(trip.busId);

      const pickedUpIds = Object.keys(pickedUp)
        .map((k) => Number(k))
        .filter((n) => Number.isInteger(n) && n > 0);

      io.to('admin').emit('trip:pickup_updated', {
        tripId,
        busId: trip.busId,
        pickedUpStudentIds: pickedUpIds,
      });
      io.to(`bus:${trip.busId}`).emit('trip:pickup_updated', {
        tripId,
        busId: trip.busId,
        pickedUpStudentIds: pickedUpIds,
      });

      if (collected) {
        const [busRow] = await db.select().from(buses).where(eq(buses.id, trip.busId)).limit(1);
        const busReg = busRow?.reg || `Bus #${trip.busId}`;
        const parentIds = Array.from(new Set(busStudents.map((s) => s.parentId)));
        const targetParents =
          parentIds.length > 0
            ? await db
                .select()
                .from(parents)
                .where(and(inArray(parents.id, parentIds), eq(parents.active, true)))
            : [];

        for (const parent of targetParents) {
          if (!parent.inAppAlertsEnabled && !parent.pushAlertsEnabled) continue;
          const ownPicked = busStudents
            .filter((s) => s.parentId === parent.id)
            .map((s) => s.name)
            .join(', ');
          if (!ownPicked) continue;
          const [notif] = await db
            .insert(notifications)
            .values({
              audience: 'parent',
              parentId: parent.id,
              studentId: busStudents.find((s) => s.parentId === parent.id)?.id ?? null,
              tripId,
              busId: trip.busId,
              type: 'stop',
              title: `Student Picked Up — ${busReg}`,
              message: `NEXVIA UPDATE: ${ownPicked} boarded bus ${busReg} at ${timeStr}. Trip ${trip.tripCode} is continuing along the combined route to school.`,
              busReg,
              channelInApp: parent.inAppAlertsEnabled,
              channelPush: parent.pushAlertsEnabled,
              channelCall: false,
              timestamp: timeStr,
              read: false,
            })
            .returning();
          if (notif) {
            io.to(`parent:${parent.id}`).emit('notification:new', notif);
          }
        }
      }

      res.json({ ok: true, tripId, busId: trip.busId, pickedUpStudentIds: pickedUpIds });
    } catch (err) {
      console.error('Pickup confirmation error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed confirming pickup.' });
    }
  });

  // Notifications (scoped by role & parentId!)
  app.patch('/api/notifications/:id/read', requireAuth, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const user = req.user!;
      if (user.role === 'parent') {
        await db
          .update(notifications)
          .set({ read: true })
          .where(and(eq(notifications.id, id), eq(notifications.parentId, user.parentId!)));
      } else {
        await db
          .update(notifications)
          .set({ read: true })
          .where(and(eq(notifications.id, id), eq(notifications.audience, 'admin')));
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: Request, res: Response) => {
    try {
      const user = req.user!;
      if (user.role === 'parent') {
        await db
          .update(notifications)
          .set({ read: true })
          .where(
            and(eq(notifications.audience, 'parent'), eq(notifications.parentId, user.parentId!))
          );
      } else {
        await db
          .update(notifications)
          .set({ read: true })
          .where(eq(notifications.audience, 'admin'));
      }
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Remove ONLY confirmed demo/seed records while preserving school_config, Admin auth, and genuine REAL TRACKER devices
  app.post('/api/fleet/cleanup-demo', requireAdmin, async (_req: Request, res: Response) => {
    try {
      await ensureDbReady();

      const demoBusRegs = ['KA-01-AB-4021', 'KA-01-CD-8834', 'KA-01-EF-2091', 'KA-01-MN-1182'];
      const demoDriverLicences = [
        'KA01-2019-004128',
        'KA02-2018-009214',
        'KA03-2020-001873',
        'KA01-2017-007712',
      ];
      const demoParentEmails = [
        'priya.sharma@mail.com',
        'arjun.nair@mail.com',
        'neha.verma@mail.com',
      ];
      const demoStudentAdmissions = [
        'OAK-2026-018',
        'OAK-2026-019',
        'OAK-2026-104',
        'OAK-2026-211',
      ];
      const demoTripCodes = ['TR-409', 'TR-410', 'TR-411', 'TR-402'];
      const demoStopNames = [
        'Hoodi Circle',
        'ITPL Main Gate',
        'HAL Old Airport Rd',
        'Kundalahalli Gate',
        'Brookefield Mall',
      ];
      const demoRouteNames = [
        'Route 04 — Whitefield to School',
        'Route 02 — Indiranagar to School',
        'Route 07 — Marathahalli to School',
        'Route 11 — Kundalahalli to School',
      ];
      const demoNotificationTitles = [
        'Morning Trip #TR-409 Active',
        'Driver Licence Expiring Soon',
        'GPS UNAVAILABLE — KA-01-MN-1182',
      ];

      const demoBusRows = await db
        .select({ id: buses.id })
        .from(buses)
        .where(or(inArray(buses.reg, demoBusRegs), like(buses.name, 'Oakridge %')));
      const demoBusIds = demoBusRows.map((r) => r.id);

      const demoDriverRows = await db
        .select({ id: drivers.id })
        .from(drivers)
        .where(inArray(drivers.licenceNo, demoDriverLicences));
      const demoDriverIds = demoDriverRows.map((r) => r.id);

      const demoDeviceRows = await db
        .select({ id: gpsDevices.id })
        .from(gpsDevices)
        .where(and(eq(gpsDevices.isRealTrackerLive, false), like(gpsDevices.trackerLink, '%sample-rt%')));
      const demoDeviceIds = demoDeviceRows.map((r) => r.id);

      // Unlink genuine real GPS trackers if they were attached to a demo bus or demo driver
      if (demoBusIds.length > 0) {
        await db
          .update(gpsDevices)
          .set({ busId: null })
          .where(and(eq(gpsDevices.isRealTrackerLive, true), inArray(gpsDevices.busId, demoBusIds)));
      }
      if (demoDriverIds.length > 0) {
        await db
          .update(gpsDevices)
          .set({ driverId: null })
          .where(
            and(eq(gpsDevices.isRealTrackerLive, true), inArray(gpsDevices.driverId, demoDriverIds))
          );
      }

      // Delete demo notifications & alerts
      await db
        .delete(notifications)
        .where(
          demoBusIds.length > 0
            ? or(
                inArray(notifications.title, demoNotificationTitles),
                inArray(notifications.busId, demoBusIds)
              )
            : inArray(notifications.title, demoNotificationTitles)
        );

      const demoTripRows = await db
        .select({ id: trips.id })
        .from(trips)
        .where(
          demoBusIds.length > 0
            ? or(inArray(trips.tripCode, demoTripCodes), inArray(trips.busId, demoBusIds))
            : inArray(trips.tripCode, demoTripCodes)
        );
      const demoTripIds = demoTripRows.map((t) => t.id);
      if (demoTripIds.length > 0) {
        await db.delete(tripStopAlerts).where(inArray(tripStopAlerts.tripId, demoTripIds));
        await db.delete(trips).where(inArray(trips.id, demoTripIds));
      }

      await db
        .delete(students)
        .where(inArray(students.admissionNo, demoStudentAdmissions));
      await db.delete(parents).where(inArray(parents.email, demoParentEmails));
      await db.delete(busStops).where(inArray(busStops.name, demoStopNames));
      await db.delete(routes).where(inArray(routes.name, demoRouteNames));

      if (demoDeviceIds.length > 0) {
        await db
          .delete(gpsLocationHistory)
          .where(inArray(gpsLocationHistory.gpsDeviceId, demoDeviceIds));
        await db.delete(gpsDevices).where(inArray(gpsDevices.id, demoDeviceIds));
      }

      if (demoBusIds.length > 0) {
        await db.delete(gpsLocationHistory).where(inArray(gpsLocationHistory.busId, demoBusIds));
        await db.delete(buses).where(inArray(buses.id, demoBusIds));
      }

      if (demoDriverIds.length > 0) {
        await db.delete(drivers).where(inArray(drivers.id, demoDriverIds));
      }

      res.json({
        ok: true,
        removed: {
          buses: demoBusIds.length,
          drivers: demoDriverIds.length,
          demoGpsDevices: demoDeviceIds.length,
          trips: demoTripIds.length,
        },
      });
    } catch (err) {
      console.error('Demo cleanup error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed during demo cleanup.' });
    }
  });

  app.post('/api/fleet/reset', requireAdmin, async (_req: Request, res: Response) => {
    try {
      await seedSingleSchoolDatabase(true);
      res.json({ ok: true });
    } catch (err) {
      console.error('Reset error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`NEXVIA Single-School Fleet Command listening on http://0.0.0.0:${port}`);
  });

  const shutdown = async () => {
    try {
      httpServer.close();
      await closeDb();
    } finally {
      process.exit(0);
    }
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

startServer();
