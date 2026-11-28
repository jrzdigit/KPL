export type LanguageCode = 'id' | 'en' | 'ms' | 'ja';

export type MemberRole = 'admin' | 'pengurus' | 'member';

export type TripStatus = 'on_trip' | 'resting' | 'standby' | 'sos';

export type GpsMapMode = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';

export interface Member {
  id: string;
  name: string;
  callsign: string;
  email: string;
  phone: string;
  korwil: string;
  vehicle: string;
  plateNumber: string;
  role: MemberRole;
  verified: boolean;
  tripStatus: TripStatus;
  lat: number;
  lng: number;
  speedKmh: number;
  heading: number;
  routeName: string;
  destination: string;
  batteryPct: number;
  lastUpdated: string;
  walletBalance: number;
  monthlyBudgetLimit: number;
  emergencyContact: string;
  avatarUrl?: string;
  publicKeyJwk?: JsonWebKey;
}

export type SosCategory =
  | 'engine_breakdown'
  | 'flat_tire'
  | 'accident'
  | 'out_of_fuel'
  | 'weather_hazard'
  | 'security';

export interface SosResponder {
  memberId: string;
  memberName: string;
  callsign: string;
  etaMinutes: number;
  distanceKm?: number;
  lat?: number;
  lng?: number;
  speedKmh?: number;
  respondedAt: string;
}

export interface SosAlert {
  id: string;
  memberId: string;
  memberName: string;
  callsign: string;
  vehicle: string;
  korwil: string;
  category: SosCategory;
  message: string;
  lat: number;
  lng: number;
  status: 'active' | 'responding' | 'resolved';
  responders: SosResponder[];
  createdAt: string;
  resolvedAt?: string;
}

export type ProductCategory =
  | 'komunikasi'
  | 'keselamatan'
  | 'perlengkapan'
  | 'otomotif'
  | 'logistik';

export type ProductApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface Product {
  id: string;
  sku: string;
  title: string;
  description: string;
  category: ProductCategory;
  price: number;
  stock: number;
  soldCount: number;
  sellerId: string;
  sellerName: string;
  sellerKorwil: string;
  imageUrl?: string;
  externalMarketplaceSynced: boolean;
  externalChannels: string[];
  approvalStatus?: ProductApprovalStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionNote?: string;
  updatedAt: string;
}

export type PaymentMethod = 'dana' | 'qris' | 'saldo_kpl' | 'cod_posko' | 'va_bca' | 'va_mandiri';

export type OrderStage =
  | 'pending_payment'
  | 'paid'
  | 'packing'
  | 'in_transit'
  | 'delivered';

export interface OrderTrackingCheckpoint {
  stage: OrderStage;
  label: string;
  location: string;
  lat?: number;
  lng?: number;
  timestamp: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  items: {
    productId: string;
    title: string;
    qty: number;
    unitPrice: number;
  }[];
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'awaiting' | 'cod';
  paymentReference: string;
  stage: OrderStage;
  shippingAddress: string;
  courierName: string;
  courierLat: number;
  courierLng: number;
  checkpoints: OrderTrackingCheckpoint[];
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransaction {
  id: string;
  memberId: string;
  type: 'purchase' | 'sale_income' | 'topup' | 'assistance_tip';
  title: string;
  category: string;
  amount: number;
  direction: 'in' | 'out';
  reference: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  channelId: string;
  senderId: string;
  senderName: string;
  senderCallsign: string;
  isEncrypted: boolean;
  ciphertext: string;
  iv: string;
  plaintextPreview?: string;
  createdAt: string;
}

export interface DailyActivityLog {
  id: string;
  authorId: string;
  authorName: string;
  korwil: string;
  category: 'patroli' | 'sos_handled' | 'verifikasi' | 'stok_pasar' | 'koordinasi';
  summary: string;
  metricsNote: string;
  createdAt: string;
}

export interface ThirdPartyIntegration {
  id: string;
  name: string;
  type: 'marketplace_sync' | 'payment_gateway' | 'cloud_backup';
  provider: string;
  endpointUrl: string;
  enabled: boolean;
  lastSyncAt: string;
  lastStatus: 'success' | 'pending' | 'error';
  syncedRecords: number;
}

export interface PushToast {
  id: string;
  title: string;
  body: string;
  variant: 'sos' | 'order' | 'sync' | 'info';
  createdAt: string;
}

export interface OfflineQueueItem {
  id: string;
  kind: 'gps' | 'sos' | 'chat' | 'daily_log';
  payload: Record<string, unknown>;
  queuedAt: string;
}
