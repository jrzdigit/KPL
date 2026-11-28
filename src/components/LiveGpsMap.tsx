import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  Polyline,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Map as MapIcon,
  Mountain,
  Navigation,
  Package,
  Phone,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react';
import { GpsMapMode, Member, Order, SosAlert } from '../types';
import { Dictionary } from '../i18n/translations';
import { estimateEtaMinutes, formatDistance, haversineDistanceKm } from '../lib/geo';
import { buildWhatsappUrl, copyWhatsappText, formatWhatsappDisplay } from '../lib/whatsapp';
import { CompassOverlay, CompassTarget } from './CompassOverlay';
import { InteractiveOsmMap } from './InteractiveOsmMap';

interface LiveGpsMapProps {
  mapsApiKey: string;
  isOnline: boolean;
  darkMode: boolean;
  members: Member[];
  sosAlerts: SosAlert[];
  orders: Order[];
  currentUser: Member | null;
  sosHudOpen: boolean;
  onCloseSosHud: () => void;
  compassOpen: boolean;
  onOpenCompass: () => void;
  onCloseCompass: () => void;
  onRespondSos: (sosId: string) => Promise<void>;
  onResolveSos: (sosId: string) => Promise<void>;
  onFocusMemberChat: (member: Member) => void;
  t: Dictionary;
}

const DEFAULT_CENTER = { lat: -6.9147, lng: 109.12 };

type AdvancedMarkerRefInstance = NonNullable<ReturnType<typeof useAdvancedMarkerRef>[1]>;

interface ResponderTrackItem {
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

interface MemberMarkerProps {
  member: Member;
  isSelected: boolean;
  respondingInfo?: ResponderTrackItem;
  onSelect: (member: Member, anchor: AdvancedMarkerRefInstance) => void;
}

const MemberAdvancedMarker: React.FC<MemberMarkerProps> = ({
  member,
  isSelected,
  respondingInfo,
  onSelect,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const pinStyle =
    member.tripStatus === 'sos'
      ? 'bg-red-600 text-white border-yellow-300 ring-4 ring-red-500/40'
      : respondingInfo
      ? 'bg-amber-400 text-neutral-950 border-red-600 ring-2 ring-red-500/50'
      : member.tripStatus === 'on_trip'
      ? 'bg-amber-400 text-neutral-950 border-neutral-950'
      : 'bg-neutral-950 text-white border-white dark:bg-white dark:text-neutral-950 dark:border-neutral-950';

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: member.lat, lng: member.lng }}
      zIndex={member.tripStatus === 'sos' ? 1000 : respondingInfo ? 950 : isSelected ? 900 : 100}
      onClick={() => {
        if (marker) onSelect(member, marker);
      }}
    >
      <div className="flex flex-col items-center cursor-pointer select-none group">
        <div
          className={`flex items-center gap-1.5 rounded-lg border-2 px-2 py-1 text-[11px] font-bold shadow-md transition-transform group-hover:scale-105 ${pinStyle}`}
        >
          {member.tripStatus === 'sos' ? (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Car className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="whitespace-nowrap max-w-[160px] truncate">
            {member.name?.trim() || member.callsign}
          </span>
          {respondingInfo && (
            <span className="font-mono-tabular text-[10px] bg-red-600 text-white rounded px-1 py-0.25 whitespace-nowrap">
              ETA {respondingInfo.etaMinutes}m
            </span>
          )}
        </div>
        <div
          className={`h-2 w-0.5 ${
            member.tripStatus === 'sos' ? 'bg-red-600' : 'bg-neutral-900 dark:bg-white'
          }`}
        />
      </div>
    </AdvancedMarker>
  );
};

function MapLoadingMonitor({
  onFailed,
  children,
}: {
  onFailed: () => void;
  children: React.ReactNode;
}) {
  const isLoaded = useApiIsLoaded();
  const status = useApiLoadingStatus();

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onFailed();
    }
  }, [status, onFailed]);

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return null;
  }

  return (
    <div className="relative h-full min-h-[380px] w-full" style={{ width: '100%', height: '100%' }}>
      {!isLoaded && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-neutral-100/90 dark:bg-neutral-900/90 pointer-events-none">
          <div className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
            Memuat Peta GPS Real-Time...
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

function MapFocusController({
  focusTarget,
  mapMode,
}: {
  focusTarget: { lat: number; lng: number } | null;
  mapMode: GpsMapMode;
}) {
  const map = useMap();

  useEffect(() => {
    if (map && focusTarget) {
      map.panTo(focusTarget);
      map.setZoom(11);
    }
  }, [map, focusTarget]);

  useEffect(() => {
    if (map) {
      map.setMapTypeId(mapMode);
    }
  }, [map, mapMode]);

  return null;
}

export const LiveGpsMap: React.FC<LiveGpsMapProps> = ({
  mapsApiKey,
  isOnline,
  darkMode,
  members,
  sosAlerts,
  orders,
  currentUser,
  sosHudOpen,
  onCloseSosHud,
  compassOpen,
  onOpenCompass,
  onCloseCompass,
  onRespondSos,
  onResolveSos,
  onFocusMemberChat,
  t,
}) => {
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [selectedAnchor, setSelectedAnchor] = useState<AdvancedMarkerRefInstance | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [mapsFailed, setMapsFailed] = useState(false);
  const [mapMode, setMapMode] = useState<GpsMapMode>('roadmap');
  const [copiedWaId, setCopiedWaId] = useState<string | null>(null);

  const gpsModeOptions: {
    id: GpsMapMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'roadmap', label: 'Jalan', icon: MapIcon },
    { id: 'satellite', label: 'Satelit', icon: Globe },
    { id: 'hybrid', label: 'Hibrid', icon: Layers },
    { id: 'terrain', label: 'Medan', icon: Mountain },
  ];

  useEffect(() => {
    setMapsFailed(false);
  }, [mapsApiKey]);

  const handleMapsFailed = useCallback(() => {
    setMapsFailed(true);
  }, []);

  // Compass Mode Overlay state
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);
  const [compassTarget, setCompassTarget] = useState<CompassTarget | null>(null);
  const [browserCoords, setBrowserCoords] = useState<{ lat: number; lng: number; heading?: number; speedKmh?: number } | null>(null);

  const activeSosAlerts = useMemo(
    () => sosAlerts.filter((s) => s.status !== 'resolved'),
    [sosAlerts]
  );

  // Watch local device coords while Compass Mode is open for highest directional precision
  useEffect(() => {
    if (!compassOpen || typeof navigator === 'undefined' || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setBrowserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading: typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) ? pos.coords.heading : undefined,
          speedKmh: typeof pos.coords.speed === 'number' && pos.coords.speed >= 0 ? Math.round(pos.coords.speed * 3.6) : undefined,
        });
      },
      () => {
        // Fallback smoothly to currentUser or default center
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [compassOpen]);

  // Default Compass target to first active SOS if not already selected
  useEffect(() => {
    if (compassOpen && !compassTarget && activeSosAlerts.length > 0) {
      const sos = activeSosAlerts[0];
      setCompassTarget({
        id: `sos-${sos.id}`,
        label: `SOS ${sos.callsign}`,
        sublabel: sos.memberName,
        lat: sos.lat,
        lng: sos.lng,
        kind: 'sos',
      });
    }
  }, [compassOpen, compassTarget, activeSosAlerts]);

  // Keep member-based or SOS-based compass target synced with live coordinates
  const syncedCompassTarget = useMemo(() => {
    if (!compassTarget) return null;
    if (compassTarget.kind === 'sos') {
      const sosId = compassTarget.id.replace(/^sos-/, '');
      const liveSos = activeSosAlerts.find((s) => s.id === sosId);
      if (liveSos) {
        return { ...compassTarget, lat: liveSos.lat, lng: liveSos.lng };
      }
    }
    if (compassTarget.kind === 'member') {
      const memId = compassTarget.id.replace(/^member-/, '');
      const liveMem = members.find((m) => m.id === memId);
      if (liveMem) {
        return { ...compassTarget, lat: liveMem.lat, lng: liveMem.lng };
      }
    }
    return compassTarget;
  }, [compassTarget, activeSosAlerts, members]);

  const userLat = browserCoords?.lat ?? currentUser?.lat ?? members[0]?.lat ?? DEFAULT_CENTER.lat;
  const userLng = browserCoords?.lng ?? currentUser?.lng ?? members[0]?.lng ?? DEFAULT_CENTER.lng;
  const userHeadingFallback = browserCoords?.heading ?? currentUser?.heading ?? 0;
  const userSpeedKmh = browserCoords?.speedKmh ?? currentUser?.speedKmh ?? 45;

  // Build real-time responder tracking list with live Haversine distance & ETA
  const responderTracks = useMemo<ResponderTrackItem[]>(() => {
    const tracks: ResponderTrackItem[] = [];
    for (const sos of activeSosAlerts) {
      for (const r of sos.responders) {
        const liveMem = members.find((m) => m.id === r.memberId);
        const lat = liveMem?.lat ?? r.lat;
        const lng = liveMem?.lng ?? r.lng;
        if (typeof lat !== 'number' || typeof lng !== 'number') continue;
        const speedKmh = liveMem?.speedKmh ?? r.speedKmh ?? 45;
        const distanceKm = haversineDistanceKm(lat, lng, sos.lat, sos.lng);
        const etaMinutes = estimateEtaMinutes(distanceKm, speedKmh);
        tracks.push({
          sosId: sos.id,
          sosCallsign: sos.callsign,
          sosLat: sos.lat,
          sosLng: sos.lng,
          memberId: r.memberId,
          memberName: liveMem?.name ?? r.memberName,
          callsign: liveMem?.callsign ?? r.callsign,
          lat,
          lng,
          speedKmh,
          distanceKm,
          etaMinutes,
        });
      }
    }
    return tracks;
  }, [activeSosAlerts, members]);

  const responderByMemberId = useMemo(() => {
    const lookup: Record<string, ResponderTrackItem> = {};
    for (const tr of responderTracks) {
      lookup[tr.memberId] = tr;
    }
    return lookup;
  }, [responderTracks]);

  const inTransitOrders = useMemo(
    () => orders.filter((o) => o.stage === 'in_transit'),
    [orders]
  );

  const selectedMemberSos = useMemo(() => {
    if (!selectedMember) return null;
    return (
      activeSosAlerts.find((s) => s.memberId === selectedMember.id) || null
    );
  }, [selectedMember, activeSosAlerts]);

  const handleMarkerSelect = useCallback(
    (member: Member, anchor: AdvancedMarkerRefInstance) => {
      setSelectedMember(member);
      setSelectedAnchor(anchor);
    },
    []
  );

  const openCompassForSos = (sos: SosAlert) => {
    setCompassTarget({
      id: `sos-${sos.id}`,
      label: `SOS ${sos.callsign}`,
      sublabel: sos.memberName,
      lat: sos.lat,
      lng: sos.lng,
      kind: 'sos',
    });
    onOpenCompass();
    setIsPickingOnMap(false);
  };

  // Offline/No-Key Coordinate Projection bounds (Java corridor)
  const projectCoord = (lat: number, lng: number) => {
    const minLat = -8.6;
    const maxLat = -5.7;
    const minLng = 105.8;
    const maxLng = 114.2;
    const x = Math.max(6, Math.min(94, ((lng - minLng) / (maxLng - minLng)) * 100));
    const y = Math.max(8, Math.min(92, (1 - (lat - minLat) / (maxLat - minLat)) * 100));
    return { x, y };
  };

  return (
    <div className="h-[calc(100dvh-7rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] md:h-[calc(100dvh-5rem-env(safe-area-inset-top,0px))] min-h-[380px] w-full relative overflow-hidden md:rounded-2xl md:border md:border-neutral-200 md:dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-950">
      {/* Floating GPS Map Mode Switcher (Jalan / Satelit / Hibrid / Medan) */}
      <div
        role="group"
        aria-label="Pilihan Mode Peta GPS"
        className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-xl border border-neutral-200/90 dark:border-neutral-700/90 bg-white/95 dark:bg-neutral-950/90 p-1 shadow-lg backdrop-blur-md no-print"
      >
        {gpsModeOptions.map((opt) => {
          const Icon = opt.icon;
          const active = mapMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMapMode(opt.id)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#09090B] text-[#FFE600] dark:bg-[#FFE600] dark:text-[#09090B] shadow-sm'
                  : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Real-time SOS Responder Tracking & ETA Panel (opened via blinking header SOS icon) */}
      {sosHudOpen && activeSosAlerts.length > 0 && (
        <div className="absolute top-14 sm:top-3 left-3 z-20 w-[calc(100%-1.5rem)] max-w-[320px] rounded-2xl border border-[#EF1010]/70 bg-[#09090B]/95 text-white shadow-xl backdrop-blur-md overflow-hidden">
          <div className="w-full px-3 py-2 flex items-center justify-between gap-2 bg-[#EF1010] border-b border-[#FFE600]/60">
            <span className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap">
              <ShieldAlert className="w-3.5 h-3.5 text-[#FFE600] shrink-0" />
              <span>SOS Aktif ({activeSosAlerts.length}) · Tracking ETA</span>
            </span>
            <button
              type="button"
              onClick={onCloseSosHud}
              aria-label="Tutup Panel SOS"
              className="p-1 rounded-lg hover:bg-red-700 text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-2.5 space-y-2.5 max-h-64 overflow-y-auto">
            {activeSosAlerts.map((sos) => {
              const tracks = responderTracks.filter((tr) => tr.sosId === sos.id);
              const alreadyResponding = currentUser
                ? sos.responders.some((r) => r.memberId === currentUser.id)
                : false;

              return (
                <div
                  key={sos.id}
                  className="rounded-xl border border-neutral-800 bg-neutral-900/90 p-2.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setFocusTarget({ lat: sos.lat, lng: sos.lng })}
                      className="text-left min-w-0"
                    >
                      <div className="font-mono-tabular text-[11px] font-bold text-[#EF1010]">
                        {sos.callsign} · {sos.memberName}
                      </div>
                      <div className="text-[10px] text-neutral-400 truncate">
                        {sos.korwil} · {sos.message}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCompassForSos(sos)}
                      title="Arahkan Kompas ke SOS"
                      className="shrink-0 rounded-lg bg-[#FFE600] text-[#09090B] p-1.5 hover:bg-yellow-300"
                    >
                      <Compass className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Responders on the way with Live ETA */}
                  {tracks.length > 0 ? (
                    <div className="space-y-1 border-t border-neutral-800 pt-1.5">
                      <div className="text-[10px] font-semibold text-[#FFE600]">
                        Rekan Menuju Lokasi:
                      </div>
                      {tracks.map((tr) => (
                        <button
                          key={tr.memberId}
                          type="button"
                          onClick={() => setFocusTarget({ lat: tr.lat, lng: tr.lng })}
                          className="w-full flex items-center justify-between gap-2 rounded-lg bg-[#09090B]/80 hover:bg-neutral-800 px-2 py-1 text-left transition-colors"
                        >
                          <span className="text-[11px] font-semibold text-white truncate">
                            <span className="font-mono-tabular text-[#FFE600]">{tr.callsign}</span>{' '}
                            · {tr.memberName.split(' ')[0]}
                          </span>
                          <span className="flex items-center gap-1 font-mono-tabular text-[10px] font-bold text-emerald-400 whitespace-nowrap shrink-0">
                            <Clock className="w-3 h-3" />
                            {formatDistance(tr.distanceKm)} · ETA {tr.etaMinutes} mnt
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[10px] text-neutral-400 border-t border-neutral-800 pt-1.5">
                      Belum ada penolong menuju lokasi.
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 pt-0.5">
                    {!alreadyResponding && sos.memberId !== currentUser?.id && (
                      <button
                        type="button"
                        onClick={() => onRespondSos(sos.id)}
                        className="flex-1 flex items-center justify-center gap-1 rounded-lg bg-[#EF1010] hover:bg-red-700 px-2 py-1.5 text-[11px] font-bold text-white"
                      >
                        <Navigation className="w-3 h-3" />
                        <span>{t.sosRespond}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onResolveSos(sos.id)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-200"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      <span>Selesai</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive Compass Mode Overlay */}
      <CompassOverlay
        open={compassOpen}
        onClose={() => {
          onCloseCompass();
          setIsPickingOnMap(false);
        }}
        userLat={userLat}
        userLng={userLng}
        userHeadingFallback={userHeadingFallback}
        userSpeedKmh={userSpeedKmh}
        activeSosAlerts={activeSosAlerts}
        members={members}
        target={syncedCompassTarget}
        onChangeTarget={(next) => {
          setCompassTarget(next);
          setIsPickingOnMap(false);
        }}
        isPickingOnMap={isPickingOnMap}
        onTogglePickOnMap={() => setIsPickingOnMap((prev) => !prev)}
      />

      {isOnline && mapsApiKey && !mapsFailed ? (
        <APIProvider apiKey={mapsApiKey} libraries={['marker']} language="id" region="ID">
          <MapLoadingMonitor onFailed={handleMapsFailed}>
            <GoogleMap
              defaultCenter={DEFAULT_CENTER}
              defaultZoom={7}
              mapId="DEMO_MAP_ID"
              mapTypeId={mapMode}
              gestureHandling="greedy"
              colorScheme={darkMode ? 'DARK' : 'LIGHT'}
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
              onClick={(ev) => {
                if (!isPickingOnMap || !ev.detail.latLng) return;
                const { lat, lng } = ev.detail.latLng;
                setCompassTarget({
                  id: `custom-${lat.toFixed(4)}-${lng.toFixed(4)}`,
                  label: 'Titik Peta Pilihan',
                  sublabel: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
                  lat,
                  lng,
                  kind: 'custom',
                });
                setIsPickingOnMap(false);
              }}
            >
              <MapFocusController focusTarget={focusTarget} mapMode={mapMode} />

              {/* Real-time Responder -> SOS Route Polylines */}
              {responderTracks.map((tr) => (
                <Polyline
                  key={`route-${tr.sosId}-${tr.memberId}`}
                  path={[
                    { lat: tr.lat, lng: tr.lng },
                    { lat: tr.sosLat, lng: tr.sosLng },
                  ]}
                  geodesic
                  strokeColor="#EAB308"
                  strokeOpacity={0.95}
                  strokeWeight={3.5}
                />
              ))}

              {/* Active Compass Target Bearing Vector Line */}
              {compassOpen && syncedCompassTarget && (
                <Polyline
                  path={[
                    { lat: userLat, lng: userLng },
                    { lat: syncedCompassTarget.lat, lng: syncedCompassTarget.lng },
                  ]}
                  geodesic
                  strokeColor={syncedCompassTarget.kind === 'sos' ? '#DC2626' : '#38BDF8'}
                  strokeOpacity={0.85}
                  strokeWeight={2.5}
                />
              )}

              {/* Custom Compass Target Pin if user picked custom coordinate */}
              {compassOpen && syncedCompassTarget?.kind === 'custom' && (
                <AdvancedMarker
                  position={{ lat: syncedCompassTarget.lat, lng: syncedCompassTarget.lng }}
                  zIndex={980}
                >
                  <div className="rounded-lg border-2 border-white bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-lg">
                    Tujuan Kompas
                  </div>
                </AdvancedMarker>
              )}

              {members.map((member) => (
                <MemberAdvancedMarker
                  key={member.id}
                  member={member}
                  isSelected={selectedMember?.id === member.id}
                  respondingInfo={responderByMemberId[member.id]}
                  onSelect={handleMarkerSelect}
                />
              ))}

              {inTransitOrders.map((ord) => (
                <AdvancedMarker
                  key={ord.id}
                  position={{ lat: ord.courierLat, lng: ord.courierLng }}
                >
                  <div className="flex items-center gap-1 rounded-md border border-neutral-950 bg-white px-2 py-0.5 text-[10px] font-bold text-neutral-950 shadow">
                    <Package className="w-3 h-3 text-red-600" />
                    <span className="font-mono-tabular">{ord.orderNumber}</span>
                  </div>
                </AdvancedMarker>
              ))}

              {selectedMember && selectedAnchor && (
                <InfoWindow
                  anchor={selectedAnchor}
                  onCloseClick={() => {
                    setSelectedMember(null);
                    setSelectedAnchor(null);
                  }}
                >
                  <div className="min-w-[230px] p-1 text-neutral-900">
                    <div className="text-xs font-mono-tabular font-bold text-red-600">
                      {selectedMember.callsign} · {selectedMember.korwil}
                    </div>
                    <div className="text-sm font-bold text-neutral-950 mt-0.5">
                      {selectedMember.name}
                    </div>
                    <div className="text-xs text-neutral-600 mt-0.5">
                      {selectedMember.vehicle} ({selectedMember.plateNumber})
                    </div>
                    <div className="mt-2 pt-2 border-t border-neutral-200 text-xs space-y-1.5">
                      {(() => {
                        const waDisplay = formatWhatsappDisplay(selectedMember.phone);
                        const waUrl = buildWhatsappUrl(selectedMember.phone);
                        return (
                          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800">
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
                                    className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-emerald-800"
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
                            <div className="font-bold text-neutral-950">{selectedMember.name}</div>
                            <div className="font-mono-tabular font-bold text-emerald-700">
                              {waDisplay}
                            </div>
                          </div>
                        );
                      })()}
                      <div>
                        <span className="font-semibold">Rute:</span> {selectedMember.routeName}
                      </div>
                      <div>
                        <span className="font-semibold">Tujuan:</span>{' '}
                        {selectedMember.destination}
                      </div>
                      <div className="font-mono-tabular">
                        Kecepatan: {selectedMember.speedKmh} km/j · Baterai:{' '}
                        {selectedMember.batteryPct}%
                      </div>
                      {responderByMemberId[selectedMember.id] && (
                        <div className="font-semibold text-red-700">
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
                        className="rounded-md bg-neutral-950 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800"
                      >
                        Chat Anggota
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCompassTarget({
                            id: `member-${selectedMember.id}`,
                            label: selectedMember.callsign,
                            sublabel: selectedMember.name,
                            lat: selectedMember.lat,
                            lng: selectedMember.lng,
                            kind: 'member',
                          });
                          onOpenCompass();
                        }}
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
                            className="flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-900 hover:bg-neutral-100"
                          >
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>{t.sosResolve}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </MapLoadingMonitor>
        </APIProvider>
      ) : isOnline ? (
        <InteractiveOsmMap
          defaultCenter={DEFAULT_CENTER}
          darkMode={darkMode}
          mapMode={mapMode}
          members={members}
          responderByMemberId={responderByMemberId}
          responderTracks={responderTracks}
          inTransitOrders={inTransitOrders}
          compassOpen={compassOpen}
          syncedCompassTarget={syncedCompassTarget}
          userLat={userLat}
          userLng={userLng}
          focusTarget={focusTarget}
          isPickingOnMap={isPickingOnMap}
          onPickCoordinate={(lat, lng) => {
            setCompassTarget({
              id: `custom-${lat.toFixed(4)}-${lng.toFixed(4)}`,
              label: 'Titik Peta Pilihan',
              sublabel: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
              lat,
              lng,
              kind: 'custom',
            });
            setIsPickingOnMap(false);
          }}
          selectedMember={selectedMember}
          onSelectMember={(member) => {
            setSelectedMember(member);
            setSelectedAnchor(null);
          }}
          selectedMemberSos={selectedMemberSos}
          onOpenCompassForMember={(member) => {
            setCompassTarget({
              id: `member-${member.id}`,
              label: member.callsign,
              sublabel: member.name,
              lat: member.lat,
              lng: member.lng,
              kind: 'member',
            });
            onOpenCompass();
          }}
          onFocusMemberChat={onFocusMemberChat}
          onRespondSos={onRespondSos}
          onResolveSos={onResolveSos}
          t={t}
        />
      ) : (
        /* Offline GPS Radar Grid */
        <div className="relative h-full w-full overflow-hidden bg-neutral-950 p-5 flex flex-col justify-between">
          <div
            className="absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(to right, #404040 1px, transparent 1px), linear-gradient(to bottom, #404040 1px, transparent 1px)',
              backgroundSize: '44px 44px',
            }}
          />
          <div className="relative z-10 flex items-center justify-between text-xs text-neutral-300">
            <span className="flex items-center gap-2 font-semibold">
              {!isOnline ? (
                <WifiOff className="w-4 h-4 text-amber-400" />
              ) : (
                <Compass className="w-4 h-4 text-amber-400" />
              )}
              {!isOnline
                ? 'Mode Offline — Koordinat Terakhir'
                : 'Peta Koordinat GPS Anggota'}
            </span>
          </div>

          <div
            className="relative flex-1 my-4"
            onClick={(e) => {
              if (!isPickingOnMap) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const xPct = ((e.clientX - rect.left) / rect.width) * 100;
              const yPct = ((e.clientY - rect.top) / rect.height) * 100;
              const minLat = -8.6;
              const maxLat = -5.7;
              const minLng = 105.8;
              const maxLng = 114.2;
              const lat = minLat + (1 - yPct / 100) * (maxLat - minLat);
              const lng = minLng + (xPct / 100) * (maxLng - minLng);
              setCompassTarget({
                id: `custom-${lat.toFixed(4)}-${lng.toFixed(4)}`,
                label: 'Titik Peta Pilihan',
                sublabel: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
                lat,
                lng,
                kind: 'custom',
              });
              setIsPickingOnMap(false);
            }}
          >
            {/* Geographic Corridor Silhouette & Vector Lines in Offline/Fallback Mode */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
              {/* Java Island Silhouette & Main Trans-Java Corridor */}
              <path
                d="M 4,48 L 14,38 L 28,36 L 44,44 L 58,45 L 75,49 L 92,56 L 95,70 L 82,78 L 62,74 L 40,70 L 18,62 L 6,58 Z"
                fill="rgba(255,255,255,0.04)"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="0.4"
              />
              <path
                d="M 12,44 Q 32,42 52,48 T 84,60"
                fill="none"
                stroke="rgba(250,204,21,0.25)"
                strokeWidth="0.5"
                strokeDasharray="1.5 1.5"
              />
              {responderTracks.map((tr) => {
                const p1 = projectCoord(tr.lat, tr.lng);
                const p2 = projectCoord(tr.sosLat, tr.sosLng);
                return (
                  <line
                    key={`svg-route-${tr.sosId}-${tr.memberId}`}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke="#FACC15"
                    strokeWidth="0.8"
                    strokeDasharray="2 1.2"
                  />
                );
              })}
              {compassOpen && syncedCompassTarget && (
                <line
                  x1={projectCoord(userLat, userLng).x}
                  y1={projectCoord(userLat, userLng).y}
                  x2={projectCoord(syncedCompassTarget.lat, syncedCompassTarget.lng).x}
                  y2={projectCoord(syncedCompassTarget.lat, syncedCompassTarget.lng).y}
                  stroke="#38BDF8"
                  strokeWidth="0.7"
                  strokeDasharray="1.5 1.5"
                />
              )}
            </svg>

            {members.map((m) => {
              const pos = projectCoord(m.lat, m.lng);
              const resp = responderByMemberId[m.id];
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMember(m)}
                  style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold shadow-lg transition-transform hover:scale-110 ${
                    m.tripStatus === 'sos'
                      ? 'bg-red-600 text-white border-yellow-300'
                      : resp
                      ? 'bg-amber-400 text-neutral-950 border-red-600'
                      : m.tripStatus === 'on_trip'
                      ? 'bg-amber-400 text-neutral-950 border-black'
                      : 'bg-white text-neutral-950 border-neutral-800'
                  }`}
                >
                  {m.tripStatus === 'sos' ? (
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                  ) : (
                    <Car className="w-3 h-3 shrink-0" />
                  )}
                  <span className="whitespace-nowrap max-w-[140px] truncate">
                    {m.name?.trim() || m.callsign}
                  </span>
                  {resp ? ` · ${resp.etaMinutes}m` : ''}
                </button>
              );
            })}
          </div>

          {selectedMember && (
            <div className="relative z-10 rounded-xl border border-neutral-800 bg-neutral-900/95 p-3 text-xs text-white flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div>
                  <span className="font-mono-tabular font-bold text-amber-400">
                    {selectedMember.callsign}
                  </span>{' '}
                  · <span className="font-semibold">{selectedMember.name}</span> ·{' '}
                  {selectedMember.routeName} ({selectedMember.speedKmh} km/j)
                </div>
                <div className="inline-flex items-center gap-1.5 text-emerald-400 font-mono-tabular font-semibold">
                  <Phone className="w-3 h-3 shrink-0" />
                  <span>WA: {formatWhatsappDisplay(selectedMember.phone)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompassTarget({
                      id: `member-${selectedMember.id}`,
                      label: selectedMember.callsign,
                      sublabel: selectedMember.name,
                      lat: selectedMember.lat,
                      lng: selectedMember.lng,
                      kind: 'member',
                    });
                    onOpenCompass();
                  }}
                  className="rounded-lg bg-amber-400 px-3 py-1.5 font-semibold text-neutral-950 hover:bg-amber-300"
                >
                  Kompas
                </button>
                <button
                  type="button"
                  onClick={() => onFocusMemberChat(selectedMember)}
                  className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                >
                  Hubungi Anggota
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
