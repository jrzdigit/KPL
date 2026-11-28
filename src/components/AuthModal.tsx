import React, { useEffect, useState } from 'react';
import { LogIn, ShieldCheck, ShoppingBag, UserPlus, X } from 'lucide-react';

interface AuthModalProps {
  open: boolean;
  asPage?: boolean;
  defaultMode?: 'login' | 'register';
  adminClaimed: boolean;
  notice?: string | null;
  onBrowseMarket?: () => void;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (payload: {
    name: string;
    email: string;
    password: string;
    korwil: string;
    vehicle: string;
    plateNumber: string;
    phone: string;
    emergencyContact: string;
  }) => Promise<void>;
  onClaimAdmin: (password: string) => Promise<void>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  asPage = false,
  defaultMode = 'login',
  adminClaimed,
  notice,
  onBrowseMarket,
  onClose,
  onLogin,
  onRegister,
  onClaimAdmin,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'claim'>(defaultMode);
  const [popupMode, setPopupMode] = useState<'register' | 'claim' | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [korwil, setKorwil] = useState('Jabodetabek');
  const [vehicle, setVehicle] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [popupError, setPopupError] = useState<string | null>(null);

  const trimmedEmail = email.trim();
  const isEmailValid = EMAIL_REGEX.test(trimmedEmail);
  const isPasswordValid = password.length >= 6;
  const showEmailError = (emailTouched || trimmedEmail.length > 0) && !isEmailValid;
  const showPasswordError = (passwordTouched || password.length > 0) && !isPasswordValid;

  useEffect(() => {
    if (open) {
      setMode(asPage ? 'login' : defaultMode);
      setPopupMode(null);
      setError(null);
      setPopupError(null);
      setEmailTouched(false);
      setPasswordTouched(false);
    }
  }, [open, asPage, defaultMode]);

  if (!open) return null;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onLogin(email, password);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterOrClaimSubmit = async (
    e: React.FormEvent,
    activeAction: 'register' | 'claim',
    setErr: (msg: string | null) => void
  ) => {
    e.preventDefault();
    setErr(null);

    if (activeAction === 'register') {
      setEmailTouched(true);
      setPasswordTouched(true);
      if (!isEmailValid) {
        setErr('Format email tidak valid. Gunakan format seperti nama@domain.com.');
        return;
      }
      if (!isPasswordValid) {
        setErr('Kata sandi minimal harus 6 karakter.');
        return;
      }
    } else if (!isPasswordValid) {
      setPasswordTouched(true);
      setErr('Kata sandi Admin minimal harus 6 karakter.');
      return;
    }

    setLoading(true);
    try {
      if (activeAction === 'register') {
        await onRegister({
          name,
          email: trimmedEmail,
          password,
          korwil,
          vehicle,
          plateNumber,
          phone,
          emergencyContact,
        });
      } else {
        await onClaimAdmin(password);
      }
      setPopupMode(null);
      onClose();
    } catch (err) {
      setErr(err instanceof Error ? err.message : 'Gagal memproses pendaftaran.');
    } finally {
      setLoading(false);
    }
  };

  const renderRegistrationFields = () => (
    <>
      <input
        type="text"
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Nama Lengkap Anggota"
        className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          required
          value={korwil}
          onChange={(e) => setKorwil(e.target.value)}
          placeholder="Korwil (Mis: Bandung)"
          className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
        />
        <input
          type="text"
          required
          value={plateNumber}
          onChange={(e) => setPlateNumber(e.target.value)}
          placeholder="Plat Nomor"
          className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
        />
      </div>
      <input
        type="text"
        required
        value={vehicle}
        onChange={(e) => setVehicle(e.target.value)}
        placeholder="Kendaraan (Mis: Innova Zenix / CB150X)"
        className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
      />
      <div className="grid grid-cols-2 gap-2">
        <input
          type="tel"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="No. WhatsApp"
          className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
        />
        <input
          type="tel"
          required
          value={emergencyContact}
          onChange={(e) => setEmergencyContact(e.target.value)}
          placeholder="Kontak Darurat"
          className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
        />
      </div>
      <div>
        <input
          type="email"
          required
          autoComplete="email"
          aria-invalid={showEmailError}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => setEmailTouched(true)}
          placeholder="Email Anggota (mis. andi@pantauanlintas.id)"
          className={`w-full rounded-xl border bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white ${
            showEmailError
              ? 'border-[#EF1010] focus:outline-none focus:ring-1 focus:ring-[#EF1010]'
              : isEmailValid
              ? 'border-emerald-500 dark:border-emerald-600'
              : 'border-neutral-200 dark:border-neutral-700'
          }`}
        />
        {showEmailError && (
          <p className="mt-1 text-[11px] font-medium text-[#EF1010]">
            Masukkan format email yang valid (contoh: nama@domain.com).
          </p>
        )}
      </div>
      <div>
        <input
          type="password"
          required
          minLength={6}
          autoComplete="new-password"
          aria-invalid={showPasswordError}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onBlur={() => setPasswordTouched(true)}
          placeholder="Kata Sandi (min. 6 karakter)"
          className={`w-full rounded-xl border bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white ${
            showPasswordError
              ? 'border-[#EF1010] focus:outline-none focus:ring-1 focus:ring-[#EF1010]'
              : isPasswordValid
              ? 'border-emerald-500 dark:border-emerald-600'
              : 'border-neutral-200 dark:border-neutral-700'
          }`}
        />
        {showPasswordError ? (
          <p className="mt-1 text-[11px] font-medium text-[#EF1010]">
            Kata sandi minimal 6 karakter ({password.length}/6).
          </p>
        ) : password.length > 0 ? (
          <p className="mt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            Kata sandi memenuhi batas minimal 6 karakter.
          </p>
        ) : null}
      </div>
    </>
  );

  // Initial entry page: logo-only top section (no title or subtitle), Login form only,
  // and pop-up modal triggered when clicking "Daftar Anggota Baru".
  if (asPage) {
    return (
      <div className="min-h-screen bg-neutral-100 dark:bg-[#09090B] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#09090B] shadow-2xl overflow-hidden">
          {/* Top header: logo only, without title or explanatory subtitle */}
          <div className="bg-[#09090B] px-6 py-5 border-b-2 border-[#EF1010] flex items-center justify-center">
            <img
              src="./logo-kpl.png"
              alt="Logo Kordinasi Pantauan Lintas"
              className="h-14 w-14 object-contain"
            />
          </div>

          <div className="p-6 space-y-4">
            {error && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs font-medium text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-3">
              <input
                type="text"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Username atau Email"
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
              />
              <input
                type="password"
                required
                minLength={6}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kata Sandi"
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#EF1010] py-3 text-sm font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" />
                <span>{loading ? 'Memproses...' : 'Masuk'}</span>
              </button>
            </form>

            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 text-center space-y-2">
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Belum punya akun anggota?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setPopupError(null);
                    setEmailTouched(false);
                    setPasswordTouched(false);
                    setPopupMode('register');
                  }}
                  className="font-bold text-red-600 dark:text-[#FFE600] hover:underline"
                >
                  Daftar Anggota Baru
                </button>
              </p>
              {onBrowseMarket && (
                <div>
                  <button
                    type="button"
                    onClick={onBrowseMarket}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:text-red-600 dark:hover:text-[#FFE600]"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Lihat Katalog Pasar Komunitas</span>
                  </button>
                </div>
              )}
              {!adminClaimed && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setPopupError(null);
                      setPasswordTouched(false);
                      setPopupMode('claim');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500 hover:text-red-600 dark:hover:text-[#FFE600]"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Klaim Akses Admin</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Registration / Claim Admin Pop-Up Modal */}
        {popupMode && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#09090B] shadow-2xl">
              <div className="sticky top-0 z-10 bg-[#09090B] text-white px-5 py-4 border-b-2 border-[#EF1010] flex items-center justify-between gap-3">
                <div className="inline-flex items-center gap-2.5">
                  <img
                    src="./logo-kpl.png"
                    alt="Logo KPL"
                    className="h-8 w-8 object-contain shrink-0"
                  />
                  <h3 className="font-display text-sm sm:text-base font-extrabold text-[#FFE600]">
                    {popupMode === 'register' ? 'Daftar Anggota Baru' : 'Klaim Akses Admin'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPopupMode(null);
                    setPopupError(null);
                  }}
                  aria-label="Tutup"
                  className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-neutral-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-4">
                {popupError && (
                  <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs font-medium text-red-700 dark:text-red-300">
                    {popupError}
                  </div>
                )}

                <form
                  onSubmit={(e) => handleRegisterOrClaimSubmit(e, popupMode, setPopupError)}
                  className="space-y-3"
                >
                  {popupMode === 'register' ? (
                    renderRegistrationFields()
                  ) : (
                    <input
                      type="password"
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Tetapkan Kata Sandi Admin (min 6 karakter)"
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={
                      loading ||
                      (popupMode === 'register'
                        ? !isEmailValid || !isPasswordValid
                        : !isPasswordValid)
                    }
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#EF1010] py-3 text-sm font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {popupMode === 'register' ? (
                      <UserPlus className="w-4 h-4" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    <span>
                      {loading
                        ? 'Memproses...'
                        : popupMode === 'register'
                        ? 'Daftar & Aktifkan Callsign'
                        : 'Klaim Akses Admin'}
                    </span>
                  </button>
                </form>

                <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  Sudah terdaftar sebagai anggota?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setPopupMode(null);
                      setPopupError(null);
                    }}
                    className="font-bold text-red-600 dark:text-[#FFE600] hover:underline"
                  >
                    Masuk di sini
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // In-app "Ganti Akun" modal when already signed in
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#09090B] shadow-2xl">
        <div className="sticky top-0 z-10 bg-[#09090B] text-white px-6 py-4 border-b-2 border-[#EF1010] flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 min-w-0">
            <img
              src="./logo-kpl.png"
              alt="Logo KPL"
              className="h-9 w-9 object-contain shrink-0"
            />
            <span className="font-display text-base font-extrabold text-[#FFE600] truncate">
              Kelola Akun Anggota
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-neutral-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'login'
                  ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Masuk</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'register'
                  ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-300'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Daftar Anggota</span>
            </button>
            {!adminClaimed && (
              <button
                type="button"
                onClick={() => {
                  setMode('claim');
                  setError(null);
                }}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  mode === 'claim'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Klaim Admin</span>
              </button>
            )}
          </div>

          {notice && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-3 text-xs font-medium text-amber-900 dark:text-amber-200">
              {notice}
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-3">
              <input
                type="text"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Username atau Email"
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
              />
              <input
                type="password"
                required
                minLength={6}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kata Sandi"
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[#EF1010] py-3 text-sm font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {loading ? 'Memproses...' : 'Masuk Sekarang'}
              </button>
            </form>
          ) : (
            <form
              onSubmit={(e) => handleRegisterOrClaimSubmit(e, mode, setError)}
              className="space-y-3"
            >
              {mode === 'register' ? (
                renderRegistrationFields()
              ) : (
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tetapkan Kata Sandi Admin (min 6 karakter)"
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
                />
              )}
              <button
                type="submit"
                disabled={
                  loading ||
                  (mode === 'register' ? !isEmailValid || !isPasswordValid : !isPasswordValid)
                }
                className="w-full rounded-xl bg-[#EF1010] py-3 text-sm font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading
                  ? 'Memproses...'
                  : mode === 'register'
                  ? 'Daftar & Aktifkan Callsign'
                  : 'Klaim Akses Admin'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
