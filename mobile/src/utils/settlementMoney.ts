/**
 * Per-trip driver money, as calculated by the backend driver ledger (settlement row `ledger`).
 * Screens must display these numbers instead of re-deriving them, so every page agrees.
 *
 * It always adds up:
 *   available = effective_advance + carried_in            (effective_advance = trip_advance − applied_to_prior)
 *   available ≥ expenses → in_hand_after = available − expenses
 *   otherwise shortfall = expenses − available; need_to_pay = shortfall − cash_paid − adjusted_later
 */
export type SettlementLedger = {
  trip_advance: number;
  applied_to_prior: number;
  effective_advance: number;
  carried_in: number;
  prior_dues: number;
  available: number;
  expenses: number;
  shortfall: number;
  cash_paid: number;
  adjusted_later: number;
  need_to_pay: number;
  in_hand_after: number;
  driver_balance_now: number;
  is_latest_trip: boolean;
};

const n = (v: unknown) => Math.round(Number(v ?? 0) || 0);

export const ledgerOf = (s: any): SettlementLedger | null =>
  s && s.ledger && typeof s.ledger === 'object' ? (s.ledger as SettlementLedger) : null;

/** + = still to pay the driver for this trip, − = driver holds this much after the trip, 0 = square. */
export const settlementNet = (s: any): number => {
  const L = ledgerOf(s);
  if (L) return L.need_to_pay > 0 ? L.need_to_pay : -L.in_hand_after;
  if (s?.need_to_pay != null || s?.in_hand != null) {
    const need = n(s.need_to_pay);
    return need > 0 ? need : -n(s.in_hand);
  }
  const net = n(s?.net_balance_to_driver);
  return String(s?.settlement_status || '').toUpperCase() === 'SETTLED' ? Math.min(0, net) : net;
};

export const settlementNeedToPay = (s: any) => Math.max(0, settlementNet(s));
export const settlementInHand = (s: any) => Math.max(0, -settlementNet(s));

/**
 * Total cash in drivers' hands over a list of trips/settlements.
 * A trip's "in hand" is a running balance (it is carried into the driver's next trip), so adding it
 * across trips would count the same cash again. Per driver only the most recent row in the list counts
 * (its current in-hand when it is the driver's latest trip, so totals agree with the Balance Master).
 */
export const sumDriversInHand = (rows: any[], inHandOf: (row: any) => number): number => {
  const latest = new Map<string, any>();
  const order = (r: any) => [
    r?.ledger?.is_latest_trip ? 1 : 0,
    new Date(r?.trip_date || r?.created_at || 0).getTime() || 0,
    Number(r?.trip_id ?? r?.id ?? 0) || 0,
  ];
  const newer = (a: any, b: any) => {
    const x = order(a); const y = order(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return false;
  };
  rows.forEach((r, i) => {
    const key = String(r?.driver_id ?? r?.driver_name ?? `row-${i}`);
    const cur = latest.get(key);
    if (!cur || newer(r, cur)) latest.set(key, r);
  });
  let total = 0;
  latest.forEach((r) => {
    // The driver's real latest trip: use what they hold now (includes advances given after it).
    const now = r?.ledger?.is_latest_trip && r?.in_hand != null ? Number(r.in_hand) : NaN;
    total += Math.max(0, Number.isFinite(now) ? now : inHandOf(r) || 0);
  });
  return total;
};

/* Single fields, ledger first (fallback to the stored row for old servers). */
const legacyCash = (s: any) => (String(s?.payment_mode || '').toUpperCase() === 'ADJUSTED_ADVANCE' ? 0 : n(s?.paid_amount));
/** Advance given with this trip (before any of it went to older dues). */
export const settlementTripAdvance = (s: any) => ledgerOf(s)?.trip_advance ?? n(s?.manager_advance ?? s?.initial_trip_advance ?? s?.advance_paid);
/** Part of this trip's advance used to clear the driver's older dues. */
export const settlementPriorApplied = (s: any) => ledgerOf(s)?.applied_to_prior ?? n(s?.prior_deficit_deduction);
/** Balance the driver already held before this trip (includes advances given without a trip). */
export const settlementCarriedIn = (s: any) => ledgerOf(s)?.carried_in ?? Math.max(0, n(s?.previous_driver_balance));
/** Cash / UPI / bank actually paid to the driver for this trip. */
export const settlementCashPaid = (s: any) => ledgerOf(s)?.cash_paid ?? legacyCash(s);
/** Shortfall of this trip covered later by a newer advance (no cash moved). */
export const settlementAdjustedLater = (s: any) => {
  const L = ledgerOf(s);
  if (L) return L.adjusted_later;
  return String(s?.payment_mode || '').toUpperCase() === 'ADJUSTED_ADVANCE' ? n(s?.paid_amount) : 0;
};
/** Trip expenses as counted by the ledger. */
export const settlementExpenses = (s: any) => ledgerOf(s)?.expenses ?? n(s?.total_expenses);
