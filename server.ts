import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { and, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm';
import { closeDb, db, ensureDbReady } from './src/db/index.ts';
import {
  buses,
  busStops,
  drivers,
  gpsDevices,
  gpsLocationHistory,
  notifications,
  parents,
  refreshTokens,
  routes,
  schoolConfig,
  students,
  trips,
  tripStopAlerts,
  users,
} from './src/db/schema.ts';
import {
  ACCESS_COOKIE_NAME,
  clearAuthCookies,
  constantTimeMatch,
  extractRefreshCookie,
  hashPassword,
  hashToken,
  optionalAuth,
  parseCookieHeader,
  REFRESH_TOKEN_TTL_SEC,
  requireAdmin,
  requireAuth,
  requireParent,
  setAuthCookies,
  signRefreshToken,
  signSessionToken,
  verifyCookieCsrf,
  verifyPassword,
  verifyRefreshToken,
  verifySessionToken,
  type SessionUser,
} from './src/server/auth.ts';
import {
  classifyProximity,
  estimateEtaMinutes,
  haversineMeters,
} from './src/server/geofence.ts';
import {
  clearOperationalData,
  ensureSeeded,
  seedSingleSchoolDatabase,
} from './src/server/seed.ts';
import {
  buildScopedFleetState,
  clearDeviceOfflineTracker,
  ensureTrackerPollingLoop,
  evaluateBusGeofenceAndAlert,
  getSingletonSchool,
  ingestDeviceTelemetry,
  markDeviceRemoteObserved,
  recordDeviceStatusChange,
  setSocketIO,
  syncDeviceAndEvaluate,
  triggerAdminGpsOnlineNotification,
  triggerImmediateTrackerSync,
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
import {
  applySmartPickupVrpPlan,
  runSmartPickupVrpOptimization,
} from './src/server/vrpOptimizer.ts';
import {
  formatSchoolDate,
  formatSchoolDateTime,
  formatSchoolTime,
  resolveSchoolTimeZone,
} from './src/server/time.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const httpServer = http.createServer(app);

  const extraCorsOrigins = (process.env.ALLOWED_CORS_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const isAllowedCorsOrigin = (originHeader: string | undefined): boolean => {
    if (!originHeader) return true;
    try {
      const parsed = new URL(originHeader);
      const host = parsed.hostname.toLowerCase();
      const isLocal =
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (host === 'localhost' || host === '127.0.0.1');
      const isCloudOrStudio =
        parsed.protocol === 'https:' &&
        (host.endsWith('.run.app') || host.endsWith('.aistudio.google.com'));
      const isConfigured = extraCorsOrigins.includes(originHeader);
      return isLocal || isCloudOrStudio || isConfigured;
    } catch {
      return false;
    }
  };

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isAllowedCorsOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS'));
        }
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });
  setSocketIO(io);

  // Sync active parent Socket.IO rooms whenever bus/student assignments change
  const syncParentSocketRooms = async (targetParentIds?: number[]) => {
    try {
      const filterSet =
        targetParentIds && targetParentIds.length > 0 ? new Set(targetParentIds) : null;
      for (const [, sock] of io.sockets.sockets) {
        const sockUser = sock.data.user as SessionUser | undefined;
        if (!sockUser || sockUser.role !== 'parent' || !sockUser.parentId) continue;
        if (filterSet && !filterSet.has(sockUser.parentId)) continue;

        const kids = await db
          .select({ busId: students.busId })
          .from(students)
          .where(eq(students.parentId, sockUser.parentId));
        const desiredBusRooms = new Set(
          kids.map((k) => k.busId).filter((id): id is number => id !== null).map((id) => `bus:${id}`)
        );
        for (const room of sock.rooms) {
          if (room.startsWith('bus:') && !desiredBusRooms.has(room)) {
            sock.leave(room);
          }
        }
        for (const room of desiredBusRooms) {
          sock.join(room);
        }
      }
    } catch {
      // Ignore socket room sync failures
    }
  };

  const emitFleetSync = async (params: {
    reason: string;
    busIds?: Array<number | null | undefined>;
    parentIds?: Array<number | null | undefined>;
    syncRooms?: boolean;
  }) => {
    const cleanBusIds = Array.from(
      new Set((params.busIds || []).filter((id): id is number => typeof id === 'number' && id > 0))
    );
    const cleanParentIds = Array.from(
      new Set((params.parentIds || []).filter((id): id is number => typeof id === 'number' && id > 0))
    );
    if (params.syncRooms) {
      await syncParentSocketRooms(cleanParentIds.length > 0 ? cleanParentIds : undefined);
    }
    const payload = {
      reason: params.reason,
      busIds: cleanBusIds,
      timestamp: new Date().toISOString(),
    };
    io.to('admin').emit('fleet:updated', payload);
    for (const bid of cleanBusIds) {
      io.to(`bus:${bid}`).emit('fleet:updated', payload);
    }
    for (const pid of cleanParentIds) {
      io.to(`parent:${pid}`).emit('fleet:updated', payload);
    }
  };

  // Socket.IO room scoping so parent notifications NEVER leak across accounts
  io.use((socket, next) => {
    const handshakeToken =
      typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : '';
    const cookies = parseCookieHeader(socket.handshake.headers.cookie);
    const token = handshakeToken || cookies[ACCESS_COOKIE_NAME] || '';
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

      socket.on(
        'driver:location_update',
        async (
          payload: Record<string, unknown>,
          ack?: (res: { ok: boolean; error?: string }) => void
        ) => {
          try {
            const p = payload && typeof payload === 'object' ? payload : {};
            const lat = typeof p.lat === 'number' ? p.lat : Number(p.lat);
            const lng = typeof p.lng === 'number' ? p.lng : Number(p.lng);
            if (!isValidCoordinate(lat, lng)) {
              ack?.({ ok: false, error: 'Valid lat and lng coordinates are required.' });
              return;
            }
            const deviceIdNum = Number(p.deviceId);
            const busIdNum = Number(p.busId);
            let dev: typeof gpsDevices.$inferSelect | undefined;
            if (Number.isInteger(deviceIdNum) && deviceIdNum > 0) {
              [dev] = await db
                .select()
                .from(gpsDevices)
                .where(eq(gpsDevices.id, deviceIdNum))
                .limit(1);
            } else if (Number.isInteger(busIdNum) && busIdNum > 0) {
              [dev] = await db
                .select()
                .from(gpsDevices)
                .where(eq(gpsDevices.busId, busIdNum))
                .limit(1);
            }
            if (!dev) {
              ack?.({ ok: false, error: 'Matching GPS device not found.' });
              return;
            }

            const rawSpeed =
              typeof p.speedKmh === 'number'
                ? p.speedKmh
                : typeof p.speed === 'number'
                ? p.speed
                : undefined;
            const speedKmh =
              rawSpeed !== undefined && Number.isFinite(rawSpeed) && rawSpeed >= 0 && rawSpeed <= 200
                ? rawSpeed
                : undefined;
            const rawHeading = typeof p.heading === 'number' ? p.heading : undefined;
            const heading =
              rawHeading !== undefined &&
              Number.isFinite(rawHeading) &&
              rawHeading >= 0 &&
              rawHeading <= 360
                ? rawHeading
                : undefined;
            const rawAcc = typeof p.accuracyMeters === 'number' ? p.accuracyMeters : undefined;
            const accuracyMeters =
              rawAcc !== undefined && Number.isFinite(rawAcc) && rawAcc >= 0 && rawAcc <= 5000
                ? rawAcc
                : undefined;
            const battery =
              typeof p.battery === 'string' && p.battery.trim() ? p.battery.trim().slice(0, 16) : undefined;
            const isCharging = typeof p.isCharging === 'boolean' ? p.isCharging : undefined;

            const result = await ingestDeviceTelemetry({
              deviceId: dev.id,
              lat,
              lng,
              speedKmh,
              heading,
              accuracyMeters,
              battery,
              isCharging,
            });
            ack?.({ ok: result.ok, error: result.error });
          } catch {
            ack?.({ ok: false, error: 'Failed to process live location update.' });
          }
        }
      );

      socket.on(
        'driver:heartbeat',
        async (
          payload: Record<string, unknown>,
          ack?: (res: { ok: boolean; error?: string }) => void
        ) => {
          try {
            const p = payload && typeof payload === 'object' ? payload : {};
            const deviceIdNum = Number(p.deviceId);
            const busIdNum = Number(p.busId);
            let dev: typeof gpsDevices.$inferSelect | undefined;
            if (Number.isInteger(deviceIdNum) && deviceIdNum > 0) {
              [dev] = await db
                .select()
                .from(gpsDevices)
                .where(eq(gpsDevices.id, deviceIdNum))
                .limit(1);
            } else if (Number.isInteger(busIdNum) && busIdNum > 0) {
              [dev] = await db
                .select()
                .from(gpsDevices)
                .where(eq(gpsDevices.busId, busIdNum))
                .limit(1);
            }
            if (!dev) {
              ack?.({ ok: false, error: 'Matching GPS device not found.' });
              return;
            }
            const battery =
              typeof p.battery === 'string' && p.battery.trim() ? p.battery.trim().slice(0, 16) : undefined;
            const isCharging = typeof p.isCharging === 'boolean' ? p.isCharging : undefined;

            const result = await ingestDeviceTelemetry({
              deviceId: dev.id,
              heartbeatOnly: true,
              battery,
              isCharging,
            });
            ack?.({ ok: result.ok, error: result.error });
          } catch {
            ack?.({ ok: false, error: 'Failed to process device heartbeat.' });
          }
        }
      );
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

  app.use('/api', (req, res, next) => {
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader && isAllowedCorsOrigin(originHeader)) {
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With'
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(optionalAuth);

  const revokeUserRefreshTokens = async (userUid: string) => {
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userUid, userUid), isNull(refreshTokens.revokedAt)));
  };

  const revokeRefreshJti = async (jti: string) => {
    await db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.jti, jti), isNull(refreshTokens.revokedAt)));
  };

  const issuePersistentSession = async (
    req: Request,
    res: Response,
    user: SessionUser
  ): Promise<string> => {
    const accessToken = signSessionToken(user);
    const jti = crypto.randomUUID();
    const refreshToken = signRefreshToken(user, jti);
    await db.insert(refreshTokens).values({
      jti,
      tokenHash: hashToken(refreshToken),
      userUid: user.uid,
      email: user.email,
      name: user.name,
      role: user.role,
      parentId: user.parentId ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SEC * 1000),
    });
    setAuthCookies(req, res, accessToken, refreshToken);
    return accessToken;
  };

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

  // Public auth status check (non-sensitive: whether admin password protection is claimed + school name)
  app.get('/api/auth/status', async (_req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
      const [adminRow] = await db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.uid, 'admin-primary'))
        .limit(1);
      const school = await getSingletonSchool();
      res.json({
        ok: true,
        hasAdminPassword: Boolean(envPasscode || adminRow?.passwordHash),
        hasCustomAdminPassword: Boolean(adminRow?.passwordHash),
        envPasscodeActive: Boolean(envPasscode),
        schoolName: school?.name || 'NEXVIA Single-School Fleet',
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Authenticated Admin: set or update manual Administrator Email & Password (even when ADMIN_PASSCODE is active)
  app.post('/api/auth/admin/password', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const body = (req.body || {}) as { email?: unknown; password?: unknown };
      const fallbackEmail = (req.user?.email || '').trim().toLowerCase();
      const rawEmail =
        typeof body.email === 'string' && body.email.trim()
          ? body.email.trim().toLowerCase()
          : fallbackEmail;
      const password = typeof body.password === 'string' ? body.password : '';

      if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        res.status(400).json({ ok: false, error: 'Please enter a valid administrator email.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({
          ok: false,
          error: 'Administrator password must be between 6 and 128 characters.',
        });
        return;
      }

      const passwordHash = hashPassword(password);
      const displayName = req.user?.name || 'School Administrator';
      await db
        .insert(users)
        .values({
          uid: 'admin-primary',
          email: rawEmail,
          name: displayName,
          role: 'admin',
          passwordHash,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: rawEmail, name: displayName, role: 'admin', passwordHash },
        });

      const school = await getSingletonSchool();
      if (school) {
        await db
          .update(schoolConfig)
          .set({ email: rawEmail, updatedAt: new Date() })
          .where(eq(schoolConfig.id, school.id));
      }

      await revokeUserRefreshTokens('admin-primary');
      const updatedUser: SessionUser = {
        uid: 'admin-primary',
        email: rawEmail,
        name: displayName,
        role: 'admin',
      };
      const token = await issuePersistentSession(req, res, updatedUser);

      res.json({
        ok: true,
        email: rawEmail,
        hasCustomAdminPassword: true,
        token,
        user: updatedUser,
      });
    } catch (err) {
      console.error('Admin password update error:', err);
      res.status(500).json({ ok: false, error: 'Could not update administrator credentials.' });
    }
  });

  // One-time Admin Password Setup / Claim (locked automatically once claimed or when ADMIN_PASSCODE is set)
  app.post('/api/auth/admin/setup', async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      await ensureTrackerPollingLoop();

      const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
      if (envPasscode) {
        res.status(409).json({
          ok: false,
          error: 'Administrator passcode is managed by server environment configuration.',
        });
        return;
      }

      const [existingAdmin] = await db
        .select()
        .from(users)
        .where(eq(users.uid, 'admin-primary'))
        .limit(1);
      if (existingAdmin?.passwordHash) {
        res.status(409).json({
          ok: false,
          error: 'Administrator password is already configured. Please sign in with your password.',
        });
        return;
      }

      const body = (req.body || {}) as { email?: unknown; password?: unknown; name?: unknown };
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const displayName =
        typeof body.name === 'string' && body.name.trim()
          ? body.name.trim().slice(0, 80)
          : 'School Administrator';

      if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
        res.status(400).json({ ok: false, error: 'Please enter a valid administrator email.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({
          ok: false,
          error: 'Administrator password must be between 6 and 128 characters.',
        });
        return;
      }

      const passwordHash = hashPassword(password);
      await db
        .insert(users)
        .values({
          uid: 'admin-primary',
          email: rawEmail,
          name: displayName,
          role: 'admin',
          passwordHash,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: rawEmail, name: displayName, role: 'admin', passwordHash },
        });

      const school = await getSingletonSchool();
      if (school) {
        await db
          .update(schoolConfig)
          .set({ email: rawEmail, updatedAt: new Date() })
          .where(eq(schoolConfig.id, school.id));
      }

      const user: SessionUser = {
        uid: 'admin-primary',
        email: rawEmail,
        name: displayName,
        role: 'admin',
      };
      const token = await issuePersistentSession(req, res, user);
      res.status(201).json({ ok: true, token, user });
    } catch (err) {
      console.error('Admin setup error:', err);
      res.status(500).json({ ok: false, error: 'Could not configure administrator account.' });
    }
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
        password?: string;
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
          .where(sql`lower(${parents.email}) = ${email}`)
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
        const storedDigits = parent.phone.replace(/\D/g, '');
        if (storedDigits.length >= 6) {
          if (!phoneDigits || !storedDigits.endsWith(phoneDigits.slice(-6))) {
            res.status(401).json({
              ok: false,
              error: 'Phone number does not match registered parent record.',
            });
            return;
          }
        } else if (phoneDigits && storedDigits && !storedDigits.endsWith(phoneDigits.slice(-6))) {
          res.status(401).json({
            ok: false,
            error: 'Phone number does not match registered parent record.',
          });
          return;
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
        const token = await issuePersistentSession(req, res, user);
        res.json({ ok: true, token, user });
        return;
      }

      // Admin login
      const school = await getSingletonSchool();
      const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
      const [adminRow] = await db
        .select()
        .from(users)
        .where(eq(users.uid, 'admin-primary'))
        .limit(1);
      const password = typeof body.password === 'string' ? body.password : '';

      const matchesEnvPasscode = Boolean(
        envPasscode && password && constantTimeMatch(password, envPasscode)
      );
      const matchesDbPassword = Boolean(
        adminRow?.passwordHash &&
          password &&
          verifyPassword(password, adminRow.passwordHash) &&
          (!adminRow.email || !email || email === adminRow.email.toLowerCase())
      );

      if (envPasscode || adminRow?.passwordHash) {
        if (!matchesEnvPasscode && !matchesDbPassword) {
          res.status(401).json({
            ok: false,
            error:
              envPasscode && !adminRow?.passwordHash
                ? 'Invalid administrator email or password. Sign in with Google Admin and set your manual password in Settings, or enter the server passcode.'
                : 'Invalid administrator email or password.',
          });
          return;
        }
      }

      const adminEmail =
        email ||
        adminRow?.email ||
        school?.email ||
        (process.env.ADMIN_EMAIL || 'admin@school.edu').toLowerCase();
      const user: SessionUser = {
        uid: 'admin-primary',
        email: adminEmail,
        name: adminRow?.name || 'School Administrator',
        role: 'admin',
      };
      const token = await issuePersistentSession(req, res, user);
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
        .where(sql`lower(${parents.email}) = ${email}`)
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
      } else {
        const [adminRow] = await db
          .select({ email: users.email, passwordHash: users.passwordHash })
          .from(users)
          .where(eq(users.uid, 'admin-primary'))
          .limit(1);
        if (adminRow?.passwordHash && adminRow.email && email !== adminRow.email.toLowerCase()) {
          res.status(403).json({
            ok: false,
            error: 'This Google account is not authorized as the school administrator.',
          });
          return;
        }
        if (adminRow && !adminRow.passwordHash && adminRow.email === 'admin@school.edu') {
          await db
            .update(users)
            .set({ email, name: displayName })
            .where(eq(users.uid, 'admin-primary'));
        }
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
      const token = await issuePersistentSession(req, res, user);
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

  // Verify active session from access cookie or Bearer header
  app.get('/api/auth/session', async (req: Request, res: Response) => {
    if (!req.user) {
      res.status(401).json({ ok: false, authenticated: false, error: 'No active session.' });
      return;
    }
    try {
      await ensureSeeded();
      let sessionUser = req.user;
      if (sessionUser.role === 'parent') {
        if (!sessionUser.parentId) {
          clearAuthCookies(req, res);
          res.status(401).json({ ok: false, authenticated: false, error: 'Invalid parent session.' });
          return;
        }
        const [parentRow] = await db
          .select()
          .from(parents)
          .where(eq(parents.id, sessionUser.parentId))
          .limit(1);
        if (!parentRow || !parentRow.active) {
          clearAuthCookies(req, res);
          res.status(403).json({
            ok: false,
            authenticated: false,
            error: 'Parent account is deactivated or missing.',
          });
          return;
        }
        sessionUser = {
          uid: sessionUser.uid,
          email: parentRow.email,
          name: parentRow.name,
          role: 'parent',
          parentId: parentRow.id,
        };
      }
      const token = signSessionToken(sessionUser);
      res.json({ ok: true, authenticated: true, token, user: sessionUser });
    } catch {
      res.status(500).json({ ok: false, authenticated: false, error: 'Session verification failed.' });
    }
  });

  // Rotate HTTP-only refresh token and issue a fresh short-lived access token
  app.post('/api/auth/refresh', async (req: Request, res: Response) => {
    if (!verifyCookieCsrf(req)) {
      res.status(403).json({ ok: false, error: 'Cross-site request blocked.' });
      return;
    }
    try {
      await ensureSeeded();
      await ensureTrackerPollingLoop();

      const rawRefresh = extractRefreshCookie(req);
      if (!rawRefresh) {
        clearAuthCookies(req, res);
        res.status(401).json({ ok: false, error: 'Refresh session missing.' });
        return;
      }

      const payload = verifyRefreshToken(rawRefresh);
      if (!payload) {
        clearAuthCookies(req, res);
        res.status(401).json({ ok: false, error: 'Invalid or expired refresh session.' });
        return;
      }

      const [row] = await db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.jti, payload.jti))
        .limit(1);
      if (!row) {
        clearAuthCookies(req, res);
        res.status(401).json({ ok: false, error: 'Refresh session not recognized.' });
        return;
      }

      if (row.revokedAt) {
        // Refresh token reuse detection: revoke all sessions for this user
        await revokeUserRefreshTokens(row.userUid);
        clearAuthCookies(req, res);
        res.status(401).json({ ok: false, error: 'Session has been revoked. Please sign in again.' });
        return;
      }

      if (row.expiresAt.getTime() <= Date.now() || hashToken(rawRefresh) !== row.tokenHash) {
        await revokeRefreshJti(row.jti);
        clearAuthCookies(req, res);
        res.status(401).json({ ok: false, error: 'Refresh session expired. Please sign in again.' });
        return;
      }

      let freshUser: SessionUser;
      if (row.role === 'parent') {
        if (!row.parentId) {
          await revokeRefreshJti(row.jti);
          clearAuthCookies(req, res);
          res.status(401).json({ ok: false, error: 'Invalid parent session.' });
          return;
        }
        const [parentRow] = await db
          .select()
          .from(parents)
          .where(eq(parents.id, row.parentId))
          .limit(1);
        if (!parentRow || !parentRow.active) {
          await revokeUserRefreshTokens(row.userUid);
          clearAuthCookies(req, res);
          res.status(403).json({
            ok: false,
            error: 'This parent account is deactivated. Contact school administration.',
          });
          return;
        }
        freshUser = {
          uid: row.userUid,
          email: parentRow.email,
          name: parentRow.name,
          role: 'parent',
          parentId: parentRow.id,
        };
      } else {
        const [adminRow] = await db
          .select()
          .from(users)
          .where(eq(users.uid, row.userUid))
          .limit(1);
        freshUser = {
          uid: row.userUid,
          email: adminRow?.email || row.email,
          name: adminRow?.name || row.name,
          role: 'admin',
        };
      }

      await revokeRefreshJti(row.jti);
      const token = await issuePersistentSession(req, res, freshUser);
      res.json({ ok: true, token, user: freshUser });
    } catch (err) {
      console.error('Refresh token error:', err);
      res.status(500).json({ ok: false, error: 'Could not refresh session.' });
    }
  });

  // Explicit Logout: revoke refresh token in database and clear HTTP-only cookies
  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    if (!verifyCookieCsrf(req) && !req.user) {
      res.status(403).json({ ok: false, error: 'Cross-site request blocked.' });
      return;
    }
    try {
      const rawRefresh = extractRefreshCookie(req);
      if (rawRefresh) {
        const payload = verifyRefreshToken(rawRefresh);
        if (payload?.jti) {
          await revokeRefreshJti(payload.jti);
        }
        await db
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(and(eq(refreshTokens.tokenHash, hashToken(rawRefresh)), isNull(refreshTokens.revokedAt)));
      }
    } catch (err) {
      console.error('Logout revocation error:', err);
    } finally {
      clearAuthCookies(req, res);
    }
    res.json({ ok: true });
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

  // ---------------------------------------------------------------------------
  // Parent App Integration APIs (Strictly parent-scoped JWT endpoints)
  // ---------------------------------------------------------------------------

  app.post('/api/parent/auth/login', async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      await ensureTrackerPollingLoop();

      const body = (req.body || {}) as { email?: string; phone?: string };
      const email = (body.email || '').trim().toLowerCase();
      const phoneDigits = (body.phone || '').replace(/\D/g, '');
      if (!email) {
        res.status(400).json({ ok: false, error: 'Parent email address is required.' });
        return;
      }

      const [parent] = await db
        .select()
        .from(parents)
        .where(sql`lower(${parents.email}) = ${email}`)
        .limit(1);
      if (!parent) {
        res.status(401).json({ ok: false, error: 'No registered parent account found for that email.' });
        return;
      }
      if (!parent.active) {
        res.status(403).json({
          ok: false,
          error: 'This parent account is deactivated. Contact school administration.',
        });
        return;
      }

      const storedDigits = parent.phone.replace(/\D/g, '');
      if (storedDigits.length >= 6) {
        if (!phoneDigits || !storedDigits.endsWith(phoneDigits.slice(-6))) {
          res.status(401).json({
            ok: false,
            error: 'Phone number does not match registered parent record.',
          });
          return;
        }
      } else if (phoneDigits && storedDigits && !storedDigits.endsWith(phoneDigits.slice(-6))) {
        res.status(401).json({
          ok: false,
          error: 'Phone number does not match registered parent record.',
        });
        return;
      }

      const uid = `parent-${parent.id}`;
      await db
        .insert(users)
        .values({ uid, email: parent.email, name: parent.name, role: 'parent' })
        .onConflictDoNothing();

      const user: SessionUser = {
        uid,
        email: parent.email,
        name: parent.name,
        role: 'parent',
        parentId: parent.id,
      };
      const token = await issuePersistentSession(req, res, user);
      res.json({
        ok: true,
        token,
        tokenType: 'Bearer',
        expiresIn: '15m',
        user,
        parent,
      });
    } catch (err) {
      console.error('Parent login error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.get('/api/parent/me', requireParent, async (req: Request, res: Response) => {
    try {
      const parentId = req.user!.parentId!;
      const [parentRow] = await db.select().from(parents).where(eq(parents.id, parentId)).limit(1);
      if (!parentRow || !parentRow.active) {
        res.status(403).json({ ok: false, error: 'Parent account is inactive or missing.' });
        return;
      }
      const school = await getSingletonSchool();
      res.json({
        ok: true,
        user: req.user,
        parent: parentRow,
        school: school
          ? {
              id: school.id,
              code: school.code,
              name: school.name,
              address: school.address,
              phone: school.phone,
              email: school.email,
              lat: school.lat,
              lng: school.lng,
              alertRadiusMeters: school.alertRadiusMeters,
              stopGeofenceRadiusMeters: school.stopGeofenceRadiusMeters,
              osrmUrl: school.osrmUrl,
            }
          : null,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.patch('/api/parent/profile', requireParent, async (req: Request, res: Response) => {
    try {
      const parentId = req.user!.parentId!;
      const [current] = await db.select().from(parents).where(eq(parents.id, parentId)).limit(1);
      if (!current || !current.active) {
        res.status(403).json({ ok: false, error: 'Parent account is inactive or missing.' });
        return;
      }
      const b = (req.body || {}) as Record<string, unknown>;
      const nextName =
        typeof b.name === 'string' && b.name.trim() ? b.name.trim() : current.name;
      const nextPhone = typeof b.phone === 'string' ? b.phone.trim() : current.phone;

      const [updated] = await db
        .update(parents)
        .set({
          name: nextName,
          phone: nextPhone,
          inAppAlertsEnabled:
            typeof b.inAppAlertsEnabled === 'boolean'
              ? b.inAppAlertsEnabled
              : current.inAppAlertsEnabled,
          pushAlertsEnabled:
            typeof b.pushAlertsEnabled === 'boolean'
              ? b.pushAlertsEnabled
              : current.pushAlertsEnabled,
          callConsent:
            typeof b.callConsent === 'boolean' ? b.callConsent : current.callConsent,
        })
        .where(eq(parents.id, parentId))
        .returning();

      await db
        .update(users)
        .set({ name: nextName })
        .where(eq(users.uid, `parent-${parentId}`));

      await emitFleetSync({ reason: 'parent_profile_updated', parentIds: [parentId] });
      res.json({ ok: true, parent: updated });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.get('/api/parent/dashboard', requireParent, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      await ensureTrackerPollingLoop();
      const data = await buildScopedFleetState(req.user!);
      const unreadCount = data.notifications.filter((n) => !n.read).length;
      res.json({
        ok: true,
        school: data.school,
        parent: data.parent,
        students: data.students,
        buses: data.buses,
        drivers: data.drivers,
        gpsDevices: data.gpsDevices,
        routes: data.routes,
        busStops: data.busStops,
        trips: data.trips,
        unreadNotificationsCount: unreadCount,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.get('/api/parent/students', requireParent, async (req: Request, res: Response) => {
    try {
      const parentId = req.user!.parentId!;
      const myStudents = await db
        .select()
        .from(students)
        .where(eq(students.parentId, parentId));

      const busIds = Array.from(
        new Set(myStudents.map((s) => s.busId).filter((id): id is number => id !== null))
      );
      const assignedBuses =
        busIds.length > 0 ? await db.select().from(buses).where(inArray(buses.id, busIds)) : [];
      const allRoutes = await db.select().from(routes);
      const allStops = await db.select().from(busStops);
      const allDrivers = await db.select().from(drivers);
      const activeTrips =
        busIds.length > 0
          ? await db
              .select()
              .from(trips)
              .where(and(inArray(trips.busId, busIds), eq(trips.status, 'ACTIVE')))
          : [];

      const enriched = myStudents.map((stu) => {
        const bus = stu.busId ? assignedBuses.find((b) => b.id === stu.busId) || null : null;
        const driver = bus?.driverId
          ? allDrivers.find((d) => d.id === bus.driverId) || null
          : bus
          ? allDrivers.find((d) => d.assignedBusId === bus.id) || null
          : null;
        const route = stu.routeId
          ? allRoutes.find((r) => r.id === stu.routeId) || null
          : bus?.routeId
          ? allRoutes.find((r) => r.id === bus.routeId) || null
          : null;
        const stop = stu.stopId ? allStops.find((st) => st.id === stu.stopId) || null : null;
        const activeTrip = bus ? activeTrips.find((t) => t.busId === bus.id) || null : null;
        const progress = activeTrip ? parseTripProgressNotes(activeTrip.notes) : {};
        const pickedUp = Boolean(progress.pickedUp?.[String(stu.id)]);
        const droppedOff = Boolean(progress.droppedOff?.[String(stu.id)]);

        return {
          ...stu,
          bus,
          driver: driver ? { id: driver.id, name: driver.name, phone: driver.phone } : null,
          route,
          stop,
          activeTrip: activeTrip
            ? {
                id: activeTrip.id,
                tripCode: activeTrip.tripCode,
                shift: activeTrip.shift,
                status: activeTrip.status,
                startedAt: activeTrip.startedAt,
                pickedUp,
                droppedOff,
              }
            : null,
        };
      });

      res.json({ ok: true, students: enriched });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.get('/api/parent/buses/:busId/live', requireParent, async (req: Request, res: Response) => {
    try {
      const busId = Number(req.params.busId);
      if (!Number.isInteger(busId) || busId <= 0) {
        res.status(400).json({ ok: false, error: 'Valid bus ID is required.' });
        return;
      }
      const parentId = req.user!.parentId!;
      const matchingKids = await db
        .select()
        .from(students)
        .where(and(eq(students.parentId, parentId), eq(students.busId, busId)));
      if (matchingKids.length === 0) {
        res.status(403).json({
          ok: false,
          error: 'Access denied: none of your children are assigned to this bus.',
        });
        return;
      }

      const school = await getSingletonSchool();
      const [bus] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
      if (!bus) {
        res.status(404).json({ ok: false, error: 'Assigned bus not found.' });
        return;
      }

      const [driver] = bus.driverId
        ? await db.select().from(drivers).where(eq(drivers.id, bus.driverId)).limit(1)
        : await db.select().from(drivers).where(eq(drivers.assignedBusId, bus.id)).limit(1);

      const [route] = bus.routeId
        ? await db.select().from(routes).where(eq(routes.id, bus.routeId)).limit(1)
        : await db.select().from(routes).where(eq(routes.busId, bus.id)).limit(1);

      const routeStops = route
        ? await db.select().from(busStops).where(eq(busStops.routeId, route.id))
        : [];

      const [device] = await db
        .select()
        .from(gpsDevices)
        .where(and(eq(gpsDevices.busId, bus.id), eq(gpsDevices.isRealTrackerLive, true)))
        .limit(1);

      const [activeTrip] = await db
        .select()
        .from(trips)
        .where(and(eq(trips.busId, bus.id), eq(trips.status, 'ACTIVE')))
        .orderBy(desc(trips.id))
        .limit(1);

      let distanceMeters: number | null = null;
      let proximityStatus = 'FAR FROM SCHOOL';
      let etaMinutes: number | null = null;
      if (school && device && device.lat !== null && device.lng !== null) {
        distanceMeters = haversineMeters(device.lat, device.lng, school.lat, school.lng);
        proximityStatus = classifyProximity(distanceMeters, school.alertRadiusMeters);
        etaMinutes = estimateEtaMinutes(distanceMeters);
      }

      res.json({
        ok: true,
        bus: {
          ...bus,
          distanceMeters,
          proximityStatus,
          etaMinutes,
        },
        driver: driver ? { id: driver.id, name: driver.name, phone: driver.phone } : null,
        route: route || null,
        busStops: routeStops,
        gps: device
          ? {
              id: device.id,
              status: device.status,
              lat: device.lat,
              lng: device.lng,
              accuracy: device.accuracy,
              accuracyMeters: device.accuracyMeters,
              battery: device.battery,
              isCharging: device.isCharging,
              lastUpdate: device.lastUpdate,
              lastGpsTimestamp: device.lastGpsTimestamp,
            }
          : null,
        activeTrip: activeTrip || null,
        children: matchingKids,
      });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.get('/api/parent/trips', requireParent, async (req: Request, res: Response) => {
    try {
      const parentId = req.user!.parentId!;
      const myKids = await db
        .select()
        .from(students)
        .where(eq(students.parentId, parentId));
      const myBusIds = Array.from(
        new Set(myKids.map((s) => s.busId).filter((id): id is number => id !== null))
      );
      if (myBusIds.length === 0) {
        res.json({ ok: true, trips: [] });
        return;
      }

      const myTrips = await db
        .select()
        .from(trips)
        .where(inArray(trips.busId, myBusIds))
        .orderBy(desc(trips.id));

      const scopedTrips = myTrips.map((t) => {
        const progress = parseTripProgressNotes(t.notes);
        const pickedUpChildren = myKids
          .filter((k) => k.busId === t.busId && progress.pickedUp?.[String(k.id)])
          .map((k) => ({
            studentId: k.id,
            name: k.name,
            pickedUpAt: progress.pickedUp?.[String(k.id)]?.pickedUpAt || null,
          }));
        const droppedOffChildren = myKids
          .filter((k) => k.busId === t.busId && progress.droppedOff?.[String(k.id)])
          .map((k) => ({
            studentId: k.id,
            name: k.name,
            droppedOffAt: progress.droppedOff?.[String(k.id)]?.droppedOffAt || null,
          }));
        return {
          id: t.id,
          tripCode: t.tripCode,
          shift: t.shift,
          busId: t.busId,
          driverId: t.driverId,
          routeId: t.routeId,
          status: t.status,
          startedAt: t.startedAt,
          endedAt: t.endedAt,
          lastProximityStatus: t.lastProximityStatus,
          lastDistanceMeters: t.lastDistanceMeters,
          startLocation:
            progress.startLat !== undefined && progress.startLng !== undefined
              ? { lat: progress.startLat, lng: progress.startLng }
              : null,
          pickedUpChildren,
          droppedOffChildren,
        };
      });

      res.json({ ok: true, trips: scopedTrips });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.get('/api/parent/notifications', requireParent, async (req: Request, res: Response) => {
    try {
      const parentId = req.user!.parentId!;
      const rows = await db
        .select()
        .from(notifications)
        .where(and(eq(notifications.audience, 'parent'), eq(notifications.parentId, parentId)))
        .orderBy(desc(notifications.id));
      res.json({ ok: true, notifications: rows });
    } catch {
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
      const stopGeofenceRadiusMeters =
        typeof b.stopGeofenceRadiusMeters === 'number' && Number.isFinite(b.stopGeofenceRadiusMeters)
          ? Math.max(20, Math.min(1000, Math.round(b.stopGeofenceRadiusMeters)))
          : current.stopGeofenceRadiusMeters || 50;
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
          stopGeofenceRadiusMeters,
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

      invalidateCombinedRouteCache();
      await ensureTrackerPollingLoop();
      await emitFleetSync({ reason: 'school_updated' });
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
              date: formatSchoolDate(),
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

      await emitFleetSync({ reason: 'bus_created', busIds: [created.id] });
      res.json({ ok: true, bus: created });
    } catch (err) {
      console.error('Create bus error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed (check duplicate plate).' });
    }
  });

  // Update Bus (reg, name, capacity, driverId, routeId, gpsDeviceId)
  app.put('/api/buses/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const busId = Number(req.params.id);
      if (!Number.isInteger(busId) || busId <= 0) {
        res.status(400).json({ ok: false, error: 'Valid bus ID is required.' });
        return;
      }
      const [current] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Bus not found.' });
        return;
      }

      const b = (req.body || {}) as Record<string, unknown>;
      const reg =
        typeof b.reg === 'string' && b.reg.trim() ? b.reg.trim().toUpperCase() : current.reg;
      const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : current.name;
      const capacity =
        typeof b.capacity === 'number' && Number.isFinite(b.capacity)
          ? Math.max(10, Math.min(200, Math.round(b.capacity)))
          : current.capacity;

      const hasDriverProp = Object.prototype.hasOwnProperty.call(b, 'driverId');
      const hasRouteProp = Object.prototype.hasOwnProperty.call(b, 'routeId');
      const hasGpsProp = Object.prototype.hasOwnProperty.call(b, 'gpsDeviceId');

      const driverId = hasDriverProp
        ? typeof b.driverId === 'number' && b.driverId > 0
          ? b.driverId
          : null
        : current.driverId;
      const routeId = hasRouteProp
        ? typeof b.routeId === 'number' && b.routeId > 0
          ? b.routeId
          : null
        : current.routeId;
      const gpsDeviceId = hasGpsProp
        ? typeof b.gpsDeviceId === 'number' && b.gpsDeviceId > 0
          ? b.gpsDeviceId
          : null
        : current.gpsDeviceId;

      if (hasDriverProp && current.driverId !== driverId) {
        await db.update(drivers).set({ assignedBusId: null }).where(eq(drivers.assignedBusId, busId));
        if (driverId) {
          await db.update(buses).set({ driverId: null }).where(eq(buses.driverId, driverId));
        }
      }
      if (hasRouteProp && current.routeId !== routeId) {
        await db.update(routes).set({ busId: null }).where(eq(routes.busId, busId));
        if (routeId) {
          await db.update(buses).set({ routeId: null }).where(eq(buses.routeId, routeId));
        }
      }
      if (hasGpsProp && current.gpsDeviceId !== gpsDeviceId) {
        await db.update(gpsDevices).set({ busId: null }).where(eq(gpsDevices.busId, busId));
        if (gpsDeviceId) {
          await db.update(buses).set({ gpsDeviceId: null }).where(eq(buses.gpsDeviceId, gpsDeviceId));
        }
      }

      const [updated] = await db
        .update(buses)
        .set({ reg, name, capacity, driverId, routeId, gpsDeviceId })
        .where(eq(buses.id, busId))
        .returning();

      if (driverId) {
        await db.update(drivers).set({ assignedBusId: busId }).where(eq(drivers.id, driverId));
      }
      if (routeId) {
        await db.update(routes).set({ busId }).where(eq(routes.id, routeId));
      }
      if (gpsDeviceId) {
        await db
          .update(gpsDevices)
          .set({ busId, ...(driverId ? { driverId } : {}) })
          .where(eq(gpsDevices.id, gpsDeviceId));
      }

      invalidateCombinedRouteCache(busId);
      await emitFleetSync({ reason: 'bus_updated', busIds: [busId] });
      res.json({ ok: true, bus: updated });
    } catch (err) {
      console.error('Update bus error:', err);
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
        const removedDevices = await db
          .select({ id: gpsDevices.id })
          .from(gpsDevices)
          .where(eq(gpsDevices.busId, busId));
        removedDevices.forEach((d) => clearDeviceOfflineTracker(d.id));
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
      const today = formatSchoolDate();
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

      await emitFleetSync({
        reason: 'driver_created',
        busIds: assignedBusId ? [assignedBusId] : [],
      });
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
        { date: formatSchoolDate(), busReg, note },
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
      await emitFleetSync({
        reason: 'driver_reassigned',
        busIds: [drv.assignedBusId, newBusId],
      });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.put('/api/drivers/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const driverId = Number(req.params.id);
      if (!Number.isInteger(driverId) || driverId <= 0) {
        res.status(400).json({ ok: false, error: 'Valid driver ID is required.' });
        return;
      }

      const [existing] = await db.select().from(drivers).where(eq(drivers.id, driverId)).limit(1);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'Driver not found.' });
        return;
      }

      const b = (req.body || {}) as Record<string, unknown>;
      const name = typeof b.name === 'string' ? b.name.trim() : '';
      const phone = typeof b.phone === 'string' ? b.phone.trim() : '';
      const licenceNo = typeof b.licenceNo === 'string' ? b.licenceNo.trim().toUpperCase() : '';
      const expiryDate =
        typeof b.expiryDate === 'string' && b.expiryDate.trim()
          ? b.expiryDate.trim()
          : existing.expiryDate;

      if (!name || !licenceNo) {
        res.status(400).json({ ok: false, error: 'Driver name and licence number required.' });
        return;
      }

      const hasAssignedBusProp = Object.prototype.hasOwnProperty.call(b, 'assignedBusId');
      const nextBusId = hasAssignedBusProp
        ? typeof b.assignedBusId === 'number' && Number.isInteger(b.assignedBusId) && b.assignedBusId > 0
          ? b.assignedBusId
          : null
        : existing.assignedBusId ?? null;

      let targetBusReg = 'Unassigned';
      if (nextBusId) {
        const [busRow] = await db.select().from(buses).where(eq(buses.id, nextBusId)).limit(1);
        if (!busRow) {
          res.status(404).json({ ok: false, error: 'Target bus not found.' });
          return;
        }
        targetBusReg = busRow.reg;
      }

      let history: Array<{ date: string; busReg: string; note: string }> = [];
      try {
        history = JSON.parse(existing.historyJson || '[]');
      } catch {
        history = [];
      }

      const prevBusId = existing.assignedBusId ?? null;
      if (hasAssignedBusProp && prevBusId !== nextBusId) {
        await db.update(buses).set({ driverId: null }).where(eq(buses.driverId, driverId));
        await db.update(gpsDevices).set({ driverId: null }).where(eq(gpsDevices.driverId, driverId));
        if (nextBusId) {
          await db.update(drivers).set({ assignedBusId: null }).where(eq(drivers.assignedBusId, nextBusId));
          await db.update(buses).set({ driverId }).where(eq(buses.id, nextBusId));
          await db.update(gpsDevices).set({ driverId }).where(eq(gpsDevices.busId, nextBusId));
        }
        history = [
          {
            date: formatSchoolDate(),
            busReg: targetBusReg,
            note: 'Driver profile & assignment updated',
          },
          ...history,
        ];
      }

      const [updated] = await db
        .update(drivers)
        .set({
          name,
          phone,
          licenceNo,
          expiryDate,
          assignedBusId: nextBusId,
          historyJson: JSON.stringify(history),
        })
        .where(eq(drivers.id, driverId))
        .returning();

      await emitFleetSync({
        reason: 'driver_updated',
        busIds: [prevBusId, nextBusId],
      });
      res.json({ ok: true, driver: { ...updated, history } });
    } catch (err) {
      console.error('Update driver error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed while updating driver.' });
    }
  });

  app.delete('/api/drivers/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const driverId = Number(req.params.id);
      if (!Number.isInteger(driverId) || driverId <= 0) {
        res.status(400).json({ ok: false, error: 'Valid driver ID is required.' });
        return;
      }

      const [existing] = await db.select().from(drivers).where(eq(drivers.id, driverId)).limit(1);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'Driver not found.' });
        return;
      }

      await db.update(buses).set({ driverId: null }).where(eq(buses.driverId, driverId));
      await db.update(gpsDevices).set({ driverId: null }).where(eq(gpsDevices.driverId, driverId));
      await db.update(trips).set({ driverId: null }).where(eq(trips.driverId, driverId));
      await db.delete(drivers).where(eq(drivers.id, driverId));

      await emitFleetSync({
        reason: 'driver_deleted',
        busIds: existing.assignedBusId ? [existing.assignedBusId] : [],
      });
      res.json({ ok: true, deletedDriverId: driverId, deletedName: existing.name });
    } catch (err) {
      console.error('Delete driver error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed while deleting driver.' });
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
      const schoolRow = await getSingletonSchool();
      const schoolTz = resolveSchoolTimeZone(schoolRow?.lat, schoolRow?.lng);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const remoteFixMs = resolved.isoTimestamp ? Date.parse(resolved.isoTimestamp) : NaN;
      const fixAgeMs = !Number.isNaN(remoteFixMs) ? Math.max(0, nowMs - remoteFixMs) : null;
      const isLiveFixFresh = fixAgeMs !== null ? fixAgeMs <= 90 * 1000 : false;
      const realFixIso = !Number.isNaN(remoteFixMs)
        ? new Date(remoteFixMs).toISOString()
        : nowIso;
      const formattedFix = !Number.isNaN(remoteFixMs)
        ? formatSchoolDateTime(remoteFixMs, schoolTz)
        : resolved.datetime || formatSchoolTime(nowMs, schoolTz);
      const initialStatus = isLiveFixFresh ? 'ONLINE' : 'OFFLINE';
      const lastUpdate = isLiveFixFresh
        ? `${formattedFix} (${resolved.accuracy || '±GPS'})`
        : `Offline (Last fix: ${formattedFix})`;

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

      const wasOffline = !existingDevice || existingDevice.status !== 'ONLINE';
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
            status: initialStatus,
            lastUpdate,
            lastGpsTimestamp: realFixIso,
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
            status: initialStatus,
            lastUpdate,
            lastGpsTimestamp: realFixIso,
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
        recordedAt: realFixIso,
      });

      const proximity = await evaluateBusGeofenceAndAlert({
        busId: targetBusId,
        lat: resolved.lat,
        lng: resolved.lng,
        gpsStatus: initialStatus,
        lastGpsTimestamp: realFixIso,
      });

      markDeviceRemoteObserved(savedDevice.id, {
        datetime: resolved.datetime,
        lat: resolved.lat,
        lng: resolved.lng,
        battery: resolved.battery,
        accuracy: resolved.accuracy,
      });
      recordDeviceStatusChange(savedDevice.id, initialStatus, realFixIso);
      await ensureTrackerPollingLoop();

      if (isLiveFixFresh && wasOffline) {
        await triggerAdminGpsOnlineNotification(savedDevice);
      }

      await emitFleetSync({
        reason: 'gps_device_paired',
        busIds: [targetBusId],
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

      await emitFleetSync({
        reason: 'gps_device_assigned',
        busIds: [existing.busId, busId],
      });
      res.json({ ok: true, device: updated });
    } catch (err) {
      console.error('Assign GPS device error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.put('/api/gps-devices/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid GPS device ID is required.' });
        return;
      }
      const [existing] = await db.select().from(gpsDevices).where(eq(gpsDevices.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'GPS device not found.' });
        return;
      }

      const b = (req.body || {}) as Record<string, unknown>;
      const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : existing.name;
      const androidId =
        typeof b.androidId === 'string' && b.androidId.trim()
          ? b.androidId.trim().toUpperCase()
          : existing.androidId;
      const trackerLink =
        typeof b.trackerLink === 'string' ? b.trackerLink.trim() : existing.trackerLink;
      const pin = typeof b.pin === 'string' ? b.pin.trim() : existing.pin;

      const hasBusProp = Object.prototype.hasOwnProperty.call(b, 'busId');
      const hasDriverProp = Object.prototype.hasOwnProperty.call(b, 'driverId');
      const busId = hasBusProp
        ? typeof b.busId === 'number' && b.busId > 0
          ? b.busId
          : null
        : existing.busId;
      const driverId = hasDriverProp
        ? typeof b.driverId === 'number' && b.driverId > 0
          ? b.driverId
          : null
        : existing.driverId;

      if (hasBusProp && existing.busId !== busId) {
        await db.update(buses).set({ gpsDeviceId: null }).where(eq(buses.gpsDeviceId, id));
        if (busId) {
          await db.update(gpsDevices).set({ busId: null }).where(eq(gpsDevices.busId, busId));
        }
      }

      const [updated] = await db
        .update(gpsDevices)
        .set({ name, androidId, trackerLink, pin, busId, driverId })
        .where(eq(gpsDevices.id, id))
        .returning();

      if (busId) {
        await db
          .update(buses)
          .set({ gpsDeviceId: id, ...(driverId ? { driverId } : {}) })
          .where(eq(buses.id, busId));
      }

      await emitFleetSync({
        reason: 'gps_device_updated',
        busIds: [existing.busId, busId],
      });
      res.json({ ok: true, device: updated });
    } catch (err) {
      console.error('Update GPS device error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed while updating GPS device.' });
    }
  });

  app.delete('/api/gps-devices/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid GPS device ID is required.' });
        return;
      }
      const [existing] = await db.select().from(gpsDevices).where(eq(gpsDevices.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ ok: false, error: 'GPS device not found.' });
        return;
      }

      await db.update(buses).set({ gpsDeviceId: null }).where(eq(buses.gpsDeviceId, id));
      await db.delete(gpsLocationHistory).where(eq(gpsLocationHistory.gpsDeviceId, id));
      clearDeviceOfflineTracker(id);
      await db.delete(gpsDevices).where(eq(gpsDevices.id, id));

      if (existing.busId) invalidateCombinedRouteCache(existing.busId);
      await emitFleetSync({
        reason: 'gps_device_deleted',
        busIds: existing.busId ? [existing.busId] : [],
      });
      res.json({ ok: true, deletedDeviceId: id });
    } catch (err) {
      console.error('Delete GPS device error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed while deleting GPS device.' });
    }
  });

  app.patch('/api/gps-devices/:id/status', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid GPS device ID is required.' });
        return;
      }
      const [prevDevice] = await db
        .select()
        .from(gpsDevices)
        .where(eq(gpsDevices.id, id))
        .limit(1);
      if (!prevDevice) {
        res.status(404).json({ ok: false, error: 'GPS device not found.' });
        return;
      }
      const rawStatus = String((req.body as { status?: string })?.status || 'OFFLINE');
      const allowedStatuses = new Set(['ONLINE', 'OFFLINE', 'GPS UNAVAILABLE']);
      const status = allowedStatuses.has(rawStatus) ? rawStatus : 'OFFLINE';
      const schoolRow = await getSingletonSchool();
      const schoolTz = resolveSchoolTimeZone(schoolRow?.lat, schoolRow?.lng);
      const nowIso = new Date().toISOString();
      const [updated] = await db
        .update(gpsDevices)
        .set({
          status,
          lastUpdate: status === 'ONLINE' ? `${formatSchoolTime(nowIso, schoolTz)} (±6m)` : `${status} (Manual)`,
          ...(status === 'ONLINE' ? { lastGpsTimestamp: nowIso } : {}),
        })
        .where(eq(gpsDevices.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ ok: false, error: 'GPS device not found.' });
        return;
      }

      recordDeviceStatusChange(updated.id, status, updated.lastGpsTimestamp);
      await ensureTrackerPollingLoop();

      const gpsPayload = {
        deviceId: updated.id,
        busId: updated.busId,
        lat: updated.lat,
        lng: updated.lng,
        battery: updated.battery,
        isCharging: updated.isCharging,
        accuracy: updated.accuracy,
        status: updated.status,
        lastUpdate: updated.lastUpdate,
        lastGpsTimestamp: updated.lastGpsTimestamp,
      };
      io.to('admin').emit('fleet:gps_update', gpsPayload);
      if (updated.busId) {
        io.to(`bus:${updated.busId}`).emit('fleet:gps_update', gpsPayload);
      }

      if (status === 'ONLINE' && prevDevice.status !== 'ONLINE') {
        await triggerAdminGpsOnlineNotification(updated);
      }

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

  app.post('/api/gps-devices/:id/heartbeat', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid GPS device ID is required.' });
        return;
      }
      const b = (req.body || {}) as { battery?: unknown; isCharging?: unknown };
      const battery =
        typeof b.battery === 'string' && b.battery.trim() ? b.battery.trim().slice(0, 16) : undefined;
      const isCharging = typeof b.isCharging === 'boolean' ? b.isCharging : undefined;

      await ensureTrackerPollingLoop();
      const result = await ingestDeviceTelemetry({
        deviceId: id,
        heartbeatOnly: true,
        battery,
        isCharging,
      });
      if (!result.ok) {
        res.status(404).json(result);
        return;
      }
      res.json(result);
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Background mobile / driver telemetry & heartbeat ingestion (Admin session OR registered Android ID + matching PIN)
  app.post('/api/tracker/telemetry', async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      await ensureTrackerPollingLoop();

      const b = (req.body || {}) as Record<string, unknown>;
      const isAdmin = req.user?.role === 'admin';
      const rawAndroidId = typeof b.androidId === 'string' ? b.androidId.trim().toUpperCase() : '';
      const rawPin = typeof b.pin === 'string' ? b.pin.trim() : '';

      let dev: typeof gpsDevices.$inferSelect | undefined;
      if (isAdmin) {
        const deviceIdNum = Number(b.deviceId);
        const busIdNum = Number(b.busId);
        if (Number.isInteger(deviceIdNum) && deviceIdNum > 0) {
          [dev] = await db.select().from(gpsDevices).where(eq(gpsDevices.id, deviceIdNum)).limit(1);
        } else if (Number.isInteger(busIdNum) && busIdNum > 0) {
          [dev] = await db.select().from(gpsDevices).where(eq(gpsDevices.busId, busIdNum)).limit(1);
        } else if (rawAndroidId) {
          [dev] = await db
            .select()
            .from(gpsDevices)
            .where(sql`upper(${gpsDevices.androidId}) = ${rawAndroidId}`)
            .limit(1);
        }
        if (!dev) {
          res.status(404).json({ ok: false, error: 'GPS device not found.' });
          return;
        }
      } else {
        if (!rawAndroidId || !rawPin) {
          res.status(401).json({ ok: false, error: 'Device authentication failed.' });
          return;
        }
        const [found] = await db
          .select()
          .from(gpsDevices)
          .where(sql`upper(${gpsDevices.androidId}) = ${rawAndroidId}`)
          .limit(1);
        const storedPin = found?.pin?.trim() || '';
        if (!found || !storedPin || !constantTimeMatch(rawPin, storedPin)) {
          res.status(401).json({ ok: false, error: 'Device authentication failed.' });
          return;
        }
        dev = found;
      }

      const heartbeatOnly = b.heartbeatOnly === true;
      const hasLatLng = b.lat !== undefined || b.lng !== undefined;
      let lat: number | undefined;
      let lng: number | undefined;

      if (!heartbeatOnly && hasLatLng) {
        const parsedLat = typeof b.lat === 'number' ? b.lat : Number(b.lat);
        const parsedLng = typeof b.lng === 'number' ? b.lng : Number(b.lng);
        if (!isValidCoordinate(parsedLat, parsedLng)) {
          res.status(400).json({ ok: false, error: 'Valid lat and lng coordinates are required.' });
          return;
        }
        lat = parsedLat;
        lng = parsedLng;
      }

      const rawSpeed =
        typeof b.speedKmh === 'number'
          ? b.speedKmh
          : typeof b.speed === 'number'
          ? b.speed
          : undefined;
      const speedKmh =
        rawSpeed !== undefined && Number.isFinite(rawSpeed) && rawSpeed >= 0 && rawSpeed <= 200
          ? rawSpeed
          : undefined;
      const rawHeading = typeof b.heading === 'number' ? b.heading : undefined;
      const heading =
        rawHeading !== undefined &&
        Number.isFinite(rawHeading) &&
        rawHeading >= 0 &&
        rawHeading <= 360
          ? rawHeading
          : undefined;
      const rawAcc = typeof b.accuracyMeters === 'number' ? b.accuracyMeters : undefined;
      const accuracyMeters =
        rawAcc !== undefined && Number.isFinite(rawAcc) && rawAcc >= 0 && rawAcc <= 5000
          ? rawAcc
          : undefined;
      const battery =
        typeof b.battery === 'string' && b.battery.trim() ? b.battery.trim().slice(0, 16) : undefined;
      const isCharging = typeof b.isCharging === 'boolean' ? b.isCharging : undefined;

      const result = await ingestDeviceTelemetry({
        deviceId: dev.id,
        lat,
        lng,
        speedKmh,
        heading,
        accuracyMeters,
        battery,
        isCharging,
        heartbeatOnly: heartbeatOnly || !hasLatLng,
      });

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('Tracker telemetry endpoint error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  // Admin GPS Position Update & Geofence Evaluation (for testing/live telemetry ingestion)
  app.post('/api/buses/:id/gps-telemetry', requireAdmin, async (req: Request, res: Response) => {
    try {
      const busId = Number(req.params.id);
      if (!Number.isInteger(busId) || busId <= 0) {
        res.status(400).json({ ok: false, error: 'Valid bus ID is required.' });
        return;
      }
      const b = (req.body || {}) as {
        lat?: number;
        lng?: number;
        speedKmh?: number;
        heading?: number;
        accuracyMeters?: number;
        battery?: string;
      };
      if (typeof b.lat !== 'number' || typeof b.lng !== 'number' || !isValidCoordinate(b.lat, b.lng)) {
        res.status(400).json({ ok: false, error: 'Valid lat and lng are required.' });
        return;
      }

      const [dev] = await db.select().from(gpsDevices).where(eq(gpsDevices.busId, busId)).limit(1);
      if (!dev) {
        res.status(404).json({ ok: false, error: 'No GPS device paired with this bus.' });
        return;
      }

      await ensureTrackerPollingLoop();
      const result = await ingestDeviceTelemetry({
        deviceId: dev.id,
        lat: b.lat,
        lng: b.lng,
        speedKmh:
          typeof b.speedKmh === 'number' && Number.isFinite(b.speedKmh) && b.speedKmh >= 0 && b.speedKmh <= 200
            ? b.speedKmh
            : undefined,
        heading:
          typeof b.heading === 'number' && Number.isFinite(b.heading) && b.heading >= 0 && b.heading <= 360
            ? b.heading
            : undefined,
        accuracyMeters:
          typeof b.accuracyMeters === 'number' &&
          Number.isFinite(b.accuracyMeters) &&
          b.accuracyMeters >= 0 &&
          b.accuracyMeters <= 5000
            ? b.accuracyMeters
            : undefined,
        battery: typeof b.battery === 'string' && b.battery.trim() ? b.battery.trim().slice(0, 16) : undefined,
      });

      if (!result.ok) {
        res.status(400).json(result);
        return;
      }

      res.json({ ok: true, device: result.device, proximity: result.proximity });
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

      const rawMode = typeof req.query.mode === 'string' ? req.query.mode.toLowerCase() : undefined;
      const modeOverride =
        rawMode === 'pickup' || rawMode === 'dropoff' ? rawMode : undefined;

      const result = await buildCombinedBusRoute({
        busId,
        school: {
          name: school.name,
          address: school.address,
          lat: school.lat,
          lng: school.lng,
          osrmUrl: school.osrmUrl,
          stopGeofenceRadiusMeters: school.stopGeofenceRadiusMeters,
        },
        user: req.user!,
        modeOverride,
      });

      if (!result.ok) {
        res.status(result.statusCode || 400).json(result);
        return;
      }
      res.json({ ok: true, route: result.route });
    } catch (err) {
      console.error('Combined route generation error:', err);
      res.status(500).json({ ok: false, error: 'Could not generate combined route.' });
    }
  });

  // AI-Based Smart Pickup Route Optimization (VRP preview & comparison)
  app.post('/api/routes/optimize', requireAdmin, async (req: Request, res: Response) => {
    try {
      const school = await getSingletonSchool();
      if (!school) {
        res.status(500).json({ ok: false, error: 'School configuration not initialized.' });
        return;
      }
      const b = (req.body || {}) as Record<string, unknown>;
      const scope = b.scope === 'bus' ? 'bus' : 'fleet';
      const busId =
        typeof b.busId === 'number' && Number.isInteger(b.busId) && b.busId > 0 ? b.busId : null;
      if (scope === 'bus' && !busId) {
        res.status(400).json({ ok: false, error: 'A valid busId is required for single-bus optimization.' });
        return;
      }

      const out = await runSmartPickupVrpOptimization({
        school: {
          name: school.name,
          address: school.address,
          lat: school.lat,
          lng: school.lng,
          osrmUrl: school.osrmUrl,
        },
        scope,
        targetBusId: busId,
      });

      if (!out.ok || !out.result) {
        res.status(400).json({ ok: false, error: out.error || 'Could not optimize pickup routes.' });
        return;
      }
      res.json({ ok: true, optimization: out.result });
    } catch (err) {
      console.error('Smart VRP route optimization error:', err);
      res.status(500).json({ ok: false, error: 'Could not optimize pickup routes.' });
    }
  });

  // Apply VRP Optimized Pickup Sequence & Student Bus Assignments (syncs Admin + Parent Portals)
  app.post('/api/routes/optimize/apply', requireAdmin, async (req: Request, res: Response) => {
    try {
      const b = (req.body || {}) as Record<string, unknown>;
      const rawPlans = Array.isArray(b.plans) ? b.plans : [];
      if (rawPlans.length === 0) {
        res.status(400).json({ ok: false, error: 'At least one bus optimization plan is required.' });
        return;
      }

      const parsedPlans: Array<{
        busId: number;
        stopOrderKeys: string[];
        studentIds: number[];
        baselineStopOrderKeys?: string[];
        originalDistanceMeters?: number | null;
        originalDurationSec?: number | null;
        optimizedDistanceMeters?: number | null;
        optimizedDurationSec?: number | null;
        originalCoordinates?: Array<[number, number]>;
      }> = [];

      for (const item of rawPlans) {
        if (!item || typeof item !== 'object') continue;
        const p = item as Record<string, unknown>;
        const busId = Number(p.busId);
        if (!Number.isInteger(busId) || busId <= 0) continue;
        const stopOrderKeys = Array.isArray(p.stopOrderKeys)
          ? p.stopOrderKeys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          : [];
        const studentIds = Array.isArray(p.studentIds)
          ? p.studentIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
          : [];
        const baselineStopOrderKeys = Array.isArray(p.baselineStopOrderKeys)
          ? p.baselineStopOrderKeys.filter(
              (k): k is string => typeof k === 'string' && k.trim().length > 0
            )
          : undefined;
        const originalCoordinates = Array.isArray(p.originalCoordinates)
          ? p.originalCoordinates.filter(
              (pt): pt is [number, number] =>
                Array.isArray(pt) &&
                pt.length === 2 &&
                typeof pt[0] === 'number' &&
                typeof pt[1] === 'number'
            )
          : undefined;
        parsedPlans.push({
          busId,
          stopOrderKeys,
          studentIds,
          baselineStopOrderKeys,
          originalDistanceMeters:
            typeof p.originalDistanceMeters === 'number' ? p.originalDistanceMeters : null,
          originalDurationSec:
            typeof p.originalDurationSec === 'number' ? p.originalDurationSec : null,
          optimizedDistanceMeters:
            typeof p.optimizedDistanceMeters === 'number' ? p.optimizedDistanceMeters : null,
          optimizedDurationSec:
            typeof p.optimizedDurationSec === 'number' ? p.optimizedDurationSec : null,
          originalCoordinates,
        });
      }

      if (parsedPlans.length === 0) {
        res.status(400).json({ ok: false, error: 'Valid optimization plan entries are required.' });
        return;
      }

      const applied = await applySmartPickupVrpPlan({ plans: parsedPlans });
      if (!applied.ok) {
        res.status(400).json({ ok: false, error: applied.error || 'Could not apply optimized routes.' });
        return;
      }

      await emitFleetSync({
        reason: 'vrp_route_optimized',
        busIds: applied.appliedBusIds,
        parentIds: applied.affectedParentIds,
        syncRooms: true,
      });

      res.json({
        ok: true,
        appliedBusIds: applied.appliedBusIds,
        affectedParentsCount: applied.affectedParentIds.length,
      });
    } catch (err) {
      console.error('Apply VRP optimization error:', err);
      res.status(500).json({ ok: false, error: 'Failed to apply optimized routes.' });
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
      await emitFleetSync({
        reason: 'route_created',
        busIds: busId ? [busId] : [],
      });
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

      await emitFleetSync({
        reason: 'route_updated',
        busIds: [current.busId, busId],
      });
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
      await emitFleetSync({
        reason: 'route_deleted',
        busIds: current.busId ? [current.busId] : [],
      });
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
      const dropOffTime =
        typeof b.dropOffTime === 'string' && b.dropOffTime.trim()
          ? b.dropOffTime.trim()
          : null;
      const [created] = await db
        .insert(busStops)
        .values({
          name,
          routeId,
          pickupTime: typeof b.pickupTime === 'string' && b.pickupTime.trim() ? b.pickupTime.trim() : '07:00 AM',
          dropOffTime,
          lat: typeof b.lat === 'number' && Number.isFinite(b.lat) ? b.lat : (school?.lat ?? 0),
          lng: typeof b.lng === 'number' && Number.isFinite(b.lng) ? b.lng : (school?.lng ?? 0),
          stopOrder:
            typeof b.stopOrder === 'number' && Number.isInteger(b.stopOrder) && b.stopOrder > 0
              ? b.stopOrder
              : existing.length + 1,
        })
        .returning();
      invalidateCombinedRouteCache();
      const [parentRoute] = await db.select().from(routes).where(eq(routes.id, routeId)).limit(1);
      await emitFleetSync({
        reason: 'stop_created',
        busIds: parentRoute?.busId ? [parentRoute.busId] : [],
      });
      res.json({ ok: true, stop: created });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed.' });
    }
  });

  app.put('/api/bus-stops/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid stop ID required.' });
        return;
      }
      const [current] = await db.select().from(busStops).where(eq(busStops.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Bus stop not found.' });
        return;
      }
      const b = (req.body || {}) as Record<string, unknown>;
      const name = typeof b.name === 'string' && b.name.trim() ? b.name.trim() : current.name;
      const routeId =
        typeof b.routeId === 'number' && Number.isInteger(b.routeId) && b.routeId > 0
          ? b.routeId
          : current.routeId;
      const pickupTime =
        typeof b.pickupTime === 'string' && b.pickupTime.trim()
          ? b.pickupTime.trim()
          : current.pickupTime;
      const dropOffTime = Object.prototype.hasOwnProperty.call(b, 'dropOffTime')
        ? typeof b.dropOffTime === 'string' && b.dropOffTime.trim()
          ? b.dropOffTime.trim()
          : null
        : current.dropOffTime;
      const lat = typeof b.lat === 'number' && Number.isFinite(b.lat) ? b.lat : current.lat;
      const lng = typeof b.lng === 'number' && Number.isFinite(b.lng) ? b.lng : current.lng;
      const stopOrder =
        typeof b.stopOrder === 'number' && Number.isInteger(b.stopOrder) && b.stopOrder > 0
          ? b.stopOrder
          : current.stopOrder;

      const [updated] = await db
        .update(busStops)
        .set({ name, routeId, pickupTime, dropOffTime, lat, lng, stopOrder })
        .where(eq(busStops.id, id))
        .returning();

      invalidateCombinedRouteCache();
      const [oldRoute] = await db.select().from(routes).where(eq(routes.id, current.routeId)).limit(1);
      const [newRoute] =
        routeId !== current.routeId
          ? await db.select().from(routes).where(eq(routes.id, routeId)).limit(1)
          : [oldRoute];
      await emitFleetSync({
        reason: 'stop_updated',
        busIds: [oldRoute?.busId, newRoute?.busId],
      });
      res.json({ ok: true, stop: updated });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed while updating stop.' });
    }
  });

  app.delete('/api/bus-stops/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid stop ID required.' });
        return;
      }
      const [current] = await db.select().from(busStops).where(eq(busStops.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Bus stop not found.' });
        return;
      }

      await db.update(students).set({ stopId: null }).where(eq(students.stopId, id));
      await db.update(tripStopAlerts).set({ stopId: null }).where(eq(tripStopAlerts.stopId, id));
      await db.delete(busStops).where(eq(busStops.id, id));

      invalidateCombinedRouteCache();
      const [parentRoute] = await db
        .select()
        .from(routes)
        .where(eq(routes.id, current.routeId))
        .limit(1);
      await emitFleetSync({
        reason: 'stop_deleted',
        busIds: parentRoute?.busId ? [parentRoute.busId] : [],
      });
      res.json({ ok: true, deletedStopId: id });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed while deleting stop.' });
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
      await emitFleetSync({
        reason: 'student_created',
        busIds: busId ? [busId] : [],
        parentIds: [parentId],
        syncRooms: true,
      });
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
      await emitFleetSync({
        reason: 'student_updated',
        busIds: [current.busId, busId],
        parentIds: [current.parentId, parentId],
        syncRooms: true,
      });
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
      await emitFleetSync({
        reason: 'student_deleted',
        busIds: current.busId ? [current.busId] : [],
        parentIds: [current.parentId],
        syncRooms: true,
      });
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

      await emitFleetSync({
        reason: 'parent_updated',
        parentIds: [id],
      });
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
      const schoolRow = await getSingletonSchool();
      const schoolTz = resolveSchoolTimeZone(schoolRow?.lat, schoolRow?.lng);
      const startedAt = formatSchoolTime(new Date(), schoolTz);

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
        droppedOff: {},
        stopStates: {},
        destinationArrivedAt: null,
        destinationArrivedAtIso: null,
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
      if (status === 'ACTIVE' && dev && dev.status === 'ONLINE' && typeof dev.lat === 'number' && typeof dev.lng === 'number') {
        await evaluateBusGeofenceAndAlert({
          busId: busRow.id,
          lat: dev.lat,
          lng: dev.lng,
          accuracyMeters: dev.accuracyMeters,
          gpsStatus: dev.status,
          lastGpsTimestamp: dev.lastGpsTimestamp,
        });
      }
      await emitFleetSync({
        reason: 'trip_created',
        busIds: [busRow.id],
      });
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
      let activeDevice: typeof gpsDevices.$inferSelect | undefined;
      if (status === 'ACTIVE') {
        const progress = parseTripProgressNotes(current.notes);
        let notesModified = false;
        if (current.status !== 'ACTIVE') {
          await db.delete(tripStopAlerts).where(eq(tripStopAlerts.tripId, id));
          progress.stopStates = {};
          progress.destinationArrivedAt = null;
          progress.destinationArrivedAtIso = null;
          progress.lastEvaluatedGps = undefined;
          notesModified = true;
        }
        const [dev] = await db
          .select()
          .from(gpsDevices)
          .where(eq(gpsDevices.busId, current.busId))
          .limit(1);
        activeDevice = dev;
        if (!isValidCoordinate(progress.startLat, progress.startLng)) {
          if (dev && typeof dev.lat === 'number' && typeof dev.lng === 'number' && isValidCoordinate(dev.lat, dev.lng)) {
            progress.startLat = dev.lat;
            progress.startLng = dev.lng;
            notesModified = true;
          }
        }
        if (notesModified) {
          nextNotes = serializeTripProgressNotes(progress);
        }
      }

      const schoolRow = await getSingletonSchool();
      const schoolTz = resolveSchoolTimeZone(schoolRow?.lat, schoolRow?.lng);
      const [updated] = await db
        .update(trips)
        .set({
          status,
          arrivalAlertSent: status === 'ACTIVE' ? false : undefined,
          endedAt: status === 'COMPLETED' ? formatSchoolTime(new Date(), schoolTz) : status === 'ACTIVE' ? null : undefined,
          notes: nextNotes,
        })
        .where(eq(trips.id, id))
        .returning();
      invalidateCombinedRouteCache(current.busId);
      if (
        status === 'ACTIVE' &&
        activeDevice &&
        activeDevice.status === 'ONLINE' &&
        typeof activeDevice.lat === 'number' &&
        typeof activeDevice.lng === 'number'
      ) {
        await evaluateBusGeofenceAndAlert({
          busId: current.busId,
          lat: activeDevice.lat,
          lng: activeDevice.lng,
          accuracyMeters: activeDevice.accuracyMeters,
          gpsStatus: activeDevice.status,
          lastGpsTimestamp: activeDevice.lastGpsTimestamp,
        });
      }
      await emitFleetSync({
        reason: 'trip_status_updated',
        busIds: [current.busId],
      });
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
      const schoolRow = await getSingletonSchool();
      const schoolTz = resolveSchoolTimeZone(schoolRow?.lat, schoolRow?.lng);
      const timeStr = formatSchoolTime(new Date(), schoolTz);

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

  // Update Trip details (shift, bus, driver, route, status, tripCode)
  app.put('/api/trips/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid trip ID required.' });
        return;
      }
      const [current] = await db.select().from(trips).where(eq(trips.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Trip not found.' });
        return;
      }

      const b = (req.body || {}) as Record<string, unknown>;
      const tripCode =
        typeof b.tripCode === 'string' && b.tripCode.trim()
          ? b.tripCode.trim().toUpperCase()
          : current.tripCode;
      const shift =
        b.shift === 'Morning' || b.shift === 'Afternoon' ? b.shift : current.shift;
      const busId =
        typeof b.busId === 'number' && Number.isInteger(b.busId) && b.busId > 0
          ? b.busId
          : current.busId;
      const [busRow] = await db.select().from(buses).where(eq(buses.id, busId)).limit(1);
      if (!busRow) {
        res.status(400).json({ ok: false, error: 'Target bus not found.' });
        return;
      }
      const driverId = Object.prototype.hasOwnProperty.call(b, 'driverId')
        ? typeof b.driverId === 'number' && b.driverId > 0
          ? b.driverId
          : null
        : busId !== current.busId
        ? busRow.driverId
        : current.driverId;
      const routeId = Object.prototype.hasOwnProperty.call(b, 'routeId')
        ? typeof b.routeId === 'number' && b.routeId > 0
          ? b.routeId
          : null
        : busId !== current.busId
        ? busRow.routeId
        : current.routeId;

      const allowedStatuses = new Set(['ACTIVE', 'SCHEDULED', 'COMPLETED', 'CANCELLED']);
      const status =
        typeof b.status === 'string' && allowedStatuses.has(b.status)
          ? b.status
          : current.status;

      const schoolRow = await getSingletonSchool();
      const schoolTz = resolveSchoolTimeZone(schoolRow?.lat, schoolRow?.lng);

      let nextNotes = current.notes;
      if (status === 'ACTIVE' && current.status !== 'ACTIVE') {
        await db.delete(tripStopAlerts).where(eq(tripStopAlerts.tripId, id));
        const progress = parseTripProgressNotes(current.notes);
        progress.stopStates = {};
        progress.destinationArrivedAt = null;
        progress.destinationArrivedAtIso = null;
        progress.lastEvaluatedGps = undefined;
        nextNotes = serializeTripProgressNotes(progress);
      }

      const [updated] = await db
        .update(trips)
        .set({
          tripCode,
          shift,
          busId,
          driverId,
          routeId,
          status,
          notes: nextNotes,
          arrivalAlertSent: status === 'ACTIVE' && current.status !== 'ACTIVE' ? false : current.arrivalAlertSent,
          endedAt:
            status === 'COMPLETED' && current.status !== 'COMPLETED'
              ? formatSchoolTime(new Date(), schoolTz)
              : status === 'ACTIVE'
              ? null
              : current.endedAt,
        })
        .where(eq(trips.id, id))
        .returning();

      invalidateCombinedRouteCache(current.busId);
      invalidateCombinedRouteCache(busId);
      await emitFleetSync({
        reason: 'trip_updated',
        busIds: [current.busId, busId],
      });
      res.json({ ok: true, trip: updated });
    } catch (err) {
      console.error('Update trip error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed while updating trip.' });
    }
  });

  // Delete Trip
  app.delete('/api/trips/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid trip ID required.' });
        return;
      }
      const [current] = await db.select().from(trips).where(eq(trips.id, id)).limit(1);
      if (!current) {
        res.status(404).json({ ok: false, error: 'Trip not found.' });
        return;
      }

      await db.delete(tripStopAlerts).where(eq(tripStopAlerts.tripId, id));
      await db.update(notifications).set({ tripId: null }).where(eq(notifications.tripId, id));
      await db.delete(trips).where(eq(trips.id, id));

      invalidateCombinedRouteCache(current.busId);
      await emitFleetSync({
        reason: 'trip_deleted',
        busIds: [current.busId],
      });
      res.json({ ok: true, deletedTripId: id });
    } catch (err) {
      console.error('Delete trip error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed while deleting trip.' });
    }
  });

  // Confirm or undo student drop-off on a trip
  app.post('/api/trips/:id/dropoff-confirm', requireAdmin, async (req: Request, res: Response) => {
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

      const b = (req.body || {}) as { studentIds?: unknown; droppedOff?: unknown };
      const rawIds = Array.isArray(b.studentIds) ? b.studentIds : [];
      const studentIds = rawIds
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (studentIds.length === 0) {
        res.status(400).json({ ok: false, error: 'At least one valid studentId is required.' });
        return;
      }
      const isDropped = b.droppedOff !== false;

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
      const droppedOff = { ...(progress.droppedOff || {}) };
      const schoolRow = await getSingletonSchool();
      const schoolTz = resolveSchoolTimeZone(schoolRow?.lat, schoolRow?.lng);
      const timeStr = formatSchoolTime(new Date(), schoolTz);

      for (const stu of busStudents) {
        if (isDropped) {
          droppedOff[String(stu.id)] = {
            droppedOffAt: timeStr,
            confirmedBy: req.user?.name || 'Driver / Dispatch',
          };
        } else {
          delete droppedOff[String(stu.id)];
        }
      }
      progress.droppedOff = droppedOff;

      await db
        .update(trips)
        .set({ notes: serializeTripProgressNotes(progress) })
        .where(eq(trips.id, tripId));

      invalidateCombinedRouteCache(trip.busId);

      const droppedOffIds = Object.keys(droppedOff)
        .map((k) => Number(k))
        .filter((n) => Number.isInteger(n) && n > 0);

      io.to('admin').emit('trip:dropoff_updated', {
        tripId,
        busId: trip.busId,
        droppedOffStudentIds: droppedOffIds,
      });
      io.to(`bus:${trip.busId}`).emit('trip:dropoff_updated', {
        tripId,
        busId: trip.busId,
        droppedOffStudentIds: droppedOffIds,
      });

      if (isDropped) {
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
          const ownKids = busStudents.filter((s) => s.parentId === parent.id);
          const ownNames = ownKids.map((s) => s.name).join(', ');
          if (!ownNames) continue;
          const dropAddr = ownKids[0]?.homeAddress || ownKids[0]?.pickupAddress || 'drop-off point';
          const [notif] = await db
            .insert(notifications)
            .values({
              audience: 'parent',
              parentId: parent.id,
              studentId: ownKids[0]?.id ?? null,
              tripId,
              busId: trip.busId,
              type: 'stop',
              title: `Student Dropped Off — ${busReg}`,
              message: `NEXVIA UPDATE: ${ownNames} safely dropped off at ${dropAddr} from bus ${busReg} at ${timeStr}.`,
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

      res.json({ ok: true, tripId, busId: trip.busId, droppedOffStudentIds: droppedOffIds });
    } catch (err) {
      console.error('Drop-off confirmation error:', err);
      res.status(500).json({ ok: false, error: 'Database query failed confirming drop-off.' });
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

  app.delete('/api/notifications/:id', requireAuth, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ ok: false, error: 'Valid notification ID required.' });
        return;
      }
      const user = req.user!;
      if (user.role === 'parent') {
        await db
          .delete(notifications)
          .where(
            and(
              eq(notifications.id, id),
              eq(notifications.audience, 'parent'),
              eq(notifications.parentId, user.parentId!)
            )
          );
      } else {
        await db
          .delete(notifications)
          .where(and(eq(notifications.id, id), eq(notifications.audience, 'admin')));
      }
      res.json({ ok: true, deletedId: id });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed deleting notification.' });
    }
  });

  app.delete('/api/notifications', requireAuth, async (req: Request, res: Response) => {
    try {
      const user = req.user!;
      const readOnly = req.query.readOnly === 'true';
      if (user.role === 'parent') {
        const conds = [
          eq(notifications.audience, 'parent'),
          eq(notifications.parentId, user.parentId!),
          ...(readOnly ? [eq(notifications.read, true)] : []),
        ];
        await db.delete(notifications).where(and(...conds));
      } else {
        const conds = [
          eq(notifications.audience, 'admin'),
          ...(readOnly ? [eq(notifications.read, true)] : []),
        ];
        await db.delete(notifications).where(and(...conds));
      }
      res.json({ ok: true, readOnly });
    } catch {
      res.status(500).json({ ok: false, error: 'Database query failed clearing notifications.' });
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
        demoDeviceIds.forEach((id) => clearDeviceOfflineTracker(id));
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

  app.post('/api/fleet/hydrate', requireAdmin, async (req: Request, res: Response) => {
    try {
      await ensureSeeded();
      const b = (req.body || {}) as {
        school?: Partial<{
          code: string;
          name: string;
          address: string;
          phone: string;
          email: string;
          lat: number;
          lng: number;
          alertRadiusMeters: number;
          stopGeofenceRadiusMeters: number;
          pollingIntervalSec: number;
          osrmUrl: string;
          livePollingEnabled: boolean;
          callsEnabled: boolean;
          authorizedCallNumbers: string;
        }>;
        drivers?: Array<{
          id: number;
          name: string;
          phone: string;
          licenceNo?: string;
          expiryDate?: string;
          assignedBusId?: number | null;
          history?: Array<{ date: string; busReg: string; note: string }>;
        }>;
        buses?: Array<{
          id: number;
          reg: string;
          name: string;
          capacity: number;
          driverId?: number | null;
          routeId?: number | null;
          gpsDeviceId?: number | null;
        }>;
        gpsDevices?: Array<{
          id: number;
          name: string;
          androidId?: string;
          trackerLink?: string;
          pin?: string;
          busId?: number | null;
          driverId?: number | null;
          status?: string;
          lastUpdate?: string;
          lastGpsTimestamp?: string | null;
          lat?: number | null;
          lng?: number | null;
          battery?: string | null;
          isCharging?: boolean | null;
          accuracy?: string | null;
          accuracyMeters?: number | null;
          isRealTrackerLive?: boolean;
        }>;
        routes?: Array<{
          id: number;
          shortName: string;
          name: string;
          busId?: number | null;
        }>;
        busStops?: Array<{
          id: number;
          name: string;
          routeId: number;
          pickupTime: string;
          dropOffTime?: string | null;
          lat: number;
          lng: number;
          stopOrder?: number;
        }>;
        parents?: Array<{
          id: number;
          name: string;
          phone: string;
          email: string;
          active?: boolean;
          inAppAlertsEnabled?: boolean;
          pushAlertsEnabled?: boolean;
          callConsent?: boolean;
        }>;
        students?: Array<{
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
          busId?: number | null;
          routeId?: number | null;
          stopId?: number | null;
        }>;
        trips?: Array<{
          id: number;
          tripCode: string;
          shift: string;
          busId: number;
          driverId?: number | null;
          routeId?: number | null;
          status?: string;
          startedAt: string;
          endedAt?: string | null;
          arrivalAlertSent?: boolean;
          lastProximityStatus?: string;
          lastDistanceMeters?: number | null;
          startLocation?: { lat: number; lng: number } | null;
          pickedUpStudentIds?: number[];
          droppedOffStudentIds?: number[];
          stopStates?: Record<string, import('./src/types/fleet').StopProgressRecord>;
          destinationArrivedAt?: string | null;
        }>;
        notifications?: Array<{
          id: number;
          audience?: string;
          parentId?: number | null;
          studentId?: number | null;
          tripId?: number | null;
          busId?: number | null;
          type: string;
          title: string;
          message: string;
          busReg?: string | null;
          busLocationText?: string | null;
          distanceMeters?: number | null;
          etaMinutes?: number | null;
          channelInApp?: boolean;
          channelPush?: boolean;
          channelCall?: boolean;
          callStatus?: string | null;
          timestamp: string;
          read?: boolean;
        }>;
      };

      await clearOperationalData();

      if (b.school && typeof b.school === 'object') {
        const currentSchool = await getSingletonSchool();
        const s = b.school;
        if (currentSchool) {
          await db
            .update(schoolConfig)
            .set({
              code: typeof s.code === 'string' && s.code ? s.code : currentSchool.code,
              name: typeof s.name === 'string' && s.name ? s.name : currentSchool.name,
              address: typeof s.address === 'string' ? s.address : currentSchool.address,
              phone: typeof s.phone === 'string' ? s.phone : currentSchool.phone,
              email: typeof s.email === 'string' && s.email ? s.email : currentSchool.email,
              lat: typeof s.lat === 'number' && Number.isFinite(s.lat) ? s.lat : currentSchool.lat,
              lng: typeof s.lng === 'number' && Number.isFinite(s.lng) ? s.lng : currentSchool.lng,
              alertRadiusMeters:
                typeof s.alertRadiusMeters === 'number' && Number.isFinite(s.alertRadiusMeters)
                  ? Math.max(50, Math.min(10000, Math.round(s.alertRadiusMeters)))
                  : currentSchool.alertRadiusMeters,
              stopGeofenceRadiusMeters:
                typeof s.stopGeofenceRadiusMeters === 'number' &&
                Number.isFinite(s.stopGeofenceRadiusMeters)
                  ? Math.max(20, Math.min(1000, Math.round(s.stopGeofenceRadiusMeters)))
                  : currentSchool.stopGeofenceRadiusMeters || 50,
              pollingIntervalSec:
                typeof s.pollingIntervalSec === 'number' && Number.isFinite(s.pollingIntervalSec)
                  ? Math.max(5, Math.min(300, Math.round(s.pollingIntervalSec)))
                  : currentSchool.pollingIntervalSec,
              osrmUrl: typeof s.osrmUrl === 'string' && s.osrmUrl ? s.osrmUrl : currentSchool.osrmUrl,
              livePollingEnabled:
                typeof s.livePollingEnabled === 'boolean'
                  ? s.livePollingEnabled
                  : currentSchool.livePollingEnabled,
              callsEnabled:
                typeof s.callsEnabled === 'boolean' ? s.callsEnabled : currentSchool.callsEnabled,
              authorizedCallNumbers:
                typeof s.authorizedCallNumbers === 'string'
                  ? s.authorizedCallNumbers
                  : currentSchool.authorizedCallNumbers,
              updatedAt: new Date(),
            })
            .where(eq(schoolConfig.singletonKey, 'primary'));
        }
      }

      if (Array.isArray(b.drivers) && b.drivers.length > 0) {
        await db.insert(drivers).values(
          b.drivers.map((d) => ({
            id: d.id,
            name: d.name,
            phone: d.phone || '',
            licenceNo: d.licenceNo || `LIC-${d.id}`,
            expiryDate: d.expiryDate || '2028-06-30',
            assignedBusId: d.assignedBusId ?? null,
            historyJson: JSON.stringify(Array.isArray(d.history) ? d.history : []),
          }))
        );
      }

      if (Array.isArray(b.buses) && b.buses.length > 0) {
        await db.insert(buses).values(
          b.buses.map((bus) => ({
            id: bus.id,
            reg: bus.reg,
            name: bus.name,
            capacity: bus.capacity || 36,
            driverId: bus.driverId ?? null,
            routeId: bus.routeId ?? null,
            gpsDeviceId: bus.gpsDeviceId ?? null,
          }))
        );
      }

      if (Array.isArray(b.gpsDevices) && b.gpsDevices.length > 0) {
        await db.insert(gpsDevices).values(
          b.gpsDevices.map((g) => ({
            id: g.id,
            name: g.name,
            androidId: g.androidId || `DEVICE-${g.id}`,
            trackerLink: g.trackerLink || '',
            pin: g.pin || '',
            busId: g.busId ?? null,
            driverId: g.driverId ?? null,
            status: g.status || 'OFFLINE',
            lastUpdate: g.lastUpdate || 'Not synced yet',
            lastGpsTimestamp: g.lastGpsTimestamp ?? null,
            lat: g.lat ?? null,
            lng: g.lng ?? null,
            battery: g.battery ?? null,
            isCharging: g.isCharging ?? null,
            accuracy: g.accuracy ?? null,
            accuracyMeters: g.accuracyMeters ?? null,
            isRealTrackerLive: Boolean(g.isRealTrackerLive),
          }))
        );
      }

      if (Array.isArray(b.routes) && b.routes.length > 0) {
        await db.insert(routes).values(
          b.routes.map((r) => ({
            id: r.id,
            shortName: r.shortName || r.name,
            name: r.name,
            busId: r.busId ?? null,
          }))
        );
      }

      if (Array.isArray(b.busStops) && b.busStops.length > 0) {
        await db.insert(busStops).values(
          b.busStops.map((st, idx) => ({
            id: st.id,
            name: st.name,
            routeId: st.routeId,
            pickupTime: st.pickupTime || '07:00 AM',
            dropOffTime: st.dropOffTime ?? null,
            lat: st.lat,
            lng: st.lng,
            stopOrder: st.stopOrder ?? idx + 1,
          }))
        );
      }

      if (Array.isArray(b.parents) && b.parents.length > 0) {
        await db.insert(parents).values(
          b.parents.map((p) => ({
            id: p.id,
            name: p.name,
            phone: p.phone || '',
            email: p.email,
            active: p.active ?? true,
            inAppAlertsEnabled: p.inAppAlertsEnabled ?? true,
            pushAlertsEnabled: p.pushAlertsEnabled ?? true,
            callConsent: p.callConsent ?? false,
          }))
        );
      }

      if (Array.isArray(b.students) && b.students.length > 0) {
        await db.insert(students).values(
          b.students.map((s) => ({
            id: s.id,
            admissionNo: s.admissionNo,
            name: s.name,
            className: s.className || 'Grade 1',
            homeAddress: s.homeAddress || '',
            homeLat: s.homeLat,
            homeLng: s.homeLng,
            pickupAddress: s.pickupAddress || '',
            pickupLat: s.pickupLat,
            pickupLng: s.pickupLng,
            parentId: s.parentId,
            busId: s.busId ?? null,
            routeId: s.routeId ?? null,
            stopId: s.stopId ?? null,
          }))
        );
      }

      if (Array.isArray(b.trips) && b.trips.length > 0) {
        await db.insert(trips).values(
          b.trips.map((t) => {
            const pickedUp: Record<string, { pickedUpAt: string; confirmedBy?: string }> = {};
            if (Array.isArray(t.pickedUpStudentIds)) {
              for (const sid of t.pickedUpStudentIds) {
                pickedUp[String(sid)] = {
                  pickedUpAt: t.startedAt || '00:00:00',
                  confirmedBy: 'Cloud Sync',
                };
              }
            }
            const droppedOff: Record<string, { droppedOffAt: string; confirmedBy?: string }> = {};
            if (Array.isArray(t.droppedOffStudentIds)) {
              for (const sid of t.droppedOffStudentIds) {
                droppedOff[String(sid)] = {
                  droppedOffAt: t.endedAt || t.startedAt || '00:00:00',
                  confirmedBy: 'Cloud Sync',
                };
              }
            }
            return {
              id: t.id,
              tripCode: t.tripCode,
              shift: t.shift === 'Afternoon' ? 'Afternoon' : 'Morning',
              busId: t.busId,
              driverId: t.driverId ?? null,
              routeId: t.routeId ?? null,
              status: t.status || 'SCHEDULED',
              startedAt: t.startedAt || '00:00:00',
              endedAt: t.endedAt ?? null,
              arrivalAlertSent: Boolean(t.arrivalAlertSent),
              lastProximityStatus: t.lastProximityStatus || 'FAR FROM SCHOOL',
              lastDistanceMeters: t.lastDistanceMeters ?? null,
              notes: serializeTripProgressNotes({
                startLat: t.startLocation?.lat,
                startLng: t.startLocation?.lng,
                pickedUp,
                droppedOff,
                stopStates:
                  t.stopStates && typeof t.stopStates === 'object' ? t.stopStates : {},
                destinationArrivedAt: t.destinationArrivedAt ?? null,
              }),
            };
          })
        );
      }

      if (Array.isArray(b.notifications) && b.notifications.length > 0) {
        await db.insert(notifications).values(
          b.notifications.map((n) => ({
            id: n.id,
            audience: n.audience === 'parent' ? 'parent' : 'admin',
            parentId: n.parentId ?? null,
            studentId: n.studentId ?? null,
            tripId: n.tripId ?? null,
            busId: n.busId ?? null,
            type: n.type || 'trip',
            title: n.title,
            message: n.message,
            busReg: n.busReg ?? null,
            busLocationText: n.busLocationText ?? null,
            distanceMeters: n.distanceMeters ?? null,
            etaMinutes: n.etaMinutes ?? null,
            channelInApp: n.channelInApp ?? true,
            channelPush: n.channelPush ?? false,
            channelCall: n.channelCall ?? false,
            callStatus: n.callStatus ?? null,
            timestamp: n.timestamp || '00:00:00',
            read: Boolean(n.read),
          }))
        );
      }

      const seqTables = [
        'school_config',
        'drivers',
        'buses',
        'gps_devices',
        'routes',
        'bus_stops',
        'parents',
        'students',
        'trips',
        'notifications',
      ];
      for (const tbl of seqTables) {
        await db.execute(
          sql.raw(
            `SELECT setval(pg_get_serial_sequence('${tbl}', 'id'), COALESCE((SELECT MAX(id) FROM ${tbl}), 1), (SELECT COUNT(*) > 0 FROM ${tbl}))`
          )
        );
      }

      invalidateCombinedRouteCache();
      await ensureTrackerPollingLoop();
      void triggerImmediateTrackerSync();
      await emitFleetSync({ reason: 'cloud_hydrated', syncRooms: true });

      res.json({ ok: true });
    } catch (err) {
      console.error('Fleet hydration error:', err);
      res.status(500).json({ ok: false, error: 'Could not restore fleet snapshot from cloud.' });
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
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use('/@vite/client', (req, res, next) => {
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      const chunks: Buffer[] = [];
      res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk !== undefined && chunk !== null) {
          chunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
          );
        }
        if (typeof encoding === 'function') encoding();
        else if (typeof cb === 'function') cb();
        return true;
      }) as typeof res.write;
      res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
          chunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
          );
        }
        let body = Buffer.concat(chunks).toString('utf8');
        body = body.replace(
          /const createWebSocketModuleRunnerTransport = \(options\) => \{[\s\S]*?\/\/ src\/shared\/pretty-format\.ts/,
          'const createWebSocketModuleRunnerTransport = () => ({ async connect() {}, disconnect() {}, send() {} });\n// src/shared/pretty-format.ts'
        );
        const out = Buffer.from(body, 'utf8');
        res.removeHeader('Content-Length');
        res.setHeader('Content-Length', String(out.length));
        res.write = origWrite;
        res.end = origEnd;
        const doneCb = typeof chunk === 'function' ? chunk : typeof encoding === 'function' ? encoding : cb;
        return origEnd(out, typeof doneCb === 'function' ? (doneCb as () => void) : undefined);
      }) as typeof res.end;
      next();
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
    ensureSeeded()
      .then(() => ensureTrackerPollingLoop())
      .catch((err) => {
        console.error('Startup initialization error:', err);
      });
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
