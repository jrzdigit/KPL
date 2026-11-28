import React, { useRef, useState } from 'react';
import { ArrowDown, RefreshCw } from 'lucide-react';

interface PullToRefreshProps {
  onRefresh?: () => Promise<void>;
  children: React.ReactNode;
}

const PULL_THRESHOLD = 56;
const MAX_PULL = 88;

export const PullToRefresh: React.FC<PullToRefreshProps> = ({ onRefresh, children }) => {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const isPointerDraggingRef = useRef(false);
  const isPullingRef = useRef(false);

  const canStartPull = () => {
    if (!onRefresh || isRefreshing) return false;
    if (typeof window !== 'undefined' && window.scrollY > 2) return false;
    return true;
  };

  const triggerRefresh = async () => {
    if (!onRefresh || isRefreshing) {
      setPullDistance(0);
      return;
    }
    setIsRefreshing(true);
    setPullDistance(48);
    const minDelay = new Promise((resolve) => setTimeout(resolve, 450));
    try {
      await Promise.all([onRefresh(), minDelay]);
    } finally {
      setIsRefreshing(false);
      setPullDistance(0);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!canStartPull() || e.touches.length !== 1) return;
    startYRef.current = e.touches[0].clientY;
    isPullingRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (startYRef.current === null || isRefreshing || !onRefresh) return;
    if (typeof window !== 'undefined' && window.scrollY > 2) {
      startYRef.current = null;
      isPullingRef.current = false;
      setPullDistance(0);
      return;
    }

    const deltaY = e.touches[0].clientY - startYRef.current;
    if (deltaY > 6) {
      isPullingRef.current = true;
      const damped = Math.min(MAX_PULL, deltaY * 0.45);
      setPullDistance(damped);
    } else if (isPullingRef.current) {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (startYRef.current === null) return;
    startYRef.current = null;
    if (isPullingRef.current && pullDistance >= PULL_THRESHOLD) {
      isPullingRef.current = false;
      void triggerRefresh();
    } else {
      isPullingRef.current = false;
      setPullDistance(0);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || e.button !== 0 || !canStartPull()) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, select, [role="button"]')) return;
    startYRef.current = e.clientY;
    isPointerDraggingRef.current = true;
    isPullingRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDraggingRef.current || startYRef.current === null || isRefreshing) return;
    if (typeof window !== 'undefined' && window.scrollY > 2) {
      isPointerDraggingRef.current = false;
      startYRef.current = null;
      setPullDistance(0);
      return;
    }
    const deltaY = e.clientY - startYRef.current;
    if (deltaY > 10) {
      isPullingRef.current = true;
      setPullDistance(Math.min(MAX_PULL, deltaY * 0.45));
    }
  };

  const handlePointerUp = () => {
    if (!isPointerDraggingRef.current) return;
    isPointerDraggingRef.current = false;
    startYRef.current = null;
    if (isPullingRef.current && pullDistance >= PULL_THRESHOLD) {
      isPullingRef.current = false;
      void triggerRefresh();
    } else {
      isPullingRef.current = false;
      setPullDistance(0);
    }
  };

  const readyToRefresh = pullDistance >= PULL_THRESHOLD;

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`relative ${pullDistance > 8 ? 'select-none' : ''}`}
    >
      {/* Pull-to-Refresh Indicator */}
      <div
        aria-live="polite"
        style={{
          height: `${pullDistance}px`,
          opacity: pullDistance > 6 || isRefreshing ? 1 : 0,
        }}
        className="overflow-hidden flex items-center justify-center transition-[height,opacity] duration-200 ease-out"
      >
        <div
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-bold shadow-sm ${
            isRefreshing
              ? 'border-[#EF1010]/40 bg-red-50 text-[#EF1010] dark:bg-red-950/60 dark:text-red-300'
              : readyToRefresh
              ? 'border-[#FFE600] bg-[#09090B] text-[#FFE600]'
              : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-300'
          }`}
        >
          {isRefreshing ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <ArrowDown
              className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                readyToRefresh ? 'rotate-180' : ''
              }`}
            />
          )}
          <span>
            {isRefreshing
              ? 'Memperbarui data...'
              : readyToRefresh
              ? 'Lepaskan untuk memperbarui'
              : 'Tarik ke bawah untuk memperbarui'}
          </span>
        </div>
      </div>

      {children}
    </div>
  );
};
