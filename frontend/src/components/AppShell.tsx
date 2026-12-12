import { PointerEvent, ReactNode, TouchEvent, useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  FolderGit2,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Settings,
  WifiOff,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../api/client';
import { User } from '../types';
import { BrandMark, BrandWordmark } from './BrandMark';

interface AppShellProps {
  user: User;
  children: ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({ user, children }: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    const checkSwUpdate = () => {
      navigator.serviceWorker.getRegistration().then((reg) => {
        reg?.update().catch(() => undefined);
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkSwUpdate();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', checkSwUpdate);
    checkSwUpdate();

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', checkSwUpdate);
    };
  }, []);

  async function handleManualRefresh() {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update().catch(() => undefined);
      }
      await queryClient.invalidateQueries();
    } finally {
      setTimeout(() => setIsRefreshing(false), 400);
    }
  }

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    if (window.scrollY <= 0 && e.touches.length === 1) {
      touchStartYRef.current = e.touches[0].clientY;
    } else {
      touchStartYRef.current = null;
    }
  }

  function handleTouchMove(e: TouchEvent<HTMLDivElement>) {
    if (touchStartYRef.current === null || window.scrollY > 0) return;
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 0) {
      setPullDistance(Math.min(72, delta * 0.45));
    }
  }

  function handleTouchEnd() {
    if (pullDistance >= 52) {
      handleManualRefresh();
    }
    touchStartYRef.current = null;
    setPullDistance(0);
  }

  const { data: notifData } = useQuery({
    queryKey: ['notifications', 'ALL'],
    queryFn: () => apiRequest<{ unreadCount: number }>('/notifications?filter=ALL'),
    refetchInterval: 60_000,
  });

  const unreadCount = notifData?.unreadCount ?? 0;

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of transport error
    } finally {
      queryClient.clear();
      navigate('/login');
      setIsLoggingOut(false);
    }
  }

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/repositories', label: 'Repositories', mobileLabel: 'Repos', icon: FolderGit2 },
    { to: '/notifications', label: 'Notifications', mobileLabel: 'Alerts', icon: Bell, badge: unreadCount },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  const activeIndex = Math.max(
    0,
    navItems.findIndex((item) =>
      item.to === '/'
        ? location.pathname === '/'
        : location.pathname.startsWith(item.to),
    ),
  );

  const trackRef = useRef<HTMLDivElement>(null);
  const dragStartXRef = useRef<number | null>(null);
  const didDragRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragProgress, setDragProgress] = useState<number | null>(null);

  function calcProgressFromClientX(clientX: number): number {
    const el = trackRef.current;
    if (!el) return activeIndex;
    const rect = el.getBoundingClientRect();
    const raw = ((clientX - rect.left) / rect.width) * navItems.length - 0.5;
    return Math.max(0, Math.min(navItems.length - 1, raw));
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragStartXRef.current = e.clientX;
    didDragRef.current = false;
    setIsDragging(true);
    setDragProgress(activeIndex);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!isDragging || dragStartXRef.current === null) return;
    if (!didDragRef.current && Math.abs(e.clientX - dragStartXRef.current) > 6) {
      didDragRef.current = true;
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors on synthetic touch events
        }
      }
    }
    if (didDragRef.current) {
      setDragProgress(calcProgressFromClientX(e.clientX));
    }
  }

  function handlePointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalIndex =
      didDragRef.current && dragProgress !== null
        ? Math.round(dragProgress)
        : Math.round(calcProgressFromClientX(e.clientX));

    setIsDragging(false);
    setDragProgress(null);
    dragStartXRef.current = null;

    if (didDragRef.current) {
      const target = navItems[finalIndex];
      if (target && target.to !== location.pathname) {
        navigate(target.to);
      }
      setTimeout(() => {
        didDragRef.current = false;
      }, 50);
    }
  }

  const visualIndex = isDragging && dragProgress !== null ? dragProgress : activeIndex;
  const highlightedIndex = Math.round(visualIndex);

  return (
    <div className="min-h-screen bg-[var(--color-paper)] text-[var(--color-ink)] flex flex-col md:flex-row">
      {/* Desktop Warm Sand Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[var(--color-paper-3)] border-r-[1.5px] border-[var(--color-rule)]">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b-[1.5px] border-[var(--color-rule)]">
          <BrandMark className="w-7 h-7" />
          <BrandWordmark />
        </div>

        <nav aria-label="Primary" className="flex-1 px-3.5 py-5 space-y-1.5">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `relative flex items-center justify-between h-10 px-3.5 rounded-full text-[13px] font-bold motion-safe:transition-[background-color,color,border-color,box-shadow] duration-[var(--dur-micro)] ease-[var(--ease-out)] ${
                  isActive
                    ? 'bg-[var(--color-paper-2)] text-[var(--color-ink)] border-[1.5px] border-[var(--color-rule)] shadow-[var(--shadow-card-sm)]'
                    : 'text-[var(--color-muted)] border-[1.5px] border-transparent hover:bg-[var(--color-paper)]/75 hover:text-[var(--color-ink)]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5">
                    <item.icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[var(--color-ink)]' : 'text-[var(--color-muted)]'
                      }`}
                      strokeWidth={isActive ? 2.2 : 1.8}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="font-mono-measured text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--color-accent)] text-[var(--color-ink)] border border-[var(--color-accent-lip)] shadow-[0_1px_0_var(--color-accent-lip)]">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  ) : null}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-3.5 border-t-[1.5px] border-[var(--color-rule)]">
          <div className="rounded-[16px] bg-[var(--color-paper)] border-[1.5px] border-[var(--color-rule)] shadow-[var(--shadow-card-sm)] p-2.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[var(--color-ink)] text-[#FFFFFF] text-[11px] font-extrabold flex items-center justify-center shrink-0">
                {getInitials(user.name)}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--color-ink)] truncate">
                  {user.name}
                </div>
                <div className="text-[11px] font-medium text-[var(--color-muted)] truncate">
                  {user.email}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              title="Sign out"
              aria-label="Sign out"
              className="w-8 h-8 inline-flex items-center justify-center rounded-xl bg-[var(--color-paper-3)] border-[1.5px] border-[var(--color-rule-2)] shadow-[0_2px_0_var(--color-rule-2)] text-[var(--color-ink)] hover:bg-[var(--color-paper-4)] active:translate-y-[1px] active:shadow-[0_1px_0_var(--color-rule-2)] transition-all duration-[var(--dur-micro)] cursor-pointer shrink-0 disabled:opacity-45"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 md:pl-64 flex flex-col min-h-screen"
      >
        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-30 bg-[var(--color-paper-3)]/95 backdrop-blur-md border-b-[1.5px] border-[var(--color-rule)] pt-safe">
          <div className="h-14 px-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BrandMark className="w-6 h-6" />
              <BrandWordmark compact />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={isRefreshing}
                className="w-8 h-8 inline-flex items-center justify-center rounded-xl bg-[var(--color-paper-2)] border-[1.5px] border-[var(--color-rule)] shadow-[0_2px_0_var(--color-rule)] text-[var(--color-ink)] hover:bg-[var(--color-paper)] active:translate-y-[1px] transition-all cursor-pointer disabled:opacity-45"
                aria-label="Refresh app"
                title="Refresh data and check for updates"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshing ? 'motion-safe:animate-spin' : ''}`}
                  strokeWidth={2}
                />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="w-8 h-8 inline-flex items-center justify-center rounded-xl bg-[var(--color-paper-2)] border-[1.5px] border-[var(--color-rule)] shadow-[0_2px_0_var(--color-rule)] text-[var(--color-ink)] hover:bg-[var(--color-paper)] active:translate-y-[1px] transition-all cursor-pointer disabled:opacity-45"
                aria-label="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        </header>

        {pullDistance > 8 && (
          <div
            className="md:hidden flex items-center justify-center overflow-hidden text-xs font-bold text-[var(--color-muted)] transition-[opacity] duration-[var(--dur-micro)]"
            style={{ height: `${pullDistance}px` }}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 mr-1.5 ${
                pullDistance >= 52 ? 'text-[var(--color-ink)] motion-safe:animate-spin' : 'text-[var(--color-muted)]'
              }`}
              strokeWidth={2}
            />
            <span>{pullDistance >= 52 ? 'Release to refresh' : 'Pull to refresh'}</span>
          </div>
        )}

        {!isOnline && (
          <div className="bg-[var(--color-warn-soft)] border-b-[1.5px] border-[var(--color-warn-border)] px-4 py-2 text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5 text-[var(--color-warn)]" strokeWidth={2} />
            <span>Offline mode: showing cached data</span>
          </div>
        )}

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-28 md:pb-12">
          {children}
        </main>

        {/* Mobile Bottom Floating Pill Dock */}
        <nav
          aria-label="Mobile"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 pointer-events-none px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
        >
          <div className="pointer-events-auto relative mx-auto max-w-md rounded-[22px] p-1.5 bg-[var(--color-paper-3)]/95 backdrop-blur-md border-[1.5px] border-[var(--color-rule-2)] shadow-[var(--shadow-float)] touch-none select-none">
            <div
              ref={trackRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              className="relative grid grid-cols-4 h-13 cursor-grab active:cursor-grabbing"
            >
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 left-0 w-1/4 p-0.5 ${
                  isDragging
                    ? 'transition-none'
                    : 'motion-safe:transition-transform motion-reduce:transition-none duration-[var(--dur-short)] ease-[var(--ease-out)]'
                }`}
                style={{ transform: `translateX(${visualIndex * 100}%)` }}
              >
                <div className="w-full h-full rounded-[16px] bg-[var(--color-paper-2)] border-[1.5px] border-[var(--color-rule)] shadow-[var(--shadow-card-sm)]" />
              </div>

              {navItems.map((item, idx) => {
                const active = highlightedIndex === idx;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={(e) => {
                      if (didDragRef.current) {
                        e.preventDefault();
                      }
                    }}
                    draggable={false}
                    className={`relative z-10 flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold motion-safe:transition-colors duration-[var(--dur-micro)] ease-[var(--ease-out)] select-none ${
                      active
                        ? 'text-[var(--color-ink)]'
                        : 'text-[var(--color-muted)] hover:text-[var(--color-ink-2)]'
                    }`}
                  >
                    <div className="relative">
                      <item.icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.7} />
                      {item.badge ? (
                        <span className="font-mono-measured absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-extrabold rounded-full bg-[var(--color-accent)] border border-[var(--color-accent-lip)] text-[var(--color-ink)]">
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      ) : null}
                    </div>
                    <span>{item.mobileLabel ?? item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        </nav>
      </div>
    </div>
  );
}
