// Phase scheduling derived from a trading-calendar row, never from fixed clock times.
import { etInstant, addMinutes } from './time.js';

export const PHASES = ['morning', 'afternoon', 'reconcile-open', 'reconcile-close'];

/** Alpaca cutoffs: opg must be in before 09:28 ET, cls before 15:50 ET (close - 10 min; early closes shift with the close).
 *  execution 'market' (paper only): plain market orders AT the bell instead of auction orders -> morning from the open
 *  (to open + 10 min), afternoon in the last minute before the close (cron 15:59 + ~25 s). */
export function phaseWindows(row, execution = 'auction') {
  const open = etInstant(row.date, row.open), close = etInstant(row.date, row.close);
  const market = execution === 'market';
  return {
    morning: market ? { target: addMinutes(open, 2), deadline: addMinutes(open, 10) } : { target: addMinutes(open, -10), deadline: addMinutes(open, -2) },
    afternoon: market ? { target: addMinutes(close, 1), deadline: close } : { target: addMinutes(close, -15), deadline: addMinutes(close, -10) },
    'reconcile-open': { target: addMinutes(open, 30), deadline: null },
    'reconcile-close': { target: addMinutes(close, 30), deadline: null },
  };
}

const SLACK_MIN = 2; // cron fires at the target minute; tolerate small clock skew (market-mode targets are set +2 min so 'early' ends exactly at the open / close - 1 min)

/** -> { ok, reason } where reason is 'closed' | 'early' | 'late' | 'ok' */
export function checkWindow(phase, now, row, execution = 'auction') {
  if (!row) return { ok: false, reason: 'closed' };
  const w = phaseWindows(row, execution)[phase];
  if (!w) throw new Error(`unknown phase ${phase}`);
  if (now < addMinutes(w.target, -SLACK_MIN)) return { ok: false, reason: 'early', target: w.target };
  if (w.deadline && now >= w.deadline) return { ok: false, reason: 'late', deadline: w.deadline };
  return { ok: true, reason: 'ok', target: w.target, deadline: w.deadline };
}

export const normalizeRow = (r) => ({ date: r.date, open: (r.open || '09:30').slice(0, 5), close: (r.close || '16:00').slice(0, 5) });
export const isHalfDay = (row) => row.close < '16:00';
