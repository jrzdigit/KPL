import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  PackageCheck,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Member,
  MemberRole,
  Order,
  OrderStage,
  Product,
  ProductApprovalStatus,
  SosAlert,
  ThirdPartyIntegration,
} from '../types';
import { Dictionary, formatCurrencyIDR } from '../i18n/translations';

interface AdminDashboardViewProps {
  currentUser: Member | null;
  adminClaimed: boolean;
  members: Member[];
  products: Product[];
  orders: Order[];
  sosAlerts: SosAlert[];
  integrations: ThirdPartyIntegration[];
  onLogin: (identifier: string, password: string) => Promise<void>;
  onClaimAdmin: (password: string) => Promise<void>;
  onOpenAuthModal: () => void;
  onAdminUpdateMember: (memberId: string, verified: boolean, role: MemberRole) => Promise<void>;
  onAdminReviewProduct: (
    productId: string,
    status: ProductApprovalStatus,
    rejectionNote?: string
  ) => Promise<void>;
  onAdminDeleteOrder: (orderId: string) => Promise<void>;
  onAdminClearSalesHistory: () => Promise<void>;
  onUpdateOrderStatus: (orderId: string, stage: OrderStage, location: string) => Promise<void>;
  onResolveSos: (sosId: string) => Promise<void>;
  onSyncIntegration: (integrationId: string, endpointUrl?: string) => Promise<void>;
  t: Dictionary;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  currentUser,
  adminClaimed,
  members,
  products,
  orders,
  sosAlerts,
  integrations,
  onLogin,
  onClaimAdmin,
  onOpenAuthModal,
  onAdminUpdateMember,
  onAdminReviewProduct,
  onAdminDeleteOrder,
  onAdminClearSalesHistory,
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
  const [adminSection, setAdminSection] = useState<
    'all' | 'products' | 'sales_history' | 'members' | 'orders' | 'integrations'
  >('all');
  const [productFilter, setProductFilter] = useState<'all' | ProductApprovalStatus>('all');
  const [reviewingProductId, setReviewingProductId] = useState<string | null>(null);
  const [rejectDraftId, setRejectDraftId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [confirmClearAllSales, setConfirmClearAllSales] = useState(false);
  const [clearingAllSales, setClearingAllSales] = useState(false);

  const isStaff = currentUser && (currentUser.role === 'admin' || currentUser.role === 'pengurus');
  const isAdmin = currentUser?.role === 'admin';

  const totalSalesRevenue = useMemo(
    () => orders.reduce((sum, ord) => sum + (ord.totalAmount || 0), 0),
    [orders]
  );

  const productStats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const p of products) {
      const st = p.approvalStatus || 'approved';
      if (st === 'pending') pending++;
      else if (st === 'rejected') rejected++;
      else approved++;
    }
    return { pending, approved, rejected, total: products.length };
  }, [products]);

  const sortedFilteredProducts = useMemo(() => {
    const orderWeight: Record<ProductApprovalStatus, number> = {
      pending: 0,
      rejected: 1,
      approved: 2,
    };
    return products
      .filter((p) => {
        const st = p.approvalStatus || 'approved';
        return productFilter === 'all' ? true : st === productFilter;
      })
      .sort((a, b) => {
        const wa = orderWeight[a.approvalStatus || 'approved'];
        const wb = orderWeight[b.approvalStatus || 'approved'];
        if (wa !== wb) return wa - wb;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [products, productFilter]);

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
            Kelola ACC produk anggota, verifikasi anggota, peran RBAC, status pengiriman pesanan, insiden SOS, dan konektor API eksternal.
          </p>
        </div>
        <span className="text-xs font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4" />
          <span>Otoritas: {currentUser.role.toUpperCase()}</span>
        </span>
      </div>

      {/* Admin Sub-Menu Navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: 'Semua Panel' },
            {
              id: 'products',
              label: `ACC Produk (${productStats.pending > 0 ? `${productStats.pending} Menunggu` : productStats.total})`,
              highlight: productStats.pending > 0,
            },
            {
              id: 'sales_history',
              label: `Hapus Riwayat Penjualan (${orders.length})`,
            },
            { id: 'members', label: `Anggota & RBAC (${members.length})` },
            { id: 'orders', label: `Pesanan & SOS (${orders.length})` },
            { id: 'integrations', label: 'Integrasi API' },
          ] as { id: typeof adminSection; label: string; highlight?: boolean }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setAdminSection(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
              adminSection === tab.id
                ? 'bg-[#09090B] text-[#FFE600] border border-[#EF1010] dark:bg-[#FFE600] dark:text-[#09090B]'
                : tab.highlight
                ? 'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700 hover:bg-amber-100'
                : 'bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            {tab.id === 'products' && <PackageCheck className="w-3.5 h-3.5 shrink-0" />}
            {tab.id === 'sales_history' && <Trash2 className="w-3.5 h-3.5 shrink-0 text-[#EF1010]" />}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Menu ACC Produk Anggota */}
      {(adminSection === 'all' || adminSection === 'products') && (
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#EF1010]" />
              <div>
                <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                  ACC Produk Pasar Anggota
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Barang yang diajukan anggota baru tampil di Pasar Komunitas setelah disetujui (ACC) Admin.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `Semua (${productStats.total})`],
                  ['pending', `Menunggu ACC (${productStats.pending})`],
                  ['approved', `Disetujui (${productStats.approved})`],
                  ['rejected', `Ditolak (${productStats.rejected})`],
                ] as const
              ).map(([filterKey, filterLabel]) => (
                <button
                  key={filterKey}
                  type="button"
                  onClick={() => setProductFilter(filterKey)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    productFilter === filterKey
                      ? 'bg-red-600 text-white'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                  }`}
                >
                  {filterLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {sortedFilteredProducts.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                {productStats.total === 0
                  ? 'Belum ada produk yang diajukan anggota di pasar komunitas.'
                  : 'Tidak ada produk pada kategori status ini.'}
              </div>
            ) : (
              sortedFilteredProducts.map((prod) => {
                const status = prod.approvalStatus || 'approved';
                const isBusy = reviewingProductId === prod.id;
                const isRejecting = rejectDraftId === prod.id;

                return (
                  <div
                    key={prod.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-[11px] font-bold text-neutral-500">
                          {prod.sku}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            status === 'approved'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : status === 'rejected'
                              ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {status === 'approved' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : status === 'rejected' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          <span>
                            {status === 'approved'
                              ? 'Disetujui Admin (ACC)'
                              : status === 'rejected'
                              ? 'Ditolak Admin'
                              : 'Menunggu ACC Admin'}
                          </span>
                        </span>
                        <span className="text-[11px] font-semibold uppercase text-neutral-500">
                          {prod.category}
                        </span>
                      </div>

                      <div className="font-display text-sm font-bold text-neutral-950 dark:text-white">
                        {prod.title}
                      </div>

                      <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2">
                        {prod.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                        <span>
                          Penjual:{' '}
                          <strong className="text-neutral-800 dark:text-neutral-200">
                            {prod.sellerName}
                          </strong>{' '}
                          ({prod.sellerKorwil})
                        </span>
                        <span className="font-mono-tabular font-bold text-neutral-900 dark:text-white">
                          {formatCurrencyIDR(prod.price)}
                        </span>
                        <span className="font-mono-tabular">Stok: {prod.stock}</span>
                        <span>
                          {prod.externalMarketplaceSynced
                            ? `Sinkron: ${prod.externalChannels.join(', ')}`
                            : 'Pasar Internal KPL'}
                        </span>
                      </div>

                      {prod.reviewedBy && (
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Ditinjau oleh {prod.reviewedBy}
                          {prod.reviewedAt
                            ? ` · ${new Date(prod.reviewedAt).toLocaleString('id-ID')}`
                            : ''}
                          {status === 'rejected' && prod.rejectionNote
                            ? ` — Alasan: ${prod.rejectionNote}`
                            : ''}
                        </div>
                      )}

                      {isRejecting && (
                        <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 max-w-xl">
                          <input
                            type="text"
                            value={rejectNote}
                            onChange={(e) => setRejectNote(e.target.value)}
                            placeholder="Alasan penolakan (opsional, mis. foto/harga tidak sesuai)..."
                            className="flex-1 rounded-lg border border-red-300 dark:border-red-800 bg-neutral-50 dark:bg-neutral-950 px-3 py-1.5 text-xs text-neutral-950 dark:text-white"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setReviewingProductId(prod.id);
                                try {
                                  await onAdminReviewProduct(prod.id, 'rejected', rejectNote);
                                  setRejectDraftId(null);
                                  setRejectNote('');
                                } finally {
                                  setReviewingProductId(null);
                                }
                              }}
                              className="rounded-lg bg-[#EF1010] px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              {isBusy ? 'Menyimpan...' : 'Konfirmasi Tolak'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectDraftId(null);
                                setRejectNote('');
                              }}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                            >
                              Batal
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {isAdmin && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {status !== 'approved' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setReviewingProductId(prod.id);
                              try {
                                await onAdminReviewProduct(prod.id, 'approved');
                                if (rejectDraftId === prod.id) {
                                  setRejectDraftId(null);
                                  setRejectNote('');
                                }
                              } finally {
                                setReviewingProductId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition-colors disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Memproses...' : 'ACC / Setujui'}</span>
                          </button>
                        )}
                        {status !== 'rejected' && !isRejecting && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setRejectDraftId(prod.id);
                              setRejectNote(prod.rejectionNote || '');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 px-3.5 py-2 text-xs font-bold text-[#EF1010] hover:bg-red-100 dark:hover:bg-red-950/60 transition-colors disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{status === 'approved' ? 'Cabut ACC' : 'Tolak'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 3rd-Party API Integration Control */}
      {(adminSection === 'all' || adminSection === 'integrations') && (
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
      )}

      {/* Member Verification & RBAC Management */}
      {(adminSection === 'all' || adminSection === 'members') && (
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
      )}

      {/* Order Dispatch & Active SOS Oversight */}
      {(adminSection === 'all' || adminSection === 'orders') && (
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
      )}
      {/* Menu Hapus Riwayat Penjualan */}
      {(adminSection === 'all' || adminSection === 'sales_history') && (
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Trash2 className="w-4 h-4 text-[#EF1010] mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                  Hapus Riwayat Penjualan ({orders.length})
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Total nilai tercatat: <span className="font-mono-tabular font-bold text-neutral-800 dark:text-neutral-200">{formatCurrencyIDR(totalSalesRevenue)}</span>. Menghapus riwayat penjualan turut membersihkan catatan transaksi terkait dan memperbarui ringkasan penjualan.
                </p>
              </div>
            </div>

            {isAdmin && orders.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!confirmClearAllSales ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearAllSales(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-3.5 py-2 text-xs font-bold text-[#EF1010] hover:bg-red-100 dark:hover:bg-red-950/70 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Semua Riwayat</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-300 dark:border-red-800 bg-red-50/90 dark:bg-red-950/60 px-3 py-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 dark:text-red-300">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Hapus {orders.length} penjualan?
                    </span>
                    <button
                      type="button"
                      disabled={clearingAllSales}
                      onClick={async () => {
                        setClearingAllSales(true);
                        try {
                          await onAdminClearSalesHistory();
                          setConfirmClearAllSales(false);
                          setConfirmDeleteOrderId(null);
                        } finally {
                          setClearingAllSales(false);
                        }
                      }}
                      className="rounded-lg bg-[#EF1010] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {clearingAllSales ? 'Menghapus...' : 'Ya, Hapus Semua'}
                    </button>
                    <button
                      type="button"
                      disabled={clearingAllSales}
                      onClick={() => setConfirmClearAllSales(false)}
                      className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold text-neutral-700 dark:text-neutral-300"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {orders.length === 0 ? (
              <div className="p-8 text-center text-xs text-neutral-500 dark:text-neutral-400">
                Belum ada riwayat penjualan atau semua riwayat penjualan telah dihapus.
              </div>
            ) : (
              orders.map((ord) => {
                const isDeleting = deletingOrderId === ord.id;
                const isConfirming = confirmDeleteOrderId === ord.id;
                return (
                  <div
                    key={ord.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-xs font-bold text-[#EF1010]">
                          {ord.orderNumber}
                        </span>
                        <span className="rounded-md bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 text-[10px] font-bold uppercase text-neutral-700 dark:text-neutral-300">
                          {ord.stage}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-neutral-500">
                          {new Date(ord.createdAt).toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-neutral-950 dark:text-white truncate">
                        {ord.items.map((i) => `${i.title} ×${i.qty}`).join(', ')}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        Pembeli: <strong className="text-neutral-800 dark:text-neutral-200">{ord.buyerName}</strong> · Penjual: <strong className="text-neutral-800 dark:text-neutral-200">{ord.sellerName}</strong> · {ord.paymentMethod.toUpperCase()} ({ord.paymentReference})
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <div className="font-mono-tabular text-sm font-bold text-neutral-950 dark:text-white">
                        {formatCurrencyIDR(ord.totalAmount)}
                      </div>
                      {isAdmin &&
                        (!isConfirming ? (
                          <button
                            type="button"
                            disabled={isDeleting || clearingAllSales}
                            onClick={() => setConfirmDeleteOrderId(ord.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 px-3 py-1.5 text-xs font-bold text-[#EF1010] hover:bg-red-100 dark:hover:bg-red-950/60 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={async () => {
                                setDeletingOrderId(ord.id);
                                try {
                                  await onAdminDeleteOrder(ord.id);
                                  setConfirmDeleteOrderId(null);
                                } finally {
                                  setDeletingOrderId(null);
                                }
                              }}
                              className="rounded-lg bg-[#EF1010] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
                            >
                              {isDeleting ? 'Menghapus...' : 'Konfirmasi'}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => setConfirmDeleteOrderId(null)}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                            >
                              Batal
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
