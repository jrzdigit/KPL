import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Camera,
  Check,
  Cloud,
  CloudOff,
  Edit3,
  Globe,
  KeyRound,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { LanguageCode, Member, OfflineQueueItem } from '../types';
import { Dictionary, LANGUAGE_LABELS } from '../i18n/translations';
import { PWAInstallButton } from '../lib/usePWAInstall';

interface ProfileUpdatePayload {
  avatarUrl?: string;
  name?: string;
  phone?: string;
  korwil?: string;
  vehicle?: string;
  plateNumber?: string;
  emergencyContact?: string;
}

interface SettingsViewProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  pushEnabled: boolean;
  onRequestPush: () => Promise<void>;
  isOnline: boolean;
  wsConnected: boolean;
  offlineQueue: OfflineQueueItem[];
  isSyncing: boolean;
  onSyncNow: () => Promise<void>;
  currentUser: Member | null;
  e2eeFingerprint: string;
  onUpdateProfile: (payload: ProfileUpdatePayload) => Promise<void>;
  onOpenAuthModal: () => void;
  onLogout: () => void;
  onOpenAnalytics: () => void;
  onOpenAdmin: () => void;
  pendingProductCount?: number;
  t: Dictionary;
}

async function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const maxSize = 256;
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  darkMode,
  onToggleDarkMode,
  lang,
  onChangeLang,
  pushEnabled,
  onRequestPush,
  isOnline,
  wsConnected,
  offlineQueue,
  isSyncing,
  onSyncNow,
  currentUser,
  e2eeFingerprint,
  onUpdateProfile,
  onOpenAuthModal,
  onLogout,
  onOpenAnalytics,
  onOpenAdmin,
  pendingProductCount = 0,
  t,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [name, setName] = useState(currentUser?.name || '');
  const [korwil, setKorwil] = useState(currentUser?.korwil || '');
  const [vehicle, setVehicle] = useState(currentUser?.vehicle || '');
  const [plateNumber, setPlateNumber] = useState(currentUser?.plateNumber || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [emergencyContact, setEmergencyContact] = useState(currentUser?.emergencyContact || '');

  useEffect(() => {
    if (currentUser) {
      setName(currentUser.name);
      setKorwil(currentUser.korwil);
      setVehicle(currentUser.vehicle);
      setPlateNumber(currentUser.plateNumber);
      setPhone(currentUser.phone);
      setEmergencyContact(currentUser.emergencyContact);
    }
  }, [currentUser]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [langMenuOpen]);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileError(null);
    setSavingAvatar(true);
    try {
      const dataUrl = await compressAvatarFile(file);
      await onUpdateProfile({ avatarUrl: dataUrl });
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Gagal memperbarui foto profil.');
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setSavingProfile(true);
    try {
      await onUpdateProfile({
        name,
        korwil,
        vehicle,
        plateNumber,
        phone,
        emergencyContact,
      });
      setEditingProfile(false);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const initials = (currentUser?.name || 'KP')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="border-b border-neutral-200 dark:border-neutral-800 pb-4 flex items-center gap-3">
        <div className="h-11 w-11 rounded-xl bg-[#09090B] border border-[#EF1010]/70 text-[#FFE600] flex items-center justify-center shrink-0">
          <Settings className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
            {t.navSettings}
          </h1>
        </div>
      </div>

      {/* 1. Data Profil Anggota (Paling Atas) dengan Foto Profil yang Dapat Diubah */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              {currentUser?.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  className="h-16 w-16 rounded-2xl object-cover border-2 border-[#EF1010]"
                />
              ) : (
                <div className="h-16 w-16 rounded-2xl bg-[#09090B] border-2 border-[#EF1010] text-[#FFE600] flex items-center justify-center font-display text-xl font-extrabold">
                  {initials}
                </div>
              )}
              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => fileInputRef.current?.click()}
                aria-label="Ubah Foto Profil"
                title="Ubah Foto Profil"
                className="absolute -bottom-1.5 -right-1.5 h-7 w-7 rounded-full bg-[#FFE600] border-2 border-white dark:border-neutral-900 text-[#09090B] flex items-center justify-center shadow-md hover:scale-105 transition-transform disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarChange}
                className="hidden"
              />
            </div>

            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono-tabular text-xs font-bold text-[#EF1010]">
                  {currentUser ? `${currentUser.callsign} · ${currentUser.role.toUpperCase()}` : 'TAMU'}
                </span>
                {currentUser?.verified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Terverifikasi</span>
                  </span>
                )}
              </div>
              <div className="font-display text-base font-bold text-neutral-950 dark:text-white truncate">
                {currentUser?.name || 'Anggota'}
              </div>
              <div className="text-xs text-neutral-500 truncate">{currentUser?.email}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingProfile((prev) => !prev);
                setProfileError(null);
              }}
              className="flex items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 px-3 py-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              {editingProfile ? <X className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
              <span>{editingProfile ? 'Batal' : 'Edit Profil'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="flex items-center gap-1.5 rounded-xl bg-neutral-950 dark:bg-white px-3 py-2 text-xs font-bold text-white dark:text-neutral-950"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Ganti Akun</span>
            </button>
            {currentUser && (
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 px-3 py-2 text-xs font-bold text-white transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.signOut}</span>
              </button>
            )}
          </div>
        </div>

        {profileError && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs font-medium text-red-700 dark:text-red-300">
            {profileError}
          </div>
        )}

        {editingProfile ? (
          <form onSubmit={handleSaveProfile} className="pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-neutral-500">Nama Lengkap</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-neutral-500">Korwil</span>
                <input
                  type="text"
                  required
                  value={korwil}
                  onChange={(e) => setKorwil(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-neutral-500">Kendaraan</span>
                <input
                  type="text"
                  required
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-neutral-500">Plat Nomor</span>
                <input
                  type="text"
                  required
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-neutral-500">No. WhatsApp</span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-neutral-500">Kontak Darurat</span>
                <input
                  type="tel"
                  required
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
                />
              </label>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="rounded-xl bg-[#EF1010] px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        ) : (
          currentUser && (
            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <div className="text-neutral-500">Korwil</div>
                <div className="font-semibold text-neutral-950 dark:text-white">{currentUser.korwil}</div>
              </div>
              <div>
                <div className="text-neutral-500">Kendaraan</div>
                <div className="font-semibold text-neutral-950 dark:text-white truncate">
                  {currentUser.vehicle} · {currentUser.plateNumber}
                </div>
              </div>
              <div>
                <div className="text-neutral-500">WhatsApp</div>
                <div className="font-semibold font-mono-tabular text-neutral-950 dark:text-white">
                  {currentUser.phone}
                </div>
              </div>
              <div>
                <div className="text-neutral-500 flex items-center gap-1">
                  <KeyRound className="w-3 h-3 text-emerald-600" />
                  <span>ECDH P-256</span>
                </div>
                <div className="font-mono-tabular text-neutral-700 dark:text-neutral-300 truncate">
                  {e2eeFingerprint}
                </div>
              </div>
            </div>
          )
        )}
      </div>

      {/* 2. Menu Tampilan dan Bahasa (Hanya Menampilkan Icon & Singkatan Bahasa) */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-5 py-3.5 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onToggleDarkMode}
          aria-label={darkMode ? t.lightMode : t.darkMode}
          title={darkMode ? t.lightMode : t.darkMode}
          className="h-11 w-11 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
        >
          {darkMode ? (
            <Sun className="w-5 h-5 text-[#FFE600]" />
          ) : (
            <Moon className="w-5 h-5 text-[#09090B]" />
          )}
        </button>

        <div className="relative" ref={langMenuRef}>
          <button
            type="button"
            onClick={() => setLangMenuOpen((prev) => !prev)}
            aria-label="Pilih Bahasa"
            aria-expanded={langMenuOpen}
            className="h-11 px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 flex items-center gap-2 text-xs font-extrabold tracking-wider text-neutral-950 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <Globe className="w-4 h-4 text-[#EF1010]" />
            <span>{lang.toUpperCase()}</span>
          </button>

          {langMenuOpen && (
            <div className="absolute right-0 mt-2 w-44 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-xl py-1 z-30">
              {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => {
                const active = lang === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      onChangeLang(code);
                      setLangMenuOpen(false);
                    }}
                    className={`w-full px-3.5 py-2 text-left text-xs font-semibold flex items-center justify-between hover:bg-neutral-100 dark:hover:bg-neutral-800 ${
                      active
                        ? 'text-[#EF1010] dark:text-[#FFE600]'
                        : 'text-neutral-800 dark:text-neutral-200'
                    }`}
                  >
                    <span>{LANGUAGE_LABELS[code]}</span>
                    {active && <Check className="w-3.5 h-3.5" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 3. Notifikasi & Sinkronisasi Awan */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
        <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
          Notifikasi & Sinkronisasi Awan
        </h2>

        <div className="flex items-center justify-between gap-4 py-2 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <Bell
              className={`w-4 h-4 shrink-0 ${
                pushEnabled ? 'text-emerald-600' : 'text-amber-500'
              }`}
            />
            <div>
              <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                Notifikasi Push Real-Time
              </div>
              <div className="text-xs text-neutral-500">
                Peringatan instan sinyal SOS & update paket
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestPush}
            className="rounded-xl border border-neutral-200 dark:border-neutral-700 px-3.5 py-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
          >
            {pushEnabled ? t.pushEnabled : t.enablePush}
          </button>
        </div>

        <div className="flex items-center justify-between gap-4 py-2">
          <div className="flex items-center gap-3">
            {isOnline ? (
              <Cloud className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <CloudOff className="w-4 h-4 text-amber-500 shrink-0" />
            )}
            <div>
              <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                {isOnline ? t.onlineStatus : t.offlineStatus}
              </div>
              <div className="text-xs text-neutral-500 font-mono-tabular">
                {wsConnected ? 'Firebase RTDB Live' : 'Mode Cache Lokal'} · Antrean:{' '}
                {offlineQueue.length}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={!isOnline || isSyncing || offlineQueue.length === 0}
            onClick={onSyncNow}
            className="flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-neutral-950 disabled:opacity-40 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? t.syncing : t.syncNow}</span>
          </button>
        </div>
      </div>

      {/* 4. Laporan Analitik */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Activity className="w-4 h-4 text-amber-500 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-neutral-950 dark:text-white">
              {t.navAnalytics} & Laporan Harian
            </div>
            <div className="text-xs text-neutral-500">
              Dasbor kinerja penjualan, perjalanan & laporan bulanan
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenAnalytics}
          className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-neutral-950 hover:bg-amber-300 whitespace-nowrap"
        >
          Buka Analitik
        </button>
      </div>

      {/* 5. Menu Pasang Aplikasi */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Smartphone className="w-4 h-4 text-neutral-700 dark:text-neutral-300 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-neutral-950 dark:text-white">
              Pasang Aplikasi (iOS & Android PWA)
            </div>
            <div className="text-xs text-neutral-500">
              Pasang di layar utama untuk akses cepat & offline
            </div>
          </div>
        </div>
        <PWAInstallButton label={t.installApp} />
      </div>

      {/* 6. Menu Khusus Admin (Hanya muncul apabila login sebagai Admin) */}
      {currentUser?.role === 'admin' && (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-neutral-900 p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-4 h-4 text-red-600 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-neutral-950 dark:text-white flex items-center gap-2">
                <span>{t.navAdmin}</span>
                {pendingProductCount > 0 && (
                  <span className="font-mono-tabular text-[11px] font-bold rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 px-2 py-0.5">
                    {pendingProductCount} ACC Produk
                  </span>
                )}
              </div>
              <div className="text-xs text-neutral-500">
                ACC produk pasar, verifikasi anggota, pengiriman &amp; API eksternal
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap"
          >
            Buka Admin
          </button>
        </div>
      )}
    </div>
  );
};
