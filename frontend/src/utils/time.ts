import { useEffect, useState } from 'react';

/**
 * Lightweight frontend hook that ticks every `intervalMs` (default 15s)
 * and whenever the browser tab / screen becomes visible again.
 *
 * This forces components displaying relative timeago labels
 * (e.g. "7m ago", "in 59m", "just now") to recalculate and refresh
 * purely on the client side without making any network/API requests.
 */
export function useTimeTick(intervalMs = 15000): number {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const handleUpdate = () => setTick((t) => t + 1);

    // Periodic timer in foreground
    const id = window.setInterval(handleUpdate, intervalMs);

    // When user unlocks phone or switches back to tab, update immediately
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleUpdate();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [intervalMs]);

  return tick;
}

export function formatRelativeTime(
  iso: string | null | undefined,
  baseNow: number = Date.now(),
): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';

  const diffSec = Math.floor((baseNow - date.getTime()) / 1000);

  // Future timestamps (e.g. Next Check: in 60m, in 59m, in 1h)
  if (diffSec < 0) {
    const absSec = Math.abs(diffSec);
    if (absSec < 60) return 'in <1m';
    const absMin = Math.round(absSec / 60);
    if (absMin < 60) return `in ${absMin}m`;
    const absHr = Math.floor(absMin / 60);
    const remMin = absMin % 60;
    if (absHr < 24) {
      return remMin > 0 ? `in ${absHr}h ${remMin}m` : `in ${absHr}h`;
    }
    const absDay = Math.floor(absHr / 24);
    return `in ${absDay}d`;
  }

  // Past timestamps (e.g. 7m ago, 11m ago, just now)
  if (diffSec < 45) return 'just now';
  if (diffSec < 90) return '1m ago';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString();
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
