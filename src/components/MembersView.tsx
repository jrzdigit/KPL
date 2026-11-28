import React, { useMemo, useState } from 'react';
import {
  Car,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageSquare,
  Phone,
  Search,
  Shield,
  X,
} from 'lucide-react';
import { Member } from '../types';
import { buildWhatsappUrl, copyWhatsappText, formatWhatsappDisplay } from '../lib/whatsapp';
import { PullToRefresh } from './PullToRefresh';

interface MembersViewProps {
  members: Member[];
  onChatMember: (member: Member) => void;
  onOpenRegister: () => void;
  onRefresh?: () => Promise<void>;
}

export const MembersView: React.FC<MembersViewProps> = ({
  members,
  onChatMember,
  onOpenRegister,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [korwilFilter, setKorwilFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'pengurus' | 'member'>('all');
  const [activeMember, setActiveMember] = useState<Member | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const korwils = useMemo(
    () => Array.from(new Set(members.map((m) => m.korwil))).sort(),
    [members]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (korwilFilter !== 'all' && m.korwil !== korwilFilter) return false;
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (
        q &&
        !m.name.toLowerCase().includes(q) &&
        !m.callsign.toLowerCase().includes(q) &&
        !m.vehicle.toLowerCase().includes(q) &&
        !m.plateNumber.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [members, search, korwilFilter, roleFilter]);

  const activeWaUrl = activeMember ? buildWhatsappUrl(activeMember.phone) : null;

  return (
    <PullToRefresh onRefresh={onRefresh}>
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
            Pendataan Anggota Komunitas
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Basis data callsign, unit kendaraan, korwil, dan kontak anggota terverifikasi. Tekan nama anggota untuk melihat nomor WhatsApp terdaftar.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenRegister}
          className="rounded-xl bg-neutral-950 dark:bg-white px-4 py-2.5 text-xs font-bold text-white dark:text-neutral-950 hover:opacity-90 whitespace-nowrap min-h-[42px]"
        >
          + Daftarkan Anggota Baru
        </button>
      </div>

      <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-6 relative">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, callsign (KPL-001), kendaraan, atau plat nomor..."
            className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 pl-9 pr-3 py-2 text-sm text-neutral-950 dark:text-white"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={korwilFilter}
            onChange={(e) => setKorwilFilter(e.target.value)}
            className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
          >
            <option value="all">Semua Korwil</option>
            {korwils.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as any)}
            className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
          >
            <option value="all">Semua Peran</option>
            <option value="admin">Admin Pusat</option>
            <option value="pengurus">Pengurus Korwil</option>
            <option value="member">Anggota</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((m) => (
          <div
            key={m.id}
            className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono-tabular font-bold text-red-600 dark:text-red-400">
                  {m.callsign} · {m.korwil}
                </span>
                <span className="flex items-center gap-1 font-semibold text-neutral-600 dark:text-neutral-300">
                  {m.verified && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                  <span>
                    {m.role === 'admin' ? 'Admin' : m.role === 'pengurus' ? 'Pengurus' : 'Anggota'}
                  </span>
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCopiedPhone(false);
                  setActiveMember(m);
                }}
                className="mt-2 text-left font-display text-lg font-bold text-neutral-950 dark:text-white hover:text-[#EF1010] dark:hover:text-[#FFE600] underline-offset-4 hover:underline transition-colors"
                title="Tekan untuk melihat data nama & nomor WhatsApp terdaftar"
              >
                {m.name}
              </button>

              <div className="mt-3 space-y-1.5 text-xs text-neutral-600 dark:text-neutral-400">
                <div className="flex items-center gap-2">
                  <Car className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>
                    {m.vehicle} · <span className="font-mono-tabular font-semibold">{m.plateNumber}</span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Shield className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                  <span>Posisi: {m.routeName}</span>
                </div>
                {m.emergencyContact && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-red-500 shrink-0" />
                    <span className="font-mono-tabular">Darurat: {m.emergencyContact}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono-tabular text-neutral-500">
                Kecepatan: {m.speedKmh} km/j
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCopiedPhone(false);
                    setActiveMember(m);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70"
                >
                  <Phone className="w-3 h-3" />
                  <span>No. WA</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChatMember(m)}
                  className="flex items-center gap-1.5 rounded-lg bg-neutral-950 dark:bg-white px-3 py-1.5 text-xs font-semibold text-white dark:text-neutral-950 hover:opacity-90"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Chat E2EE</span>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal Info Nama & Nomor WhatsApp Terdaftar */}
      {activeMember && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={() => setActiveMember(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-3">
              <div>
                <div className="font-mono-tabular text-xs font-bold text-[#EF1010]">
                  {activeMember.callsign} · {activeMember.korwil}
                </div>
                <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white mt-0.5">
                  Data Member Terdaftar
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveMember(null)}
                aria-label="Tutup data member"
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-3">
                <div className="text-[11px] font-semibold text-neutral-500">
                  Nama Lengkap Terdaftar
                </div>
                <div className="mt-0.5 text-base font-bold text-neutral-950 dark:text-white">
                  {activeMember.name}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/40 p-3 space-y-2">
                <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  No. WhatsApp Terdaftar
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                    {formatWhatsappDisplay(activeMember.phone)}
                  </span>
                  {activeMember.phone?.trim() && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyWhatsappText(activeMember.phone);
                        if (ok) {
                          setCopiedPhone(true);
                          setTimeout(() => setCopiedPhone(false), 2000);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-neutral-900 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                    >
                      {copiedPhone ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPhone ? 'Disalin' : 'Salin'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-1">
                <div>
                  <span className="font-semibold">Unit Kendaraan:</span> {activeMember.vehicle} ({activeMember.plateNumber})
                </div>
                {activeMember.emergencyContact && (
                  <div>
                    <span className="font-semibold">Kontak Darurat:</span>{' '}
                    <span className="font-mono-tabular">{activeMember.emergencyContact}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {activeWaUrl && (
                <a
                  href={activeWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 transition-colors"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Hubungi WhatsApp</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = activeMember;
                  setActiveMember(null);
                  onChatMember(target);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-neutral-950 dark:bg-white py-2.5 text-xs font-bold text-white dark:text-neutral-950 hover:opacity-90"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Chat Aplikasi</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </PullToRefresh>
  );
};
