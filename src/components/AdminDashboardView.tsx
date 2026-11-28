import React, { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { Member, MemberRole, Order, OrderStage, SosAlert, ThirdPartyIntegration } from '../types';
import { Dictionary, formatCurrencyIDR } from '../i18n/translations';

interface AdminDashboardViewProps {
  currentUser: Member | null;
  adminClaimed: boolean;
  members: Member[];
  orders: Order[];
  sosAlerts: SosAlert[];
  integrations: ThirdPartyIntegration[];
  onLogin: (identifier: string, password: string) => Promise<void>;
  onClaimAdmin: (password: string) => Promise<void>;
  onOpenAuthModal: () => void;
  onAdminUpdateMember: (memberId: string, verified: boolean, role: MemberRole) => Promise<void>;
  onUpdateOrderStatus: (orderId: string, stage: OrderStage, location: string) => Promise<void>;
  onResolveSos: (sosId: string) => Promise<void>;
  onSyncIntegration: (integrationId: string, endpointUrl?: string) => Promise<void>;
  t: Dictionary;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
  adminClaimed,
  members,
  orders,
  sosAlerts,
  integrations,
  onLogin,
  onClaimAdmin,
  onOpenAuthModal,
  onAdminUpdateMember,
  onUpdateOrderStatus,
  onResolveSos,
  onSyncIntegration,
  t,
}) => {
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [claimPassword, setClaimPassword] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [endpointEdits, setEndpointEdits] = useState<Record<string, string>>({});

  const isStaff = currentUser && (currentUser.role === 'admin' || currentUser.role === 'pengurus');

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (claimPassword.length < 6) return;
    setClaiming(true);
    try {
      await onClaimAdmin(claimPassword);
      setClaimPassword('');
    } finally {
      setClaiming(false);
    }
  };

  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      await onLogin(adminUsername.trim(), adminPassword);
      setAdminUsername('');
      setAdminPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Gagal masuk ke menu Admin.');
    } finally {
      setLoggingIn(false);
    }
  };

  if (!isStaff) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-8 space-y-5">
        <div className="flex items-center gap-3">
          <KeyRound className="w-6 h-6 text-[#EF1010]" />
          <h1 className="font-display text-xl font-bold text-neutral-950 dark:text-white">
            Kendali Dasbor Admin & Pengurus
          </h1>
        </div>

        {!adminClaimed ? (
          <form onSubmit={handleClaimSubmit} className="space-y-4">
            <p className="text-sm text-neutral-600 dark:text-neutral-300">
              Belum ada kata sandi Admin yang diklaim pada server ini. Tetapkan kata sandi Admin pertama untuk mengaktifkan kendali penuh anggota, stok pasar, dan sinkronisasi API.
            </p>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                Kata Sandi Admin Baru (Min. 6 Karakter)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={claimPassword}
                onChange={(e) => setClaimPassword(e.target.value)}
                placeholder="Masukkan kata sandi Admin..."
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-950 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={claiming}
              className="w-full rounded-xl bg-[#EF1010] py-2.5 text-sm font-bold text-white hover:bg-red-700 transition-colors"
            >
              {claiming ? 'Mengaktifkan...' : 'Klaim & Masuk Sebagai Admin'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleAdminLoginSubmit} className="space-y-4">
            <p className="text-sm text-neutral-600 dark:text-neutral-300">
              Anda saat ini masuk sebagai <span className="font-semibold">{currentUser?.name || 'Tamu'}</span> ({currentUser?.role || 'guest'}). Masukkan username dan kata sandi Admin untuk mengakses panel kendali penuh.
            </p>
            {loginError && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 p-3 text-xs font-medium text-red-700 dark:text-red-300">
                {loginError}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Username Admin
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  placeholder="Masukkan username Admin..."
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Kata Sandi
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Masukkan kata sandi Admin..."
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-950 dark:text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={loggingIn}
                className="rounded-xl bg-[#EF1010] px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-60"
              >
                {loggingIn ? 'Memverifikasi...' : 'Masuk ke Menu Admin'}
              </button>
              <button
                type="button"
                onClick={onOpenAuthModal}
                className="rounded-xl border border-neutral-200 dark:border-neutral-700 px-4 py-2.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Akun Anggota Lain
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-neutral-200 dark:border-neutral-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
            Dasbor Kendali Admin Pusat
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Kelola verifikasi anggota, peran RBAC, status pengiriman pesanan, insiden SOS, dan konektor API eksternal.
          </p>
        </div>
        <span className="text-xs font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" />
          <span>Otoritas: {currentUser.role.toUpperCase()}</span>
        </span>
      </div>

      {/* 3rd-Party API Integration Control */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-red-600" />
            <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
              {t.thirdPartySync}
            </h2>
          </div>
          <span className="text-xs text-neutral-500">Webhook & REST API</span>
        </div>

        <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {integrations.map((intg) => (
            <div
              key={intg.id}
              className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1 flex-1">
                <div className="text-sm font-bold text-neutral-950 dark:text-white">
                  {intg.name}
                </div>
                <div className="text-xs text-neutral-500">
                  {intg.provider} · Sinkron terakhir:{' '}
                  <span className="font-mono-tabular">
                    {new Date(intg.lastSyncAt).toLocaleTimeString('id-ID')}
                  </span>{' '}
                  · {intg.syncedRecords} catatan
                </div>
                {currentUser.role === 'admin' && (
                  <input
                    type="url"
                    value={endpointEdits[intg.id] ?? intg.endpointUrl}
                    onChange={(e) =>
                      setEndpointEdits((prev) => ({ ...prev, [intg.id]: e.target.value }))
                    }
                    className="mt-2 w-full max-w-lg rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-1.5 text-xs font-mono-tabular text-neutral-800 dark:text-neutral-200"
                  />
                )}
              </div>

              <button
                type="button"
                disabled={syncingId === intg.id}
                onClick={async () => {
                  setSyncingId(intg.id);
                  try {
                    await onSyncIntegration(intg.id, endpointEdits[intg.id]);
                  } finally {
                    setSyncingId(null);
                  }
                }}
                className="flex items-center gap-2 rounded-xl bg-neutral-950 dark:bg-white px-4 py-2 text-xs font-bold text-white dark:text-neutral-950 hover:opacity-90 whitespace-nowrap self-start lg:self-center"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingId === intg.id ? 'animate-spin' : ''}`} />
                <span>{syncingId === intg.id ? 'Menyinkronkan...' : 'Sinkronkan API Sekarang'}</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Member Verification & RBAC Management */}
      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center gap-2">
          <Users className="w-4 h-4 text-amber-500" />
          <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
            Kendali Anggota & Peran Akses
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950/60 text-xs text-neutral-500">
              <tr>
                <th className="py-3 px-4 font-semibold">Callsign & Nama</th>
                <th className="py-3 px-4 font-semibold">Korwil</th>
                <th className="py-3 px-4 font-semibold">Verifikasi</th>
                <th className="py-3 px-4 font-semibold">Peran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="py-3 px-4">
                    <div className="font-mono-tabular text-xs font-bold text-red-600">{m.callsign}</div>
                    <div className="font-semibold text-neutral-950 dark:text-white">{m.name}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-neutral-600 dark:text-neutral-300">
                    {m.korwil}
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => onAdminUpdateMember(m.id, !m.verified, m.role)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        m.verified
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{m.verified ? 'Terverifikasi' : 'Klik Verifikasi'}</span>
                    </button>
                  </td>
                  <td className="py-3 px-4">
                    <select
                      disabled={currentUser.role !== 'admin'}
                      value={m.role}
                      onChange={(e) =>
                        onAdminUpdateMember(m.id, m.verified, e.target.value as MemberRole)
                      }
                      className="rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-950 px-2.5 py-1 text-xs font-semibold text-neutral-900 dark:text-neutral-100 disabled:opacity-60"
                    >
                      <option value="member">Anggota</option>
                      <option value="pengurus">Pengurus</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Dispatch & Active SOS Oversight */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-red-600" />
            <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
              Kendali Pengiriman Pesanan ({orders.length})
            </h2>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {orders.map((ord) => (
              <div key={ord.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono-tabular text-xs font-bold text-red-600">
                    {ord.orderNumber} · {ord.stage.toUpperCase()}
                  </div>
                  <div className="text-xs font-semibold text-neutral-950 dark:text-white">
                    {ord.buyerName} · {formatCurrencyIDR(ord.totalAmount)}
                  </div>
                </div>
                {ord.stage !== 'delivered' && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateOrderStatus(
                        ord.id,
                        ord.stage === 'paid'
                          ? 'packing'
                          : ord.stage === 'packing'
                          ? 'in_transit'
                          : 'delivered',
                        'Pusat Kendali KPL'
                      )
                    }
                    className="rounded-lg bg-neutral-950 dark:bg-white px-3 py-1.5 text-xs font-semibold text-white dark:text-neutral-950 whitespace-nowrap"
                  >
                    Lanjutkan Tahap
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
            Riwayat & Status Insiden SOS ({sosAlerts.length})
          </h2>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {sosAlerts.map((sos) => (
              <div key={sos.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono-tabular text-xs font-bold text-red-600">
                    {sos.callsign} · {sos.status.toUpperCase()}
                  </div>
                  <div className="text-xs text-neutral-700 dark:text-neutral-300">
                    {sos.memberName}: {sos.message}
                  </div>
                </div>
                {sos.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => onResolveSos(sos.id)}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
                  >
                    Tutup SOS
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
