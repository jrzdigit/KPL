import React, { useState } from 'react';
import { AlertTriangle, MapPin, ShieldAlert, X } from 'lucide-react';
import { SosCategory } from '../types';
import { Dictionary } from '../i18n/translations';

interface SosModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: { category: SosCategory; message: string; lat?: number; lng?: number }) => Promise<void>;
  currentLat?: number;
  currentLng?: number;
  t: Dictionary;
}

const CATEGORIES: { id: SosCategory; label: string }[] = [
  { id: 'engine_breakdown', label: 'Mogok Mesin / Kelistrikan' },
  { id: 'flat_tire', label: 'Ban Bocor / Pecah Ban' },
  { id: 'accident', label: 'Kecelakaan / Insiden Jalan' },
  { id: 'out_of_fuel', label: 'Kehabisan BBM' },
  { id: 'weather_hazard', label: 'Banjir / Longsor / Pohon Tumbang' },
  { id: 'security', label: 'Gangguan Keamanan' },
];

export const SosModal: React.FC<SosModalProps> = ({
  open,
  onClose,
  onSubmit,
  currentLat,
  currentLng,
  t,
}) => {
  const [category, setCategory] = useState<SosCategory>('engine_breakdown');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({
        category,
        message: message.trim() || 'Mengalami kendala perjalanan, mohon bantuan anggota terdekat.',
        lat: currentLat,
        lng: currentLng,
      });
      setMessage('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-red-600/40 bg-white dark:bg-neutral-900 shadow-2xl overflow-hidden">
        <div className="bg-red-600 px-6 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5" />
            <h2 className="font-display text-lg font-bold">{t.sosTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-red-700 transition-colors"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-sm text-neutral-600 dark:text-neutral-300">{t.sosSubtitle}</p>

          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-200 font-mono-tabular">
            <MapPin className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Koordinat GPS Terkunci:{' '}
              {currentLat && currentLng
                ? `${currentLat.toFixed(5)}, ${currentLng.toFixed(5)}`
                : 'Menggunakan titik GPS terakhir'}
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2">
              Jenis Kendala di Jalan
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`text-left rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                    category === cat.id
                      ? 'border-red-600 bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-200'
                      : 'border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
              Detail Kondisi & Kebutuhan Bantuan
            </label>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Contoh: Alternator bermasalah di bahu jalan tol KM 72 arah Bandung, butuh bantuan jumper aki atau towing."
              className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2.5 text-sm text-neutral-950 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-neutral-200 dark:border-neutral-700 px-4 py-2.5 text-sm font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-50"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>{submitting ? 'Mengirim Sinyal...' : t.sosSubmit}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
