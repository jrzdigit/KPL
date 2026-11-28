import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Database, get, getDatabase, onValue, ref, runTransaction, set, update } from 'firebase/database';
import {
  ChatMessage,
  DailyActivityLog,
  Member,
  MemberRole,
  OfflineQueueItem,
  Order,
  OrderStage,
  PaymentMethod,
  Product,
  ProductApprovalStatus,
  ProductCategory,
  SosAlert,
  SosCategory,
  ThirdPartyIntegration,
  WalletTransaction,
} from '../types';

declare global {
  interface Window {
    firebaseConfig?: {
      apiKey: string;
      authDomain: string;
      databaseURL: string;
      projectId: string;
      storageBucket: string;
      messagingSenderId: string;
      appId: string;
      measurementId?: string;
    };
  }
}

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBM5s3qUVWZQKjI6ZfGuw-KTTJhidMx3Yw',
  authDomain: 'jrzdigital-cd4e0.firebaseapp.com',
  databaseURL: 'https://jrzdigital-cd4e0-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'jrzdigital-cd4e0',
  storageBucket: 'jrzdigital-cd4e0.firebasestorage.app',
  messagingSenderId: '864510862543',
  appId: '1:864510862543:web:da379a9d93ecd4ed1683ba',
  measurementId: 'G-KVC3Z6D5KY',
};

// Pre-computed PBKDF2-SHA256 verifier (100,000 iterations) for initial admin (no plaintext password in code)
const DEFAULT_ADMIN_VERIFIER =
  '3ef2a60baa0b397aab02faf379481a23:164c56934bc9c48d3abc2ff4a395cf1b09951cbf6719fc5e4bf76cc49b8e3a07';
const DEFAULT_ADMIN_USERNAME = 'jakaoktorian';

interface StoredAccount {
  memberId: string;
  email: string;
  passwordHash: string;
  role: MemberRole;
}

interface RtdbAuthNode {
  adminClaimed: boolean;
  adminUsername: string;
  adminPasswordHash: string;
}

export interface KplSnapshot {
  adminClaimed: boolean;
  members: Member[];
  sosAlerts: SosAlert[];
  products: Product[];
  orders: Order[];
  transactions: WalletTransaction[];
  chatMessages: ChatMessage[];
  dailyLogs: DailyActivityLog[];
  integrations: ThirdPartyIntegration[];
  salesMonthlySeries: { month: string; revenue: number; orders: number; trips: number }[];
}

const FIREBASE_APP_NAME = 'kpl-rtdb';
const RTDB_INIT_TIMEOUT_MS = 6500;

let cachedApp: FirebaseApp | null = null;
let cachedDb: Database | null = null;
let pendingInitPromise: Promise<{ adminClaimed: boolean }> | null = null;

function resolveFirebaseConfig() {
  const winCfg = typeof window !== 'undefined' ? window.firebaseConfig : undefined;
  const config = winCfg && winCfg.databaseURL && winCfg.apiKey ? winCfg : DEFAULT_FIREBASE_CONFIG;
  if (!config.databaseURL || !config.databaseURL.startsWith('https://')) {
    throw new Error('Konfigurasi Firebase databaseURL tidak valid atau kosong.');
  }
  if (!config.apiKey) {
    throw new Error('Konfigurasi Firebase apiKey tidak ditemukan.');
  }
  return config;
}

export function getFirebaseDiagnostics(): {
  projectId: string;
  databaseHost: string;
  hasWindowConfig: boolean;
  isSecureContext: boolean;
  hasWebCrypto: boolean;
  online: boolean;
} {
  const winCfg = typeof window !== 'undefined' ? window.firebaseConfig : undefined;
  const effective = winCfg?.databaseURL ? winCfg : DEFAULT_FIREBASE_CONFIG;
  let databaseHost = effective.databaseURL || '-';
  try {
    databaseHost = new URL(effective.databaseURL).host;
  } catch {
    // keep raw string
  }
  return {
    projectId: effective.projectId || '-',
    databaseHost,
    hasWindowConfig: Boolean(winCfg?.databaseURL && winCfg?.apiKey),
    isSecureContext: typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true,
    hasWebCrypto: typeof window !== 'undefined' ? Boolean(window.crypto?.subtle) : false,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  };
}

export function formatFirebaseError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Kesalahan tidak diketahui');
  const lower = raw.toLowerCase();
  if (lower.includes('permission_denied') || lower.includes('permission denied')) {
    return 'Akses Firebase RTDB ditolak (PERMISSION_DENIED). Periksa Rules Firebase Realtime Database agar mengizinkan baca/tulis pada node /kpl.';
  }
  if (lower.includes('timeout') || lower.includes('network') || lower.includes('offline')) {
    return 'Koneksi ke Firebase Realtime Database timeout atau jaringan terputus. Periksa koneksi internet Anda.';
  }
  if (lower.includes('databaseurl') || lower.includes('invalid url') || lower.includes('no firebase app')) {
    return `Konfigurasi Firebase RTDB bermasalah: ${raw}`;
  }
  return raw;
}

export function getFirebaseDb(): Database {
  if (cachedDb) return cachedDb;
  const config = resolveFirebaseConfig();
  const existing = getApps().find((a) => a.name === FIREBASE_APP_NAME);
  cachedApp = existing || initializeApp(config, FIREBASE_APP_NAME);
  cachedDb = getDatabase(cachedApp, config.databaseURL);
  return cachedDb;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function hashPasswordPbkdf2(password: string, fixedSaltHex?: string): Promise<string> {
  if (typeof window === 'undefined' || !window.crypto?.subtle || !window.crypto?.getRandomValues) {
    throw new Error(
      'Web Crypto API tidak tersedia di browser ini. Pastikan aplikasi dibuka melalui HTTPS atau localhost.'
    );
  }
  const saltBytes = fixedSaltHex
    ? hexToBytes(fixedSaltHex)
    : window.crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `${bytesToHex(saltBytes)}:${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPasswordPbkdf2(password: string, stored: string): Promise<boolean> {
  const [saltHex, expectedHex] = (stored || '').split(':');
  if (!saltHex || !expectedHex) return false;
  const derived = await hashPasswordPbkdf2(password, saltHex);
  const actualHex = derived.split(':')[1] || '';
  if (actualHex.length !== expectedHex.length) return false;
  let diff = 0;
  for (let i = 0; i < actualHex.length; i++) {
    diff |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
  }
  return diff === 0;
}

function toList<T>(val: unknown): T[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean) as T[];
  if (typeof val === 'object') return Object.values(val as Record<string, T>).filter(Boolean);
  return [];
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
    return true;
  } catch {
    return false;
  }
}

export async function ensureInitialRtdbState(): Promise<{ adminClaimed: boolean }> {
  if (pendingInitPromise) return pendingInitPromise;

  pendingInitPromise = (async () => {
    const db = getFirebaseDb();
    const rootSnap = await withTimeout(
      get(ref(db, 'kpl')),
      RTDB_INIT_TIMEOUT_MS,
      'Timeout saat menghubungi Firebase Realtime Database (/kpl).'
    );
    const rootVal = (rootSnap.val() || {}) as Record<string, any>;
    const hasAuth = Boolean(rootVal.auth && typeof rootVal.auth === 'object');
    const hasMembers = Boolean(rootVal.members && Object.keys(rootVal.members).length > 0);
    const hasIntegrations = Boolean(
      rootVal.integrations && Object.keys(rootVal.integrations).length > 0
    );

    if (!hasAuth || !hasMembers || !hasIntegrations) {
      const nowIso = new Date().toISOString();
      const patch: Record<string, unknown> = {};

      if (!rootVal.meta) {
        patch.meta = { initialized: true, initializedAt: nowIso };
      }

      if (!hasAuth) {
        patch.auth = {
          adminClaimed: true,
          adminUsername: DEFAULT_ADMIN_USERNAME,
          adminPasswordHash: DEFAULT_ADMIN_VERIFIER,
        };
      }

      if (!hasMembers) {
        const initialAdmin: Member & { username: string } = {
          id: 'mem-101',
          name: 'Jaka Oktorian',
          username: DEFAULT_ADMIN_USERNAME,
          callsign: 'KPL-001',
          email: `${DEFAULT_ADMIN_USERNAME}@pantauanlintas.id`,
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
          avatarUrl: '',
        };
        patch['members/mem-101'] = initialAdmin;
      }

      if (!hasIntegrations) {
        patch.integrations = {
          'int-tokopedia': {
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
          'int-payment': {
            id: 'int-payment',
            name: 'Pembayaran DANA & QRIS (081379876424 a.n. Jaka Oktorian)',
            type: 'payment_gateway',
            provider: 'DANA Official · 081379876424 a.n. Jaka Oktorian',
            endpointUrl: 'https://link.dana.id/',
            enabled: true,
            lastSyncAt: '',
            lastStatus: 'pending',
            syncedRecords: 0,
          },
          'int-cloud': {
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
        } satisfies Record<string, ThirdPartyIntegration>;
      }

      await withTimeout(
        update(ref(db, 'kpl'), patch),
        RTDB_INIT_TIMEOUT_MS,
        'Timeout saat menyimpan konfigurasi awal Firebase RTDB.'
      );

      if (!hasAuth) {
        return { adminClaimed: true };
      }
    }

    const authVal = (rootVal.auth || {}) as Partial<RtdbAuthNode>;
    return { adminClaimed: Boolean(authVal.adminClaimed ?? true) };
  })();

  try {
    return await pendingInitPromise;
  } finally {
    pendingInitPromise = null;
  }
}

export function subscribeRtdbConnection(
  onChange: (connected: boolean) => void,
  onError?: (err: Error) => void
): () => void {
  try {
    const db = getFirebaseDb();
    const connRef = ref(db, '.info/connected');
    return onValue(
      connRef,
      (snap) => {
        onChange(Boolean(snap.val()));
      },
      (err) => {
        onChange(false);
        onError?.(err);
      }
    );
  } catch (err) {
    onChange(false);
    onError?.(err instanceof Error ? err : new Error(String(err)));
    return () => {};
  }
}

function parseKplSnapshot(
  raw: Record<string, any>,
  userId: string,
  userRole: MemberRole
): { snapshot: KplSnapshot; current?: Member } {
  const authVal = (raw.auth || {}) as Partial<RtdbAuthNode>;

  const members = toList<Member>(raw.members).map((m) => ({
    ...m,
    walletBalance: m.id === userId ? m.walletBalance || 0 : 0,
    monthlyBudgetLimit: m.id === userId ? m.monthlyBudgetLimit || 2000000 : 0,
    avatarUrl: m.avatarUrl || '',
  }));

  const sosAlerts = toList<SosAlert>(raw.sosAlerts)
    .map((s) => ({ ...s, responders: toList<SosAlert['responders'][number]>(s.responders) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const products = toList<Product>(raw.products)
    .map((p) => ({
      ...p,
      approvalStatus: p.approvalStatus || 'approved',
      externalChannels: toList<string>(p.externalChannels),
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const orders = toList<Order>(raw.orders)
    .filter(
      (o) =>
        userRole === 'admin' ||
        userRole === 'pengurus' ||
        o.buyerId === userId ||
        o.sellerId === userId
    )
    .map((o) => ({
      ...o,
      items: toList<Order['items'][number]>(o.items),
      checkpoints: toList<Order['checkpoints'][number]>(o.checkpoints),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const transactions = toList<WalletTransaction>(raw.transactions)
    .filter((t) => userRole === 'admin' || t.memberId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const chatMessages = toList<ChatMessage>(raw.chatMessages)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(-80);

  const dailyLogs = toList<DailyActivityLog>(raw.dailyLogs)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);

  const integrations = toList<ThirdPartyIntegration>(raw.integrations).map((i) =>
    userRole === 'admin' ? i : { ...i, endpointUrl: '' }
  );

  const salesMonthlySeries = toList<{
    month: string;
    revenue: number;
    orders: number;
    trips: number;
  }>(raw.salesMonthlySeries);

  const current = members.find((m) => m.id === userId);
  return {
    snapshot: {
      adminClaimed: Boolean(authVal.adminClaimed ?? true),
      members,
      sosAlerts,
      products,
      orders,
      transactions,
      chatMessages,
      dailyLogs,
      integrations,
      salesMonthlySeries,
    },
    current,
  };
}

export function subscribeKplData(
  userId: string,
  userRole: MemberRole,
  onData: (snapshot: KplSnapshot, updatedCurrentUser?: Member) => void,
  onError?: (err: Error) => void
): () => void {
  try {
    const db = getFirebaseDb();
    const kplRef = ref(db, 'kpl');

    return onValue(
      kplRef,
      (snap) => {
        const raw = (snap.val() || {}) as Record<string, any>;
        const { snapshot, current } = parseKplSnapshot(raw, userId, userRole);
        onData(snapshot, current);
      },
      (err) => {
        onError?.(err);
      }
    );
  } catch (err) {
    onError?.(err instanceof Error ? err : new Error(String(err)));
    return () => {};
  }
}

export async function rtdbFetchKplSnapshot(
  userId: string,
  userRole: MemberRole
): Promise<{ snapshot: KplSnapshot; current?: Member }> {
  const db = getFirebaseDb();
  const snap = await withTimeout(
    get(ref(db, 'kpl')),
    RTDB_INIT_TIMEOUT_MS,
    'Timeout saat memperbarui data dari Firebase RTDB.'
  );
  const raw = (snap.val() || {}) as Record<string, any>;
  return parseKplSnapshot(raw, userId, userRole);
}

export async function rtdbFetchPublicProducts(): Promise<Product[]> {
  const db = getFirebaseDb();
  const snap = await withTimeout(
    get(ref(db, 'kpl/products')),
    RTDB_INIT_TIMEOUT_MS,
    'Timeout saat memperbarui katalog produk.'
  );
  return toList<Product>(snap.val())
    .map((p) => ({
      ...p,
      approvalStatus: p.approvalStatus || 'approved',
      externalChannels: toList<string>(p.externalChannels),
    }))
    .filter((p) => p.approvalStatus === 'approved')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function rtdbRestoreMemberSession(
  memberId: string
): Promise<{ token: string; member: Member } | null> {
  if (!memberId) return null;
  const db = getFirebaseDb();
  const snap = await withTimeout(
    get(ref(db, `kpl/members/${memberId}`)),
    RTDB_INIT_TIMEOUT_MS,
    'Timeout saat memverifikasi sesi anggota.'
  );
  if (!snap.exists()) return null;
  const member = snap.val() as Member;
  return {
    token: `rtdb-${member.id}-${Date.now().toString(36)}`,
    member: {
      ...member,
      walletBalance: member.walletBalance || 0,
      monthlyBudgetLimit: member.monthlyBudgetLimit || 2000000,
      avatarUrl: member.avatarUrl || '',
    },
  };
}

export function subscribePublicProducts(
  onData: (products: Product[]) => void,
  onError?: (err: Error) => void
): () => void {
  try {
    const db = getFirebaseDb();
    const productsRef = ref(db, 'kpl/products');
    return onValue(
      productsRef,
      (snap) => {
        const products = toList<Product>(snap.val())
          .map((p) => ({
            ...p,
            approvalStatus: p.approvalStatus || 'approved',
            externalChannels: toList<string>(p.externalChannels),
          }))
          .filter((p) => p.approvalStatus === 'approved')
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        onData(products);
      },
      (err) => {
        onError?.(err);
      }
    );
  } catch (err) {
    onError?.(err instanceof Error ? err : new Error(String(err)));
    return () => {};
  }
}

export async function rtdbLogin(
  identifier: string,
  password: string
): Promise<{ token: string; member: Member }> {
  const rawId = identifier.trim().toLowerCase();
  if (!rawId || !password) {
    throw new Error('Username atau email dan kata sandi wajib diisi.');
  }

  await ensureInitialRtdbState();
  const db = getFirebaseDb();
  const [authSnap, membersSnap, accountsSnap] = await Promise.all([
    get(ref(db, 'kpl/auth')),
    get(ref(db, 'kpl/members')),
    get(ref(db, 'kpl/accounts')),
  ]);

  const authVal = (authSnap.val() || {}) as RtdbAuthNode;
  const members = toList<Member & { username?: string }>(membersSnap.val());
  const accounts = toList<StoredAccount>(accountsSnap.val());

  const adminMember = members.find((m) => m.role === 'admin');
  const adminUsername = (authVal.adminUsername || adminMember?.username || DEFAULT_ADMIN_USERNAME).toLowerCase();

  if (
    adminMember &&
    (rawId === adminUsername || rawId === (adminMember.email || '').toLowerCase())
  ) {
    if (!authVal.adminClaimed) {
      throw new Error('Akun Admin belum diaktifkan. Gunakan menu Klaim Admin.');
    }
    const ok = await verifyPasswordPbkdf2(password, authVal.adminPasswordHash || DEFAULT_ADMIN_VERIFIER);
    if (!ok) {
      throw new Error('Username atau kata sandi Admin salah.');
    }
    return {
      token: `rtdb-${adminMember.id}-${Date.now().toString(36)}`,
      member: adminMember,
    };
  }

  const account = accounts.find((a) => a.email.toLowerCase() === rawId);
  if (!account || !(await verifyPasswordPbkdf2(password, account.passwordHash))) {
    throw new Error('Username/email atau kata sandi salah.');
  }
  const member = members.find((m) => m.id === account.memberId);
  if (!member) {
    throw new Error('Profil anggota tidak ditemukan.');
  }
  return {
    token: `rtdb-${member.id}-${Date.now().toString(36)}`,
    member,
  };
}

export async function rtdbRegister(payload: {
  name: string;
  email: string;
  password: string;
  korwil: string;
  vehicle: string;
  plateNumber: string;
  phone: string;
  emergencyContact: string;
}): Promise<{ token: string; member: Member }> {
  const { name, email, password, korwil, vehicle, plateNumber, phone, emergencyContact } = payload;
  if (name.trim().length < 2 || !email.includes('@') || password.length < 6) {
    throw new Error('Lengkapi nama, email valid, dan kata sandi min. 6 karakter.');
  }

  await ensureInitialRtdbState();
  const db = getFirebaseDb();
  const [membersSnap, accountsSnap] = await Promise.all([
    get(ref(db, 'kpl/members')),
    get(ref(db, 'kpl/accounts')),
  ]);

  const members = toList<Member>(membersSnap.val());
  const accounts = toList<StoredAccount>(accountsSnap.val());
  const normalizedEmail = email.trim().toLowerCase();

  if (
    accounts.some((a) => a.email.toLowerCase() === normalizedEmail) ||
    members.some((m) => (m.email || '').toLowerCase() === normalizedEmail)
  ) {
    throw new Error('Email sudah terdaftar.');
  }

  const id = `mem-${Date.now().toString(36)}`;
  let nextNum = members.length + 1;
  while (members.some((m) => m.callsign === `KPL-${String(nextNum).padStart(3, '0')}`)) {
    nextNum++;
  }

  const newMember: Member = {
    id,
    name: name.trim().slice(0, 60),
    callsign: `KPL-${String(nextNum).padStart(3, '0')}`,
    email: normalizedEmail,
    phone: phone.trim() ? phone.trim().slice(0, 24) : '+62 812-0000-000',
    korwil: korwil.trim() ? korwil.trim().slice(0, 40) : 'Jabodetabek',
    vehicle: vehicle.trim() ? vehicle.trim().slice(0, 60) : 'Kendaraan Pribadi',
    plateNumber: plateNumber.trim()
      ? plateNumber.trim().toUpperCase().slice(0, 16)
      : 'B 0000 KPL',
    role: 'member',
    verified: false,
    tripStatus: 'standby',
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
    emergencyContact: emergencyContact.trim() ? emergencyContact.trim().slice(0, 24) : '-',
    avatarUrl: '',
  };

  const passwordHash = await hashPasswordPbkdf2(password);
  const newAccount: StoredAccount = {
    memberId: id,
    email: normalizedEmail,
    passwordHash,
    role: 'member',
  };

  await update(ref(db, 'kpl'), {
    [`members/${id}`]: newMember,
    [`accounts/${id}`]: newAccount,
  });

  return {
    token: `rtdb-${newMember.id}-${Date.now().toString(36)}`,
    member: newMember,
  };
}

export async function rtdbClaimAdmin(password: string): Promise<{ token: string; member: Member }> {
  if (password.length < 6) {
    throw new Error('Kata sandi Admin minimal 6 karakter.');
  }
  await ensureInitialRtdbState();
  const db = getFirebaseDb();
  const authSnap = await get(ref(db, 'kpl/auth'));
  const authVal = (authSnap.val() || {}) as Partial<RtdbAuthNode>;
  if (authVal.adminClaimed) {
    throw new Error('Akun Admin sudah diklaim. Silakan masuk dengan kata sandi Admin.');
  }

  const hash = await hashPasswordPbkdf2(password);
  await update(ref(db, 'kpl/auth'), {
    adminClaimed: true,
    adminPasswordHash: hash,
  });
  const membersSnap = await get(ref(db, 'kpl/members'));
  const members = toList<Member>(membersSnap.val());
  const adminMember = members.find((m) => m.role === 'admin') || members[0];
  return {
    token: `rtdb-${adminMember.id}-${Date.now().toString(36)}`,
    member: adminMember,
  };
}

export async function rtdbUpdateGps(
  memberId: string,
  payload: {
    lat?: number;
    lng?: number;
    speedKmh?: number;
    heading?: number;
    routeName?: string;
    destination?: string;
    tripStatus?: Member['tripStatus'];
    batteryPct?: number;
    publicKeyJwk?: JsonWebKey;
  }
): Promise<Member> {
  const db = getFirebaseDb();
  const memberRef = ref(db, `kpl/members/${memberId}`);
  const snap = await get(memberRef);
  if (!snap.exists()) {
    throw new Error('Anggota tidak ditemukan.');
  }
  const member = snap.val() as Member;
  if (typeof payload.lat === 'number' && Number.isFinite(payload.lat)) member.lat = payload.lat;
  if (typeof payload.lng === 'number' && Number.isFinite(payload.lng)) member.lng = payload.lng;
  if (typeof payload.speedKmh === 'number' && Number.isFinite(payload.speedKmh)) {
    member.speedKmh = Math.max(0, Math.min(220, Math.round(payload.speedKmh)));
  }
  if (typeof payload.heading === 'number' && Number.isFinite(payload.heading)) {
    member.heading = ((payload.heading % 360) + 360) % 360;
  }
  if (payload.routeName?.trim()) member.routeName = payload.routeName.trim().slice(0, 80);
  if (payload.destination?.trim()) member.destination = payload.destination.trim().slice(0, 80);
  if (payload.tripStatus) member.tripStatus = payload.tripStatus;
  if (typeof payload.batteryPct === 'number') {
    member.batteryPct = Math.max(1, Math.min(100, Math.round(payload.batteryPct)));
  }
  if (payload.publicKeyJwk) member.publicKeyJwk = payload.publicKeyJwk;
  member.lastUpdated = new Date().toISOString();

  await set(memberRef, member);

  const sosSnap = await get(ref(db, 'kpl/sosAlerts'));
  const alerts = toList<SosAlert>(sosSnap.val());
  for (const alert of alerts) {
    if (alert.status === 'resolved') continue;
    const responders = toList<SosAlert['responders'][number]>(alert.responders);
    const idx = responders.findIndex((r) => r.memberId === memberId);
    if (idx !== -1) {
      const dist = calcDistanceKm(member.lat, member.lng, alert.lat, alert.lng);
      responders[idx] = {
        ...responders[idx],
        distanceKm: Number(dist.toFixed(2)),
        etaMinutes: calcEtaMinutes(dist, member.speedKmh),
        lat: member.lat,
        lng: member.lng,
        speedKmh: member.speedKmh,
      };
      await set(ref(db, `kpl/sosAlerts/${alert.id}/responders`), responders);
    }
  }

  return member;
}

export async function rtdbTriggerSos(
  member: Member,
  payload: { category: SosCategory; message: string; lat?: number; lng?: number }
): Promise<SosAlert> {
  const db = getFirebaseDb();
  const sosLat = typeof payload.lat === 'number' && Number.isFinite(payload.lat) ? payload.lat : member.lat;
  const sosLng = typeof payload.lng === 'number' && Number.isFinite(payload.lng) ? payload.lng : member.lng;
  const nowIso = new Date().toISOString();
  const safeMessage = payload.message.trim()
    ? payload.message.trim().slice(0, 280)
    : 'Membutuhkan bantuan darurat perjalanan segera.';

  const alert: SosAlert = {
    id: `sos-${Date.now().toString(36)}`,
    memberId: member.id,
    memberName: member.name,
    callsign: member.callsign,
    vehicle: member.vehicle,
    korwil: member.korwil,
    category: payload.category,
    message: safeMessage,
    lat: sosLat,
    lng: sosLng,
    status: 'active',
    responders: [],
    createdAt: nowIso,
  };

  const autoLog: DailyActivityLog = {
    id: `log-${Date.now().toString(36)}`,
    authorId: member.id,
    authorName: member.name,
    korwil: member.korwil,
    category: 'sos_handled',
    summary: `Sinyal SOS dipicu oleh ${member.callsign} (${member.name}): ${safeMessage}`,
    metricsNote: `${sosLat.toFixed(4)}, ${sosLng.toFixed(4)}`,
    createdAt: nowIso,
  };

  await update(ref(db, 'kpl'), {
    [`members/${member.id}/lat`]: sosLat,
    [`members/${member.id}/lng`]: sosLng,
    [`members/${member.id}/tripStatus`]: 'sos',
    [`members/${member.id}/speedKmh`]: 0,
    [`members/${member.id}/lastUpdated`]: nowIso,
    [`sosAlerts/${alert.id}`]: alert,
    [`dailyLogs/${autoLog.id}`]: autoLog,
  });

  return alert;
}

export async function rtdbRespondSos(
  sosId: string,
  responder: Member,
  etaMinutes?: number
): Promise<SosAlert> {
  const db = getFirebaseDb();
  const alertRef = ref(db, `kpl/sosAlerts/${sosId}`);
  const snap = await get(alertRef);
  if (!snap.exists()) {
    throw new Error('Sinyal SOS tidak ditemukan.');
  }
  const alert = snap.val() as SosAlert;
  const responders = toList<SosAlert['responders'][number]>(alert.responders);
  const dist = calcDistanceKm(responder.lat, responder.lng, alert.lat, alert.lng);
  const computedEta =
    typeof etaMinutes === 'number' && Number.isFinite(etaMinutes)
      ? Math.max(1, Math.min(240, Math.round(etaMinutes)))
      : calcEtaMinutes(dist, responder.speedKmh);

  const existingIdx = responders.findIndex((r) => r.memberId === responder.id);
  const entry = {
    memberId: responder.id,
    memberName: responder.name,
    callsign: responder.callsign,
    etaMinutes: computedEta,
    distanceKm: Number(dist.toFixed(2)),
    lat: responder.lat,
    lng: responder.lng,
    speedKmh: responder.speedKmh,
    respondedAt: new Date().toISOString(),
  };

  if (existingIdx === -1) {
    responders.push(entry);
  } else {
    responders[existingIdx] = entry;
  }

  alert.responders = responders;
  if (alert.status === 'active') alert.status = 'responding';

  const updates: Record<string, any> = {
    [`sosAlerts/${sosId}`]: alert,
  };
  if (responder.tripStatus !== 'sos') {
    updates[`members/${responder.id}/tripStatus`] = 'on_trip';
    updates[`members/${responder.id}/destination`] = `SOS ${alert.callsign}`;
    updates[`members/${responder.id}/lastUpdated`] = new Date().toISOString();
  }
  await update(ref(db, 'kpl'), updates);
  return alert;
}

export async function rtdbResolveSos(sosId: string, resolver: Member): Promise<void> {
  const db = getFirebaseDb();
  const alertSnap = await get(ref(db, `kpl/sosAlerts/${sosId}`));
  if (!alertSnap.exists()) throw new Error('Sinyal SOS tidak ditemukan.');
  const alert = alertSnap.val() as SosAlert;

  const isAuthorized =
    resolver.id === alert.memberId || resolver.role === 'admin' || resolver.role === 'pengurus';
  if (!isAuthorized) {
    throw new Error('Hanya pemilik SOS, Admin, atau Pengurus yang dapat menandai selesai.');
  }

  const nowIso = new Date().toISOString();
  const logId = `log-${Date.now().toString(36)}`;
  const updates: Record<string, any> = {
    [`sosAlerts/${sosId}/status`]: 'resolved',
    [`sosAlerts/${sosId}/resolvedAt`]: nowIso,
    [`members/${alert.memberId}/tripStatus`]: 'standby',
    [`members/${alert.memberId}/lastUpdated`]: nowIso,
    [`dailyLogs/${logId}`]: {
      id: logId,
      authorId: resolver.id,
      authorName: resolver.name,
      korwil: resolver.korwil,
      category: 'sos_handled',
      summary: `Insiden SOS ${alert.callsign} berhasil diselesaikan.`,
      metricsNote: `Penanggap: ${toList(alert.responders).length} anggota`,
      createdAt: nowIso,
    } satisfies DailyActivityLog,
  };
  await update(ref(db, 'kpl'), updates);
}

export async function rtdbSendChat(
  member: Member,
  payload: {
    channelId: string;
    ciphertext: string;
    iv: string;
    isEncrypted: boolean;
    plaintextPreview?: string;
  }
): Promise<ChatMessage> {
  const db = getFirebaseDb();
  const msg: ChatMessage = {
    id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    channelId: payload.channelId || 'umum',
    senderId: member.id,
    senderName: member.name,
    senderCallsign: member.callsign,
    isEncrypted: Boolean(payload.isEncrypted),
    ciphertext: payload.ciphertext || '',
    iv: payload.iv || '',
    plaintextPreview: payload.isEncrypted ? '' : (payload.plaintextPreview || '').slice(0, 300),
    createdAt: new Date().toISOString(),
  };
  await set(ref(db, `kpl/chatMessages/${msg.id}`), msg);
  return msg;
}

export async function rtdbCreateProduct(
  seller: Member,
  payload: {
    title: string;
    description: string;
    category: ProductCategory;
    price: number;
    stock: number;
    syncExternal: boolean;
  }
): Promise<Product> {
  if (!payload.title.trim() || payload.price < 1000) {
    throw new Error('Judul produk dan harga valid wajib diisi.');
  }
  const db = getFirebaseDb();
  const nowIso = new Date().toISOString();
  const autoApproved = seller.role === 'admin';
  const prod: Product = {
    id: `prod-${Date.now().toString(36)}`,
    sku: `KPL-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    title: payload.title.trim().slice(0, 90),
    description: payload.description.trim()
      ? payload.description.trim().slice(0, 400)
      : 'Perlengkapan komunitas terjamin.',
    category: payload.category,
    price: Math.round(payload.price),
    stock: Math.max(0, Math.round(payload.stock)),
    soldCount: 0,
    sellerId: seller.id,
    sellerName: seller.name,
    sellerKorwil: seller.korwil,
    externalMarketplaceSynced: Boolean(payload.syncExternal),
    externalChannels: payload.syncExternal ? ['Tokopedia KPL', 'Shopee Official'] : [],
    approvalStatus: autoApproved ? 'approved' : 'pending',
    ...(autoApproved ? { reviewedBy: seller.name, reviewedAt: nowIso } : {}),
    updatedAt: nowIso,
  };
  await set(ref(db, `kpl/products/${prod.id}`), prod);
  return prod;
}

export async function rtdbAdminReviewProduct(
  productId: string,
  actor: Member,
  status: ProductApprovalStatus,
  rejectionNote?: string
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Hanya Admin Pusat yang berhak menyetujui (ACC) atau menolak produk.');
  }
  const db = getFirebaseDb();
  const prodRef = ref(db, `kpl/products/${productId}`);
  const snap = await get(prodRef);
  if (!snap.exists()) {
    throw new Error('Produk tidak ditemukan.');
  }
  const prod = snap.val() as Product;
  const nowIso = new Date().toISOString();
  const cleanNote =
    status === 'rejected'
      ? (rejectionNote?.trim().slice(0, 200) || 'Produk belum memenuhi ketentuan pasar komunitas KPL.')
      : '';

  const logId = `log-${Date.now().toString(36)}`;
  const statusLabel =
    status === 'approved' ? 'disetujui (ACC)' : status === 'rejected' ? 'ditolak' : 'dikembalikan ke antrean';

  await update(ref(db, 'kpl'), {
    [`products/${productId}/approvalStatus`]: status,
    [`products/${productId}/reviewedBy`]: actor.name,
    [`products/${productId}/reviewedAt`]: nowIso,
    [`products/${productId}/rejectionNote`]: cleanNote,
    [`products/${productId}/updatedAt`]: nowIso,
    [`dailyLogs/${logId}`]: {
      id: logId,
      authorId: actor.id,
      authorName: actor.name,
      korwil: actor.korwil,
      category: 'stok_pasar',
      summary: `Produk "${prod.title}" (${prod.sku}) dari ${prod.sellerName} ${statusLabel} oleh Admin.`,
      metricsNote: cleanNote || `ACC Produk · ${prod.sku}`,
      createdAt: nowIso,
    } satisfies DailyActivityLog,
  });
}

export async function rtdbUpdateProductStock(
  productId: string,
  member: Member,
  stock: number
): Promise<void> {
  const db = getFirebaseDb();
  const prodSnap = await get(ref(db, `kpl/products/${productId}`));
  if (!prodSnap.exists()) throw new Error('Produk tidak ditemukan.');
  const prod = prodSnap.val() as Product;
  if (prod.sellerId !== member.id && member.role !== 'admin' && member.role !== 'pengurus') {
    throw new Error('Tidak memiliki izin mengubah stok produk ini.');
  }
  await update(ref(db, `kpl/products/${productId}`), {
    stock: Math.max(0, Math.round(stock)),
    updatedAt: new Date().toISOString(),
  });
}

export async function rtdbCheckoutOrder(
  buyer: Member,
  payload: {
    items: { productId: string; qty: number }[];
    paymentMethod: PaymentMethod;
    shippingAddress: string;
  }
): Promise<Order> {
  if (!payload.items.length) throw new Error('Keranjang belanja kosong.');
  const db = getFirebaseDb();
  const kplSnap = await get(ref(db, 'kpl'));
  const kpl = (kplSnap.val() || {}) as Record<string, any>;

  const productsMap = (kpl.products || {}) as Record<string, Product>;
  const membersMap = (kpl.members || {}) as Record<string, Member>;
  const currentBuyer = membersMap[buyer.id] || buyer;

  let totalAmount = 0;
  const orderItems: Order['items'] = [];
  let sellerId = currentBuyer.id;
  let sellerName = currentBuyer.name;

  for (const item of payload.items) {
    const prod = productsMap[item.productId];
    const qty = Math.max(1, Math.round(item.qty || 1));
    if (prod && prod.approvalStatus && prod.approvalStatus !== 'approved') {
      throw new Error(`Produk "${prod.title}" belum disetujui (ACC) Admin.`);
    }
    if (!prod || prod.stock < qty) {
      throw new Error(`Stok tidak mencukupi untuk produk ${prod?.title || item.productId}.`);
    }
    totalAmount += prod.price * qty;
    orderItems.push({
      productId: prod.id,
      title: prod.title,
      qty,
      unitPrice: prod.price,
    });
    sellerId = prod.sellerId;
    sellerName = prod.sellerName;
  }

  if (payload.paymentMethod === 'saldo_kpl' && (currentBuyer.walletBalance || 0) < totalAmount) {
    throw new Error('Saldo KPL tidak mencukupi. Silakan isi saldo atau pilih DANA / QRIS.');
  }

  const nowIso = new Date().toISOString();
  const orderId = `ord-${Date.now().toString(36)}`;
  const orderNumber = `KPL-${new Date().getFullYear()}-${String(
    Math.floor(1000 + Math.random() * 8999)
  )}`;
  const paymentStatus = payload.paymentMethod === 'cod_posko' ? 'cod' : 'paid';
  const stage: OrderStage = payload.paymentMethod === 'cod_posko' ? 'packing' : 'paid';
  const isDanaOrQris = payload.paymentMethod === 'dana' || payload.paymentMethod === 'qris';
  const refPrefix =
    payload.paymentMethod === 'qris'
      ? 'QRIS-DANA-081379876424'
      : payload.paymentMethod === 'dana'
      ? 'DANA-081379876424'
      : payload.paymentMethod.toUpperCase();

  const paymentCheckpointLabel =
    payload.paymentMethod === 'cod_posko'
      ? 'COD Posko Diproses'
      : payload.paymentMethod === 'qris'
      ? 'Pembayaran QRIS → DANA (081379876424 a.n. Jaka Oktorian) Terverifikasi'
      : payload.paymentMethod === 'dana'
      ? 'Pembayaran DANA (081379876424 a.n. Jaka Oktorian) Terverifikasi'
      : `Pembayaran ${payload.paymentMethod.toUpperCase()} Terverifikasi`;

  const order: Order = {
    id: orderId,
    orderNumber,
    buyerId: currentBuyer.id,
    buyerName: currentBuyer.name,
    sellerId,
    sellerName,
    items: orderItems,
    totalAmount,
    paymentMethod: payload.paymentMethod,
    paymentStatus,
    paymentReference: `${refPrefix}-${Date.now().toString(36).toUpperCase()}`,
    stage,
    shippingAddress:
      payload.shippingAddress.trim() || `Posko Korwil ${currentBuyer.korwil}`,
    courierName: 'Kurir Komunitas KPL',
    courierLat: currentBuyer.lat,
    courierLng: currentBuyer.lng,
    checkpoints: [
      { stage: 'pending_payment', label: 'Pesanan Dibuat', location: 'Aplikasi KPL', timestamp: nowIso },
      {
        stage,
        label: paymentCheckpointLabel,
        location: isDanaOrQris ? 'DANA 081379876424 (Jaka Oktorian)' : 'Gateway Pembayaran KPL',
        timestamp: nowIso,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const updates: Record<string, any> = {
    [`orders/${orderId}`]: order,
  };

  for (const oi of orderItems) {
    const prod = productsMap[oi.productId];
    updates[`products/${prod.id}/stock`] = prod.stock - oi.qty;
    updates[`products/${prod.id}/soldCount`] = (prod.soldCount || 0) + oi.qty;
    updates[`products/${prod.id}/updatedAt`] = nowIso;
  }

  if (payload.paymentMethod === 'saldo_kpl') {
    updates[`members/${currentBuyer.id}/walletBalance`] =
      (currentBuyer.walletBalance || 0) - totalAmount;
  }
  if (sellerId !== currentBuyer.id && membersMap[sellerId]) {
    updates[`members/${sellerId}/walletBalance`] =
      (membersMap[sellerId].walletBalance || 0) + totalAmount;
  }

  const buyerTxId = `tx-${Date.now().toString(36)}-b`;
  updates[`transactions/${buyerTxId}`] = {
    id: buyerTxId,
    memberId: currentBuyer.id,
    type: 'purchase',
    title: `Belanja ${orderItems[0].title}${orderItems.length > 1 ? ` (+${orderItems.length - 1} item)` : ''}`,
    category: 'Belanja Pasar',
    amount: totalAmount,
    direction: 'out',
    reference: orderNumber,
    createdAt: nowIso,
  } satisfies WalletTransaction;

  if (sellerId !== currentBuyer.id) {
    const sellerTxId = `tx-${Date.now().toString(36)}-s`;
    updates[`transactions/${sellerTxId}`] = {
      id: sellerTxId,
      memberId: sellerId,
      type: 'sale_income',
      title: `Penjualan ${orderNumber} ke ${currentBuyer.name}`,
      category: 'Pendapatan Jualan',
      amount: totalAmount,
      direction: 'in',
      reference: orderNumber,
      createdAt: nowIso,
    } satisfies WalletTransaction;
  }

  const monthLabel = new Date().toLocaleDateString('id-ID', { month: 'short' });
  const currentSeries = toList<{ month: string; revenue: number; orders: number; trips: number }>(
    kpl.salesMonthlySeries
  );
  const mIdx = currentSeries.findIndex((s) => s.month === monthLabel);
  if (mIdx !== -1) {
    currentSeries[mIdx] = {
      ...currentSeries[mIdx],
      revenue: currentSeries[mIdx].revenue + totalAmount,
      orders: currentSeries[mIdx].orders + 1,
    };
  } else {
    currentSeries.push({ month: monthLabel, revenue: totalAmount, orders: 1, trips: 1 });
  }
  updates.salesMonthlySeries = currentSeries;

  await update(ref(db, 'kpl'), updates);
  return order;
}

export async function rtdbUpdateOrderStatus(
  orderId: string,
  actor: Member,
  stage: OrderStage,
  location: string
): Promise<void> {
  const db = getFirebaseDb();
  const orderRef = ref(db, `kpl/orders/${orderId}`);
  const snap = await get(orderRef);
  if (!snap.exists()) throw new Error('Pesanan tidak ditemukan.');
  const order = snap.val() as Order;

  const isAuthorized =
    actor.id === order.sellerId || actor.role === 'admin' || actor.role === 'pengurus';
  if (!isAuthorized) {
    throw new Error('Tidak memiliki izin memperbarui status pengiriman.');
  }

  const nowIso = new Date().toISOString();
  const stageLabels: Record<OrderStage, string> = {
    pending_payment: 'Menunggu Pembayaran',
    paid: 'Pembayaran Diterima',
    packing: 'Dikemas di Posko Penjual',
    in_transit: 'Kurir Dalam Perjalanan Lintas Korwil',
    delivered: 'Paket Diterima di Tujuan',
  };
  const checkpoints = toList<Order['checkpoints'][number]>(order.checkpoints);
  checkpoints.push({
    stage,
    label: stageLabels[stage],
    location: location.trim() || 'Posko Transit Korwil',
    lat: actor.lat,
    lng: actor.lng,
    timestamp: nowIso,
  });

  await update(orderRef, {
    stage,
    courierLat: actor.lat,
    courierLng: actor.lng,
    checkpoints,
    updatedAt: nowIso,
  });
}

export async function rtdbTopupWallet(
  memberId: string,
  amount: number,
  method: string
): Promise<number> {
  const safeAmount = Math.round(amount);
  if (!Number.isFinite(safeAmount) || safeAmount < 10000 || safeAmount > 50000000) {
    throw new Error('Nominal isi saldo minimal Rp 10.000.');
  }
  const db = getFirebaseDb();
  const nowIso = new Date().toISOString();

  const updatedBalance = await runTransaction(
    ref(db, `kpl/members/${memberId}/walletBalance`),
    (curr) => (typeof curr === 'number' ? curr : 0) + safeAmount
  );
  const newBalance = Number(updatedBalance.snapshot.val() || safeAmount);

  const txId = `tx-${Date.now().toString(36)}`;
  await set(ref(db, `kpl/transactions/${txId}`), {
    id: txId,
    memberId,
    type: 'topup',
    title: `Isi Saldo via ${method || 'QRIS'}`,
    category: 'Deposit',
    amount: safeAmount,
    direction: 'in',
    reference: `TOPUP-${Date.now().toString(36).toUpperCase()}`,
    createdAt: nowIso,
  } satisfies WalletTransaction);

  return newBalance;
}

export async function rtdbAddDailyLog(
  author: Member,
  payload: { category: DailyActivityLog['category']; summary: string; metricsNote: string }
): Promise<void> {
  if (payload.summary.trim().length < 4) {
    throw new Error('Ringkasan laporan harian wajib diisi.');
  }
  const db = getFirebaseDb();
  const log: DailyActivityLog = {
    id: `log-${Date.now().toString(36)}`,
    authorId: author.id,
    authorName: author.name,
    korwil: author.korwil,
    category: payload.category,
    summary: payload.summary.trim().slice(0, 300),
    metricsNote: payload.metricsNote.trim().slice(0, 80) || 'Tercatat',
    createdAt: new Date().toISOString(),
  };
  await set(ref(db, `kpl/dailyLogs/${log.id}`), log);
}

export async function rtdbUpdateSelfProfile(
  memberId: string,
  payload: {
    avatarUrl?: string;
    name?: string;
    phone?: string;
    korwil?: string;
    vehicle?: string;
    plateNumber?: string;
    emergencyContact?: string;
  }
): Promise<Member> {
  const db = getFirebaseDb();
  const memberRef = ref(db, `kpl/members/${memberId}`);
  const snap = await get(memberRef);
  if (!snap.exists()) throw new Error('Anggota tidak ditemukan.');
  const member = snap.val() as Member;

  if (payload.avatarUrl !== undefined) {
    if (payload.avatarUrl === '') {
      member.avatarUrl = '';
    } else {
      const isSafeDataImage = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(
        payload.avatarUrl
      );
      if (!isSafeDataImage || payload.avatarUrl.length > 350000) {
        throw new Error('Foto profil harus berupa gambar PNG/JPG/WEBP maksimal ~250KB.');
      }
      member.avatarUrl = payload.avatarUrl;
    }
  }
  if (payload.name && payload.name.trim().length >= 2) member.name = payload.name.trim().slice(0, 60);
  if (payload.phone?.trim()) member.phone = payload.phone.trim().slice(0, 24);
  if (payload.korwil?.trim()) member.korwil = payload.korwil.trim().slice(0, 40);
  if (payload.vehicle?.trim()) member.vehicle = payload.vehicle.trim().slice(0, 60);
  if (payload.plateNumber?.trim()) {
    member.plateNumber = payload.plateNumber.trim().toUpperCase().slice(0, 16);
  }
  if (payload.emergencyContact?.trim()) {
    member.emergencyContact = payload.emergencyContact.trim().slice(0, 24);
  }
  member.lastUpdated = new Date().toISOString();

  await set(memberRef, member);
  return member;
}

export async function rtdbAdminUpdateMember(
  targetId: string,
  actorRole: MemberRole,
  verified: boolean,
  role: MemberRole
): Promise<void> {
  if (actorRole !== 'admin' && actorRole !== 'pengurus') {
    throw new Error('Akses terbatas untuk Admin atau Pengurus.');
  }
  const db = getFirebaseDb();
  const updates: Record<string, any> = {
    [`members/${targetId}/verified`]: Boolean(verified),
  };
  if (actorRole === 'admin' && ['admin', 'pengurus', 'member'].includes(role)) {
    updates[`members/${targetId}/role`] = role;
    const acctSnap = await get(ref(db, `kpl/accounts/${targetId}`));
    if (acctSnap.exists()) {
      updates[`accounts/${targetId}/role`] = role;
    }
  }
  await update(ref(db, 'kpl'), updates);
}

export async function rtdbAdminDeleteOrder(
  orderId: string,
  actor: Member
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Hanya Admin yang dapat menghapus riwayat penjualan.');
  }
  const db = getFirebaseDb();
  const kplSnap = await get(ref(db, 'kpl'));
  if (!kplSnap.exists()) return;
  const kpl = (kplSnap.val() || {}) as Record<string, any>;

  const ordersMap = (kpl.orders || {}) as Record<string, Order>;
  const targetOrder = ordersMap[orderId];
  if (!targetOrder) {
    throw new Error('Riwayat pesanan tidak ditemukan.');
  }

  const updates: Record<string, any> = {
    [`orders/${orderId}`]: null,
  };

  // Remove associated buyer purchase & seller sale_income transactions
  const transactionsMap = (kpl.transactions || {}) as Record<string, WalletTransaction>;
  for (const [txKey, tx] of Object.entries(transactionsMap)) {
    if (
      tx &&
      tx.reference === targetOrder.orderNumber &&
      (tx.type === 'purchase' || tx.type === 'sale_income')
    ) {
      updates[`transactions/${txKey}`] = null;
    }
  }

  // Adjust monthly sales series totals if matched
  const orderMonth = new Date(targetOrder.createdAt).toLocaleDateString('id-ID', { month: 'short' });
  const currentSeries = toList<{ month: string; revenue: number; orders: number; trips: number }>(
    kpl.salesMonthlySeries
  );
  const mIdx = currentSeries.findIndex((s) => s.month === orderMonth);
  if (mIdx !== -1) {
    currentSeries[mIdx] = {
      ...currentSeries[mIdx],
      revenue: Math.max(0, (currentSeries[mIdx].revenue || 0) - (targetOrder.totalAmount || 0)),
      orders: Math.max(0, (currentSeries[mIdx].orders || 0) - 1),
    };
    updates.salesMonthlySeries = currentSeries;
  }

  await update(ref(db, 'kpl'), updates);
}

export async function rtdbAdminClearSalesHistory(actor: Member): Promise<number> {
  if (actor.role !== 'admin') {
    throw new Error('Hanya Admin yang dapat menghapus seluruh riwayat penjualan.');
  }
  const db = getFirebaseDb();
  const kplSnap = await get(ref(db, 'kpl'));
  if (!kplSnap.exists()) return 0;
  const kpl = (kplSnap.val() || {}) as Record<string, any>;

  const ordersMap = (kpl.orders || {}) as Record<string, Order>;
  const deletedCount = Object.keys(ordersMap).length;

  const updates: Record<string, any> = {
    orders: null,
  };

  // Remove all sales/purchase wallet transactions while keeping wallet topups intact
  const transactionsMap = (kpl.transactions || {}) as Record<string, WalletTransaction>;
  for (const [txKey, tx] of Object.entries(transactionsMap)) {
    if (tx && (tx.type === 'purchase' || tx.type === 'sale_income')) {
      updates[`transactions/${txKey}`] = null;
    }
  }

  // Reset product soldCount counters
  const productsMap = (kpl.products || {}) as Record<string, Product>;
  for (const prodId of Object.keys(productsMap)) {
    updates[`products/${prodId}/soldCount`] = 0;
  }

  // Reset monthly revenue and order counts (keep trip counts intact)
  const currentSeries = toList<{ month: string; revenue: number; orders: number; trips: number }>(
    kpl.salesMonthlySeries
  );
  if (currentSeries.length > 0) {
    updates.salesMonthlySeries = currentSeries.map((entry) => ({
      ...entry,
      revenue: 0,
      orders: 0,
    }));
  }

  await update(ref(db, 'kpl'), updates);
  return deletedCount;
}

export async function rtdbSyncIntegration(
  integrationId: string,
  endpointUrl?: string
): Promise<ThirdPartyIntegration> {
  const db = getFirebaseDb();
  const intRef = ref(db, `kpl/integrations/${integrationId}`);
  const [intSnap, prodsSnap] = await Promise.all([get(intRef), get(ref(db, 'kpl/products'))]);
  if (!intSnap.exists()) throw new Error('Integrasi tidak ditemukan.');
  const target = intSnap.val() as ThirdPartyIntegration;
  if (endpointUrl?.trim()) {
    if (!isSafeExternalUrl(endpointUrl.trim())) {
      throw new Error('URL endpoint eksternal harus HTTPS/HTTP publik yang valid.');
    }
    target.endpointUrl = endpointUrl.trim();
  }
  const syncedCount = toList<Product>(prodsSnap.val()).filter(
    (p) => p.externalMarketplaceSynced && (p.approvalStatus ?? 'approved') === 'approved'
  ).length;
  target.lastSyncAt = new Date().toISOString();
  target.lastStatus = 'success';
  target.syncedRecords = (target.syncedRecords || 0) + syncedCount;
  await set(intRef, target);
  return target;
}

export async function rtdbSyncOfflineQueue(
  member: Member,
  queue: OfflineQueueItem[]
): Promise<number> {
  let processed = 0;
  for (const item of queue.slice(0, 50)) {
    if (item.kind === 'gps' && item.payload) {
      await rtdbUpdateGps(member.id, item.payload as any);
      processed++;
    } else if (item.kind === 'chat' && item.payload) {
      await rtdbSendChat(member, item.payload as any);
      processed++;
    } else if (item.kind === 'daily_log' && item.payload) {
      await rtdbAddDailyLog(member, item.payload as any);
      processed++;
    }
  }
  return processed;
}
