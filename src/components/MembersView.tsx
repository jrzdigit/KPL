import React, { useMemo, useState } from 'react';
import { Car, CheckCircle2, MessageSquare, Phone, Search, Shield } from 'lucide-react';
import { Member } from '../types';

interface MembersViewProps {
  members: Member[];
  onChatMember: (member: Member) => void;
  onOpenRegister: () => void;
}

export const MembersView: React.FC<MembersViewProps> = ({
  members,
  onChatMember,
  onOpenRegister,
}) => {
  const [search, setSearch] = useState('');
  const [korwilFilter, setKorwilFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'pengurus' | 'member'>('all');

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
            Pendataan Anggota Komunitas
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Basis data callsign, unit kendaraan, korwil, dan kontak darurat anggota terverifikasi.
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

              <h3 className="mt-2 font-display text-lg font-bold text-neutral-950 dark:text-white">
                {m.name}
              </h3>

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

            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <span className="text-[11px] font-mono-tabular text-neutral-500">
                Kecepatan: {m.speedKmh} km/j
              </span>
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
        ))}
      </div>
    </div>
  );
};
