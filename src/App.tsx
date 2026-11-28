import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudOff,
  Compass,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Phone,
  Radio,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import {
  ChatMessage,
  DailyActivityLog,
  LanguageCode,
  Member,
  MemberRole,
  OfflineQueueItem,
  Order,
  OrderStage,
  PaymentMethod,
  Product,
  ProductApprovalStatus,
  ProductCategory,
  PushToast,
  SosAlert,
  SosCategory,
  ThirdPartyIntegration,
  WalletTransaction,
} from './types';
import { TRANSLATIONS } from './i18n/translations';
import { encryptChannelMessage, generateIdentityFingerprint } from './lib/crypto';
import {
  clearOfflineQueue,
  enqueueOfflineAction,
  getOfflineQueue,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  useOnlineStatus,
} from './lib/offlineSync';
import { LiveGpsMap } from './components/LiveGpsMap';
import { SosModal } from './components/SosModal';
import { MarketplaceView } from './components/MarketplaceView';
import { EncryptedChatView } from './components/EncryptedChatView';
import { MembersView } from './components/MembersView';
import { AnalyticsReportView } from './components/AnalyticsReportView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { SettingsView } from './components/SettingsView';
import { AuthModal } from './components/AuthModal';
import {
  ensureInitialRtdbState,
  formatFirebaseError,
  getFirebaseDiagnostics,
  rtdbAddDailyLog,
  rtdbAdminClearSalesHistory,
  rtdbAdminDeleteOrder,
  rtdbAdminReviewProduct,
  rtdbAdminUpdateMember,
  rtdbCheckoutOrder,
  rtdbClaimAdmin,
  rtdbCreateProduct,
  rtdbFetchKplSnapshot,
  rtdbFetchPublicProducts,
  rtdbLogin,
  rtdbRegister,
  rtdbResolveSos,
  rtdbRespondSos,
  rtdbRestoreMemberSession,
  rtdbSendChat,
  rtdbSyncIntegration,
  rtdbSyncOfflineQueue,
  rtdbTopupWallet,
  rtdbTriggerSos,
  rtdbUpdateGps,
  rtdbUpdateOrderStatus,
  rtdbUpdateProductStock,
  rtdbUpdateSelfProfile,
  subscribeKplData,
  subscribePublicProducts,
  subscribeRtdbConnection,
} from './lib/firebaseRtdb';
import { formatWhatsappDisplay } from './lib/whatsapp';

const SAVED_AUTH_SESSION_KEY = 'kpl_saved_auth_session_v1';

interface SavedAuthSession {
  memberId: string;
  token: string;
  memberSnapshot: Member;
  savedAt: string;
}

function loadSavedAuthSession(): SavedAuthSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVED_AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedAuthSession;
    if (parsed && parsed.memberId && parsed.token && parsed.memberSnapshot?.id) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function persistAuthSession(member: Member, token: string): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: SavedAuthSession = {
      memberId: member.id,
      token,
      memberSnapshot: member,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(SAVED_AUTH_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function clearSavedAuthSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SAVED_AUTH_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

type NavTab = 'map' | 'market' | 'chat' | 'members' | 'analytics' | 'admin' | 'settings';

function getInitialSharedProductId(): string | null {
  if (typeof window === 'undefined') return null;
  const val = new URLSearchParams(window.location.search).get('produk');
  return val ? val.trim() : null;
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [sharedProductId, setSharedProductId] = useState<string | null>(() =>
    getInitialSharedProductId()
  );
  const [publicMarketMode, setPublicMarketMode] = useState<boolean>(() =>
    Boolean(getInitialSharedProductId())
  );
  const [activeTab, setActiveTab] = useState<NavTab>(() =>
    getInitialSharedProductId() ? 'market' : 'map'
  );
  const [darkMode, setDarkMode] = useState<boolean>(false);
  const [lang, setLang] = useState<LanguageCode>('id');
  const t = TRANSLATIONS[lang];

  // Google Maps Platform Quota Exceeded state (Tier 1 & 2 defense)
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [mapsApiKey, setMapsApiKey] = useState<string>(
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''
  );

  // Persistent login session (restored automatically until user explicitly presses Keluar)
  const [initialSession] = useState<SavedAuthSession | null>(() => loadSavedAuthSession());
  const [authToken, setAuthToken] = useState<string | null>(() => initialSession?.token || null);
  const [currentUser, setCurrentUser] = useState<Member | null>(
    () => initialSession?.memberSnapshot || null
  );
  const [adminClaimed, setAdminClaimed] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [marketCart, setMarketCart] = useState<{ productId: string; qty: number }[]>([]);
  const [marketCartOpen, setMarketCartOpen] = useState(false);

  // Core Domain State
  const [members, setMembers] = useState<Member[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [dailyLogs, setDailyLogs] = useState<DailyActivityLog[]>([]);
  const [integrations, setIntegrations] = useState<ThirdPartyIntegration[]>([]);
  const [salesSeries, setSalesSeries] = useState<
    { month: string; revenue: number; orders: number; trips: number }[]
  >([]);

  const [activeChatChannel, setActiveChatChannel] = useState<string>('umum');
  const [e2eeFingerprint, setE2eeFingerprint] = useState<string>('Membuat kunci...');
  const [sosModalOpen, setSosModalOpen] = useState(false);
  const [sosHudOpen, setSosHudOpen] = useState(false);
  const [compassOpen, setCompassOpen] = useState(false);
  const [isSharingGps, setIsSharingGps] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [toasts, setToasts] = useState<PushToast[]>([]);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() => getOfflineQueue());
  const [isSyncing, setIsSyncing] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [rtdbError, setRtdbError] = useState<string | null>(null);
  const [initAttempt, setInitAttempt] = useState(0);

  const geoWatchIdRef = useRef<number | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  // Listen for Google Maps quota exceeded event
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Generate Web Crypto ECDH P-256 E2EE identity fingerprint on mount
  useEffect(() => {
    generateIdentityFingerprint()
      .then((res) => {
        setE2eeFingerprint(res.fingerprint);
      })
      .catch(() => {
        setE2eeFingerprint('E2EE-FALLBACK-256');
      });
  }, []);

  const pushToast = useCallback(
    (title: string, body: string, variant: PushToast['variant'] = 'info') => {
      const id = `toast-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      setToasts((prev) => [{ id, title, body, variant, createdAt: new Date().toISOString() }, ...prev].slice(0, 4));
      if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        (variant === 'sos' || variant === 'order')
      ) {
        try {
          new Notification(title, { body, icon: './pwa-192x192.png' });
        } catch {
          // Ignore notification errors in restricted contexts
        }
      }
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 7000);
    },
    []
  );

  const requestPushPermission = async () => {
    if (typeof Notification === 'undefined') {
      pushToast('Notifikasi', 'Browser ini mendukung notifikasi langsung di layar aplikasi.', 'info');
      return;
    }
    const result = await Notification.requestPermission();
    setPushEnabled(result === 'granted');
    pushToast(
      'Notifikasi Push',
      result === 'granted'
        ? 'Notifikasi real-time SOS dan status pesanan telah diaktifkan.'
        : 'Notifikasi browser belum diizinkan; peringatan tetap tampil di aplikasi.',
      'info'
    );
  };

  const knownSosIdsRef = useRef<Set<string>>(new Set());
  const knownOrderStagesRef = useRef<Map<string, OrderStage>>(new Map());

  // Initial Firebase RTDB bootstrap + optional server public-config check for Maps key
  useEffect(() => {
    let mounted = true;
    setLoadingInitial(true);
    setInitError(null);

    const init = async () => {
      try {
        const [rtdbRes] = await Promise.all([
          ensureInitialRtdbState()
            .then((res) => ({ ok: true as const, adminClaimed: res.adminClaimed }))
            .catch((err) => ({ ok: false as const, error: formatFirebaseError(err), adminClaimed: true })),
          typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')
            ? Promise.resolve(null)
            : fetch('./api/public-config')
                .then(async (r) => {
                  const ct = r.headers.get('content-type') || '';
                  if (!r.ok || !ct.includes('application/json')) return null;
                  return r.json();
                })
                .then((cfg) => {
                  if (mounted && cfg?.mapsApiKey) {
                    setMapsApiKey(cfg.mapsApiKey);
                  }
                })
                .catch(() => null),
        ]);

        if (mounted) {
          setAdminClaimed(rtdbRes.adminClaimed);
          if (!rtdbRes.ok) {
            setInitError(rtdbRes.error);
          } else {
            const activeSaved = loadSavedAuthSession();
            if (activeSaved?.memberId) {
              try {
                const restored = await rtdbRestoreMemberSession(activeSaved.memberId);
                if (!mounted || !loadSavedAuthSession()) return;
                if (restored) {
                  setCurrentUser(restored.member);
                  setAuthToken((prev) => prev || restored.token);
                  persistAuthSession(restored.member, restored.token);
                } else {
                  clearSavedAuthSession();
                  setCurrentUser(null);
                  setAuthToken(null);
                }
              } catch {
                // Keep locally cached session when offline/transient network error occurs
              }
            }
          }
        }
      } catch (err) {
        if (mounted) {
          setInitError(formatFirebaseError(err));
        }
      } finally {
        if (mounted) {
          setLoadingInitial(false);
        }
      }
    };
    init();
    return () => {
      mounted = false;
    };
  }, [initAttempt]);

  // Track live Firebase Realtime Database connection status
  useEffect(() => {
    if (!isOnline) {
      setWsConnected(false);
      return;
    }
    const unsubConn = subscribeRtdbConnection(
      (connected) => {
        setWsConnected(connected);
        if (connected) {
          setRtdbError(null);
        }
      },
      (err) => {
        setRtdbError(formatFirebaseError(err));
      }
    );
    return () => unsubConn();
  }, [isOnline, initAttempt]);

  // Real-time Firebase Realtime Database listener when authenticated
  const currentUserId = currentUser?.id;
  const currentUserRole = currentUser?.role;
  useEffect(() => {
    if (!currentUserId || !currentUserRole || !authToken) return;

    let firstEmit = true;
    const unsubData = subscribeKplData(
      currentUserId,
      currentUserRole,
      (snapshot, updatedSelf) => {
        setRtdbError(null);
        setAdminClaimed(snapshot.adminClaimed);
        setMembers(snapshot.members);
        setSosAlerts(snapshot.sosAlerts);
        setProducts(snapshot.products);
        setOrders(snapshot.orders);
        setTransactions(snapshot.transactions);
        setChatMessages(snapshot.chatMessages);
        setDailyLogs(snapshot.dailyLogs);
        setIntegrations(snapshot.integrations);
        setSalesSeries(snapshot.salesMonthlySeries);
        if (updatedSelf) {
          setCurrentUser(updatedSelf);
          persistAuthSession(updatedSelf, authToken);
        }

        if (firstEmit) {
          knownSosIdsRef.current = new Set(snapshot.sosAlerts.map((s) => s.id));
          knownOrderStagesRef.current = new Map(snapshot.orders.map((o) => [o.id, o.stage]));
          firstEmit = false;
        } else {
          for (const alert of snapshot.sosAlerts) {
            if (!knownSosIdsRef.current.has(alert.id) && alert.status !== 'resolved') {
              knownSosIdsRef.current.add(alert.id);
              pushToast(
                `DARURAT SOS · ${alert.callsign}`,
                `${alert.memberName}: ${alert.message}`,
                'sos'
              );
            }
          }
          for (const ord of snapshot.orders) {
            const prevStage = knownOrderStagesRef.current.get(ord.id);
            if (!prevStage) {
              knownOrderStagesRef.current.set(ord.id, ord.stage);
              pushToast(
                `Pesanan Baru · ${ord.orderNumber}`,
                `${ord.buyerName} menyelesaikan pembayaran ${ord.paymentMethod.toUpperCase()}`,
                'order'
              );
            } else if (prevStage !== ord.stage) {
              knownOrderStagesRef.current.set(ord.id, ord.stage);
              pushToast(
                `Update Paket · ${ord.orderNumber}`,
                `Status paket berubah menjadi: ${ord.stage.toUpperCase()}`,
                'order'
              );
            }
          }
        }

        saveOfflineSnapshot(snapshot);
      },
      (err) => {
        setRtdbError(formatFirebaseError(err));
      }
    );

    return () => unsubData();
  }, [currentUserId, currentUserRole, authToken, pushToast, initAttempt]);

  // Public approved product subscription for non-member visitors opening shared product links
  useEffect(() => {
    if (currentUserId || !publicMarketMode) return;
    const unsubPublic = subscribePublicProducts(
      (publicProducts) => {
        setRtdbError(null);
        setProducts(publicProducts);
      },
      (err) => {
        setRtdbError(formatFirebaseError(err));
      }
    );
    return () => unsubPublic();
  }, [currentUserId, publicMarketMode, initAttempt]);

  // Fallback to cached snapshot only if starting offline
  useEffect(() => {
    if (!isOnline && currentUser) {
      const cached = loadOfflineSnapshot<any>();
      if (cached?.data) {
        setMembers(cached.data.members || []);
        setSosAlerts(cached.data.sosAlerts || []);
        setProducts(cached.data.products || []);
        setOrders(cached.data.orders || []);
        setTransactions(cached.data.transactions || []);
        setChatMessages(cached.data.chatMessages || []);
        setDailyLogs(cached.data.dailyLogs || []);
        setSalesSeries(cached.data.salesMonthlySeries || []);
      }
    }
  }, [isOnline, currentUser]);

  // Automatic Offline Queue Sync to Firebase RTDB when returning online
  const handleSyncOfflineQueue = useCallback(async () => {
    const queue = getOfflineQueue();
    if (!isOnline || queue.length === 0 || !authToken || !currentUser) return;
    setIsSyncing(true);
    try {
      const synced = await rtdbSyncOfflineQueue(currentUser, queue);
      clearOfflineQueue();
      setOfflineQueue([]);
      pushToast(
        'Sinkronisasi Awan Selesai',
        `${synced} aktivitas offline berhasil disinkronkan ke Firebase.`,
        'sync'
      );
    } catch {
      // Keep queue intact for next retry
    } finally {
      setIsSyncing(false);
    }
  }, [isOnline, authToken, currentUser, pushToast]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0 && authToken && currentUser) {
      handleSyncOfflineQueue();
    }
  }, [isOnline, offlineQueue.length, authToken, currentUser, handleSyncOfflineQueue]);

  // Live Browser Geolocation Sharing -> Firebase RTDB
  const handleToggleShareGps = () => {
    if (isSharingGps) {
      if (geoWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
      setIsSharingGps(false);
      pushToast('GPS Dihentikan', 'Siaran lokasi langsung Anda dimatikan.', 'info');
      return;
    }

    if (!navigator.geolocation) {
      pushToast('GPS Tidak Tersedia', 'Perangkat ini tidak mendukung Geolocation API.', 'info');
      return;
    }

    setIsSharingGps(true);
    pushToast('GPS Aktif', 'Membagikan posisi perjalanan Anda ke peta komunitas.', 'sync');

    geoWatchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        if (!currentUser) return;
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const speedKmh = pos.coords.speed ? Math.round(pos.coords.speed * 3.6) : 58;
        const heading = pos.coords.heading || 90;

        if (!isOnline) {
          setOfflineQueue(enqueueOfflineAction('gps', { lat, lng, speedKmh, heading }));
          return;
        }

        try {
          await rtdbUpdateGps(currentUser.id, { lat, lng, speedKmh, heading, tripStatus: 'on_trip' });
        } catch {
          // Ignore transient GPS upload errors
        }
      },
      () => {
        pushToast('Izin Lokasi', 'Menggunakan titik koordinat rute komunitas aktif.', 'info');
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
  };

  useEffect(() => {
    return () => {
      if (geoWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
      }
    };
  }, []);

  // Handlers backed by Firebase Realtime Database

  const handleTriggerSos = async (payload: {
    category: SosCategory;
    message: string;
    lat?: number;
    lng?: number;
  }) => {
    if (!currentUser) return;
    if (!isOnline) {
      setOfflineQueue(enqueueOfflineAction('sos', payload));
      pushToast('SOS Antre Offline', 'Sinyal SOS disimpan dan segera dikirim saat internet pulih.', 'sos');
      return;
    }
    await rtdbTriggerSos(currentUser, payload);
  };

  const handleRespondSos = async (sosId: string) => {
    if (!currentUser) return;
    try {
      await rtdbRespondSos(sosId, currentUser);
      pushToast('Bantuan Terdaftar', 'Status "Menuju Lokasi" dan ETA real-time disiarkan ke pelapor SOS.', 'sos');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal mengirim status bantuan SOS.';
      pushToast('Gagal Merespons SOS', message, 'sos');
    }
  };

  const handleResolveSos = async (sosId: string) => {
    if (!currentUser) return;
    await rtdbResolveSos(sosId, currentUser);
    pushToast('SOS Selesai', 'Insiden darurat telah ditandai selesai.', 'info');
  };

  const handleSendChat = async (channelId: string, plaintext: string, encrypt: boolean) => {
    if (!currentUser) return;
    const id = `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let ciphertext = '';
    let iv = '';
    if (encrypt) {
      const enc = await encryptChannelMessage(channelId, plaintext);
      ciphertext = enc.ciphertext;
      iv = enc.iv;
    }

    const payload = {
      id,
      channelId,
      isEncrypted: encrypt,
      ciphertext,
      iv,
      plaintextPreview: encrypt ? '' : plaintext,
    };

    if (!isOnline) {
      setOfflineQueue(enqueueOfflineAction('chat', payload));
      setChatMessages((prev) => [
        ...prev,
        {
          id,
          channelId,
          senderId: currentUser.id,
          senderName: currentUser.name,
          senderCallsign: currentUser.callsign,
          isEncrypted: encrypt,
          ciphertext,
          iv,
          plaintextPreview: encrypt ? '' : plaintext,
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    await rtdbSendChat(currentUser, payload);
  };

  const handleCreateProduct = async (payload: {
    title: string;
    description: string;
    category: ProductCategory;
    price: number;
    stock: number;
    syncExternal: boolean;
  }) => {
    if (!currentUser) return;
    await rtdbCreateProduct(currentUser, payload);
    if (currentUser.role === 'admin') {
      pushToast('Produk Terbit', `${payload.title} tersedia di Pasar Komunitas.`, 'info');
    } else {
      pushToast(
        'Menunggu ACC Admin',
        `${payload.title} diajukan dan menunggu persetujuan Admin sebelum tampil di Pasar.`,
        'info'
      );
    }
  };

  const handleUpdateStock = async (productId: string, stock: number) => {
    if (!currentUser) return;
    await rtdbUpdateProductStock(productId, currentUser, stock);
  };

  const handleCheckout = async (payload: {
    items: { productId: string; qty: number }[];
    paymentMethod: PaymentMethod;
    shippingAddress: string;
  }) => {
    if (!currentUser || !authToken) {
      setAuthNotice(
        'Pembeli wajib masuk atau daftar akun terlebih dahulu sebelum melakukan checkout.'
      );
      setAuthModalOpen(true);
      pushToast(
        'Login Diperlukan',
        'Masuk atau daftar akun terlebih dahulu sebelum melanjutkan checkout.',
        'info'
      );
      throw new Error('Pembeli harus login terlebih dahulu sebelum checkout.');
    }
    await rtdbCheckoutOrder(currentUser, payload);
  };

  const handleClearSharedProduct = useCallback(() => {
    setSharedProductId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('produk')) {
        url.searchParams.delete('produk');
        window.history.replaceState({}, '', url.toString());
      }
    }
  }, []);

  const handleRequireLoginForMarket = useCallback(
    (reason?: string) => {
      setAuthNotice(
        reason ||
          'Silakan masuk atau daftar akun terlebih dahulu sebelum melanjutkan checkout.'
      );
      setAuthModalOpen(true);
    },
    []
  );

  const handleUpdateOrderStatus = async (orderId: string, stage: OrderStage, location: string) => {
    if (!currentUser) return;
    await rtdbUpdateOrderStatus(orderId, currentUser, stage, location);
  };

  const handleTopupWallet = async (amount: number, method: string) => {
    if (!currentUser) return;
    const newBalance = await rtdbTopupWallet(currentUser.id, amount, method);
    setCurrentUser((prev) => (prev ? { ...prev, walletBalance: newBalance } : prev));
    pushToast('Saldo Bertambah', `Top-up ${method} berhasil dicatat.`, 'order');
  };

  const handleAddDailyLog = async (payload: {
    category: DailyActivityLog['category'];
    summary: string;
    metricsNote: string;
  }) => {
    if (!currentUser) return;
    if (!isOnline) {
      setOfflineQueue(enqueueOfflineAction('daily_log', payload));
      pushToast('Laporan Antre Offline', 'Laporan harian akan disinkronkan saat online.', 'sync');
      return;
    }
    await rtdbAddDailyLog(currentUser, payload);
    pushToast('Laporan Tersimpan', 'Aktivitas harian pengurus telah dicatat.', 'info');
  };

  const handleLogin = async (identifier: string, password: string) => {
    const res = await rtdbLogin(identifier, password);
    persistAuthSession(res.member, res.token);
    setAuthToken(res.token);
    setCurrentUser(res.member);
    setAuthNotice(null);
    if (sharedProductId || marketCart.length > 0) {
      setActiveTab('market');
    }
    pushToast('Berhasil Masuk', `Selamat datang, ${res.member.name} (${res.member.callsign})`, 'info');
  };

  const handleRegister = async (payload: {
    name: string;
    email: string;
    password: string;
    korwil: string;
    vehicle: string;
    plateNumber: string;
    phone: string;
    emergencyContact: string;
  }) => {
    const res = await rtdbRegister(payload);
    persistAuthSession(res.member, res.token);
    setAuthToken(res.token);
    setCurrentUser(res.member);
    setAuthNotice(null);
    if (sharedProductId || marketCart.length > 0) {
      setActiveTab('market');
    }
    pushToast('Pendaftaran Berhasil', `Callsign ${res.member.callsign} aktif.`, 'info');
  };

  const handleLogout = () => {
    if (geoWatchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }
    clearSavedAuthSession();
    setIsSharingGps(false);
    setAuthToken(null);
    setCurrentUser(null);
    setMembers([]);
    setSosAlerts([]);
    setProducts([]);
    setOrders([]);
    setTransactions([]);
    setChatMessages([]);
    setDailyLogs([]);
    setIntegrations([]);
    setSalesSeries([]);
    setMarketCart([]);
    setMarketCartOpen(false);
    setPublicMarketMode(false);
    setAuthNotice(null);
    setSosModalOpen(false);
    setSosHudOpen(false);
    setCompassOpen(false);
    setAuthModalOpen(false);
    setActiveTab('map');
    setActiveChatChannel('umum');
    pushToast('Keluar Sistem', 'Anda telah keluar dari akun Kordinasi Pantauan Lintas.', 'info');
  };

  const handleClaimAdmin = async (password: string) => {
    const res = await rtdbClaimAdmin(password);
    persistAuthSession(res.member, res.token);
    setAuthToken(res.token);
    setCurrentUser(res.member);
    setAdminClaimed(true);
    pushToast('Admin Aktif', 'Anda sekarang masuk sebagai Admin Pusat.', 'info');
  };

  const handleUpdateProfile = async (payload: {
    avatarUrl?: string;
    name?: string;
    phone?: string;
    korwil?: string;
    vehicle?: string;
    plateNumber?: string;
    emergencyContact?: string;
  }) => {
    if (!currentUser) return;
    const updated = await rtdbUpdateSelfProfile(currentUser.id, payload);
    setCurrentUser(updated);
    if (authToken) persistAuthSession(updated, authToken);
    setMembers((prev) => prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)));
    pushToast('Profil Diperbarui', 'Data & foto profil anggota berhasil disimpan.', 'info');
  };

  const handlePullRefresh = useCallback(async () => {
    if (!isOnline) {
      pushToast('Mode Offline', 'Data menggunakan salinan cache lokal saat offline.', 'sync');
      return;
    }
    if (!currentUser) {
      const publicProds = await rtdbFetchPublicProducts();
      setProducts(publicProds);
      pushToast('Katalog Diperbarui', 'Data produk pasar komunitas telah diperbarui.', 'info');
      return;
    }
    const { snapshot, current } = await rtdbFetchKplSnapshot(currentUser.id, currentUser.role);
    setRtdbError(null);
    setAdminClaimed(snapshot.adminClaimed);
    setMembers(snapshot.members);
    setSosAlerts(snapshot.sosAlerts);
    setProducts(snapshot.products);
    setOrders(snapshot.orders);
    setTransactions(snapshot.transactions);
    setChatMessages(snapshot.chatMessages);
    setDailyLogs(snapshot.dailyLogs);
    setIntegrations(snapshot.integrations);
    setSalesSeries(snapshot.salesMonthlySeries);
    if (current) {
      setCurrentUser(current);
      if (authToken) persistAuthSession(current, authToken);
    }
    saveOfflineSnapshot(snapshot);
    pushToast('Data Diperbarui', 'Data komunitas terbaru telah dimuat.', 'info');
  }, [authToken, currentUser, isOnline, pushToast]);

  const handleAdminUpdateMember = async (memberId: string, verified: boolean, role: MemberRole) => {
    if (!currentUser) return;
    await rtdbAdminUpdateMember(memberId, currentUser.role, verified, role);
    pushToast('Data Anggota Diperbarui', 'Status verifikasi & peran berhasil disimpan.', 'info');
  };

  const handleAdminReviewProduct = async (
    productId: string,
    status: ProductApprovalStatus,
    rejectionNote?: string
  ) => {
    if (!currentUser) return;
    await rtdbAdminReviewProduct(productId, currentUser, status, rejectionNote);
    pushToast(
      status === 'approved' ? 'Produk Disetujui (ACC)' : 'Produk Ditolak',
      status === 'approved'
        ? 'Barang telah di-ACC dan kini tampil di Pasar Komunitas.'
        : 'Barang ditandai ditolak dan tidak ditampilkan di katalog belanja.',
      'order'
    );
  };

  const handleAdminDeleteOrder = async (orderId: string) => {
    if (!currentUser) return;
    await rtdbAdminDeleteOrder(orderId, currentUser);
    pushToast('Riwayat Penjualan Dihapus', 'Catatan pesanan & transaksi terkait telah dihapus.', 'order');
  };

  const handleAdminClearSalesHistory = async () => {
    if (!currentUser) return;
    const count = await rtdbAdminClearSalesHistory(currentUser);
    pushToast(
      'Riwayat Penjualan Dibersihkan',
      `${count} riwayat pesanan penjualan beserta ringkasan pendapatan telah dihapus.`,
      'order'
    );
  };

  const handleSyncIntegration = async (integrationId: string, endpointUrl?: string) => {
    const updated = await rtdbSyncIntegration(integrationId, endpointUrl);
    setIntegrations((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
  };

  const openDirectChatWithMember = (target: Member) => {
    const dmId = `dm-${[currentUser?.id || 'guest', target.id].sort().join('-')}`;
    setActiveChatChannel(dmId);
    setActiveTab('chat');
  };

  const activeSosCount = useMemo(
    () => sosAlerts.filter((s) => s.status !== 'resolved').length,
    [sosAlerts]
  );

  const pendingProductCount = useMemo(
    () => products.filter((p) => (p.approvalStatus ?? 'approved') === 'pending').length,
    [products]
  );

  const navItems: { id: NavTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'map', label: t.navMap, shortLabel: 'GPS', icon: Compass },
    { id: 'market', label: t.navMarket, shortLabel: 'Pasar', icon: ShoppingBag },
    { id: 'members', label: t.navMembers, shortLabel: 'Anggota', icon: Users },
    { id: 'settings', label: t.navSettings, shortLabel: t.navSettings, icon: Settings },
    ...(currentUser?.role === 'admin'
      ? [{ id: 'admin' as NavTab, label: t.navAdmin, shortLabel: 'Admin', icon: ShieldCheck }]
      : []),
  ];

  const mobileSideItems = navItems.filter((item) => item.id !== 'admin');

  const activeDbError = initError || rtdbError;
  const firebaseDiag = useMemo(() => getFirebaseDiagnostics(), [initAttempt, isOnline]);

  if (!currentUser) {
    return (
      <div className="min-h-[100dvh] pt-safe pb-safe bg-neutral-50 text-[#09090B] dark:bg-[#09090B] dark:text-white flex flex-col">
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 pt-safe text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {activeDbError && !loadingInitial && (
          <div className="bg-red-50 dark:bg-red-950/70 border-b border-red-200 dark:border-red-900 px-4 py-3 text-xs text-red-900 dark:text-red-200">
            <div className="max-w-xl mx-auto flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#EF1010] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">Gangguan Inisialisasi Firebase Realtime Database</div>
                  <p className="leading-relaxed">{activeDbError}</p>
                  <div className="text-[11px] opacity-80 font-mono-tabular">
                    Host: {firebaseDiag.databaseHost} · Proyek: {firebaseDiag.projectId} · Jaringan:{' '}
                    {isOnline ? 'Online' : 'Offline'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setInitAttempt((n) => n + 1)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#EF1010] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-700"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Coba Lagi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInitError(null);
                    setRtdbError(null);
                  }}
                  aria-label="Tutup peringatan"
                  className="p-1 rounded-lg hover:bg-red-200/50 dark:hover:bg-red-900/50"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {loadingInitial ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
            <img
              src="./logo-kpl.png"
              alt="Logo Kordinasi Pantauan Lintas"
              className="h-14 w-14 object-contain"
            />
            <div className="font-display text-base font-extrabold text-neutral-900 dark:text-[#FFE600]">
              Kordinasi Pantauan Lintas
            </div>
            <p className="text-xs text-neutral-500">Menghubungkan jaringan Firebase Realtime Database...</p>
          </div>
        ) : publicMarketMode ? (
          <>
            <header
              className={`sticky top-0 z-40 bg-[#09090B]/98 text-white backdrop-blur-md no-print ${
                gmpQuotaExceeded ? '' : 'pt-safe'
              }`}
            >
              <div className="max-w-[1440px] mx-auto px-safe sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-4">
                <div className="inline-flex items-center gap-2.5 min-w-0">
                  <img
                    src="./logo-kpl.png"
                    alt="Logo Kordinasi Pantauan Lintas"
                    className="h-9 w-9 sm:h-10 sm:w-10 object-contain shrink-0"
                  />
                  <span className="font-display text-sm sm:text-lg font-extrabold tracking-tight text-[#FFE600] truncate">
                    Pasar Komunitas KPL
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPublicMarketMode(false);
                      setAuthNotice(null);
                    }}
                    className="rounded-xl border border-neutral-700 px-3 py-1.5 text-xs font-semibold text-neutral-200 hover:bg-neutral-800 whitespace-nowrap"
                  >
                    Halaman Login
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRequireLoginForMarket()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#EF1010] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Masuk / Daftar</span>
                  </button>
                </div>
              </div>
              <div className="h-[2px] w-full kpl-accent-line" />
            </header>

            <main className="flex-1 max-w-[1440px] w-full mx-auto p-3 sm:p-6 lg:p-8 pb-[calc(3rem+env(safe-area-inset-bottom,0px))]">
              <MarketplaceView
                products={products}
                orders={[]}
                transactions={[]}
                currentUser={null}
                sharedProductId={sharedProductId}
                onClearSharedProduct={handleClearSharedProduct}
                cart={marketCart}
                onChangeCart={setMarketCart}
                cartOpen={marketCartOpen}
                onSetCartOpen={setMarketCartOpen}
                onRequireLogin={handleRequireLoginForMarket}
                onShareNotice={(title, body) => pushToast(title, body, 'info')}
                onCreateProduct={handleCreateProduct}
                onUpdateStock={handleUpdateStock}
                onCheckout={handleCheckout}
                onUpdateOrderStatus={handleUpdateOrderStatus}
                onTopupWallet={handleTopupWallet}
                onRefresh={handlePullRefresh}
                t={t}
              />
            </main>

            <AuthModal
              open={authModalOpen}
              defaultMode="login"
              adminClaimed={adminClaimed}
              notice={authNotice}
              onClose={() => {
                setAuthModalOpen(false);
                setAuthNotice(null);
              }}
              onLogin={handleLogin}
              onRegister={handleRegister}
              onClaimAdmin={handleClaimAdmin}
            />
          </>
        ) : (
          <AuthModal
            open
            asPage
            defaultMode="login"
            adminClaimed={adminClaimed}
            onBrowseMarket={() => setPublicMarketMode(true)}
            onClose={() => {}}
            onLogin={handleLogin}
            onRegister={handleRegister}
            onClaimAdmin={handleClaimAdmin}
          />
        )}

        {toasts.length > 0 && (
          <div className="fixed top-[calc(1rem+env(safe-area-inset-top,0px))] right-[max(1rem,env(safe-area-inset-right,0px))] z-50 w-[calc(100%-2rem)] max-w-sm space-y-2 no-print">
            {toasts.map((toast) => (
              <div
                key={toast.id}
                className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white p-3.5 shadow-xl flex items-start justify-between gap-3"
              >
                <div className="text-xs">
                  <div className="font-bold flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{toast.title}</span>
                  </div>
                  <p className="mt-0.5 opacity-90">{toast.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
                  className="p-1 opacity-75 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-neutral-50 text-[#09090B] dark:bg-[#09090B] dark:text-white flex flex-col">
      {/* Mandatory Google Maps Demo Key Quota Banner */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 pt-safe text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* KPL Carbon-Black Header with Left Logo, Yellow Title & Red/Yellow Trim */}
      <header
        className={`sticky top-0 z-40 bg-[#09090B]/98 text-white backdrop-blur-md no-print ${
          gmpQuotaExceeded ? '' : 'pt-safe'
        }`}
      >
        <div className="max-w-[1440px] mx-auto px-safe sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('map')}
            className="inline-flex items-center gap-2.5 min-h-[44px] py-1 text-left whitespace-nowrap shrink-0 group"
          >
            <img
              src="./logo-kpl.png"
              alt="Logo Kordinasi Pantauan Lintas"
              className="h-9 w-9 sm:h-10 sm:w-10 object-contain shrink-0 transition-transform duration-200 group-hover:scale-105"
            />
            <span className="font-display text-sm sm:text-lg font-extrabold tracking-tight text-[#FFE600]">
              Kordinasi Pantauan Lintas
            </span>
          </button>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-neutral-300">
            {navItems.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b-2 ${
                  activeTab === item.id
                    ? 'text-[#FFE600] border-[#EF1010]'
                    : 'border-transparent hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {activeSosCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (activeTab !== 'map') {
                    setActiveTab('map');
                    setSosHudOpen(true);
                  } else {
                    setSosHudOpen((prev) => !prev);
                  }
                }}
                aria-label={`Notifikasi SOS Aktif (${activeSosCount})`}
                title={`Notifikasi SOS Aktif (${activeSosCount})`}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#EF1010] hover:bg-red-950/50 transition-colors"
              >
                <ShieldAlert className="w-5 h-5 animate-pulse" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'map') {
                  setActiveTab('map');
                  setCompassOpen(true);
                } else {
                  setCompassOpen((prev) => !prev);
                }
              }}
              aria-label="Mode Kompas"
              title="Mode Kompas"
              className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors ${
                activeTab === 'map' && compassOpen
                  ? 'bg-[#FFE600] text-[#09090B]'
                  : 'text-[#FFE600] hover:bg-neutral-800/80'
              }`}
            >
              <Compass className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="h-[2px] w-full kpl-accent-line" />
      </header>

      {/* Main Workspace Canvas (Sidebar + Main Viewport) */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex md:w-60 lg:w-64 shrink-0 flex-col justify-between border-r border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 no-print">
          <div className="space-y-6">
            <div className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                      active
                        ? 'bg-[#09090B] text-white border border-[#EF1010]/70 dark:bg-[#FFE600] dark:text-[#09090B] dark:border-[#FFE600]'
                        : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-[#09090B] dark:hover:text-white border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 ${active ? 'text-[#FFE600] dark:text-[#EF1010]' : ''}`} />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </span>
                    {item.id === 'map' && activeSosCount > 0 && (
                      <span className="font-mono-tabular text-xs font-bold text-[#EF1010]">
                        {activeSosCount}
                      </span>
                    )}
                    {item.id === 'admin' && pendingProductCount > 0 && (
                      <span className="font-mono-tabular text-xs font-bold text-amber-500">
                        {pendingProductCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Desktop Sidebar Emergency SOS & Connection Status */}
            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5">
              <button
                type="button"
                onClick={() => setSosModalOpen(true)}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#EF1010] py-2.5 text-xs font-bold text-white hover:bg-red-700 transition-colors shadow-sm"
              >
                <ShieldAlert className="w-4 h-4 text-[#FFE600]" />
                <span>{t.sosButton}</span>
                {activeSosCount > 0 && (
                  <span className="font-mono-tabular">({activeSosCount})</span>
                )}
              </button>
              <div className="flex items-center justify-between rounded-xl border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs">
                <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                  {isOnline ? t.onlineStatus : t.offlineStatus}
                </span>
                <span
                  className={`w-2 h-2 rounded-full ${
                    wsConnected ? 'bg-emerald-500' : isOnline ? 'bg-[#FFE600]' : 'bg-[#EF1010]'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Account Box */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  pushToast(
                    currentUser.name,
                    `No. WhatsApp terdaftar: ${formatWhatsappDisplay(currentUser.phone)}`,
                    'info'
                  )
                }
                title="Tekan untuk melihat nama & nomor WhatsApp terdaftar"
                className="min-w-0 text-left group"
              >
                <div className="font-mono-tabular text-xs font-bold text-red-600 dark:text-red-400">
                  {currentUser.callsign} · {currentUser.role.toUpperCase()}
                </div>
                <div className="text-xs font-semibold text-neutral-950 dark:text-white truncate group-hover:underline">
                  {currentUser.name}
                </div>
                <div className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-emerald-600 dark:text-emerald-400 mt-0.5">
                  <Phone className="w-2.5 h-2.5 shrink-0" />
                  <span>{formatWhatsappDisplay(currentUser.phone)}</span>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  title="Ganti Akun"
                  aria-label="Ganti Akun"
                  className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <LogIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Keluar"
                  aria-label="Keluar"
                  className="p-2 rounded-lg border border-red-200 dark:border-red-900/60 text-[#EF1010] hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main
          className={`flex-1 min-w-0 ${
            activeTab === 'map'
              ? 'p-0 md:p-4 pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-4'
              : 'p-3 sm:p-6 lg:p-8 pb-[calc(6.25rem+env(safe-area-inset-bottom,0px))] md:pb-8 space-y-5'
          }`}
        >
          {/* Offline Banner when disconnected */}
          {!isOnline && (
            <div
              className={`${
                activeTab === 'map' ? 'm-2' : ''
              } rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200`}
            >
              <span className="flex items-center gap-2 font-semibold">
                <CloudOff className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Mode Offline Aktif — Data cache ditampilkan dan perubahan Anda masuk antrean sinkronisasi awan ({offlineQueue.length}).
                </span>
              </span>
            </div>
          )}

          {/* Firebase RTDB Connection / Permission Diagnostic Banner */}
          {activeDbError && (
            <div
              className={`${
                activeTab === 'map' ? 'm-2' : ''
              } rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-4 py-3 flex items-start justify-between gap-3 text-xs text-red-900 dark:text-red-200`}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#EF1010] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold">Sinkronisasi Firebase RTDB Terkendala</div>
                  <p>{activeDbError}</p>
                  <div className="text-[11px] opacity-80 font-mono-tabular">
                    Host: {firebaseDiag.databaseHost} · Status:{' '}
                    {wsConnected ? 'Terhubung' : 'Terputus'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setInitAttempt((n) => n + 1)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#EF1010] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-red-700"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Coba Lagi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInitError(null);
                    setRtdbError(null);
                  }}
                  aria-label="Tutup peringatan"
                  className="p-1 rounded-lg hover:bg-red-200/50 dark:hover:bg-red-900/50"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {loadingInitial ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-12 text-center text-sm text-neutral-500">
              Memuat jaringan pantauan komunitas...
            </div>
          ) : (
            <>
              {activeTab === 'map' && (
                <LiveGpsMap
                  mapsApiKey={mapsApiKey}
                  isOnline={isOnline}
                  darkMode={darkMode}
                  members={members}
                  sosAlerts={sosAlerts}
                  orders={orders}
                  currentUser={currentUser}
                  sosHudOpen={sosHudOpen}
                  onCloseSosHud={() => setSosHudOpen(false)}
                  compassOpen={compassOpen}
                  onOpenCompass={() => setCompassOpen(true)}
                  onCloseCompass={() => setCompassOpen(false)}
                  onRespondSos={handleRespondSos}
                  onResolveSos={handleResolveSos}
                  onFocusMemberChat={openDirectChatWithMember}
                  t={t}
                />
              )}

              {activeTab === 'market' && (
                <MarketplaceView
                  products={products}
                  orders={orders}
                  transactions={transactions}
                  currentUser={currentUser}
                  sharedProductId={sharedProductId}
                  onClearSharedProduct={handleClearSharedProduct}
                  cart={marketCart}
                  onChangeCart={setMarketCart}
                  cartOpen={marketCartOpen}
                  onSetCartOpen={setMarketCartOpen}
                  onRequireLogin={handleRequireLoginForMarket}
                  onShareNotice={(title, body) => pushToast(title, body, 'info')}
                  onCreateProduct={handleCreateProduct}
                  onUpdateStock={handleUpdateStock}
                  onCheckout={handleCheckout}
                  onUpdateOrderStatus={handleUpdateOrderStatus}
                  onTopupWallet={handleTopupWallet}
                  onRefresh={handlePullRefresh}
                  t={t}
                />
              )}

              {activeTab === 'chat' && (
                <EncryptedChatView
                  messages={chatMessages}
                  members={members}
                  currentUser={currentUser}
                  fingerprint={e2eeFingerprint}
                  activeChannel={activeChatChannel}
                  onSelectChannel={setActiveChatChannel}
                  onSendMessage={handleSendChat}
                  t={t}
                />
              )}

              {activeTab === 'members' && (
                <MembersView
                  members={members}
                  onChatMember={openDirectChatWithMember}
                  onOpenRegister={() => setAuthModalOpen(true)}
                  onRefresh={handlePullRefresh}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsReportView
                  members={members}
                  products={products}
                  orders={orders}
                  sosAlerts={sosAlerts}
                  dailyLogs={dailyLogs}
                  salesSeries={salesSeries}
                  onAddDailyLog={handleAddDailyLog}
                  t={t}
                />
              )}

              {activeTab === 'admin' && currentUser.role === 'admin' && (
                <AdminDashboardView
                  currentUser={currentUser}
                  adminClaimed={adminClaimed}
                  members={members}
                  products={products}
                  orders={orders}
                  sosAlerts={sosAlerts}
                  integrations={integrations}
                  onLogin={handleLogin}
                  onClaimAdmin={handleClaimAdmin}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onAdminUpdateMember={handleAdminUpdateMember}
                  onAdminReviewProduct={handleAdminReviewProduct}
                  onAdminDeleteOrder={handleAdminDeleteOrder}
                  onAdminClearSalesHistory={handleAdminClearSalesHistory}
                  onUpdateOrderStatus={handleUpdateOrderStatus}
                  onResolveSos={handleResolveSos}
                  onSyncIntegration={handleSyncIntegration}
                  t={t}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  darkMode={darkMode}
                  onToggleDarkMode={() => setDarkMode((prev) => !prev)}
                  lang={lang}
                  onChangeLang={setLang}
                  pushEnabled={pushEnabled}
                  onRequestPush={requestPushPermission}
                  isOnline={isOnline}
                  wsConnected={wsConnected}
                  offlineQueue={offlineQueue}
                  isSyncing={isSyncing}
                  onSyncNow={handleSyncOfflineQueue}
                  currentUser={currentUser}
                  e2eeFingerprint={e2eeFingerprint}
                  onUpdateProfile={handleUpdateProfile}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onLogout={handleLogout}
                  onOpenAnalytics={() => setActiveTab('analytics')}
                  onOpenAdmin={() => setActiveTab('admin')}
                  pendingProductCount={pendingProductCount}
                  t={t}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Floating Icon-Only Share GPS Button directly above Floating Chat on GPS map view */}
      {activeTab === 'map' && (
        <button
          type="button"
          onClick={handleToggleShareGps}
          aria-label={isSharingGps ? t.stopGps : t.shareGps}
          title={isSharingGps ? t.stopGps : t.shareGps}
          className={`fixed right-[max(1rem,env(safe-area-inset-right,0px))] bottom-[calc(8.5rem+env(safe-area-inset-bottom,0px))] md:bottom-[5.25rem] md:right-6 z-40 h-12 w-12 rounded-full shadow-xl border-2 flex items-center justify-center hover:scale-105 active:scale-95 transition-all no-print ${
            isSharingGps
              ? 'bg-[#FFE600] border-[#EF1010] text-[#EF1010] hover:bg-yellow-300'
              : 'bg-[#09090B] border-[#FFE600]/80 text-[#FFE600] hover:bg-neutral-900 dark:bg-white dark:border-[#EF1010] dark:text-[#EF1010] dark:hover:bg-neutral-100'
          }`}
        >
          <Radio className={`w-5 h-5 shrink-0 ${isSharingGps ? 'animate-pulse' : ''}`} />
        </button>
      )}

      {/* Floating Chat Menu at Bottom-Right Corner above Pengaturan */}
      {activeTab !== 'chat' && (
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          aria-label={t.navChat}
          title={t.navChat}
          className="fixed right-[max(1rem,env(safe-area-inset-right,0px))] bottom-[calc(4.85rem+env(safe-area-inset-bottom,0px))] md:bottom-6 md:right-6 z-40 h-12 w-12 rounded-full bg-[#09090B] text-[#FFE600] dark:bg-[#FFE600] dark:text-[#09090B] border-2 border-[#EF1010] shadow-xl flex items-center justify-center hover:scale-105 active:scale-95 transition-transform no-print"
        >
          <MessageSquare className="w-5 h-5" />
        </button>
      )}

      {/* Mobile Fixed Thumb-Zone Bottom Tab Bar: GPS, Pasar, [SOS Center Shield], Anggota, Pengaturan */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[3.5rem] pt-1 pb-safe-nav pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] border-t border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-[#09090B]/95 backdrop-blur-md grid grid-cols-5 items-center no-print">
        {mobileSideItems.slice(0, 2).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center min-h-[48px] px-0.5 ${
                active
                  ? 'text-[#EF1010] dark:text-[#FFE600]'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="text-[10px] font-semibold mt-0.5 whitespace-nowrap truncate max-w-full">
                {item.shortLabel}
              </span>
            </button>
          );
        })}

        {/* Center Red SOS Button (ShieldAlert icon, no text, slightly larger) */}
        <div className="flex items-center justify-center min-h-[48px]">
          <button
            type="button"
            onClick={() => setSosModalOpen(true)}
            aria-label={t.sosButton}
            title={t.sosButton}
            className="h-12 w-12 -mt-2.5 rounded-full bg-[#EF1010] text-white shadow-lg ring-4 ring-white dark:ring-[#09090B] flex items-center justify-center hover:bg-red-700 active:scale-95 transition-all"
          >
            <ShieldAlert className="w-7 h-7" />
          </button>
        </div>

        {mobileSideItems.slice(2).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center min-h-[48px] px-0.5 ${
                active
                  ? 'text-[#EF1010] dark:text-[#FFE600]'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span className="text-[10px] font-semibold mt-0.5 whitespace-nowrap truncate max-w-full">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Real-Time Push Notification Toast Stack (Top-Right to avoid bottom-right FAB collision) */}
      {toasts.length > 0 && (
        <div className="fixed top-[calc(3.75rem+env(safe-area-inset-top,0px))] right-[max(1rem,env(safe-area-inset-right,0px))] z-50 w-[calc(100%-2rem)] max-w-sm space-y-2 no-print">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rounded-xl border p-3.5 shadow-xl flex items-start justify-between gap-3 ${
                toast.variant === 'sos'
                  ? 'bg-red-600 border-red-500 text-white'
                  : toast.variant === 'order'
                  ? 'bg-neutral-950 border-neutral-800 text-white dark:bg-white dark:text-neutral-950'
                  : 'bg-white border-neutral-200 text-neutral-950 dark:bg-neutral-900 dark:border-neutral-800 dark:text-white'
              }`}
            >
              <div className="text-xs">
                <div className="font-bold flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{toast.title}</span>
                </div>
                <p className="mt-0.5 opacity-90">{toast.body}</p>
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== toast.id))}
                className="p-1 opacity-75 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* SOS & Auth Modals */}
      <SosModal
        open={sosModalOpen}
        onClose={() => setSosModalOpen(false)}
        onSubmit={handleTriggerSos}
        currentLat={currentUser?.lat}
        currentLng={currentUser?.lng}
        t={t}
      />

      <AuthModal
        open={authModalOpen}
        defaultMode="login"
        adminClaimed={adminClaimed}
        notice={authNotice}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthNotice(null);
        }}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onClaimAdmin={handleClaimAdmin}
      />
    </div>
  );
}
