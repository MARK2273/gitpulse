import { PointerEvent, ReactNode, TouchEvent, useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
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

interface AppShellProps {
  user: User;
  children: ReactNode;
}

export function AppShell({ user, children }: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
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

  // Automatically check for new PWA deployments when app comes to foreground and reload on SW update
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
      setPullDistance(Math.min(80, delta * 0.45));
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
    await apiRequest('/auth/logout', { method: 'POST' });
    queryClient.clear();
    navigate('/login');
  }

  const navItems = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/repositories', label: 'Repos', icon: FolderGit2 },
    { to: '/notifications', label: 'Alerts', icon: Bell, badge: unreadCount },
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
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    setDragProgress(activeIndex);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!isDragging || dragStartXRef.current === null) return;
    if (Math.abs(e.clientX - dragStartXRef.current) > 6) {
      didDragRef.current = true;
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
      // Reset after click event phase
      setTimeout(() => {
        didDragRef.current = false;
      }, 50);
    }
  }

  const visualIndex = isDragging && dragProgress !== null ? dragProgress : activeIndex;
  const highlightedIndex = Math.round(visualIndex);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-slate-200/80">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-100">
          <div className="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center">
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-900">GitPulse</div>
            <div className="text-[11px] text-slate-500">Activity Monitor</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <span className="flex items-center gap-2.5">
                <item.icon className="w-4 h-4" />
                {item.label}
              </span>
              {item.badge ? (
                <span className="px-1.5 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-500 text-white">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-900 truncate">{user.name}</div>
            <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex-1 md:pl-60 flex flex-col min-h-screen"
      >
        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-30 bg-white/80 backdrop-blur-xl backdrop-saturate-150 border-b border-slate-200/70 pt-safe">
          <div className="h-14 px-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center">
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <span className="text-base font-semibold tracking-tight text-slate-900">
                GitPulse
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleManualRefresh}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Refresh app"
                title="Refresh data & check for updates"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {pullDistance > 8 && (
          <div
            className="md:hidden flex items-center justify-center overflow-hidden text-xs text-slate-500 transition-all"
            style={{ height: `${pullDistance}px` }}
          >
            <RefreshCw
              className={`w-4 h-4 mr-1.5 ${
                pullDistance >= 52 ? 'text-slate-900 animate-spin' : 'text-slate-400'
              }`}
            />
            <span>{pullDistance >= 52 ? 'Release to refresh' : 'Pull to refresh'}</span>
          </div>
        )}

        {!isOnline && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-800 flex items-center justify-center gap-1.5">
            <WifiOff className="w-3.5 h-3.5" />
            <span>You are offline. Showing cached data.</span>
          </div>
        )}

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-5 pb-28 md:pb-8">
          {children}
        </main>

        {/* Mobile Floating Liquid Glass Navigation */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 pointer-events-none px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
          <div className="pointer-events-auto relative mx-auto max-w-md rounded-[28px] p-1.5 liquid-glass touch-none select-none">
            <div
              ref={trackRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              className="relative grid grid-cols-4 h-14 cursor-grab active:cursor-grabbing"
            >
              {/* Spring-animated active glass lens (follows finger during drag) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 left-0 w-1/4 p-0.5 ${
                  isDragging
                    ? 'transition-none'
                    : 'transition-transform duration-400 ease-[cubic-bezier(0.34,1.56,0.64,1)]'
                }`}
                style={{ transform: `translateX(${visualIndex * 100}%)` }}
              >
                <div
                  className={`w-full h-full rounded-[22px] liquid-glass-pill transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                    isDragging ? 'scale-108' : 'scale-100'
                  }`}
                />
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
                    className={`relative z-10 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] select-none ${
                      active
                        ? 'text-slate-900 scale-105'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    <div
                      className={`relative transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
                        active ? '-translate-y-0.5' : ''
                      }`}
                    >
                      <item.icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.8} />
                      {item.badge ? (
                        <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-semibold rounded-full bg-emerald-500 text-white shadow-xs">
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      ) : null}
                    </div>
                    <span>{item.label}</span>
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
