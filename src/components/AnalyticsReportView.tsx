import React, { useMemo, useState } from 'react';
import { BarChart3, Calendar, Download, FileText, Plus, Printer, TrendingUp } from 'lucide-react';
import { DailyActivityLog, Member, Order, Product, SosAlert } from '../types';
import { Dictionary, formatCurrencyIDR } from '../i18n/translations';

interface AnalyticsReportViewProps {
  members: Member[];
  products: Product[];
  orders: Order[];
  sosAlerts: SosAlert[];
  dailyLogs: DailyActivityLog[];
  salesSeries: { month: string; revenue: number; orders: number; trips: number }[];
  onAddDailyLog: (payload: {
    category: DailyActivityLog['category'];
    summary: string;
    metricsNote: string;
  }) => Promise<void>;
  t: Dictionary;
}

export const AnalyticsReportView: React.FC<AnalyticsReportViewProps> = ({
  members,
  products,
  orders,
  sosAlerts,
  dailyLogs,
  salesSeries,
  onAddDailyLog,
  t,
}) => {
  const [logCategory, setLogCategory] = useState<DailyActivityLog['category']>('patroli');
  const [logSummary, setLogSummary] = useState('');
  const [logNote, setLogNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const totalRevenue = useMemo(
    () => salesSeries.reduce((sum, s) => sum + s.revenue, 0),
    [salesSeries]
  );
  const totalTrips = useMemo(
    () => salesSeries.reduce((sum, s) => sum + s.trips, 0),
    [salesSeries]
  );
  const totalOrders = useMemo(
    () => salesSeries.reduce((sum, s) => sum + s.orders, 0),
    [salesSeries]
  );
  const maxRevenue = useMemo(
    () => Math.max(1, ...salesSeries.map((s) => s.revenue)),
    [salesSeries]
  );
  const maxTrips = useMemo(
    () => Math.max(1, ...salesSeries.map((s) => s.trips)),
    [salesSeries]
  );

  const categorySales = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of products) {
      map[p.category] = (map[p.category] || 0) + p.price * p.soldCount;
    }
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [products]);

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logSummary.trim()) return;
    setSubmitting(true);
    try {
      await onAddDailyLog({
        category: logCategory,
        summary: logSummary.trim(),
        metricsNote: logNote.trim() || 'Tercatat Pengurus',
      });
      setLogSummary('');
      setLogNote('');
    } finally {
      setSubmitting(false);
    }
  };

  const exportMonthlyCsv = () => {
    const header = 'Bulan,Pendapatan_IDR,Jumlah_Order,Perjalanan_GPS\n';
    const rows = salesSeries
      .map((s) => `${s.month},${s.revenue},${s.orders},${s.trips}`)
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-bulanan-kpl-${new Date().toISOString().slice(0, 7)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
            Dasbor Analitik & Laporan Pengurus
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Tren penjualan pasar komunitas, telemetri perjalanan GPS, log aktivitas harian, dan laporan bulanan otomatis.
          </p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={exportMonthlyCsv}
            className="flex items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-xl bg-neutral-950 dark:bg-white px-3.5 py-2 text-xs font-bold text-white dark:text-neutral-950 hover:opacity-90"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t.printReport}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
          <div className="text-xs text-neutral-500">Total Omzet Pasar</div>
          <div className="mt-1 font-mono-tabular text-xl sm:text-2xl font-bold text-neutral-950 dark:text-white">
            {formatCurrencyIDR(totalRevenue)}
          </div>
          <div className="mt-1 text-xs text-neutral-500">
            {totalRevenue > 0 ? 'Akumulasi periode aktif' : 'Belum ada transaksi'}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
          <div className="text-xs text-neutral-500">Perjalanan GPS Terpantau</div>
          <div className="mt-1 font-mono-tabular text-xl sm:text-2xl font-bold text-neutral-950 dark:text-white">
            {totalTrips} Trip
          </div>
          <div className="mt-1 text-xs text-neutral-500">
            {members.filter((m) => m.tripStatus === 'on_trip').length} aktif sekarang
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
          <div className="text-xs text-neutral-500">Pesanan Pasar Komunitas</div>
          <div className="mt-1 font-mono-tabular text-xl sm:text-2xl font-bold text-neutral-950 dark:text-white">
            {totalOrders} Order
          </div>
          <div className="mt-1 text-xs text-neutral-500">{orders.length} transaksi terbaru</div>
        </div>

        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
          <div className="text-xs text-neutral-500">Penanganan Darurat SOS</div>
          <div className="mt-1 font-mono-tabular text-xl sm:text-2xl font-bold text-red-600 dark:text-red-400">
            {sosAlerts.length} Insiden
          </div>
          <div className="mt-1 text-xs text-neutral-500">
            {sosAlerts.length > 0
              ? `${sosAlerts.filter((s) => s.status === 'resolved').length} selesai ditangani`
              : 'Belum ada insiden'}
          </div>
        </div>
      </div>

      {/* Visual Sales & GPS Activity Trend Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-red-600" />
                <span>Tren Penjualan & Perjalanan Bulanan</span>
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Perbandingan pendapatan pasar komunitas (Merah) vs volume trip GPS (Kuning)
              </p>
            </div>
          </div>

          {salesSeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-neutral-500 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl">
              Belum ada data tren penjualan dan perjalanan bulanan.
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-3 items-end h-52 pt-4">
              {salesSeries.map((item) => {
                const revHeight = Math.max(12, Math.round((item.revenue / maxRevenue) * 100));
                const tripHeight = Math.max(12, Math.round((item.trips / maxTrips) * 100));
                return (
                  <div key={item.month} className="flex flex-col items-center gap-2 h-full justify-end">
                    <div className="w-full flex items-end justify-center gap-1.5 h-36">
                      <div
                        title={`Omzet ${item.month}: ${formatCurrencyIDR(item.revenue)}`}
                        style={{ height: `${revHeight}%` }}
                        className="w-4 sm:w-5 rounded-t-md bg-red-600 transition-all"
                      />
                      <div
                        title={`Trip GPS ${item.month}: ${item.trips}`}
                        style={{ height: `${tripHeight}%` }}
                        className="w-4 sm:w-5 rounded-t-md bg-amber-400 transition-all"
                      />
                    </div>
                    <div className="text-center">
                      <div className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
                        {item.month}
                      </div>
                      <div className="text-[10px] font-mono-tabular text-neutral-500">
                        {(item.revenue / 1000000).toFixed(1)}jt
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Automated Monthly Business Report Card */}
        <div className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-amber-500" />
                <span>{t.monthlyReport}</span>
              </h2>
              <span className="font-mono-tabular text-xs font-semibold text-neutral-500">
                {new Date().toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })}
              </span>
            </div>

            <div className="mt-4 space-y-3">
              {categorySales.length === 0 ? (
                <p className="text-xs text-neutral-500 py-4 text-center">
                  Belum ada penjualan produk per kategori.
                </p>
              ) : (
                categorySales.map(([cat, value]) => {
                  const topVal = categorySales[0]?.[1] || 1;
                  const pct = Math.round((value / topVal) * 100);
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold capitalize text-neutral-800 dark:text-neutral-200">
                          {cat}
                        </span>
                        <span className="font-mono-tabular font-semibold text-neutral-950 dark:text-white">
                          {formatCurrencyIDR(value)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                        <div className="h-full bg-neutral-950 dark:bg-amber-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 text-xs text-neutral-600 dark:text-neutral-400 space-y-1">
            <div className="flex justify-between">
              <span>Anggota Terverifikasi</span>
              <span className="font-mono-tabular font-bold text-neutral-950 dark:text-white">
                {members.filter((m) => m.verified).length} / {members.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Nilai Stok Inventaris Saat Ini</span>
              <span className="font-mono-tabular font-bold text-neutral-950 dark:text-white">
                {formatCurrencyIDR(products.reduce((s, p) => s + p.price * p.stock, 0))}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Pengurus Daily Activity Report Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleLogSubmit}
          className="lg:col-span-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4 no-print"
        >
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-red-600" />
            <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
              {t.dailyReport}
            </h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Kategori Aktivitas
            </label>
            <select
              value={logCategory}
              onChange={(e) => setLogCategory(e.target.value as any)}
              className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
            >
              <option value="patroli">Patroli & Pantauan Rute</option>
              <option value="sos_handled">Penanganan SOS</option>
              <option value="verifikasi">Verifikasi Anggota Baru</option>
              <option value="stok_pasar">Audit Stok & Kurir Pasar</option>
              <option value="koordinasi">Rapat & Koordinasi Korwil</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Ringkasan Kegiatan Harian
            </label>
            <textarea
              rows={3}
              required
              value={logSummary}
              onChange={(e) => setLogSummary(e.target.value)}
              placeholder="Catat aktivitas harian pengurus, pengawalan konvoi, atau pengecekan posko..."
              className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-600 dark:text-neutral-400 mb-1">
              Catatan Metrik / Lokasi
            </label>
            <input
              type="text"
              value={logNote}
              onChange={(e) => setLogNote(e.target.value)}
              placeholder="Contoh: 12 unit melintas lancar"
              className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-neutral-950 dark:bg-white py-2.5 text-sm font-bold text-white dark:text-neutral-950 hover:opacity-90"
          >
            <Plus className="w-4 h-4" />
            <span>{submitting ? 'Menyimpan...' : 'Catat Laporan Harian'}</span>
          </button>
        </form>

        <div className="lg:col-span-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-500" />
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Log Aktivitas Harian Pengurus
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-neutral-500">
              {dailyLogs.length} catatan
            </span>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {dailyLogs.map((log) => (
              <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-neutral-500">
                    <span className="font-bold text-red-600 dark:text-red-400">
                      {log.authorName}
                    </span>{' '}
                    · {log.korwil} · <span className="uppercase">{log.category}</span>
                  </div>
                  <p className="mt-1 text-sm text-neutral-900 dark:text-neutral-100">{log.summary}</p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    {log.metricsNote}
                  </div>
                  <div className="font-mono-tabular text-[11px] text-neutral-400">
                    {new Date(log.createdAt).toLocaleString('id-ID', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
