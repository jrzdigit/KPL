import React from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __KPL_MOUNTED__?: boolean;
  }
}

// Signal to index.html pre-mount watchdog that the JS bundle executed
window.__KPL_MOUNTED__ = true;

// Google Maps Platform Tier 1 Quota & Auth Failure Listener (Demo Key Defense)
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origError = console.error;
console.error = (...args: unknown[]) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

// Register PWA Service Worker safely for offline mode
try {
  if ('serviceWorker' in navigator) {
    registerSW({
      immediate: true,
      onRegisterError: () => {
        // Ignore SW errors on restricted or subpath hosts
      },
    });
  }
} catch {
  // Ignore SW initialization error
}

type ErrorPhase = 'render' | 'runtime' | 'rejection';

interface BoundaryState {
  hasError: boolean;
  phase: ErrorPhase;
  name: string;
  message: string;
  stack: string;
  componentStack: string;
  timestamp: string;
}

const INITIAL_ERROR_STATE: BoundaryState = {
  hasError: false,
  phase: 'render',
  name: '',
  message: '',
  stack: '',
  componentStack: '',
  timestamp: '',
};

function isIgnorableNoise(message: string, sourceOrStack = ''): boolean {
  const lower = message.toLowerCase();
  const srcLower = sourceOrStack.toLowerCase();
  return (
    lower.includes('resizeobserver loop') ||
    lower.includes('websocket') ||
    lower.includes('hmr') ||
    lower.includes('script error.') ||
    srcLower.includes('@vite/client') ||
    lower.includes('sendbeforeconnecterror')
  );
}

async function clearPwaCachesAndReload(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Proceed with reload even if cache cleanup partially fails
  }
  window.location.reload();
}

function getSafeEnvSummary() {
  const winCfg = (window as unknown as { firebaseConfig?: { projectId?: string; databaseURL?: string } })
    .firebaseConfig;
  let dbHost = '-';
  if (winCfg?.databaseURL) {
    try {
      dbHost = new URL(winCfg.databaseURL).host;
    } catch {
      dbHost = winCfg.databaseURL;
    }
  }
  return {
    path: `${window.location.origin}${window.location.pathname}`,
    online: navigator.onLine ? 'Online' : 'Offline',
    secureContext: window.isSecureContext ? 'HTTPS / Aman' : 'HTTP Non-Secure',
    hasWebCrypto: Boolean(window.crypto?.subtle) ? 'Tersedia' : 'Tidak Tersedia',
    firebaseProject: winCfg?.projectId || 'Fallback Default',
    firebaseDbHost: dbHost,
  };
}

class RootErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = INITIAL_ERROR_STATE;
  }

  static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    return {
      hasError: true,
      phase: 'render',
      name: error?.name || 'RenderError',
      message: error?.message || 'Terjadi kesalahan saat merender antarmuka aplikasi.',
      stack: error?.stack || '',
      timestamp: new Date().toISOString(),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    this.setState({
      hasError: true,
      phase: 'render',
      name: error?.name || 'RenderError',
      message: error?.message || 'Terjadi kesalahan saat merender antarmuka aplikasi.',
      stack: error?.stack || '',
      componentStack: info?.componentStack || '',
      timestamp: new Date().toISOString(),
    });
  }

  private handleWindowError = (event: ErrorEvent) => {
    const msg = event.error?.message || event.message || 'Kesalahan runtime JavaScript.';
    const src = event.error?.stack || event.filename || '';
    if (isIgnorableNoise(msg, src)) return;
    this.setState({
      hasError: true,
      phase: 'runtime',
      name: event.error?.name || 'RuntimeError',
      message: msg,
      stack:
        event.error?.stack ||
        (event.filename ? `Sumber: ${event.filename}:${event.lineno}:${event.colno}` : ''),
      timestamp: new Date().toISOString(),
    });
  };

  private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
        ? reason
        : 'Promise async gagal tanpa handler.';
    const stack = reason instanceof Error && reason.stack ? reason.stack : '';
    if (isIgnorableNoise(msg, stack)) return;
    this.setState({
      hasError: true,
      phase: 'rejection',
      name: reason instanceof Error ? reason.name : 'UnhandledRejection',
      message: msg,
      stack,
      timestamp: new Date().toISOString(),
    });
  };

  componentDidMount() {
    window.addEventListener('error', this.handleWindowError);
    window.addEventListener('unhandledrejection', this.handleUnhandledRejection);
  }

  componentWillUnmount() {
    window.removeEventListener('error', this.handleWindowError);
    window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
  }

  render() {
    if (this.state.hasError) {
      const env = getSafeEnvSummary();
      const phaseLabel =
        this.state.phase === 'render'
          ? 'Kesalahan Render UI'
          : this.state.phase === 'rejection'
          ? 'Kesalahan Async / Firebase Init'
          : 'Kesalahan Runtime / Skrip';

      return (
        <div className="min-h-screen bg-[#09090B] text-white flex flex-col items-center justify-center p-5">
          <div className="w-full max-w-lg rounded-2xl border border-neutral-800 bg-neutral-950 p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="./Logokpl.jpeg"
                alt="Logo KPL"
                className="h-12 w-12 rounded-xl object-contain border border-neutral-800"
              />
              <div className="min-w-0">
                <div className="inline-block rounded-md bg-red-950/80 border border-red-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-300">
                  {phaseLabel}
                </div>
                <h1 className="text-base font-bold text-[#FFE600] mt-1">
                  Kordinasi Pantauan Lintas
                </h1>
              </div>
            </div>

            <div className="rounded-xl border border-red-900/70 bg-red-950/30 p-3.5 space-y-1">
              <div className="text-xs font-bold text-red-300">{this.state.name}</div>
              <p className="text-xs text-neutral-200 break-words leading-relaxed">
                {this.state.message}
              </p>
            </div>

            <div className="rounded-xl border border-neutral-800 bg-neutral-900/70 p-3 text-[11px] text-neutral-300 space-y-1 font-mono">
              <div>URL: {env.path}</div>
              <div>
                Status: {env.online} · {env.secureContext} · WebCrypto: {env.hasWebCrypto}
              </div>
              <div>
                Firebase: {env.firebaseProject} ({env.firebaseDbHost})
              </div>
              {this.state.timestamp && <div>Waktu: {this.state.timestamp}</div>}
            </div>

            {(this.state.stack || this.state.componentStack) && (
              <details className="rounded-xl border border-neutral-800 bg-neutral-900/50 p-3 text-[11px] text-neutral-400">
                <summary className="cursor-pointer font-semibold text-neutral-300">
                  Detail Teknis (Stack Trace)
                </summary>
                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] text-neutral-400">
                  {this.state.stack}
                  {this.state.componentStack ? `\n--- Component Stack ---\n${this.state.componentStack}` : ''}
                </pre>
              </details>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 min-w-[140px] rounded-xl bg-[#EF1010] px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700 transition-colors"
              >
                Muat Ulang Aplikasi
              </button>
              <button
                type="button"
                onClick={() => {
                  void clearPwaCachesAndReload();
                }}
                className="flex-1 min-w-[160px] rounded-xl border border-neutral-700 bg-neutral-900 px-4 py-2.5 text-xs font-bold text-[#FFE600] hover:bg-neutral-800 transition-colors"
              >
                Reset Cache PWA & Muat Ulang
              </button>
              {this.state.phase !== 'render' && (
                <button
                  type="button"
                  onClick={() => this.setState(INITIAL_ERROR_STATE)}
                  className="w-full rounded-xl border border-neutral-800 px-3 py-2 text-[11px] font-semibold text-neutral-400 hover:text-white"
                >
                  Abaikan & Lanjutkan ke Aplikasi
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');

if (!rootElement) {
  document.body.innerHTML =
    '<div style="min-height:100vh;background:#09090B;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px;font-family:sans-serif;text-align:center;"><div><h1 style="color:#FFE600;margin-bottom:8px;">Elemen #root Tidak Ditemukan</h1><p style="font-size:13px;color:#d4d4d8;">Struktur index.html tidak memiliki container #root untuk merender aplikasi.</p></div></div>';
} else {
  try {
    createRoot(rootElement).render(
      <RootErrorBoundary>
        <App />
      </RootErrorBoundary>
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    rootElement.innerHTML = `<div style="min-height:100vh;background:#09090B;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px;font-family:sans-serif;text-align:center;"><div style="max-width:440px;border:1px solid #27272a;border-radius:16px;padding:24px;background:#111113;"><h1 style="color:#FFE600;font-size:18px;margin-bottom:8px;">Gagal Memulai Aplikasi</h1><p style="font-size:13px;color:#fca5a5;margin-bottom:16px;">${msg}</p><button onclick="location.reload()" style="background:#EF1010;color:#fff;border:none;border-radius:10px;padding:10px 16px;font-weight:bold;cursor:pointer;">Muat Ulang</button></div></div>`;
  }
}

