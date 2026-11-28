import { LanguageCode } from '../types';

export const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  id: 'ID · Indonesia',
  en: 'EN · English',
  ms: 'MS · Melayu',
  ja: 'JA · 日本語',
};

export interface Dictionary {
  appName: string;
  navMap: string;
  navMarket: string;
  navChat: string;
  navMembers: string;
  navAnalytics: string;
  navAdmin: string;
  navSettings: string;
  sosButton: string;
  sosTitle: string;
  sosSubtitle: string;
  sosSubmit: string;
  sosRespond: string;
  sosResolve: string;
  shareGps: string;
  stopGps: string;
  activeTrips: string;
  activeSos: string;
  onlineStatus: string;
  offlineStatus: string;
  syncNow: string;
  syncing: string;
  signIn: string;
  signOut: string;
  darkMode: string;
  lightMode: string;
  installApp: string;
  enablePush: string;
  pushEnabled: string;
  e2eeActive: string;
  addToCart: string;
  checkout: string;
  sellProduct: string;
  trackOrder: string;
  budgetManager: string;
  dailyReport: string;
  monthlyReport: string;
  exportCsv: string;
  printReport: string;
  thirdPartySync: string;
}

export const TRANSLATIONS: Record<LanguageCode, Dictionary> = {
  id: {
    appName: 'Kordinasi Pantauan Lintas',
    navMap: 'Pantauan GPS',
    navMarket: 'Pasar Komunitas',
    navChat: 'Chat E2EE',
    navMembers: 'Anggota',
    navAnalytics: 'Laporan & Analitik',
    navAdmin: 'Admin & Kendali',
    navSettings: 'Pengaturan',
    sosButton: 'Sinyal SOS',
    sosTitle: 'Kirim Sinyal Darurat Perjalanan (SOS)',
    sosSubtitle: 'Lokasi GPS Anda akan disiarkan seketika ke seluruh anggota aktif dan pengurus korwil terdekat.',
    sosSubmit: 'Aktifkan Darurat SOS',
    sosRespond: 'Menuju Lokasi',
    sosResolve: 'Tandai Selesai',
    shareGps: 'Bagikan GPS Saya',
    stopGps: 'Hentikan GPS',
    activeTrips: 'Dalam Perjalanan',
    activeSos: 'SOS Aktif',
    onlineStatus: 'Terhubung Awan',
    offlineStatus: 'Mode Offline',
    syncNow: 'Sinkronkan',
    syncing: 'Menyinkronkan...',
    signIn: 'Masuk Akun',
    signOut: 'Keluar',
    darkMode: 'Mode Gelap',
    lightMode: 'Mode Terang',
    installApp: 'Pasang Aplikasi',
    enablePush: 'Aktifkan Notifikasi',
    pushEnabled: 'Notifikasi Aktif',
    e2eeActive: 'Enkripsi End-to-End AES-256 Aktif',
    addToCart: 'Tambah ke Keranjang',
    checkout: 'Bayar Sekarang',
    sellProduct: 'Jual Produk',
    trackOrder: 'Lacak Paket',
    budgetManager: 'Riwayat & Anggaran',
    dailyReport: 'Laporan Harian Pengurus',
    monthlyReport: 'Laporan Bulanan Otomatis',
    exportCsv: 'Unduh CSV',
    printReport: 'Cetak Laporan',
    thirdPartySync: 'Sinkronisasi API Eksternal',
  },
  en: {
    appName: 'Kordinasi Pantauan Lintas',
    navMap: 'Live GPS Map',
    navMarket: 'Marketplace',
    navChat: 'E2EE Chat',
    navMembers: 'Members',
    navAnalytics: 'Analytics & Reports',
    navAdmin: 'Admin Control',
    navSettings: 'Settings',
    sosButton: 'SOS Alert',
    sosTitle: 'Trigger Roadside Emergency SOS',
    sosSubtitle: 'Your live GPS coordinates will broadcast immediately to nearby members and regional coordinators.',
    sosSubmit: 'Broadcast SOS Signal',
    sosRespond: 'En Route to Assist',
    sosResolve: 'Mark Resolved',
    shareGps: 'Share Live GPS',
    stopGps: 'Stop GPS',
    activeTrips: 'Active Trips',
    activeSos: 'Active SOS',
    onlineStatus: 'Cloud Connected',
    offlineStatus: 'Offline Mode',
    syncNow: 'Sync Cloud',
    syncing: 'Syncing...',
    signIn: 'Sign In',
    signOut: 'Sign Out',
    darkMode: 'Dark Mode',
    lightMode: 'Light Mode',
    installApp: 'Install App',
    enablePush: 'Enable Alerts',
    pushEnabled: 'Alerts Active',
    e2eeActive: 'End-to-End AES-256 Encryption Active',
    addToCart: 'Add to Cart',
    checkout: 'Checkout & Pay',
    sellProduct: 'List Product',
    trackOrder: 'Track Shipment',
    budgetManager: 'Transactions & Budget',
    dailyReport: 'Daily Coordinator Log',
    monthlyReport: 'Automated Monthly Report',
    exportCsv: 'Export CSV',
    printReport: 'Print Report',
    thirdPartySync: '3rd-Party API Sync',
  },
  ms: {
    appName: 'Kordinasi Pantauan Lintas',
    navMap: 'Pantauan GPS',
    navMarket: 'Pasar Komuniti',
    navChat: 'Sembang E2EE',
    navMembers: 'Ahli',
    navAnalytics: 'Analitik & Laporan',
    navAdmin: 'Kawalan Admin',
    navSettings: 'Tetapan',
    sosButton: 'Isyarat SOS',
    sosTitle: 'Hantar Isyarat Kecemasan Perjalanan (SOS)',
    sosSubtitle: 'Lokasi GPS anda akan disiarkan serta-merta kepada semua ahli aktif dan penyelaras terdekat.',
    sosSubmit: 'Aktifkan Kecemasan SOS',
    sosRespond: 'Menuju Lokasi',
    sosResolve: 'Tanda Selesai',
    shareGps: 'Kongsi GPS',
    stopGps: 'Henti GPS',
    activeTrips: 'Dalam Perjalanan',
    activeSos: 'SOS Aktif',
    onlineStatus: 'Talian Awan Aktif',
    offlineStatus: 'Mod Luar Talian',
    syncNow: 'Segerak Awan',
    syncing: 'Menyegerakkan...',
    signIn: 'Log Masuk',
    signOut: 'Log Keluar',
    darkMode: 'Mod Gelap',
    lightMode: 'Mod Cerah',
    installApp: 'Pasang Aplikasi',
    enablePush: 'Aktifkan Notifikasi',
    pushEnabled: 'Notifikasi Aktif',
    e2eeActive: 'Penyulitan Hujung-ke-Hujung AES-256 Aktif',
    addToCart: 'Tambah ke Troli',
    checkout: 'Bayar Sekarang',
    sellProduct: 'Jual Produk',
    trackOrder: 'Jejak Bungkusan',
    budgetManager: 'Sejarah & Bajet',
    dailyReport: 'Laporan Harian Pengurus',
    monthlyReport: 'Laporan Bulanan Automatik',
    exportCsv: 'Muat Turun CSV',
    printReport: 'Cetak Laporan',
    thirdPartySync: 'Segerak API Pihak Ketiga',
  },
  ja: {
    appName: 'Kordinasi Pantauan Lintas',
    navMap: 'GPSライブ監視',
    navMarket: 'コミュニティ市場',
    navChat: 'E2EEチャット',
    navMembers: 'メンバー名簿',
    navAnalytics: '分析・月次報告',
    navAdmin: '管理者パネル',
    navSettings: '設定',
    sosButton: 'SOS緊急発信',
    sosTitle: '走行中SOS緊急シグナル発信',
    sosSubtitle: '現在のGPS位置情報が近くのメンバーと地域コーディネーターへ即時通知されます。',
    sosSubmit: 'SOSを発信する',
    sosRespond: '救援に向かう',
    sosResolve: '解決済みにする',
    shareGps: 'GPS共有開始',
    stopGps: 'GPS停止',
    activeTrips: '走行中メンバー',
    activeSos: 'SOS発生中',
    onlineStatus: 'クラウド接続中',
    offlineStatus: 'オフラインモード',
    syncNow: 'クラウド同期',
    syncing: '同期中...',
    signIn: 'ログイン',
    signOut: 'ログアウト',
    darkMode: 'ダークモード',
    lightMode: 'ライトモード',
    installApp: 'アプリ追加',
    enablePush: '通知を有効化',
    pushEnabled: '通知オン',
    e2eeActive: 'AES-256 エンドツーエンド暗号化有効',
    addToCart: 'カートに追加',
    checkout: '決済へ進む',
    sellProduct: '商品を出品',
    trackOrder: '配送追跡',
    budgetManager: '取引履歴と予算',
    dailyReport: '日次活動レポート',
    monthlyReport: '月次自動レポート',
    exportCsv: 'CSV出力',
    printReport: '印刷',
    thirdPartySync: '外部API連携同期',
  },
};

export function formatCurrencyIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}
