import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  LocateFixed,
  MapPin,
  Navigation,
  ShieldAlert,
  X,
} from 'lucide-react';
import { Member, SosAlert } from '../types';
import {
  computeBearingDeg,
  estimateEtaMinutes,
  formatCompassDirection,
  formatDistance,
  haversineDistanceKm,
} from '../lib/geo';

export interface CompassTarget {
  id: string;
  label: string;
  sublabel?: string;
  lat: number;
  lng: number;
  kind: 'sos' | 'member' | 'custom';
}

interface CompassOverlayProps {
  open: boolean;
  onClose: () => void;
  userLat: number;
  userLng: number;
  userHeadingFallback: number;
  userSpeedKmh: number;
  activeSosAlerts: SosAlert[];
  members: Member[];
  target: CompassTarget | null;
  onChangeTarget: (target: CompassTarget) => void;
  isPickingOnMap: boolean;
  onTogglePickOnMap: () => void;
}

type OrientationPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported';

export const CompassOverlay: React.FC<CompassOverlayProps> = ({
  open,
  onClose,
  userLat,
  userLng,
  userHeadingFallback,
  userSpeedKmh,
  activeSosAlerts,
  members,
  target,
  onChangeTarget,
  isPickingOnMap,
  onTogglePickOnMap,
}) => {
  const [sensorHeading, setSensorHeading] = useState<number | null>(null);
  const [manualHeading, setManualHeading] = useState<number>(userHeadingFallback || 0);
  const [permState, setPermState] = useState<OrientationPermissionState>('unknown');
  const [customLatInput, setCustomLatInput] = useState<string>(
    target ? target.lat.toFixed(5) : '-6.99320'
  );
  const [customLngInput, setCustomLngInput] = useState<string>(
    target ? target.lng.toFixed(5) : '110.22840'
  );
  const smoothedHeadingRef = useRef<number | null>(null);

  useEffect(() => {
    if (target) {
      setCustomLatInput(target.lat.toFixed(5));
      setCustomLngInput(target.lng.toFixed(5));
    }
  }, [target?.lat, target?.lng, target?.id]);

  // Detect iOS DeviceOrientationEvent.requestPermission requirement
  useEffect(() => {
    if (!open) return;
    if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') {
      setPermState('unsupported');
      return;
    }
    const maybeReq = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
      .requestPermission;
    if (typeof maybeReq === 'function') {
      setPermState((prev) => (prev === 'granted' || prev === 'denied' ? prev : 'prompt'));
    } else {
      setPermState('granted');
    }
  }, [open]);

  // Listen to deviceorientationabsolute & deviceorientation when granted
  useEffect(() => {
    if (!open || permState !== 'granted') return;

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      const webkitHeading = (ev as DeviceOrientationEvent & { webkitCompassHeading?: number })
        .webkitCompassHeading;
      let rawHeading: number | null = null;

      if (typeof webkitHeading === 'number' && Number.isFinite(webkitHeading)) {
        rawHeading = webkitHeading;
      } else if (typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        const screenAngle =
          typeof window.screen?.orientation?.angle === 'number'
            ? window.screen.orientation.angle
            : 0;
        rawHeading = (360 - ev.alpha + screenAngle) % 360;
      }

      if (rawHeading === null) return;
      const normalized = ((rawHeading % 360) + 360) % 360;

      // Circular shortest-angle low-pass smoothing
      if (smoothedHeadingRef.current === null) {
        smoothedHeadingRef.current = normalized;
      } else {
        let diff = normalized - smoothedHeadingRef.current;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;
        smoothedHeadingRef.current = ((smoothedHeadingRef.current + diff * 0.28) % 360 + 360) % 360;
      }
      setSensorHeading(smoothedHeadingRef.current);
    };

    window.addEventListener('deviceorientationabsolute', handleOrientation as EventListener, true);
    window.addEventListener('deviceorientation', handleOrientation, true);

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleOrientation as EventListener, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [open, permState]);

  const requestOrientationPermission = async () => {
    try {
      const req = (
        DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<'granted' | 'denied'> }
      ).requestPermission;
      if (typeof req === 'function') {
        const res = await req();
        setPermState(res === 'granted' ? 'granted' : 'denied');
      } else {
        setPermState('granted');
      }
    } catch {
      setPermState('denied');
    }
  };

  const activeHeading = sensorHeading !== null ? sensorHeading : manualHeading;

  const telemetry = useMemo(() => {
    if (!target) return null;
    const distanceKm = haversineDistanceKm(userLat, userLng, target.lat, target.lng);
    const bearingDeg = computeBearingDeg(userLat, userLng, target.lat, target.lng);
    const etaMin = estimateEtaMinutes(distanceKm, userSpeedKmh);
    const relativeDeg = ((bearingDeg - activeHeading) % 360 + 360) % 360;
    const signedDelta = relativeDeg > 180 ? relativeDeg - 360 : relativeDeg;
    const aligned = Math.abs(signedDelta) <= 12;
    return {
      distanceKm,
      bearingDeg,
      etaMin,
      relativeDeg,
      signedDelta,
      aligned,
      targetDir: formatCompassDirection(bearingDeg),
      headingDir: formatCompassDirection(activeHeading),
    };
  }, [target, userLat, userLng, userSpeedKmh, activeHeading]);

  if (!open) return null;

  const applyCustomCoords = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(customLatInput);
    const lng = Number(customLngInput);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
    onChangeTarget({
      id: `custom-${lat.toFixed(4)}-${lng.toFixed(4)}`,
      label: 'Koordinat Tujuan',
      sublabel: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      lat,
      lng,
      kind: 'custom',
    });
  };

  return (
    <div className="absolute top-3 right-3 z-30 w-[calc(100%-1.5rem)] sm:w-[340px] max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl border border-[#EF1010]/60 bg-[#09090B]/95 text-white shadow-2xl backdrop-blur-md p-3.5 space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-neutral-800">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-[#FFE600] shrink-0" />
          <div>
            <div className="text-xs font-bold tracking-wide text-white">Mode Kompas Arah</div>
            <div className="text-[10px] text-neutral-400">
              {sensorHeading !== null
                ? 'Sensor Magnetometer Aktif'
                : 'Mode Kalibrasi / Heading GPS'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup Kompas"
          className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* iOS Sensor Permission Prompt */}
      {permState === 'prompt' && (
        <button
          type="button"
          onClick={requestOrientationPermission}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#FFE600] px-3 py-2 text-xs font-bold text-[#09090B] hover:bg-yellow-300"
        >
          <LocateFixed className="w-3.5 h-3.5" />
          <span>Aktifkan Sensor Kompas Perangkat</span>
        </button>
      )}

      {/* Compass Rose Dial */}
      {target && telemetry ? (
        <div className="flex flex-col items-center gap-2.5 py-1">
          <div className="relative h-44 w-44 flex items-center justify-center">
            {/* Fixed Top Lubber Triangle */}
            <div className="absolute -top-1 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[6px] border-r-[6px] border-t-[9px] border-l-transparent border-r-transparent border-t-amber-400" />

            {/* Rotating Compass Rose Bezel */}
            <svg
              viewBox="0 0 200 200"
              className="h-full w-full transition-transform duration-100 ease-out"
              style={{ transform: `rotate(${-activeHeading}deg)` }}
            >
              <circle
                cx="100"
                cy="100"
                r="92"
                fill="none"
                stroke={telemetry.aligned ? '#10B981' : '#3F3F46'}
                strokeWidth="3"
              />
              <circle
                cx="100"
                cy="100"
                r="74"
                fill="none"
                stroke="#27272A"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              {Array.from({ length: 24 }).map((_, idx) => {
                const angle = idx * 15;
                const isMajor = idx % 6 === 0;
                const r1 = isMajor ? 80 : 85;
                const r2 = 91;
                const rad = (angle * Math.PI) / 180;
                const x1 = 100 + r1 * Math.sin(rad);
                const y1 = 100 - r1 * Math.cos(rad);
                const x2 = 100 + r2 * Math.sin(rad);
                const y2 = 100 - r2 * Math.cos(rad);
                return (
                  <line
                    key={angle}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={angle === 0 ? '#DC2626' : isMajor ? '#FACC15' : '#52525B'}
                    strokeWidth={isMajor ? 2.5 : 1.2}
                  />
                );
              })}
              <text x="100" y="28" textAnchor="middle" fill="#EF4444" fontSize="13" fontWeight="800">
                U
              </text>
              <text x="174" y="104" textAnchor="middle" fill="#E4E4E7" fontSize="12" fontWeight="700">
                T
              </text>
              <text x="100" y="181" textAnchor="middle" fill="#E4E4E7" fontSize="12" fontWeight="700">
                S
              </text>
              <text x="26" y="104" textAnchor="middle" fill="#E4E4E7" fontSize="12" fontWeight="700">
                B
              </text>
            </svg>

            {/* Target Direction Needle (relative to device heading) */}
            <div
              className="absolute inset-0 flex items-center justify-center pointer-events-none transition-transform duration-100 ease-out"
              style={{ transform: `rotate(${telemetry.relativeDeg}deg)` }}
            >
              <div className="relative h-36 w-8 flex flex-col items-center justify-between">
                <div className="flex flex-col items-center">
                  <div
                    className={`w-0 h-0 border-l-[10px] border-r-[10px] border-b-[26px] border-l-transparent border-r-transparent ${
                      target.kind === 'sos' ? 'border-b-red-600' : 'border-b-amber-400'
                    }`}
                  />
                  <div
                    className={`w-1.5 h-10 ${
                      target.kind === 'sos' ? 'bg-red-600' : 'bg-amber-400'
                    }`}
                  />
                </div>
                <div className="w-1 h-8 bg-neutral-700 rounded-full" />
              </div>
            </div>

            {/* Center Telemetry Hub */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="h-16 w-16 rounded-full bg-neutral-900 border border-neutral-700 flex flex-col items-center justify-center shadow-lg">
                <span className="font-mono-tabular text-sm font-extrabold text-white leading-none">
                  {Math.round(telemetry.bearingDeg)}°
                </span>
                <span className="text-[10px] font-bold text-amber-400 mt-0.5">
                  {telemetry.targetDir.code}
                </span>
              </div>
            </div>
          </div>

          {/* Alignment Banner */}
          <div
            className={`w-full rounded-xl px-3 py-1.5 text-center text-[11px] font-bold ${
              telemetry.aligned
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-neutral-900 text-neutral-300 border border-neutral-800'
            }`}
          >
            {telemetry.aligned
              ? 'Sejajar Arah Tujuan — Lurus Terus'
              : telemetry.signedDelta > 0
              ? `Putar ${Math.round(telemetry.signedDelta)}° ke Kanan menuju tujuan`
              : `Putar ${Math.round(Math.abs(telemetry.signedDelta))}° ke Kiri menuju tujuan`}
          </div>

          {/* Numeric Readout Grid */}
          <div className="grid grid-cols-3 gap-2 w-full text-center">
            <div className="rounded-xl bg-neutral-900 border border-neutral-800 p-2">
              <div className="text-[10px] text-neutral-400">Jarak</div>
              <div className="font-mono-tabular text-xs font-bold text-white mt-0.5">
                {formatDistance(telemetry.distanceKm)}
              </div>
            </div>
            <div className="rounded-xl bg-neutral-900 border border-neutral-800 p-2">
              <div className="text-[10px] text-neutral-400">ETA</div>
              <div className="font-mono-tabular text-xs font-bold text-amber-400 mt-0.5">
                ~{telemetry.etaMin} mnt
              </div>
            </div>
            <div className="rounded-xl bg-neutral-900 border border-neutral-800 p-2">
              <div className="text-[10px] text-neutral-400">Heading</div>
              <div className="font-mono-tabular text-xs font-bold text-white mt-0.5">
                {Math.round(activeHeading)}° {telemetry.headingDir.code}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-800 bg-neutral-900 p-3 text-center text-xs text-neutral-400">
          Pilih tujuan SOS, anggota, atau ketuk peta untuk mengarahkan kompas.
        </div>
      )}

      {/* Desktop / Fallback Calibration Slider when magnetometer unavailable */}
      {sensorHeading === null && (
        <div className="space-y-1 pt-1 border-t border-neutral-800">
          <div className="flex items-center justify-between text-[10px] text-neutral-400">
            <span>Kalibrasi Orientasi Manual (Desktop)</span>
            <span className="font-mono-tabular text-white">{Math.round(manualHeading)}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={359}
            value={Math.round(manualHeading)}
            onChange={(e) => setManualHeading(Number(e.target.value))}
            className="w-full accent-amber-400 h-1.5"
          />
        </div>
      )}

      {/* Target Selection (SOS / Member / Pick on Map / Manual Coords) */}
      <div className="space-y-2 pt-2 border-t border-neutral-800">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-neutral-400">Target Arah Kompas</span>
          <button
            type="button"
            onClick={onTogglePickOnMap}
            className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
              isPickingOnMap
                ? 'bg-amber-400 text-neutral-950'
                : 'bg-neutral-800 text-neutral-200 hover:bg-neutral-700'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            <span>{isPickingOnMap ? 'Ketuk Peta...' : 'Pilih di Peta'}</span>
          </button>
        </div>

        {/* Active SOS Quick Targets */}
        {activeSosAlerts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {activeSosAlerts.map((sos) => {
              const selected = target?.id === `sos-${sos.id}`;
              return (
                <button
                  key={sos.id}
                  type="button"
                  onClick={() =>
                    onChangeTarget({
                      id: `sos-${sos.id}`,
                      label: `SOS ${sos.callsign}`,
                      sublabel: sos.memberName,
                      lat: sos.lat,
                      lng: sos.lng,
                      kind: 'sos',
                    })
                  }
                  className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold border transition-colors ${
                    selected
                      ? 'bg-red-600 border-red-500 text-white'
                      : 'bg-red-950/50 border-red-900 text-red-200 hover:bg-red-900/60'
                  }`}
                >
                  <ShieldAlert className="w-3 h-3 shrink-0" />
                  <span className="font-mono-tabular">{sos.callsign}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick Member Dropdown */}
        <div className="flex items-center gap-2">
          <Navigation className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <select
            aria-label="Pilih Anggota Tujuan Kompas"
            value={target?.kind === 'member' ? target.id : ''}
            onChange={(e) => {
              const m = members.find((item) => `member-${item.id}` === e.target.value);
              if (m) {
                onChangeTarget({
                  id: `member-${m.id}`,
                  label: m.callsign,
                  sublabel: m.name,
                  lat: m.lat,
                  lng: m.lng,
                  kind: 'member',
                });
              }
            }}
            className="w-full rounded-lg border border-neutral-800 bg-neutral-900 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="">Pilih posisi anggota sebagai tujuan...</option>
            {members.map((m) => (
              <option key={m.id} value={`member-${m.id}`}>
                {m.callsign} · {m.name} ({m.korwil})
              </option>
            ))}
          </select>
        </div>

        {/* Manual Coordinate Form */}
        <form onSubmit={applyCustomCoords} className="grid grid-cols-5 gap-1.5 items-center">
          <input
            type="text"
            aria-label="Latitude Tujuan"
            value={customLatInput}
            onChange={(e) => setCustomLatInput(e.target.value)}
            className="col-span-2 rounded-lg border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-[11px] font-mono-tabular text-white"
            placeholder="Lat"
          />
          <input
            type="text"
            aria-label="Longitude Tujuan"
            value={customLngInput}
            onChange={(e) => setCustomLngInput(e.target.value)}
            className="col-span-2 rounded-lg border border-neutral-800 bg-neutral-900 px-2 py-1.5 text-[11px] font-mono-tabular text-white"
            placeholder="Lng"
          />
          <button
            type="submit"
            aria-label="Set Koordinat"
            className="col-span-1 rounded-lg bg-white text-neutral-950 py-1.5 text-[11px] font-bold hover:bg-neutral-200 flex items-center justify-center"
          >
            <MapPin className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
