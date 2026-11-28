import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  LogIn,
  Package,
  Plus,
  QrCode,
  Search,
  Share2,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  Store,
  Truck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  Member,
  Order,
  OrderStage,
  PaymentMethod,
  Product,
  ProductCategory,
  WalletTransaction,
} from '../types';
import { Dictionary, formatCurrencyIDR } from '../i18n/translations';
import { PullToRefresh } from './PullToRefresh';

interface CartItem {
  productId: string;
  qty: number;
}

interface MarketplaceViewProps {
  products: Product[];
  orders: Order[];
  transactions: WalletTransaction[];
  currentUser: Member | null;
  sharedProductId?: string | null;
  onClearSharedProduct?: () => void;
  cart?: CartItem[];
  onChangeCart?: React.Dispatch<React.SetStateAction<CartItem[]>>;
  cartOpen?: boolean;
  onSetCartOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  onRequireLogin?: (reason?: string) => void;
  onShareNotice?: (title: string, body: string) => void;
  onCreateProduct: (payload: {
    title: string;
    description: string;
    category: ProductCategory;
    price: number;
    stock: number;
    syncExternal: boolean;
  }) => Promise<void>;
  onUpdateStock: (productId: string, stock: number) => Promise<void>;
  onCheckout: (payload: {
    items: CartItem[];
    paymentMethod: PaymentMethod;
    shippingAddress: string;
  }) => Promise<void>;
  onUpdateOrderStatus: (orderId: string, stage: OrderStage, location: string) => Promise<void>;
  onTopupWallet: (amount: number, method: string) => Promise<void>;
  onRefresh?: () => Promise<void>;
  t: Dictionary;
}

const CATEGORY_OPTIONS: { id: 'all' | ProductCategory; label: string }[] = [
  { id: 'all', label: 'Semua Kategori' },
  { id: 'komunikasi', label: 'Komunikasi & HT' },
  { id: 'keselamatan', label: 'Keselamatan & P3K' },
  { id: 'otomotif', label: 'Otomotif & GPS' },
  { id: 'perlengkapan', label: 'Perlengkapan Anggota' },
  { id: 'logistik', label: 'Logistik Perjalanan' },
];

const DANA_PAYMENT_NUMBER = '081379876424';
const DANA_ACCOUNT_NAME = 'Jaka Oktorian';

const PAYMENT_OPTIONS: { id: PaymentMethod; label: string; desc: string }[] = [
  {
    id: 'dana',
    label: `DANA (${DANA_PAYMENT_NUMBER} · a.n. ${DANA_ACCOUNT_NAME})`,
    desc: 'Transfer langsung ke kartu/akun DANA resmi marketplace KPL',
  },
  {
    id: 'qris',
    label: `QRIS (Dialihkan ke DANA ${DANA_PAYMENT_NUMBER})`,
    desc: `Scan/bayar QRIS otomatis diarahkan ke DANA a.n. ${DANA_ACCOUNT_NAME}`,
  },
  {
    id: 'saldo_kpl',
    label: 'Saldo Komunitas KPL',
    desc: 'Potong saldo instan tanpa biaya admin',
  },
  {
    id: 'cod_posko',
    label: 'Bayar di Posko (COD)',
    desc: 'Serah terima & bayar langsung di posko korwil',
  },
];

// Deterministic QR-style pattern matrix for DANA QRIS destination preview
const QR_MATRIX: number[][] = [
  [1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1],
  [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1],
  [1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1],
  [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1],
  [1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1],
  [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 1],
  [1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
  [1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0],
  [0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 1, 1],
  [1, 1, 0, 0, 1, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0],
  [0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0],
  [1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1],
  [1, 0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0],
  [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1],
  [1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 0, 0],
  [1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 0],
  [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1],
  [1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
];

const ORDER_STAGES: { id: OrderStage; label: string }[] = [
  { id: 'pending_payment', label: 'Dipesan' },
  { id: 'paid', label: 'Dibayar' },
  { id: 'packing', label: 'Dikemas' },
  { id: 'in_transit', label: 'Dikirim' },
  { id: 'delivered', label: 'Tiba' },
];

export const MarketplaceView: React.FC<MarketplaceViewProps> = ({
  products,
  orders,
  transactions,
  currentUser,
  sharedProductId,
  onClearSharedProduct,
  cart: controlledCart,
  onChangeCart,
  cartOpen: controlledCartOpen,
  onSetCartOpen,
  onRequireLogin,
  onShareNotice,
  onCreateProduct,
  onUpdateStock,
  onCheckout,
  onUpdateOrderStatus,
  onTopupWallet,
  onRefresh,
  t,
}) => {
  const [subTab, setSubTab] = useState<'shop' | 'sell' | 'track' | 'budget'>('shop');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | ProductCategory>('all');
  const [korwilFilter, setKorwilFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'synced'>('all');
  const [sortBy, setSortBy] = useState<'popular' | 'cheapest' | 'newest'>('popular');
  const [maxPrice, setMaxPrice] = useState<number>(2000000);
  const [filterOpen, setFilterOpen] = useState(false);
  const [copiedProductId, setCopiedProductId] = useState<string | null>(null);
  const [copiedDana, setCopiedDana] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!currentUser && subTab !== 'shop') {
      setSubTab('shop');
    }
  }, [currentUser, subTab]);

  useEffect(() => {
    if (!filterOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFilterOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterOpen]);

  const activeFilterCount =
    (korwilFilter !== 'all' ? 1 : 0) +
    (stockFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'popular' ? 1 : 0) +
    (category !== 'all' ? 1 : 0) +
    (maxPrice < 2000000 ? 1 : 0);

  const [internalCart, setInternalCart] = useState<CartItem[]>([]);
  const [internalCartOpen, setInternalCartOpen] = useState(false);
  const cart = controlledCart ?? internalCart;
  const setCart = onChangeCart ?? setInternalCart;
  const cartOpen = controlledCartOpen ?? internalCartOpen;
  const setCartOpen = onSetCartOpen ?? setInternalCartOpen;

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('dana');
  const [shippingAddress, setShippingAddress] = useState(
    currentUser ? `Posko Korwil ${currentUser.korwil}` : 'Posko Pusat Jakarta'
  );
  const [checkingOut, setCheckingOut] = useState(false);

  // Seller listing form
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState<ProductCategory>('perlengkapan');
  const [newPrice, setNewPrice] = useState(150000);
  const [newStock, setNewStock] = useState(10);
  const [syncExternal, setSyncExternal] = useState(true);
  const [creatingProduct, setCreatingProduct] = useState(false);

  // Tracking update input
  const [trackingLoc, setTrackingLoc] = useState('Posko Transit Cirebon');

  const approvedProducts = useMemo(
    () => products.filter((p) => (p.approvalStatus ?? 'approved') === 'approved'),
    [products]
  );

  const myPendingCount = useMemo(
    () =>
      products.filter(
        (p) =>
          p.sellerId === currentUser?.id && (p.approvalStatus ?? 'approved') === 'pending'
      ).length,
    [products, currentUser?.id]
  );

  const sellerInventoryProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          currentUser?.role === 'admin' ||
          currentUser?.role === 'pengurus' ||
          p.sellerId === currentUser?.id ||
          (p.approvalStatus ?? 'approved') === 'approved'
      ),
    [products, currentUser?.id, currentUser?.role]
  );

  const korwils = useMemo(
    () => Array.from(new Set(approvedProducts.map((p) => p.sellerKorwil))).sort(),
    [approvedProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return approvedProducts
      .filter((p) => {
        if (category !== 'all' && p.category !== category) return false;
        if (korwilFilter !== 'all' && p.sellerKorwil !== korwilFilter) return false;
        if (stockFilter === 'in_stock' && p.stock <= 0) return false;
        if (stockFilter === 'synced' && !p.externalMarketplaceSynced) return false;
        if (p.price > maxPrice) return false;
        if (
          q &&
          !p.title.toLowerCase().includes(q) &&
          !p.sku.toLowerCase().includes(q) &&
          !p.sellerName.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'cheapest') return a.price - b.price;
        if (sortBy === 'newest') return b.updatedAt.localeCompare(a.updatedAt);
        return b.soldCount - a.soldCount;
      });
  }, [approvedProducts, search, category, korwilFilter, stockFilter, maxPrice, sortBy]);

  const cartItemsDetailed = useMemo(
    () =>
      cart
        .map((c) => {
          const prod = products.find((p) => p.id === c.productId);
          return prod ? { ...c, product: prod } : null;
        })
        .filter(Boolean) as { productId: string; qty: number; product: Product }[],
    [cart, products]
  );

  const cartTotal = useMemo(
    () => cartItemsDetailed.reduce((sum, item) => sum + item.product.price * item.qty, 0),
    [cartItemsDetailed]
  );

  const cartCount = useMemo(() => cart.reduce((sum, item) => sum + item.qty, 0), [cart]);

  const sharedProduct = useMemo(
    () =>
      sharedProductId
        ? approvedProducts.find((p) => p.id === sharedProductId) || null
        : null,
    [approvedProducts, sharedProductId]
  );

  const buildProductShareUrl = (productId: string) => {
    if (typeof window === 'undefined') return `?produk=${encodeURIComponent(productId)}`;
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('produk', productId);
    return url.toString();
  };

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback to execCommand below
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleCopyProductLink = async (prod: Product) => {
    const shareUrl = buildProductShareUrl(prod.id);
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopiedProductId(prod.id);
      setTimeout(() => {
        setCopiedProductId((curr) => (curr === prod.id ? null : curr));
      }, 2500);
      onShareNotice?.(
        'Link Produk Disalin',
        `Tautan "${prod.title}" siap dibagikan ke non-member atau anggota.`
      );
    }
  };

  const handleShareProduct = async (prod: Product) => {
    const shareUrl = buildProductShareUrl(prod.id);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${prod.title} — Pasar KPL`,
          text: `${prod.title} (${formatCurrencyIDR(prod.price)}) di Pasar Komunitas KPL`,
          url: shareUrl,
        });
        return;
      } catch {
        // If user cancelled or share failed, fallback to copy link
      }
    }
    await handleCopyProductLink(prod);
  };

  const handleCopyDanaNumber = async () => {
    const ok = await copyTextToClipboard(DANA_PAYMENT_NUMBER);
    if (ok) {
      setCopiedDana(true);
      setTimeout(() => setCopiedDana(false), 2500);
      onShareNotice?.(
        'Nomor DANA Disalin',
        `DANA ${DANA_PAYMENT_NUMBER} a.n. ${DANA_ACCOUNT_NAME} siap untuk pembayaran.`
      );
    }
  };

  const addToCart = (productId: string) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      if (existing) {
        return prev.map((i) => (i.productId === productId ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { productId, qty: 1 }];
    });
  };

  const handleBuyNow = (productId: string) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      if (existing) return prev;
      return [...prev, { productId, qty: 1 }];
    });
    setCartOpen(true);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.productId === productId ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0)
    );
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (!currentUser) {
      onRequireLogin?.(
        'Pembeli harus login atau daftar akun terlebih dahulu sebelum melakukan checkout pesanan.'
      );
      return;
    }
    setCheckingOut(true);
    try {
      await onCheckout({
        items: cart,
        paymentMethod,
        shippingAddress,
      });
      setCart([]);
      setCartOpen(false);
      setSubTab('track');
    } finally {
      setCheckingOut(false);
    }
  };

  const handleCreateProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreatingProduct(true);
    try {
      await onCreateProduct({
        title: newTitle.trim(),
        description: newDesc.trim() || 'Perlengkapan komunitas KPL terjamin.',
        category: newCategory,
        price: newPrice,
        stock: newStock,
        syncExternal,
      });
      setNewTitle('');
      setNewDesc('');
      if (currentUser?.role === 'admin') {
        setSubTab('shop');
      }
    } finally {
      setCreatingProduct(false);
    }
  };

  const monthlySpent = useMemo(
    () =>
      transactions
        .filter((tx) => tx.direction === 'out')
        .reduce((sum, tx) => sum + tx.amount, 0),
    [transactions]
  );

  const budgetLimit = currentUser?.monthlyBudgetLimit || 2500000;
  const budgetPct = Math.min(100, Math.round((monthlySpent / budgetLimit) * 100));

  const exportTransactionsCsv = () => {
    const header = 'ID,Tanggal,Judul,Kategori,Arah,Nominal,Referensi\n';
    const rows = transactions
      .map(
        (tx) =>
          `${tx.id},${tx.createdAt},"${tx.title.replace(/"/g, '""')}",${tx.category},${tx.direction},${tx.amount},${tx.reference}`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transaksi-kpl-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PullToRefresh onRefresh={onRefresh}>
    <div className="space-y-6">
      {/* Sub-Navigation & Cart */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800 overflow-x-auto">
          {(
            (currentUser
              ? [
                  ['shop', 'Belanja', ShoppingBag],
                  ['track', t.trackOrder, Truck],
                  ['budget', t.budgetManager, Wallet],
                ]
              : [['shop', 'Belanja Pasar', ShoppingBag]]) as readonly [
              'shop' | 'track' | 'budget',
              string,
              React.ComponentType<{ className?: string }>
            ][]
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                subTab === key
                  ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 transition-colors whitespace-nowrap min-h-[40px]"
        >
          <ShoppingCart className="w-4 h-4" />
          <span className="font-mono-tabular">Keranjang ({cartCount})</span>
        </button>
      </div>

      {/* SUB-TAB 1: SHOPPING CATALOG */}
      {subTab === 'shop' && (
        <div className="space-y-6">
          {/* Search Bar with Integrated Right-Corner Filter Menu */}
          <div className="relative" ref={filterRef}>
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama produk, SKU, atau nama penjual..."
                className="w-full rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 pl-10 pr-36 py-3 text-sm text-neutral-950 dark:text-white shadow-sm focus:outline-none focus:ring-2 focus:ring-red-600/30 focus:border-red-600"
              />

              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Hapus pencarian"
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFilterOpen((prev) => !prev)}
                  aria-expanded={filterOpen}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    filterOpen || activeFilterCount > 0
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filter</span>
                  {activeFilterCount > 0 && (
                    <span className="ml-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-white text-red-600 font-mono-tabular text-[10px] font-bold">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Filter Popover Panel */}
            {filterOpen && (
              <div className="absolute right-0 top-full mt-2 z-30 w-full sm:w-[440px] rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 sm:p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-neutral-800">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-900 dark:text-white">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-red-600" />
                    <span>Filter Produk</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFilterOpen(false)}
                    aria-label="Tutup filter"
                    className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                      Korwil
                    </label>
                    <select
                      value={korwilFilter}
                      onChange={(e) => setKorwilFilter(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-2.5 py-2 text-xs text-neutral-950 dark:text-white"
                    >
                      <option value="all">Semua Korwil</option>
                      {korwils.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                      Ketersediaan
                    </label>
                    <select
                      value={stockFilter}
                      onChange={(e) => setStockFilter(e.target.value as any)}
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-2.5 py-2 text-xs text-neutral-950 dark:text-white"
                    >
                      <option value="all">Semua Ketersediaan</option>
                      <option value="in_stock">Stok Tersedia Saja</option>
                      <option value="synced">Tersinkron Marketplace Luar</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-1">
                      Urutkan
                    </label>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-2.5 py-2 text-xs text-neutral-950 dark:text-white"
                    >
                      <option value="popular">Terlaris</option>
                      <option value="cheapest">Harga Termurah</option>
                      <option value="newest">Terbaru</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-neutral-500 dark:text-neutral-400 mb-2">
                    Kategori
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CATEGORY_OPTIONS.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setCategory(cat.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          category === cat.id
                            ? 'bg-red-600 text-white'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-neutral-600 dark:text-neutral-400">
                      Maks Harga
                    </span>
                    <span className="font-mono-tabular font-bold text-neutral-950 dark:text-white">
                      {formatCurrencyIDR(maxPrice)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={100000}
                    max={2000000}
                    step={50000}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(Number(e.target.value))}
                    className="w-full accent-red-600"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => {
                      setCategory('all');
                      setKorwilFilter('all');
                      setStockFilter('all');
                      setSortBy('popular');
                      setMaxPrice(2000000);
                    }}
                    className="rounded-xl border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    Reset Filter
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterOpen(false)}
                    className="rounded-xl bg-neutral-950 dark:bg-white px-4 py-1.5 text-xs font-bold text-white dark:text-neutral-950 hover:opacity-90"
                  >
                    Terapkan
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Pending Seller Notice in Shop */}
          {myPendingCount > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200">
              <span className="flex items-center gap-2 font-semibold">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Anda memiliki {myPendingCount} produk yang sedang menunggu persetujuan (ACC) Admin sebelum tampil di katalog belanja.
                </span>
              </span>
              <button
                type="button"
                onClick={() => setSubTab('sell')}
                className="font-bold underline hover:opacity-80"
              >
                Lihat Status Pengajuan
              </button>
            </div>
          )}

          {/* Shared Product Spotlight Card (Opened via ?produk=<id> link by non-members or members) */}
          {sharedProductId && (
            sharedProduct ? (
              <div className="rounded-2xl border-2 border-[#EF1010] bg-white dark:bg-neutral-900 overflow-hidden shadow-lg">
                <div className="bg-[#09090B] text-white px-5 py-3 flex items-center justify-between gap-3 border-b border-[#FFE600]/40">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#FFE600]">
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                    <span>Produk Pilihan dari Tautan Bagikan</span>
                  </div>
                  {onClearSharedProduct && (
                    <button
                      type="button"
                      onClick={onClearSharedProduct}
                      aria-label="Tutup sorotan produk"
                      className="p-1 rounded-lg text-neutral-300 hover:text-white hover:bg-neutral-800"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 p-5 items-center">
                  <div className="md:col-span-5 aspect-[4/3] rounded-xl overflow-hidden bg-neutral-100 dark:bg-neutral-950">
                    {sharedProduct.imageUrl ? (
                      <img
                        src={sharedProduct.imageUrl}
                        alt={sharedProduct.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-neutral-900 via-neutral-950 to-red-950 text-white">
                        <Package className="w-10 h-10 text-amber-400 mb-3" />
                        <span className="font-mono-tabular text-xs font-semibold tracking-wider text-amber-300">
                          {sharedProduct.sku}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-7 space-y-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                      <span className="font-mono-tabular font-bold text-red-600">
                        {sharedProduct.sku}
                      </span>
                      <span>·</span>
                      <span>{sharedProduct.category.toUpperCase()}</span>
                      <span>·</span>
                      <span>{sharedProduct.sellerKorwil}</span>
                      <span>·</span>
                      <span className="font-mono-tabular">Stok {sharedProduct.stock}</span>
                    </div>

                    <h2 className="font-display text-xl font-bold text-neutral-950 dark:text-white">
                      {sharedProduct.title}
                    </h2>

                    <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                      {sharedProduct.description}
                    </p>

                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      Penjual:{' '}
                      <span className="font-semibold text-neutral-900 dark:text-white">
                        {sharedProduct.sellerName}
                      </span>{' '}
                      · Terjual {sharedProduct.soldCount} unit
                    </div>

                    <div className="font-mono-tabular text-2xl font-extrabold text-neutral-950 dark:text-[#FFE600]">
                      {formatCurrencyIDR(sharedProduct.price)}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={sharedProduct.stock <= 0}
                        onClick={() => handleBuyNow(sharedProduct.id)}
                        className="rounded-xl bg-[#EF1010] px-5 py-2.5 text-xs font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-40 min-h-[42px]"
                      >
                        {sharedProduct.stock > 0 ? 'Beli Sekarang' : 'Stok Habis'}
                      </button>
                      <button
                        type="button"
                        disabled={sharedProduct.stock <= 0}
                        onClick={() => addToCart(sharedProduct.id)}
                        className="rounded-xl bg-neutral-950 dark:bg-white px-4 py-2.5 text-xs font-bold text-white dark:text-neutral-950 hover:opacity-90 transition-opacity disabled:opacity-40 min-h-[42px]"
                      >
                        {t.addToCart}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyProductLink(sharedProduct)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-neutral-700 px-3.5 py-2.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 min-h-[42px]"
                      >
                        {copiedProductId === sharedProduct.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-600 dark:text-emerald-400">Link Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800 dark:text-red-200">
                <span>
                  Tautan produk tidak ditemukan atau barang belum disetujui (ACC) oleh Admin.
                </span>
                {onClearSharedProduct && (
                  <button
                    type="button"
                    onClick={onClearSharedProduct}
                    className="font-bold underline shrink-0"
                  >
                    Tutup
                  </button>
                )}
              </div>
            )
          )}

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-12 text-center">
              {approvedProducts.length === 0 ? (
                <>
                  <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                    Belum ada produk yang disetujui Admin di pasar komunitas.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      currentUser
                        ? setSubTab('sell')
                        : onRequireLogin?.('Masuk atau daftar akun terlebih dahulu untuk menjual produk.')
                    }
                    className="mt-3 rounded-lg bg-[#EF1010] px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    {t.sellProduct}
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                    Tidak ada produk yang cocok dengan filter pencarian.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setCategory('all');
                      setKorwilFilter('all');
                      setStockFilter('all');
                      setSortBy('popular');
                      setMaxPrice(2000000);
                    }}
                    className="mt-3 rounded-lg bg-neutral-950 dark:bg-white px-4 py-2 text-xs font-semibold text-white dark:text-neutral-950"
                  >
                    Reset Filter
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProducts.map((prod) => (
                <div
                  key={prod.id}
                  className="group rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div>
                    <div className="aspect-[4/3] w-full bg-neutral-100 dark:bg-neutral-950 overflow-hidden relative">
                      {prod.imageUrl ? (
                        <img
                          src={prod.imageUrl}
                          alt={prod.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="h-full w-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-neutral-900 via-neutral-950 to-red-950 text-white">
                          <Package className="w-10 h-10 text-amber-400 mb-3" />
                          <span className="font-mono-tabular text-xs font-semibold tracking-wider text-amber-300">
                            {prod.sku}
                          </span>
                          <span className="mt-1 text-center font-display text-sm font-bold">
                            {prod.title}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="p-5">
                      <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                        <span>{prod.category.toUpperCase()}</span>
                        <span aria-hidden="true">·</span>
                        <span>{prod.sellerKorwil}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">Stok {prod.stock}</span>
                      </div>

                      <h3 className="mt-1.5 font-display text-base font-bold text-neutral-950 dark:text-white line-clamp-1">
                        {prod.title}
                      </h3>
                      <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                        {prod.description}
                      </p>

                      <div className="mt-3 text-xs text-neutral-500 dark:text-neutral-400">
                        Penjual: <span className="font-semibold text-neutral-800 dark:text-neutral-200">{prod.sellerName}</span>
                        {prod.externalMarketplaceSynced && (
                          <span> · Sinkron {prod.externalChannels.join(' & ')}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-3 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-mono-tabular text-base font-bold text-neutral-950 dark:text-white">
                          {formatCurrencyIDR(prod.price)}
                        </div>
                        <div className="text-[11px] text-neutral-500 font-mono-tabular">
                          Terjual {prod.soldCount} unit
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={prod.stock <= 0}
                        onClick={() => addToCart(prod.id)}
                        className="rounded-xl bg-neutral-950 dark:bg-white px-4 py-2 text-xs font-bold text-white dark:text-neutral-950 hover:bg-red-600 dark:hover:bg-amber-400 dark:hover:text-neutral-950 transition-colors disabled:opacity-40 whitespace-nowrap min-h-[40px]"
                      >
                        {prod.stock > 0 ? t.addToCart : 'Stok Habis'}
                      </button>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/80">
                      <button
                        type="button"
                        onClick={() => handleCopyProductLink(prod)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                      >
                        {copiedProductId === prod.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-600 dark:text-emerald-400">Link Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin Link Produk</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShareProduct(prod)}
                        aria-label={`Bagikan tautan ${prod.title}`}
                        title="Bagikan Link Produk"
                        className="inline-flex items-center justify-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-[11px] font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Bagikan</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: 2-WAY SELL & AUTOMATIC STOCK MANAGEMENT */}
      {subTab === 'sell' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateProductSubmit}
            className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
              Pasang Produk Komunitas Baru
            </h2>
            <p className="text-xs text-neutral-500">
              Barang yang diajukan anggota akan ditinjau &amp; di-ACC Admin terlebih dahulu sebelum tampil di katalog belanja.
            </p>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                Nama Produk
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Contoh: Kabel Jumper Aki Heavy Duty 800A"
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                Deskripsi Singkat
              </label>
              <textarea
                rows={3}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Spesifikasi, kondisi barang, dan lokasi posko pengiriman..."
                className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-3 sm:col-span-1">
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Kategori
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as ProductCategory)}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-2.5 py-2 text-sm text-neutral-950 dark:text-white"
                >
                  {CATEGORY_OPTIONS.filter((c) => c.id !== 'all').map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Harga (Rp)
                </label>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={newPrice}
                  onChange={(e) => setNewPrice(Number(e.target.value))}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm font-mono-tabular text-neutral-950 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
                  Stok Awal
                </label>
                <input
                  type="number"
                  min={1}
                  value={newStock}
                  onChange={(e) => setNewStock(Number(e.target.value))}
                  className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm font-mono-tabular text-neutral-950 dark:text-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={syncExternal}
                onChange={(e) => setSyncExternal(e.target.checked)}
                className="accent-red-600 h-4 w-4"
              />
              <span>Sinkronkan stok otomatis via API ke Tokopedia & Shopee</span>
            </label>

            <button
              type="submit"
              disabled={creatingProduct}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-red-600 py-2.5 text-sm font-bold text-white hover:bg-red-700 transition-colors min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              <span>{creatingProduct ? 'Menyimpan...' : 'Terbitkan Produk Komunitas'}</span>
            </button>
          </form>

          {/* Inventory Stock Table */}
          <div className="lg:col-span-7 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Manajemen Stok Produk Otomatis
              </h2>
              <span className="text-xs text-neutral-500 font-mono-tabular">
                {sellerInventoryProducts.length} SKU
              </span>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {sellerInventoryProducts.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-500">
                  Belum ada produk terdaftar. Ajukan produk baru di formulir sebelah kiri.
                </div>
              ) : (
                sellerInventoryProducts.map((p) => {
                  const canEdit =
                    currentUser &&
                    (currentUser.role === 'admin' || currentUser.id === p.sellerId);
                  const approvalStatus = p.approvalStatus || 'approved';
                  return (
                    <div
                      key={p.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-neutral-500">
                          <span>
                            {p.sku} · {p.sellerName} ({p.sellerKorwil})
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-sans font-bold ${
                              approvalStatus === 'approved'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : approvalStatus === 'rejected'
                                ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                : 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {approvalStatus === 'approved' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : approvalStatus === 'rejected' ? (
                              <XCircle className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>
                              {approvalStatus === 'approved'
                                ? 'Disetujui Admin'
                                : approvalStatus === 'rejected'
                                ? 'Ditolak Admin'
                                : 'Menunggu ACC Admin'}
                            </span>
                          </span>
                        </div>
                        <div className="font-semibold text-sm text-neutral-950 dark:text-white">
                          {p.title}
                        </div>
                        <div className="text-xs text-neutral-500 font-mono-tabular">
                          {formatCurrencyIDR(p.price)} · Terjual {p.soldCount} ·{' '}
                          {p.externalMarketplaceSynced ? 'API Sinkron Aktif' : 'Internal Komunitas'}
                        </div>
                        {approvalStatus === 'rejected' && p.rejectionNote && (
                          <div className="text-[11px] text-red-600 dark:text-red-400">
                            Catatan Admin: {p.rejectionNote}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono-tabular text-xs font-bold px-2.5 py-1 rounded-lg ${
                            p.stock <= 5
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                              : 'bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200'
                          }`}
                        >
                          Stok: {p.stock}
                        </span>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpdateStock(p.id, Math.max(0, p.stock - 1))}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-700 px-2.5 py-1 text-xs font-bold hover:bg-neutral-100 dark:hover:bg-neutral-800"
                            >
                              -1
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateStock(p.id, p.stock + 5)}
                              className="rounded-lg border border-neutral-200 dark:border-neutral-700 px-2.5 py-1 text-xs font-bold hover:bg-neutral-100 dark:hover:bg-neutral-800"
                            >
                              +5
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: ORDER TRACKING */}
      {subTab === 'track' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-10 text-center text-sm text-neutral-500">
              Belum ada pesanan aktif. Mulai belanja di katalog komunitas untuk melacak paket secara real-time.
            </div>
          ) : (
            orders.map((ord) => {
              const currentIdx = ORDER_STAGES.findIndex((s) => s.id === ord.stage);
              const canAdvance =
                currentUser &&
                (currentUser.role === 'admin' ||
                  currentUser.role === 'pengurus' ||
                  currentUser.id === ord.sellerId);
              const nextStage =
                currentIdx >= 0 && currentIdx < ORDER_STAGES.length - 1
                  ? ORDER_STAGES[currentIdx + 1]
                  : null;

              return (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 space-y-5"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-neutral-100 dark:border-neutral-800 pb-4">
                    <div>
                      <div className="font-mono-tabular text-xs font-bold text-red-600 dark:text-red-400">
                        {ord.orderNumber} · {ord.paymentMethod.toUpperCase()} ({ord.paymentReference})
                      </div>
                      <h3 className="font-display text-lg font-bold text-neutral-950 dark:text-white mt-0.5">
                        {ord.items.map((i) => `${i.title} ×${i.qty}`).join(', ')}
                      </h3>
                      <div className="text-xs text-neutral-500 mt-1">
                        Pembeli: {ord.buyerName} · Penjual: {ord.sellerName} · Tujuan: {ord.shippingAddress}
                      </div>
                    </div>
                    <div className="text-left md:text-right">
                      <div className="font-mono-tabular text-lg font-bold text-neutral-950 dark:text-white">
                        {formatCurrencyIDR(ord.totalAmount)}
                      </div>
                      <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                        {ord.courierName}
                      </div>
                    </div>
                  </div>

                  {/* Step Progress Bar */}
                  <div className="grid grid-cols-5 gap-2">
                    {ORDER_STAGES.map((st, idx) => {
                      const done = idx <= currentIdx;
                      return (
                        <div key={st.id} className="space-y-1.5">
                          <div
                            className={`h-2 rounded-full ${
                              done ? 'bg-red-600' : 'bg-neutral-200 dark:bg-neutral-800'
                            }`}
                          />
                          <div
                            className={`text-[11px] font-semibold ${
                              done
                                ? 'text-neutral-950 dark:text-white'
                                : 'text-neutral-400 dark:text-neutral-600'
                            }`}
                          >
                            {st.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Checkpoint Timeline */}
                  <div className="space-y-2 pt-2">
                    {ord.checkpoints.map((cp, idx) => (
                      <div
                        key={`${cp.stage}-${idx}`}
                        className="flex items-start justify-between gap-4 text-xs"
                      >
                        <div className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-red-600 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                              {cp.label}
                            </span>
                            <span className="text-neutral-500"> · {cp.location}</span>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-neutral-400 shrink-0">
                          {new Date(cp.timestamp).toLocaleTimeString('id-ID', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>

                  {canAdvance && nextStage && (
                    <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={trackingLoc}
                        onChange={(e) => setTrackingLoc(e.target.value)}
                        placeholder="Lokasi checkpoint pengiriman..."
                        className="flex-1 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-xs text-neutral-950 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateOrderStatus(ord.id, nextStage.id, trackingLoc)}
                        className="rounded-xl bg-neutral-950 dark:bg-white px-4 py-2 text-xs font-bold text-white dark:text-neutral-950 hover:opacity-90 whitespace-nowrap"
                      >
                        Perbarui ke: {nextStage.label}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUB-TAB 4: TRANSACTION HISTORY & BUDGET MANAGER */}
      {subTab === 'budget' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 flex flex-col justify-between">
              <div>
                <div className="text-xs text-neutral-500">Saldo Dompet KPL</div>
                <div className="mt-1 font-mono-tabular text-2xl font-bold text-neutral-950 dark:text-white">
                  {formatCurrencyIDR(currentUser?.walletBalance || 0)}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onTopupWallet(500000, `DANA ${DANA_PAYMENT_NUMBER} a.n. ${DANA_ACCOUNT_NAME}`)
                  }
                  className="rounded-lg bg-[#118EEA] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0d7cd1]"
                >
                  + Isi Rp 500rb (DANA)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onTopupWallet(
                      1000000,
                      `QRIS → DANA ${DANA_PAYMENT_NUMBER} a.n. ${DANA_ACCOUNT_NAME}`
                    )
                  }
                  className="rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  + Isi Rp 1jt (QRIS → DANA)
                </button>
              </div>
            </div>

            {/* Kartu Pembayaran Resmi DANA Marketplace */}
            <div className="rounded-2xl bg-gradient-to-br from-[#118EEA] via-[#0E79CC] to-[#085496] p-5 text-white shadow-lg flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-sky-100">
                    Kartu Pembayaran Marketplace
                  </div>
                  <div className="mt-0.5 font-display text-lg font-extrabold tracking-tight">
                    DANA Official
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wide">
                  <QrCode className="w-3.5 h-3.5" />
                  QRIS Ready
                </span>
              </div>

              <div className="mt-4">
                <div className="text-[11px] text-sky-100">Nomor DANA &amp; Tujuan QRIS</div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <span className="font-mono-tabular text-lg font-extrabold tracking-wider">
                    {DANA_PAYMENT_NUMBER}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyDanaNumber}
                    className="inline-flex items-center gap-1 rounded-lg bg-white text-[#085496] px-2.5 py-1 text-[11px] font-bold hover:bg-sky-50 transition-colors shrink-0"
                  >
                    {copiedDana ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedDana ? 'Disalin' : 'Salin'}</span>
                  </button>
                </div>
                <div className="mt-1 text-xs font-semibold text-white/95">
                  a.n. {DANA_ACCOUNT_NAME}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-neutral-500">Pemakaian Anggaran Belanja Bulan Ini</div>
                  <div className="mt-1 font-mono-tabular text-xl font-bold text-neutral-950 dark:text-white">
                    {formatCurrencyIDR(monthlySpent)}{' '}
                    <span className="text-xs font-normal text-neutral-500">
                      / {formatCurrencyIDR(budgetLimit)}
                    </span>
                  </div>
                </div>
                <span className="font-mono-tabular text-sm font-bold text-red-600">{budgetPct}%</span>
              </div>
              <div className="mt-4 h-2.5 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    budgetPct > 85 ? 'bg-red-600' : 'bg-amber-400'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
                Riwayat Transaksi Detail
              </h2>
              <button
                type="button"
                onClick={exportTransactionsCsv}
                className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.exportCsv}</span>
              </button>
            </div>
            <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {transactions.length === 0 ? (
                <div className="p-8 text-center text-sm text-neutral-500">
                  Masuk ke akun Anda untuk melihat riwayat transaksi pribadi.
                </div>
              ) : (
                transactions.map((tx) => (
                  <div key={tx.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                        {tx.title}
                      </div>
                      <div className="text-xs text-neutral-500 font-mono-tabular">
                        {tx.category} · Ref: {tx.reference} ·{' '}
                        {new Date(tx.createdAt).toLocaleDateString('id-ID')}
                      </div>
                    </div>
                    <div
                      className={`font-mono-tabular text-sm font-bold ${
                        tx.direction === 'in'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {tx.direction === 'in' ? '+' : '-'} {formatCurrencyIDR(tx.amount)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SLIDE-OVER CART & 3RD-PARTY PAYMENT CHECKOUT DRAWER */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-neutral-900 h-full pt-safe pb-safe flex flex-col justify-between border-l border-neutral-200 dark:border-neutral-800 shadow-2xl">
            <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-red-600" />
                <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">
                  Keranjang & Checkout
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleCheckoutSubmit}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {cartItemsDetailed.length === 0 ? (
                <p className="text-sm text-neutral-500 text-center py-10">
                  Keranjang belanja masih kosong.
                </p>
              ) : (
                <>
                  <div className="space-y-3">
                    {cartItemsDetailed.map((item) => (
                      <div
                        key={item.productId}
                        className="flex items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800"
                      >
                        <div>
                          <div className="text-sm font-semibold text-neutral-950 dark:text-white">
                            {item.product.title}
                          </div>
                          <div className="text-xs font-mono-tabular text-neutral-500">
                            {formatCurrencyIDR(item.product.price)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.productId, -1)}
                            className="h-7 w-7 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-bold"
                          >
                            -
                          </button>
                          <span className="font-mono-tabular text-xs font-bold w-5 text-center">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.productId, 1)}
                            className="h-7 w-7 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1.5">
                      Alamat / Posko Tujuan Pengiriman
                    </label>
                    <input
                      type="text"
                      required
                      value={shippingAddress}
                      onChange={(e) => setShippingAddress(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-950 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-2">
                      Kartu &amp; Metode Pembayaran Marketplace
                    </label>
                    <div className="space-y-2">
                      {PAYMENT_OPTIONS.map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setPaymentMethod(pm.id)}
                          className={`w-full text-left rounded-xl border p-3 transition-colors ${
                            paymentMethod === pm.id
                              ? pm.id === 'dana' || pm.id === 'qris'
                                ? 'border-[#118EEA] bg-sky-50/80 dark:bg-sky-950/30'
                                : 'border-red-600 bg-red-50/70 dark:bg-red-950/30'
                              : 'border-neutral-200 dark:border-neutral-800'
                          }`}
                        >
                          <div className="text-xs font-bold text-neutral-950 dark:text-white">
                            {pm.label}
                          </div>
                          <div className="text-[11px] text-neutral-500 mt-0.5">{pm.desc}</div>
                        </button>
                      ))}
                    </div>

                    {(paymentMethod === 'dana' || paymentMethod === 'qris') && (
                      <div className="mt-3 rounded-2xl bg-gradient-to-br from-[#118EEA] via-[#0E79CC] to-[#085496] p-4 text-white shadow-lg space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Smartphone className="w-4 h-4 text-sky-100 shrink-0" />
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-100">
                                {paymentMethod === 'qris'
                                  ? 'QRIS → Dialihkan ke DANA'
                                  : 'Kartu Pembayaran DANA Resmi'}
                              </div>
                              <div className="text-sm font-extrabold">
                                DANA · a.n. {DANA_ACCOUNT_NAME}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleCopyDanaNumber}
                            className="inline-flex items-center gap-1 rounded-lg bg-white text-[#085496] px-2.5 py-1 text-[11px] font-bold hover:bg-sky-50 transition-colors shrink-0"
                          >
                            {copiedDana ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedDana ? 'Disalin' : 'Salin No.'}</span>
                          </button>
                        </div>

                        <div className="rounded-xl bg-white/15 px-3 py-2 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[10px] text-sky-100">Nomor DANA Tujuan</div>
                            <div className="font-mono-tabular text-base font-extrabold tracking-wider">
                              {DANA_PAYMENT_NUMBER}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] text-sky-100">Atas Nama</div>
                            <div className="text-xs font-bold">{DANA_ACCOUNT_NAME}</div>
                          </div>
                        </div>

                        {paymentMethod === 'qris' && (
                          <div className="rounded-xl bg-white p-3 text-neutral-900 flex items-center gap-3">
                            <svg
                              viewBox="0 0 20 20"
                              className="w-20 h-20 shrink-0 rounded-md border border-neutral-200 p-1 bg-white"
                              aria-label={`QRIS DANA ${DANA_PAYMENT_NUMBER} a.n. ${DANA_ACCOUNT_NAME}`}
                            >
                              {QR_MATRIX.map((row, y) =>
                                row.map((cell, x) =>
                                  cell ? (
                                    <rect
                                      key={`${x}-${y}`}
                                      x={x}
                                      y={y}
                                      width={1}
                                      height={1}
                                      fill="#09090B"
                                    />
                                  ) : null
                                )
                              )}
                            </svg>
                            <div className="min-w-0 space-y-1">
                              <div className="inline-flex items-center gap-1 rounded bg-[#118EEA]/10 text-[#085496] px-1.5 py-0.5 text-[10px] font-bold">
                                <QrCode className="w-3 h-3" />
                                <span>QRIS → DANA {DANA_PAYMENT_NUMBER}</span>
                              </div>
                              <p className="text-[11px] leading-snug text-neutral-700">
                                Pembayaran <strong>QRIS</strong> diarahkan ke akun{' '}
                                <strong>DANA {DANA_PAYMENT_NUMBER}</strong> a.n.{' '}
                                <strong>{DANA_ACCOUNT_NAME}</strong>.
                              </p>
                              <div className="font-mono-tabular text-xs font-bold text-[#085496]">
                                Nominal: {formatCurrencyIDR(cartTotal)}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              {cartItemsDetailed.length > 0 && (
                <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-neutral-600 dark:text-neutral-400">
                      Total Pembayaran
                    </span>
                    <span className="font-mono-tabular text-lg font-bold text-neutral-950 dark:text-white">
                      {formatCurrencyIDR(cartTotal)}
                    </span>
                  </div>

                  {!currentUser ? (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-3 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
                        <strong>Login Diperlukan:</strong> Untuk melanjutkan pembelian &amp; checkout di Pasar Komunitas, pembeli wajib masuk atau mendaftar akun terlebih dahulu.
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onRequireLogin?.(
                            'Silakan masuk atau daftar akun terlebih dahulu untuk menyelesaikan checkout pesanan Anda.'
                          )
                        }
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#EF1010] py-3 text-sm font-bold text-white hover:bg-red-700 transition-colors"
                      >
                        <LogIn className="w-4 h-4" />
                        <span>Masuk / Daftar untuk Checkout</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="submit"
                      disabled={checkingOut}
                      className="w-full rounded-xl bg-red-600 py-3 text-sm font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-50"
                    >
                      {checkingOut ? 'Memproses Pembayaran...' : t.checkout}
                    </button>
                  )}
                </div>
              )}
            </form>
          </div>
        </div>
      )}
      {/* Floating Icon-Only Jual Produk Button directly above Floating Chat button (members only) */}
      {currentUser && (
        <button
          type="button"
          onClick={() => {
            setSubTab((prev) => (prev === 'sell' ? 'shop' : 'sell'));
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label={t.sellProduct}
          title={t.sellProduct}
          className={`fixed right-[max(1rem,env(safe-area-inset-right,0px))] bottom-[calc(8.5rem+env(safe-area-inset-bottom,0px))] md:bottom-[5.25rem] md:right-6 z-40 h-12 w-12 rounded-full shadow-xl border-2 flex items-center justify-center hover:scale-105 active:scale-95 transition-all no-print ${
            subTab === 'sell'
              ? 'bg-[#FFE600] border-[#EF1010] text-[#09090B]'
              : 'bg-[#EF1010] border-[#FFE600] text-white hover:bg-red-700'
          }`}
        >
          <Store className="w-5 h-5 shrink-0" />
        </button>
      )}
    </div>
    </PullToRefresh>
  );
};
