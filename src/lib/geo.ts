export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function estimateEtaMinutes(distanceKm: number, speedKmh: number): number {
  if (distanceKm <= 0.15) return 1;
  const effectiveSpeed = speedKmh >= 12 ? speedKmh : 45;
  return Math.max(1, Math.round((distanceKm / effectiveSpeed) * 60));
}

export function computeBearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const dLambda = toRadians(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return ((toDegrees(Math.atan2(y, x)) % 360) + 360) % 360;
}

const COMPASS_SECTORS = [
  { code: 'U', label: 'Utara' },
  { code: 'TL', label: 'Timur Laut' },
  { code: 'T', label: 'Timur' },
  { code: 'TG', label: 'Tenggara' },
  { code: 'S', label: 'Selatan' },
  { code: 'BD', label: 'Barat Daya' },
  { code: 'B', label: 'Barat' },
  { code: 'BL', label: 'Barat Laut' },
];

export function formatCompassDirection(deg: number): { code: string; label: string } {
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return COMPASS_SECTORS[idx];
}

export function formatDistance(km: number): string {
  if (!Number.isFinite(km)) return '-';
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
}
