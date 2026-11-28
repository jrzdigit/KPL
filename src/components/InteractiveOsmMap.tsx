import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Check, CheckCircle2, Compass, Copy, ExternalLink, Phone, X } from 'lucide-react';
import { GpsMapMode, Member, Order, SosAlert } from '../types';
import { Dictionary } from '../i18n/translations';
import { formatDistance } from '../lib/geo';
import { buildWhatsappUrl, copyWhatsappText, formatWhatsappDisplay } from '../lib/whatsapp';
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
  mapMode: GpsMapMode;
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
  const displayName = member.name?.trim() || member.callsign;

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
    : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>`;

  const etaBadge = respondingInfo
    ? `<span class="font-mono-tabular text-[10px] bg-red-600 text-white rounded px-1 whitespace-nowrap">ETA ${Math.round(
        respondingInfo.etaMinutes
      )}m</span>`
    : '';

  const html = `
    <div class="flex flex-col items-center cursor-pointer select-none">
      <div class="flex items-center gap-1.5 rounded-lg border-2 px-2 py-1 text-[11px] font-bold shadow-md ${badgeClasses}">
        ${iconSvg}
        <span class="whitespace-nowrap max-w-[150px] truncate">${escapeHtml(displayName)}</span>
        ${etaBadge}
      </div>
      <div class="h-2 w-0.5 ${stemColor}"></div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'kpl-leaflet-pin',
    iconSize: [180, 40],
    iconAnchor: [90, 38],
  });
}

export const InteractiveOsmMap: React.FC<InteractiveOsmMapProps> = ({
  defaultCenter,
  darkMode,
  mapMode,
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
  const tileGroupRef = useRef<L.LayerGroup | null>(null);
  const overlaysRef = useRef<L.LayerGroup | null>(null);
  const hasFittedInitialRef = useRef(false);

  const [copiedWaId, setCopiedWaId] = useState<string | null>(null);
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

    const tileGroup = L.layerGroup().addTo(map);
    tileGroupRef.current = tileGroup;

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
      tileGroupRef.current = null;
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

  // Update Map Tile Layers based on selected GPS Map Mode (roadmap | satellite | hybrid | terrain)
  useEffect(() => {
    const map = mapRef.current;
    const tileGroup = tileGroupRef.current;
    if (!map || !tileGroup) return;

    tileGroup.clearLayers();
    let fallbackApplied = false;

    if (mapMode === 'satellite' || mapMode === 'hybrid') {
      const imageryLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          attribution: 'Tiles &copy; Esri &mdash; Maxar, Earthstar Geographics',
        }
      );
      imageryLayer.addTo(tileGroup);

      if (mapMode === 'hybrid') {
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 19,
            opacity: 0.85,
          }
        ).addTo(tileGroup);
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 19,
          }
        ).addTo(tileGroup);
      }
      return;
    }

    if (mapMode === 'terrain') {
      const topoLayer = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
        attribution: 'Map data: &copy; OpenStreetMap contributors, SRTM | Style: &copy; OpenTopoMap',
      });
      topoLayer.on('tileerror', () => {
        if (fallbackApplied || !tileGroupRef.current) return;
        fallbackApplied = true;
        tileGroupRef.current.clearLayers();
        L.tileLayer(
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
          {
            maxZoom: 19,
            attribution: 'Tiles &copy; Esri',
          }
        ).addTo(tileGroupRef.current);
      });
      topoLayer.addTo(tileGroup);
      return;
    }

    // Default: 'roadmap' (Keyless OpenStreetMap primary with Esri World Street Map fallback)
    const roadLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    });

    roadLayer.on('tileerror', () => {
      if (fallbackApplied || !tileGroupRef.current) return;
      fallbackApplied = true;
      tileGroupRef.current.clearLayers();
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          attribution: 'Tiles &copy; Esri',
        }
      ).addTo(tileGroupRef.current);
    });

    roadLayer.addTo(tileGroup);
  }, [mapMode]);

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
      <div
        ref={containerRef}
        className={`h-full w-full z-0 ${darkMode && mapMode === 'roadmap' ? 'kpl-leaflet-dark' : ''}`}
      />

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

          <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs space-y-1.5">
            {(() => {
              const waDisplay = formatWhatsappDisplay(selectedMember.phone);
              const waUrl = buildWhatsappUrl(selectedMember.phone);
              return (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/40 p-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                      <Phone className="w-3 h-3 shrink-0" />
                      <span>WhatsApp Terdaftar</span>
                    </span>
                    <div className="flex items-center gap-1">
                      {selectedMember.phone?.trim() && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyWhatsappText(selectedMember.phone);
                            if (ok) {
                              setCopiedWaId(selectedMember.id);
                              setTimeout(() => setCopiedWaId((curr) => (curr === selectedMember.id ? null : curr)), 2000);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded bg-white dark:bg-neutral-900 border border-emerald-200 dark:border-emerald-800 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
                        >
                          {copiedWaId === selectedMember.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedWaId === selectedMember.id ? 'Disalin' : 'Salin'}</span>
                        </button>
                      )}
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700"
                        >
                          <span>WA</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="font-semibold text-neutral-950 dark:text-white truncate">
                    {selectedMember.name}
                  </div>
                  <div className="font-mono-tabular text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {waDisplay}
                  </div>
                </div>
              );
            })()}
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
