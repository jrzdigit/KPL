import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CheckCircle2, Compass, X } from 'lucide-react';
import { Member, Order, SosAlert } from '../types';
import { Dictionary } from '../i18n/translations';
import { formatDistance } from '../lib/geo';
import { CompassTarget } from './CompassOverlay';

export interface OsmResponderTrackItem {
  sosId: string;
  sosCallsign: string;
  sosLat: number;
  sosLng: number;
  memberId: string;
  memberName: string;
  callsign: string;
  lat: number;
  lng: number;
  speedKmh: number;
  distanceKm: number;
  etaMinutes: number;
}

interface InteractiveOsmMapProps {
  defaultCenter: { lat: number; lng: number };
  darkMode: boolean;
  members: Member[];
  responderByMemberId: Record<string, OsmResponderTrackItem>;
  responderTracks: OsmResponderTrackItem[];
  inTransitOrders: Order[];
  compassOpen: boolean;
  syncedCompassTarget: CompassTarget | null;
  userLat: number;
  userLng: number;
  focusTarget: { lat: number; lng: number } | null;
  isPickingOnMap: boolean;
  onPickCoordinate: (lat: number, lng: number) => void;
  selectedMember: Member | null;
  onSelectMember: (member: Member | null) => void;
  selectedMemberSos: SosAlert | null;
  onOpenCompassForMember: (member: Member) => void;
  onFocusMemberChat: (member: Member) => void;
  onRespondSos: (sosId: string) => Promise<void>;
  onResolveSos: (sosId: string) => Promise<void>;
  t: Dictionary;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createMemberMarkerIcon(
  member: Member,
  respondingInfo: OsmResponderTrackItem | undefined,
  darkMode: boolean
): L.DivIcon {
  const isSos = member.tripStatus === 'sos';
  const isOnTrip = member.tripStatus === 'on_trip';
  const heading = Number.isFinite(member.heading) ? Math.round(member.heading) : 0;

  let badgeClasses = darkMode
    ? 'bg-white text-neutral-950 border-neutral-950'
    : 'bg-neutral-950 text-white border-white';
  let stemColor = darkMode ? 'bg-white' : 'bg-neutral-900';

  if (isSos) {
    badgeClasses = 'bg-red-600 text-white border-yellow-300 ring-4 ring-red-500/40';
    stemColor = 'bg-red-600';
  } else if (respondingInfo) {
    badgeClasses = 'bg-amber-400 text-neutral-950 border-red-600 ring-2 ring-red-500/50';
  } else if (isOnTrip) {
    badgeClasses = 'bg-amber-400 text-neutral-950 border-neutral-950';
  }

  const iconSvg = isSos
    ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`
    : `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;transform:rotate(${heading}deg)"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>`;

  const etaBadge = respondingInfo
    ? `<span class="font-mono-tabular text-[10px] bg-red-600 text-white rounded px-1 whitespace-nowrap">ETA ${Math.round(
        respondingInfo.etaMinutes
      )}m</span>`
    : '';

  const html = `
    <div class="flex flex-col items-center cursor-pointer select-none">
      <div class="flex items-center gap-1.5 rounded-lg border-2 px-2 py-1 text-[11px] font-bold shadow-md ${badgeClasses}">
        ${iconSvg}
        <span class="font-mono-tabular whitespace-nowrap">${escapeHtml(member.callsign)}</span>
        ${etaBadge}
      </div>
      <div class="h-2 w-0.5 ${stemColor}"></div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'kpl-leaflet-pin',
    iconSize: [120, 38],
    iconAnchor: [60, 36],
  });
}

export const InteractiveOsmMap: React.FC<InteractiveOsmMapProps> = ({
  defaultCenter,
  darkMode,
  members,
  responderByMemberId,
  responderTracks,
  inTransitOrders,
  compassOpen,
  syncedCompassTarget,
  userLat,
  userLng,
  focusTarget,
  isPickingOnMap,
  onPickCoordinate,
  selectedMember,
  onSelectMember,
  selectedMemberSos,
  onOpenCompassForMember,
  onFocusMemberChat,
  onRespondSos,
  onResolveSos,
  t,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlaysRef = useRef<L.LayerGroup | null>(null);
  const hasFittedInitialRef = useRef(false);

  const isPickingRef = useRef(isPickingOnMap);
  const onPickRef = useRef(onPickCoordinate);
  const onSelectMemberRef = useRef(onSelectMember);

  useEffect(() => {
    isPickingRef.current = isPickingOnMap;
    onPickRef.current = onPickCoordinate;
    onSelectMemberRef.current = onSelectMember;
  }, [isPickingOnMap, onPickCoordinate, onSelectMember]);

  // Initialize Leaflet Map instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [defaultCenter.lat, defaultCenter.lng],
      zoom: 7,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    const overlays = L.layerGroup().addTo(map);
    overlaysRef.current = overlays;
    mapRef.current = map;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (isPickingRef.current) {
        onPickRef.current(ev.latlng.lat, ev.latlng.lng);
      } else {
        onSelectMemberRef.current(null);
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(el);

    setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlaysRef.current = null;
      hasFittedInitialRef.current = false;
    };
  }, [defaultCenter.lat, defaultCenter.lng]);

  // Sync map cursor when picking coordinate for Compass
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = isPickingOnMap ? 'crosshair' : '';
  }, [isPickingOnMap]);

  // Update Street Map Tile Layer (Carto Voyager / Dark Matter with automatic OpenStreetMap fallback)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const primaryUrl = darkMode
      ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
      : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';

    let fallbackApplied = false;
    const layer = L.tileLayer(primaryUrl, {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    });

    layer.on('tileerror', () => {
      if (fallbackApplied || !mapRef.current) return;
      fallbackApplied = true;
      if (tileLayerRef.current) {
        mapRef.current.removeLayer(tileLayerRef.current);
      }
      const osmLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      });
      osmLayer.addTo(mapRef.current);
      tileLayerRef.current = osmLayer;
    });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [darkMode]);

  // Pan/zoom on explicit focusTarget
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.setView([focusTarget.lat, focusTarget.lng], 12, { animate: true });
  }, [focusTarget]);

  // Sync Markers & Route Polylines
  useEffect(() => {
    const map = mapRef.current;
    const overlays = overlaysRef.current;
    if (!map || !overlays) return;

    overlays.clearLayers();

    // Responder -> SOS routes
    for (const tr of responderTracks) {
      L.polyline(
        [
          [tr.lat, tr.lng],
          [tr.sosLat, tr.sosLng],
        ],
        {
          color: '#EAB308',
          weight: 3.5,
          opacity: 0.95,
          dashArray: '8 6',
        }
      ).addTo(overlays);
    }

    // Active Compass target vector
    if (compassOpen && syncedCompassTarget) {
      L.polyline(
        [
          [userLat, userLng],
          [syncedCompassTarget.lat, syncedCompassTarget.lng],
        ],
        {
          color: syncedCompassTarget.kind === 'sos' ? '#DC2626' : '#38BDF8',
          weight: 2.5,
          opacity: 0.85,
          dashArray: '6 6',
        }
      ).addTo(overlays);
    }

    // Custom compass target marker
    if (compassOpen && syncedCompassTarget?.kind === 'custom') {
      const targetIcon = L.divIcon({
        html: `<div class="rounded-lg border-2 border-white bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-lg whitespace-nowrap">Tujuan Kompas</div>`,
        className: 'kpl-leaflet-pin',
        iconSize: [110, 26],
        iconAnchor: [55, 13],
      });
      L.marker([syncedCompassTarget.lat, syncedCompassTarget.lng], {
        icon: targetIcon,
        zIndexOffset: 980,
      }).addTo(overlays);
    }

    // Member markers
    const validCoords: [number, number][] = [];
    for (const member of members) {
      if (!Number.isFinite(member.lat) || !Number.isFinite(member.lng)) continue;
      validCoords.push([member.lat, member.lng]);

      const marker = L.marker([member.lat, member.lng], {
        icon: createMemberMarkerIcon(member, responderByMemberId[member.id], darkMode),
        zIndexOffset:
          member.tripStatus === 'sos'
            ? 1000
            : responderByMemberId[member.id]
            ? 950
            : selectedMember?.id === member.id
            ? 900
            : 100,
      });

      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        onSelectMemberRef.current(member);
      });

      marker.addTo(overlays);
    }

    // In-transit order markers
    for (const ord of inTransitOrders) {
      if (!Number.isFinite(ord.courierLat) || !Number.isFinite(ord.courierLng)) continue;
      const pkgIcon = L.divIcon({
        html: `<div class="flex items-center gap-1 rounded-md border border-neutral-950 bg-white px-2 py-0.5 text-[10px] font-bold text-neutral-950 shadow whitespace-nowrap"><span class="font-mono-tabular">${escapeHtml(
          ord.orderNumber
        )}</span></div>`,
        className: 'kpl-leaflet-pin',
        iconSize: [96, 24],
        iconAnchor: [48, 12],
      });
      L.marker([ord.courierLat, ord.courierLng], { icon: pkgIcon }).addTo(overlays);
    }

    if (!hasFittedInitialRef.current && validCoords.length > 0 && !focusTarget) {
      hasFittedInitialRef.current = true;
      if (validCoords.length === 1) {
        map.setView(validCoords[0], 11);
      } else {
        map.fitBounds(L.latLngBounds(validCoords), { padding: [48, 48], maxZoom: 12 });
      }
    }
  }, [
    members,
    responderByMemberId,
    responderTracks,
    inTransitOrders,
    compassOpen,
    syncedCompassTarget,
    userLat,
    userLng,
    darkMode,
    selectedMember?.id,
    focusTarget,
  ]);

  return (
    <div className="relative h-full w-full isolate z-0">
      <div ref={containerRef} className="h-full w-full z-0" />

      {selectedMember && (
        <div className="absolute bottom-3 left-3 right-16 sm:right-auto sm:w-[340px] z-20 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-900/95 p-3.5 shadow-2xl backdrop-blur-md text-neutral-900 dark:text-white">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-mono-tabular font-bold text-red-600 dark:text-red-400">
                {selectedMember.callsign} · {selectedMember.korwil}
              </div>
              <div className="text-sm font-bold text-neutral-950 dark:text-white mt-0.5 truncate">
                {selectedMember.name}
              </div>
              <div className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 truncate">
                {selectedMember.vehicle} ({selectedMember.plateNumber})
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectMember(null)}
              aria-label="Tutup detail anggota"
              className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs space-y-1">
            <div>
              <span className="font-semibold">Rute:</span> {selectedMember.routeName}
            </div>
            <div>
              <span className="font-semibold">Tujuan:</span> {selectedMember.destination}
            </div>
            <div className="font-mono-tabular">
              Kecepatan: {selectedMember.speedKmh} km/j · Baterai: {selectedMember.batteryPct}%
            </div>
            {responderByMemberId[selectedMember.id] && (
              <div className="font-semibold text-red-600 dark:text-red-400">
                Menuju SOS {responderByMemberId[selectedMember.id].sosCallsign} · ETA{' '}
                {responderByMemberId[selectedMember.id].etaMinutes} menit (
                {formatDistance(responderByMemberId[selectedMember.id].distanceKm)})
              </div>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onFocusMemberChat(selectedMember)}
              className="rounded-md bg-neutral-950 dark:bg-white px-2.5 py-1.5 text-xs font-semibold text-white dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-200"
            >
              Chat Anggota
            </button>
            <button
              type="button"
              onClick={() => onOpenCompassForMember(selectedMember)}
              className="flex items-center gap-1 rounded-md bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-amber-300"
            >
              <Compass className="w-3 h-3" />
              <span>Kompas</span>
            </button>
            {selectedMemberSos && (
              <>
                <button
                  type="button"
                  onClick={() => onRespondSos(selectedMemberSos.id)}
                  className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                >
                  {t.sosRespond}
                </button>
                <button
                  type="button"
                  onClick={() => onResolveSos(selectedMemberSos.id)}
                  className="flex items-center gap-1 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-2.5 py-1.5 text-xs font-semibold text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-700"
                >
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>{t.sosResolve}</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
