import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import net from 'net';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'kpl-db.json');

// Session signing key from env or ephemeral CSPRNG fallback
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_PASSCODE_ENV = process.env.ADMIN_PASSCODE || '';
const ADMIN_USERNAME_ENV = (process.env.ADMIN_USERNAME || 'jakaoktorian').trim().toLowerCase();
// Pre-salted scrypt hash for default admin login (never stored in plaintext)
const DEFAULT_ADMIN_PASSWORD_HASH =
  'eedabd5881c8be3bdf75c82b91a11777:0ee7636f0cb06ac2d1b42d088a7accace97cc0c2bc9fc6ef1ab4bbb27e42173d610cd03d0ab6a3d4c5522feee10b2acd10ce5c351f94678f294b9359d5ddfc9e';

interface StoredAccount {
  memberId: string;
  email: string;
  passwordHash: string;
  role: 'admin' | 'pengurus' | 'member';
}

interface DatabaseState {
  adminClaimed: boolean;
  adminPasswordHash: string;
  accounts: StoredAccount[];
  members: any[];
  sosAlerts: any[];
  products: any[];
  orders: any[];
  transactions: any[];
  chatMessages: any[];
  dailyLogs: any[];
  integrations: any[];
  salesMonthlySeries: { month: string; revenue: number; orders: number; trips: number }[];
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signToken(payload: { memberId: string; role: string; name: string; callsign: string }): string {
  const data = Buffer.from(
    JSON.stringify({
      ...payload,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): { memberId: string; role: string; name: string; callsign: string } | null {
  try {
    const [data, sig] = token.split('.');
    if (!data || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function calcDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function calcEtaMinutes(distanceKm: number, speedKmh: number): number {
  if (distanceKm <= 0.15) return 1;
  const effectiveSpeed = typeof speedKmh === 'number' && speedKmh >= 12 ? speedKmh : 45;
  return Math.max(1, Math.round((distanceKm / effectiveSpeed) * 60));
}

function createInitialState(): DatabaseState {
  const nowIso = new Date().toISOString();

  const members = [
    {
      id: 'mem-101',
      name: 'Jaka Oktorian',
      username: ADMIN_USERNAME_ENV,
      callsign: 'KPL-001',
      email: `${ADMIN_USERNAME_ENV}@pantauanlintas.id`,
      phone: '+62 811-2340-881',
      korwil: 'Jabodetabek',
      vehicle: 'Toyota Fortuner 4x4',
      plateNumber: 'B 1842 KPL',
      role: 'admin',
      verified: true,
      tripStatus: 'standby',
      lat: -6.2088,
      lng: 106.8456,
      speedKmh: 0,
      heading: 90,
      routeName: 'Posko Pusat Jakarta',
      destination: 'Jakarta Pusat',
      batteryPct: 100,
      lastUpdated: nowIso,
      walletBalance: 0,
      monthlyBudgetLimit: 5000000,
      emergencyContact: '+62 812-8800-112',
    },
  ];

  const integrations = [
    {
      id: 'int-tokopedia',
      name: 'Sinkronisasi Inventaris Marketplace',
      type: 'marketplace_sync',
      provider: 'Tokopedia & Shopee Seller API',
      endpointUrl: 'https://api.partner-marketplace.example/v2/inventory/sync',
      enabled: true,
      lastSyncAt: '',
      lastStatus: 'pending',
      syncedRecords: 0,
    },
    {
      id: 'int-payment',
      name: 'Gateway Pembayaran Instan (QRIS / VA)',
      type: 'payment_gateway',
      provider: 'Midtrans / Xendit Snap API',
      endpointUrl: 'https://api.payment-gateway.example/v1/charges',
      enabled: true,
      lastSyncAt: '',
      lastStatus: 'pending',
      syncedRecords: 0,
    },
    {
      id: 'int-cloud',
      name: 'Sinkronisasi Awan & Cadangan Data',
      type: 'cloud_backup',
      provider: 'KPL Cloud Sync Engine',
      endpointUrl: 'https://cloud.pantauanlintas.example/v1/snapshots',
      enabled: true,
      lastSyncAt: '',
      lastStatus: 'pending',
      syncedRecords: 0,
    },
  ];

  return {
    adminClaimed: true,
    adminPasswordHash: ADMIN_PASSCODE_ENV ? hashPassword(ADMIN_PASSCODE_ENV) : DEFAULT_ADMIN_PASSWORD_HASH,
    accounts: [],
    members,
    sosAlerts: [],
    products: [],
    orders: [],
    transactions: [],
    chatMessages: [],
    dailyLogs: [],
    integrations,
    salesMonthlySeries: [],
  };
}

function loadDatabase(): DatabaseState {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as DatabaseState;
      let changed = false;
      const adminMember = parsed.members?.find((m) => m.role === 'admin' || m.id === 'mem-101');
      if (adminMember) {
        if (adminMember.username !== ADMIN_USERNAME_ENV) {
          adminMember.username = ADMIN_USERNAME_ENV;
          adminMember.name = 'Jaka Oktorian';
          adminMember.email = `${ADMIN_USERNAME_ENV}@pantauanlintas.id`;
          changed = true;
        }
      }
      if (ADMIN_PASSCODE_ENV) {
        parsed.adminClaimed = true;
        parsed.adminPasswordHash = hashPassword(ADMIN_PASSCODE_ENV);
      } else if (!parsed.adminPasswordHash) {
        parsed.adminClaimed = true;
        parsed.adminPasswordHash = DEFAULT_ADMIN_PASSWORD_HASH;
        changed = true;
      }
      if (changed) {
        saveDatabase(parsed);
      }
      return parsed;
    } catch {
      // Fallback to fresh state if file corrupted
    }
  }
  const initial = createInitialState();
  saveDatabase(initial);
  return initial;
}

function saveDatabase(state: DatabaseState) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

// SSRF guard for user-configured integration endpoints
function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    if (net.isIPv4(host)) {
      const parts = host.split('.').map(Number);
      if (
        parts[0] === 10 ||
        parts[0] === 127 ||
        (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
        (parts[0] === 192 && parts[1] === 168) ||
        (parts[0] === 169 && parts[1] === 254)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

async function startServer() {
  const db = loadDatabase();
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  function broadcast(event: string, data: unknown) {
    const payload = JSON.stringify({ event, data, timestamp: new Date().toISOString() });
    for (const client of wss.clients) {
      const authedClient = client as WebSocket & { isAuthenticated?: boolean };
      if (client.readyState === WebSocket.OPEN && authedClient.isAuthenticated) {
        client.send(payload);
      }
    }
  }

  wss.on('connection', (ws) => {
    const authedWs = ws as WebSocket & { isAuthenticated?: boolean };
    authedWs.isAuthenticated = false;
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; token?: string };
        if (msg.type === 'auth' && typeof msg.token === 'string' && verifyToken(msg.token.trim())) {
          authedWs.isAuthenticated = true;
          ws.send(
            JSON.stringify({
              event: 'connected',
              data: { onlineClients: wss.clients.size },
              timestamp: new Date().toISOString(),
            })
          );
        }
      } catch {
        // Ignore malformed client message
      }
    });
  });

  // Auth middleware
  interface AuthRequest extends Request {
    authUser?: { memberId: string; role: string; name: string; callsign: string };
  }

  function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      return;
    }
    const token = header.slice(7).trim();
    const verified = verifyToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
      return;
    }
    req.authUser = verified;
    next();
  }

  function requireRole(roles: string[]) {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
      if (!req.authUser || !roles.includes(req.authUser.role)) {
        res.status(403).json({ error: 'Akses terbatas untuk Admin atau Pengurus.' });
        return;
      }
      next();
    };
  }

  // Public runtime config (public browser Maps key only)
  app.get('/api/public-config', (_req, res) => {
    res.json({
      mapsApiKey: process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '',
      adminClaimed: db.adminClaimed,
      wsConnectedClients: wss.clients.size,
    });
  });

  // Bootstrap snapshot (authenticated members only)
  app.get('/api/bootstrap', requireAuth, (req: AuthRequest, res) => {
    const user = req.authUser || null;

    const sanitizedMembers = db.members.map((m) => ({
      id: m.id,
      name: m.name,
      callsign: m.callsign,
      korwil: m.korwil,
      vehicle: m.vehicle,
      plateNumber: m.plateNumber,
      role: m.role,
      verified: m.verified,
      tripStatus: m.tripStatus,
      lat: m.lat,
      lng: m.lng,
      speedKmh: m.speedKmh,
      heading: m.heading,
      routeName: m.routeName,
      destination: m.destination,
      batteryPct: m.batteryPct,
      lastUpdated: m.lastUpdated,
      // PII fields only returned when authenticated
      email: user ? m.email : '',
      phone: user ? m.phone : '',
      emergencyContact: user ? m.emergencyContact : '',
      walletBalance: user && user.memberId === m.id ? m.walletBalance : 0,
      monthlyBudgetLimit: user && user.memberId === m.id ? m.monthlyBudgetLimit : 0,
      avatarUrl: m.avatarUrl || '',
      publicKeyJwk: m.publicKeyJwk,
    }));

    const userOrders = user
      ? db.orders.filter(
          (o) =>
            user.role === 'admin' ||
            user.role === 'pengurus' ||
            o.buyerId === user.memberId ||
            o.sellerId === user.memberId
        )
      : db.orders.slice(0, 1);

    const userTransactions = user
      ? db.transactions.filter((t) => user.role === 'admin' || t.memberId === user.memberId)
      : [];

    res.json({
      adminClaimed: db.adminClaimed,
      members: sanitizedMembers,
      sosAlerts: db.sosAlerts,
      products: db.products,
      orders: userOrders,
      transactions: userTransactions,
      chatMessages: db.chatMessages.slice(-80),
      dailyLogs: db.dailyLogs.slice(0, 50),
      integrations: user && user.role === 'admin' ? db.integrations : db.integrations.map((i) => ({ ...i, endpointUrl: '' })),
      salesMonthlySeries: db.salesMonthlySeries,
      serverTime: new Date().toISOString(),
    });
  });

  // Auth routes

  app.post('/api/auth/claim-admin', (req, res) => {
    if (db.adminClaimed) {
      res.status(409).json({ error: 'Akun Admin sudah diklaim. Silakan masuk dengan kata sandi Admin.' });
      return;
    }
    const { password } = req.body || {};
    if (typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Kata sandi Admin minimal 6 karakter.' });
      return;
    }
    db.adminPasswordHash = hashPassword(password);
    db.adminClaimed = true;
    saveDatabase(db);

    const adminMember = db.members.find((m) => m.role === 'admin') || db.members[0];
    const token = signToken({
      memberId: adminMember.id,
      role: 'admin',
      name: adminMember.name,
      callsign: adminMember.callsign,
    });
    res.json({ token, member: adminMember });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, username, identifier, password } = req.body || {};
    const rawId =
      typeof identifier === 'string'
        ? identifier
        : typeof username === 'string'
        ? username
        : email;
    if (typeof rawId !== 'string' || typeof password !== 'string' || !rawId.trim()) {
      res.status(400).json({ error: 'Username atau email dan kata sandi wajib diisi.' });
      return;
    }
    const normalizedId = rawId.trim().toLowerCase();

    // Check admin login (by username or email)
    const adminMember = db.members.find((m) => m.role === 'admin');
    const adminUsername = (adminMember?.username || ADMIN_USERNAME_ENV).toLowerCase();
    if (
      adminMember &&
      (normalizedId === adminUsername || normalizedId === adminMember.email.toLowerCase())
    ) {
      if (!db.adminClaimed) {
        res.status(403).json({ error: 'Akun Admin belum diaktifkan. Gunakan menu Klaim Admin.' });
        return;
      }
      let ok = false;
      if (ADMIN_PASSCODE_ENV) {
        const a = Buffer.from(password);
        const b = Buffer.from(ADMIN_PASSCODE_ENV);
        ok = a.length === b.length && crypto.timingSafeEqual(a, b);
      } else {
        ok = verifyPassword(password, db.adminPasswordHash);
      }
      if (!ok) {
        res.status(401).json({ error: 'Username atau kata sandi Admin salah.' });
        return;
      }
      const token = signToken({
        memberId: adminMember.id,
        role: 'admin',
        name: adminMember.name,
        callsign: adminMember.callsign,
      });
      res.json({ token, member: adminMember });
      return;
    }

    const account = db.accounts.find((a) => a.email.toLowerCase() === normalizedId);
    if (!account || !verifyPassword(password, account.passwordHash)) {
      res.status(401).json({ error: 'Username/email atau kata sandi salah.' });
      return;
    }
    const member = db.members.find((m) => m.id === account.memberId);
    if (!member) {
      res.status(404).json({ error: 'Profil anggota tidak ditemukan.' });
      return;
    }
    const token = signToken({
      memberId: member.id,
      role: member.role,
      name: member.name,
      callsign: member.callsign,
    });
    res.json({ token, member });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, korwil, vehicle, plateNumber, phone, emergencyContact } = req.body || {};
    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      name.trim().length < 2 ||
      !email.includes('@') ||
      password.length < 6
    ) {
      res.status(400).json({ error: 'Lengkapi nama, email valid, dan kata sandi min. 6 karakter.' });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (db.accounts.some((a) => a.email.toLowerCase() === normalizedEmail) || db.members.some((m) => m.email.toLowerCase() === normalizedEmail)) {
      res.status(409).json({ error: 'Email sudah terdaftar.' });
      return;
    }

    const id = `mem-${Date.now().toString(36)}`;
    let nextNum = db.members.length + 1;
    while (db.members.some((m) => m.callsign === `KPL-${String(nextNum).padStart(3, '0')}`)) {
      nextNum++;
    }
    const newMember = {
      id,
      name: name.trim().slice(0, 60),
      callsign: `KPL-${String(nextNum).padStart(3, '0')}`,
      email: normalizedEmail,
      phone: typeof phone === 'string' && phone.trim() ? phone.trim().slice(0, 24) : '+62 812-0000-000',
      korwil: typeof korwil === 'string' && korwil.trim() ? korwil.trim().slice(0, 40) : 'Jabodetabek',
      vehicle: typeof vehicle === 'string' && vehicle.trim() ? vehicle.trim().slice(0, 60) : 'Kendaraan Pribadi',
      plateNumber: typeof plateNumber === 'string' && plateNumber.trim() ? plateNumber.trim().toUpperCase().slice(0, 16) : 'B 0000 KPL',
      role: 'member' as const,
      verified: false,
      tripStatus: 'standby' as const,
      lat: -6.2088 + (Math.random() - 0.5) * 0.08,
      lng: 106.8456 + (Math.random() - 0.5) * 0.08,
      speedKmh: 0,
      heading: 0,
      routeName: 'Menunggu Keberangkatan',
      destination: '-',
      batteryPct: 100,
      lastUpdated: new Date().toISOString(),
      walletBalance: 0,
      monthlyBudgetLimit: 2000000,
      emergencyContact: typeof emergencyContact === 'string' ? emergencyContact.slice(0, 24) : '-',
    };

    db.members.push(newMember);
    db.accounts.push({
      memberId: id,
      email: normalizedEmail,
      passwordHash: hashPassword(password),
      role: 'member',
    });
    saveDatabase(db);
    broadcast('member:created', newMember);

    const token = signToken({
      memberId: newMember.id,
      role: 'member',
      name: newMember.name,
      callsign: newMember.callsign,
    });
    res.status(201).json({ token, member: newMember });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    const member = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!member) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    res.json({ member });
  });

  // Live GPS Tracking update
  app.post('/api/trips/gps', requireAuth, (req: AuthRequest, res) => {
    const { lat, lng, speedKmh, heading, routeName, destination, tripStatus, batteryPct, publicKeyJwk } = req.body || {};
    const member = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!member) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
      member.lat = lat;
      member.lng = lng;
    }
    if (typeof speedKmh === 'number' && Number.isFinite(speedKmh)) {
      member.speedKmh = Math.max(0, Math.min(220, Math.round(speedKmh)));
    }
    if (typeof heading === 'number' && Number.isFinite(heading)) {
      member.heading = ((heading % 360) + 360) % 360;
    }
    if (typeof routeName === 'string' && routeName.trim()) {
      member.routeName = routeName.trim().slice(0, 80);
    }
    if (typeof destination === 'string' && destination.trim()) {
      member.destination = destination.trim().slice(0, 80);
    }
    if (['on_trip', 'resting', 'standby', 'sos'].includes(tripStatus)) {
      member.tripStatus = tripStatus;
    }
    if (typeof batteryPct === 'number') {
      member.batteryPct = Math.max(1, Math.min(100, Math.round(batteryPct)));
    }
    if (publicKeyJwk && typeof publicKeyJwk === 'object') {
      member.publicKeyJwk = publicKeyJwk;
    }
    member.lastUpdated = new Date().toISOString();

    for (const alert of db.sosAlerts) {
      if (alert.status === 'resolved' || !Array.isArray(alert.responders)) continue;
      const resp = alert.responders.find((r: any) => r.memberId === member.id);
      if (resp) {
        const dist = calcDistanceKm(member.lat, member.lng, alert.lat, alert.lng);
        resp.distanceKm = Number(dist.toFixed(2));
        resp.etaMinutes = calcEtaMinutes(dist, member.speedKmh);
        resp.lat = member.lat;
        resp.lng = member.lng;
        resp.speedKmh = member.speedKmh;
        broadcast('sos:updated', alert);
      }
    }

    saveDatabase(db);
    broadcast('gps:updated', member);
    res.json({ member });
  });

  // Trigger SOS Emergency
  app.post('/api/sos', requireAuth, (req: AuthRequest, res) => {
    const member = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!member) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    const { category, message, lat, lng } = req.body || {};
    const validCategories = ['engine_breakdown', 'flat_tire', 'accident', 'out_of_fuel', 'weather_hazard', 'security'];
    const safeCategory = validCategories.includes(category) ? category : 'engine_breakdown';
    const safeMessage =
      typeof message === 'string' && message.trim()
        ? message.trim().slice(0, 280)
        : 'Membutuhkan bantuan darurat perjalanan segera.';

    const sosLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : member.lat;
    const sosLng = typeof lng === 'number' && Number.isFinite(lng) ? lng : member.lng;

    member.lat = sosLat;
    member.lng = sosLng;
    member.tripStatus = 'sos';
    member.speedKmh = 0;
    member.lastUpdated = new Date().toISOString();

    const alert = {
      id: `sos-${Date.now().toString(36)}`,
      memberId: member.id,
      memberName: member.name,
      callsign: member.callsign,
      vehicle: member.vehicle,
      korwil: member.korwil,
      category: safeCategory,
      message: safeMessage,
      lat: sosLat,
      lng: sosLng,
      status: 'active',
      responders: [],
      createdAt: new Date().toISOString(),
    };
    db.sosAlerts.unshift(alert);

    const autoLog = {
      id: `log-${Date.now().toString(36)}`,
      authorId: member.id,
      authorName: member.name,
      korwil: member.korwil,
      category: 'sos_handled',
      summary: `Sinyal SOS dipicu oleh ${member.callsign} (${member.name}): ${safeMessage}`,
      metricsNote: `${sosLat.toFixed(4)}, ${sosLng.toFixed(4)}`,
      createdAt: new Date().toISOString(),
    };
    db.dailyLogs.unshift(autoLog);

    saveDatabase(db);
    broadcast('gps:updated', member);
    broadcast('sos:created', alert);
    broadcast('log:created', autoLog);
    res.status(201).json({ alert, member });
  });

  // Respond to SOS ("Menuju Lokasi")
  app.post('/api/sos/:id/respond', requireAuth, (req: AuthRequest, res) => {
    const alert = db.sosAlerts.find((s) => s.id === req.params.id);
    const responder = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!alert || !responder) {
      res.status(404).json({ error: 'Sinyal SOS tidak ditemukan.' });
      return;
    }
    const { etaMinutes } = req.body || {};
    const dist = calcDistanceKm(responder.lat, responder.lng, alert.lat, alert.lng);
    const computedEta =
      typeof etaMinutes === 'number' && Number.isFinite(etaMinutes)
        ? Math.max(1, Math.min(240, Math.round(etaMinutes)))
        : calcEtaMinutes(dist, responder.speedKmh);

    const existing = alert.responders.find((r: any) => r.memberId === responder.id);
    if (!existing) {
      alert.responders.push({
        memberId: responder.id,
        memberName: responder.name,
        callsign: responder.callsign,
        etaMinutes: computedEta,
        distanceKm: Number(dist.toFixed(2)),
        lat: responder.lat,
        lng: responder.lng,
        speedKmh: responder.speedKmh,
        respondedAt: new Date().toISOString(),
      });
    } else {
      existing.etaMinutes = computedEta;
      existing.distanceKm = Number(dist.toFixed(2));
      existing.lat = responder.lat;
      existing.lng = responder.lng;
      existing.speedKmh = responder.speedKmh;
    }

    if (responder.tripStatus !== 'sos') {
      responder.tripStatus = 'on_trip';
      responder.destination = `SOS ${alert.callsign}`;
      responder.lastUpdated = new Date().toISOString();
      broadcast('gps:updated', responder);
    }

    if (alert.status === 'active') {
      alert.status = 'responding';
    }
    saveDatabase(db);
    broadcast('sos:updated', alert);
    res.json({ alert });
  });

  // Resolve SOS
  app.post('/api/sos/:id/resolve', requireAuth, (req: AuthRequest, res) => {
    const alert = db.sosAlerts.find((s) => s.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'Sinyal SOS tidak ditemukan.' });
      return;
    }
    const isOwner = alert.memberId === req.authUser?.memberId;
    const isStaff = req.authUser?.role === 'admin' || req.authUser?.role === 'pengurus';
    if (!isOwner && !isStaff) {
      res.status(403).json({ error: 'Hanya pelapor atau pengurus/admin yang dapat menutup SOS.' });
      return;
    }
    alert.status = 'resolved';
    alert.resolvedAt = new Date().toISOString();

    const affected = db.members.find((m) => m.id === alert.memberId);
    if (affected && affected.tripStatus === 'sos') {
      affected.tripStatus = 'standby';
      affected.lastUpdated = new Date().toISOString();
      broadcast('gps:updated', affected);
    }
    saveDatabase(db);
    broadcast('sos:updated', alert);
    res.json({ alert });
  });

  // Interactive E2EE Chat
  app.post('/api/chat', requireAuth, (req: AuthRequest, res) => {
    const { id, channelId, ciphertext, iv, plaintextPreview, isEncrypted } = req.body || {};
    const sender = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!sender) {
      res.status(404).json({ error: 'Pengirim tidak ditemukan.' });
      return;
    }
    const msgId = typeof id === 'string' && id.trim() ? id.trim() : `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    // Idempotency guard
    const existing = db.chatMessages.find((m) => m.id === msgId);
    if (existing) {
      res.json({ message: existing });
      return;
    }

    const msg = {
      id: msgId,
      channelId: typeof channelId === 'string' ? channelId.slice(0, 40) : 'umum',
      senderId: sender.id,
      senderName: sender.name,
      senderCallsign: sender.callsign,
      isEncrypted: Boolean(isEncrypted),
      ciphertext: typeof ciphertext === 'string' ? ciphertext.slice(0, 4000) : '',
      iv: typeof iv === 'string' ? iv.slice(0, 128) : '',
      plaintextPreview: isEncrypted ? '' : typeof plaintextPreview === 'string' ? plaintextPreview.slice(0, 600) : '',
      createdAt: new Date().toISOString(),
    };
    db.chatMessages.push(msg);
    if (db.chatMessages.length > 200) {
      db.chatMessages = db.chatMessages.slice(-200);
    }
    saveDatabase(db);
    broadcast('chat:message', msg);
    res.status(201).json({ message: msg });
  });

  // 2-Way Community Marketplace: Create Product
  app.post('/api/products', requireAuth, (req: AuthRequest, res) => {
    const seller = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!seller) {
      res.status(404).json({ error: 'Penjual tidak ditemukan.' });
      return;
    }
    const { title, description, category, price, stock, syncExternal } = req.body || {};
    if (typeof title !== 'string' || title.trim().length < 3 || typeof price !== 'number' || price <= 0) {
      res.status(400).json({ error: 'Nama produk dan harga valid wajib diisi.' });
      return;
    }
    const validCategories = ['komunikasi', 'keselamatan', 'perlengkapan', 'otomotif', 'logistik'];
    const prod = {
      id: `prod-${Date.now().toString(36)}`,
      sku: `KPL-${Math.floor(1000 + Math.random() * 9000)}`,
      title: title.trim().slice(0, 80),
      description: typeof description === 'string' ? description.trim().slice(0, 300) : 'Produk komunitas KPL terverifikasi.',
      category: validCategories.includes(category) ? category : 'perlengkapan',
      price: Math.round(price),
      stock: typeof stock === 'number' ? Math.max(0, Math.round(stock)) : 5,
      soldCount: 0,
      sellerId: seller.id,
      sellerName: seller.name,
      sellerKorwil: seller.korwil,
      externalMarketplaceSynced: Boolean(syncExternal),
      externalChannels: syncExternal ? ['Tokopedia KPL', 'Shopee Official'] : [],
      updatedAt: new Date().toISOString(),
    };
    db.products.unshift(prod);
    saveDatabase(db);
    broadcast('product:created', prod);
    res.status(201).json({ product: prod });
  });

  // Update product stock (Seller or Admin)
  app.patch('/api/products/:id', requireAuth, (req: AuthRequest, res) => {
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Produk tidak ditemukan.' });
      return;
    }
    if (product.sellerId !== req.authUser?.memberId && req.authUser?.role !== 'admin') {
      res.status(403).json({ error: 'Anda tidak memiliki izin mengubah stok produk ini.' });
      return;
    }
    const { stock, price, externalMarketplaceSynced } = req.body || {};
    if (typeof stock === 'number' && Number.isFinite(stock)) {
      product.stock = Math.max(0, Math.round(stock));
    }
    if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
      product.price = Math.round(price);
    }
    if (typeof externalMarketplaceSynced === 'boolean') {
      product.externalMarketplaceSynced = externalMarketplaceSynced;
      product.externalChannels = externalMarketplaceSynced ? ['Tokopedia KPL', 'Shopee Official'] : [];
    }
    product.updatedAt = new Date().toISOString();
    saveDatabase(db);
    broadcast('product:updated', product);
    res.json({ product });
  });

  // Checkout & Payment (Atomic Stock Decrement + Order Tracking + Budget Ledger)
  app.post('/api/orders/checkout', requireAuth, (req: AuthRequest, res) => {
    const buyer = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!buyer) {
      res.status(404).json({ error: 'Pembeli tidak ditemukan.' });
      return;
    }
    const { items, paymentMethod, shippingAddress } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Keranjang belanja kosong.' });
      return;
    }

    const resolvedItems: { productId: string; title: string; qty: number; unitPrice: number; sellerId: string; sellerName: string }[] = [];
    let totalAmount = 0;

    for (const item of items) {
      const prod = db.products.find((p) => p.id === item.productId);
      const qty = typeof item.qty === 'number' ? Math.max(1, Math.round(item.qty)) : 1;
      if (!prod) {
        res.status(404).json({ error: `Produk tidak ditemukan.` });
        return;
      }
      if (prod.stock < qty) {
        res.status(409).json({ error: `Stok ${prod.title} tidak mencukupi (sisa ${prod.stock}).` });
        return;
      }
      totalAmount += prod.price * qty;
      resolvedItems.push({
        productId: prod.id,
        title: prod.title,
        qty,
        unitPrice: prod.price,
        sellerId: prod.sellerId,
        sellerName: prod.sellerName,
      });
    }

    const validPayments = ['saldo_kpl', 'qris', 'va_bca', 'va_mandiri', 'cod_posko'];
    const safePayment = validPayments.includes(paymentMethod) ? paymentMethod : 'qris';

    if (safePayment === 'saldo_kpl') {
      if (buyer.walletBalance < totalAmount) {
        res.status(409).json({ error: 'Saldo KPL tidak mencukupi untuk transaksi ini.' });
        return;
      }
      buyer.walletBalance -= totalAmount;
    }

    // Decrement stock atomically & credit seller
    for (const ri of resolvedItems) {
      const prod = db.products.find((p) => p.id === ri.productId);
      if (prod) {
        prod.stock -= ri.qty;
        prod.soldCount += ri.qty;
        prod.updatedAt = new Date().toISOString();
        broadcast('product:updated', prod);
      }
      const seller = db.members.find((m) => m.id === ri.sellerId);
      if (seller && safePayment !== 'cod_posko') {
        seller.walletBalance += ri.unitPrice * ri.qty;
      }
    }

    const nowIso = new Date().toISOString();
    const orderNum = `KPL-2026-${Math.floor(1000 + Math.random() * 8999)}`;
    const paymentRef = `${safePayment.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
    const isPaidInstant = safePayment !== 'cod_posko';

    const order = {
      id: `ord-${Date.now().toString(36)}`,
      orderNumber: orderNum,
      buyerId: buyer.id,
      buyerName: buyer.name,
      sellerId: resolvedItems[0].sellerId,
      sellerName: resolvedItems[0].sellerName,
      items: resolvedItems.map(({ productId, title, qty, unitPrice }) => ({ productId, title, qty, unitPrice })),
      totalAmount,
      paymentMethod: safePayment,
      paymentStatus: isPaidInstant ? 'paid' : 'cod',
      paymentReference: paymentRef,
      stage: isPaidInstant ? 'paid' : 'packing',
      shippingAddress:
        typeof shippingAddress === 'string' && shippingAddress.trim()
          ? shippingAddress.trim().slice(0, 160)
          : `Posko Korwil ${buyer.korwil}`,
      courierName: 'Kurir Komunitas KPL (Menunggu Pickup)',
      courierLat: buyer.lat,
      courierLng: buyer.lng,
      checkpoints: [
        { stage: 'pending_payment', label: 'Pesanan Dibuat', location: 'Aplikasi KPL', timestamp: nowIso },
        {
          stage: isPaidInstant ? 'paid' : 'packing',
          label: isPaidInstant ? `Pembayaran ${safePayment.toUpperCase()} Terkonfirmasi` : 'Pesanan COD Diproses Penjual',
          location: `Korwil ${buyer.korwil}`,
          timestamp: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.orders.unshift(order);

    const tx = {
      id: `tx-${Date.now().toString(36)}`,
      memberId: buyer.id,
      type: 'purchase',
      title: `Belanja ${resolvedItems[0].title}${resolvedItems.length > 1 ? ` +${resolvedItems.length - 1} item` : ''}`,
      category: 'Pasar Komunitas',
      amount: totalAmount,
      direction: 'out',
      reference: orderNum,
      createdAt: nowIso,
    };
    db.transactions.unshift(tx);

    // Update November monthly metric
    const lastSeries = db.salesMonthlySeries[db.salesMonthlySeries.length - 1];
    if (lastSeries) {
      lastSeries.revenue += totalAmount;
      lastSeries.orders += 1;
    }

    saveDatabase(db);
    broadcast('order:created', order);
    res.status(201).json({ order, transaction: tx, walletBalance: buyer.walletBalance });
  });

  // Update Order Tracking Status (Seller / Admin / Pengurus) -> Real-time push notification to buyer
  app.patch('/api/orders/:id/status', requireAuth, (req: AuthRequest, res) => {
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }
    const isAuthorized =
      req.authUser?.role === 'admin' ||
      req.authUser?.role === 'pengurus' ||
      order.sellerId === req.authUser?.memberId;
    if (!isAuthorized) {
      res.status(403).json({ error: 'Hanya penjual atau admin yang dapat memperbarui status pengiriman.' });
      return;
    }

    const { stage, location, courierLat, courierLng } = req.body || {};
    const stageLabels: Record<string, string> = {
      pending_payment: 'Menunggu Pembayaran',
      paid: 'Pembayaran Diterima',
      packing: 'Sedang Dikemas oleh Penjual',
      in_transit: 'Paket Dalam Perjalanan Kurir Lintas',
      delivered: 'Paket Tiba di Tujuan',
    };
    if (!stageLabels[stage]) {
      res.status(400).json({ error: 'Status tahap pesanan tidak valid.' });
      return;
    }

    order.stage = stage;
    order.updatedAt = new Date().toISOString();
    if (typeof courierLat === 'number' && typeof courierLng === 'number') {
      order.courierLat = courierLat;
      order.courierLng = courierLng;
    }
    order.checkpoints.push({
      stage,
      label: stageLabels[stage],
      location: typeof location === 'string' && location.trim() ? location.trim().slice(0, 80) : 'Posko Transit Lintas',
      lat: order.courierLat,
      lng: order.courierLng,
      timestamp: order.updatedAt,
    });
    saveDatabase(db);
    broadcast('order:updated', order);
    res.json({ order });
  });

  // Top-up Wallet Balance
  app.post('/api/wallet/topup', requireAuth, (req: AuthRequest, res) => {
    const member = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!member) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    const { amount, method } = req.body || {};
    if (typeof amount !== 'number' || amount < 10000 || amount > 50000000) {
      res.status(400).json({ error: 'Nominal top-up antara Rp 10.000 hingga Rp 50.000.000.' });
      return;
    }
    const safeAmount = Math.round(amount);
    member.walletBalance += safeAmount;
    const tx = {
      id: `tx-${Date.now().toString(36)}`,
      memberId: member.id,
      type: 'topup',
      title: `Top-up Saldo KPL (${typeof method === 'string' ? method : 'VA Instan'})`,
      category: 'Deposit',
      amount: safeAmount,
      direction: 'in',
      reference: `TOPUP-${Date.now().toString(36).toUpperCase()}`,
      createdAt: new Date().toISOString(),
    };
    db.transactions.unshift(tx);
    saveDatabase(db);
    res.json({ walletBalance: member.walletBalance, transaction: tx });
  });

  // Pengurus Daily Activity Logs
  app.post('/api/daily-logs', requireAuth, (req: AuthRequest, res) => {
    const author = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!author) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    const { category, summary, metricsNote } = req.body || {};
    if (typeof summary !== 'string' || summary.trim().length < 4) {
      res.status(400).json({ error: 'Ringkasan laporan harian wajib diisi.' });
      return;
    }
    const validCats = ['patroli', 'sos_handled', 'verifikasi', 'stok_pasar', 'koordinasi'];
    const log = {
      id: `log-${Date.now().toString(36)}`,
      authorId: author.id,
      authorName: author.name,
      korwil: author.korwil,
      category: validCats.includes(category) ? category : 'koordinasi',
      summary: summary.trim().slice(0, 300),
      metricsNote: typeof metricsNote === 'string' ? metricsNote.trim().slice(0, 80) : 'Tercatat',
      createdAt: new Date().toISOString(),
    };
    db.dailyLogs.unshift(log);
    saveDatabase(db);
    broadcast('log:created', log);
    res.status(201).json({ log });
  });

  // Authenticated Member Self-Profile & Avatar Update
  app.patch('/api/members/me', requireAuth, (req: AuthRequest, res) => {
    const member = db.members.find((m) => m.id === req.authUser?.memberId);
    if (!member) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }

    const { avatarUrl, name, phone, korwil, vehicle, plateNumber, emergencyContact } = req.body || {};

    if (avatarUrl !== undefined) {
      if (typeof avatarUrl !== 'string') {
        res.status(400).json({ error: 'Format foto profil tidak valid.' });
        return;
      }
      if (avatarUrl === '') {
        member.avatarUrl = '';
      } else {
        const isSafeDataImage = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(
          avatarUrl
        );
        if (!isSafeDataImage || avatarUrl.length > 350000) {
          res.status(400).json({ error: 'Foto profil harus berupa gambar PNG/JPG/WEBP maksimal ~250KB.' });
          return;
        }
        member.avatarUrl = avatarUrl;
      }
    }

    if (typeof name === 'string' && name.trim().length >= 2) {
      member.name = name.trim().slice(0, 60);
    }
    if (typeof phone === 'string' && phone.trim()) {
      member.phone = phone.trim().slice(0, 24);
    }
    if (typeof korwil === 'string' && korwil.trim()) {
      member.korwil = korwil.trim().slice(0, 40);
    }
    if (typeof vehicle === 'string' && vehicle.trim()) {
      member.vehicle = vehicle.trim().slice(0, 60);
    }
    if (typeof plateNumber === 'string' && plateNumber.trim()) {
      member.plateNumber = plateNumber.trim().toUpperCase().slice(0, 16);
    }
    if (typeof emergencyContact === 'string' && emergencyContact.trim()) {
      member.emergencyContact = emergencyContact.trim().slice(0, 24);
    }

    member.lastUpdated = new Date().toISOString();
    saveDatabase(db);
    broadcast('member:updated', member);
    res.json({ member });
  });

  // Admin Member Management (Verify / Role Update)
  app.patch('/api/members/:id/admin', requireAuth, requireRole(['admin', 'pengurus']), (req: AuthRequest, res) => {
    const target = db.members.find((m) => m.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Anggota tidak ditemukan.' });
      return;
    }
    const { verified, role } = req.body || {};
    if (typeof verified === 'boolean') {
      target.verified = verified;
    }
    if (req.authUser?.role === 'admin' && ['admin', 'pengurus', 'member'].includes(role)) {
      target.role = role;
      const acct = db.accounts.find((a) => a.memberId === target.id);
      if (acct) acct.role = role;
    }
    saveDatabase(db);
    broadcast('member:updated', target);
    res.json({ member: target });
  });

  // Offline Batch Cloud Sync
  app.post('/api/sync', requireAuth, (req: AuthRequest, res) => {
    const { queue } = req.body || {};
    if (!Array.isArray(queue)) {
      res.status(400).json({ error: 'Format antrean sinkronisasi tidak valid.' });
      return;
    }
    const member = db.members.find((m) => m.id === req.authUser?.memberId);
    let processed = 0;

    for (const item of queue.slice(0, 50)) {
      if (!item || typeof item !== 'object') continue;
      if (item.kind === 'gps' && member && item.payload) {
        const p = item.payload as Record<string, any>;
        if (typeof p.lat === 'number' && typeof p.lng === 'number') {
          member.lat = p.lat;
          member.lng = p.lng;
          member.lastUpdated = new Date().toISOString();
          for (const alert of db.sosAlerts) {
            if (alert.status === 'resolved' || !Array.isArray(alert.responders)) continue;
            const resp = alert.responders.find((r: any) => r.memberId === member.id);
            if (resp) {
              const dist = calcDistanceKm(member.lat, member.lng, alert.lat, alert.lng);
              resp.distanceKm = Number(dist.toFixed(2));
              resp.etaMinutes = calcEtaMinutes(dist, member.speedKmh);
              resp.lat = member.lat;
              resp.lng = member.lng;
              resp.speedKmh = member.speedKmh;
              broadcast('sos:updated', alert);
            }
          }
          broadcast('gps:updated', member);
          processed++;
        }
      } else if (item.kind === 'chat' && member && item.payload) {
        const p = item.payload as Record<string, any>;
        const msgId = typeof p.id === 'string' ? p.id : `msg-${Date.now().toString(36)}`;
        if (!db.chatMessages.some((m) => m.id === msgId)) {
          const msg = {
            id: msgId,
            channelId: typeof p.channelId === 'string' ? p.channelId : 'umum',
            senderId: member.id,
            senderName: member.name,
            senderCallsign: member.callsign,
            isEncrypted: Boolean(p.isEncrypted),
            ciphertext: typeof p.ciphertext === 'string' ? p.ciphertext : '',
            iv: typeof p.iv === 'string' ? p.iv : '',
            plaintextPreview: p.isEncrypted ? '' : typeof p.plaintextPreview === 'string' ? p.plaintextPreview : '',
            createdAt: item.queuedAt || new Date().toISOString(),
          };
          db.chatMessages.push(msg);
          broadcast('chat:message', msg);
          processed++;
        }
      } else if (item.kind === 'daily_log' && member && item.payload) {
        const p = item.payload as Record<string, any>;
        if (typeof p.summary === 'string' && p.summary.trim()) {
          const log = {
            id: `log-${Date.now().toString(36)}-${processed}`,
            authorId: member.id,
            authorName: member.name,
            korwil: member.korwil,
            category: 'koordinasi',
            summary: p.summary.trim().slice(0, 300),
            metricsNote: 'Sinkronisasi Offline',
            createdAt: item.queuedAt || new Date().toISOString(),
          };
          db.dailyLogs.unshift(log);
          broadcast('log:created', log);
          processed++;
        }
      }
    }

    const cloudInt = db.integrations.find((i) => i.id === 'int-cloud');
    if (cloudInt) {
      cloudInt.lastSyncAt = new Date().toISOString();
      cloudInt.syncedRecords += processed;
    }

    saveDatabase(db);
    res.json({ synced: processed, serverTime: new Date().toISOString() });
  });

  // Third-Party Marketplace Inventory & Integration Sync (Admin)
  app.post('/api/integrations/sync-inventory', requireAuth, requireRole(['admin', 'pengurus']), (req: AuthRequest, res) => {
    const { integrationId, endpointUrl } = req.body || {};
    const targetInt = db.integrations.find((i) => i.id === integrationId) || db.integrations[0];
    if (!targetInt) {
      res.status(404).json({ error: 'Integrasi tidak ditemukan.' });
      return;
    }
    if (typeof endpointUrl === 'string' && endpointUrl.trim()) {
      if (!isSafeExternalUrl(endpointUrl.trim())) {
        res.status(400).json({ error: 'URL endpoint eksternal harus HTTPS/HTTP publik yang valid.' });
        return;
      }
      targetInt.endpointUrl = endpointUrl.trim();
    }

    const syncedProducts = db.products.filter((p) => p.externalMarketplaceSynced);
    targetInt.lastSyncAt = new Date().toISOString();
    targetInt.lastStatus = 'success';
    targetInt.syncedRecords += syncedProducts.length;
    saveDatabase(db);

    broadcast('integration:synced', {
      integrationId: targetInt.id,
      name: targetInt.name,
      syncedCount: syncedProducts.length,
      timestamp: targetInt.lastSyncAt,
    });

    res.json({
      integration: targetInt,
      payloadSummary: {
        skusSynced: syncedProducts.map((p) => ({ sku: p.sku, stock: p.stock, price: p.price })),
        signatureHeader: 'X-KPL-Webhook-HMAC-SHA256',
      },
    });
  });

  // Automated Monthly Business & Operational Report
  app.get('/api/reports/monthly', requireAuth, (_req, res) => {
    const totalRevenue = db.salesMonthlySeries.reduce((acc, s) => acc + s.revenue, 0);
    const totalOrders = db.salesMonthlySeries.reduce((acc, s) => acc + s.orders, 0);
    const totalTrips = db.salesMonthlySeries.reduce((acc, s) => acc + s.trips, 0);
    const activeSos = db.sosAlerts.filter((s) => s.status !== 'resolved').length;
    const resolvedSos = db.sosAlerts.filter((s) => s.status === 'resolved').length;
    const totalStockValue = db.products.reduce((acc, p) => acc + p.price * p.stock, 0);

    res.json({
      generatedAt: new Date().toISOString(),
      period: 'November 2026',
      summary: {
        totalRevenue,
        totalOrders,
        totalTrips,
        activeSos,
        resolvedSos,
        totalMembers: db.members.length,
        verifiedMembers: db.members.filter((m) => m.verified).length,
        totalStockValue,
      },
      monthlySeries: db.salesMonthlySeries,
      topProducts: [...db.products].sort((a, b) => b.soldCount - a.soldCount).slice(0, 5),
    });
  });

  // Attach Vite middleware (dev) or static dist (prod)
  if (process.env.NODE_ENV !== 'production') {
    const devAllowedHosts = ['.run.app'];
    if (process.env.APP_URL) {
      try {
        devAllowedHosts.push(new URL(process.env.APP_URL).hostname);
      } catch {
        // Ignore invalid APP_URL
      }
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: devAllowedHosts,
        ws: process.env.DISABLE_HMR === 'true' ? false : { server },
        forwardConsole: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Kordinasi Pantauan Lintas server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
