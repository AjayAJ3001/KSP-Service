/**
 * Driver money-flow audit: runs the REAL backend against the isolated `_test`
 * database, drives it through the same API endpoints the admin web, manager
 * mobile and owner screens use, and checks every driver money field against an
 * independent ledger kept by this test.
 *
 *   npx ts-node tests/setupTestDb.ts     (once: create the _test database)
 *   npx ts-node tests/moneyFlow.test.ts  (run all scenarios)
 *
 * Ledger truth for one driver (positive = cash with driver, negative = company owes driver):
 *   balance = every advance given to the driver (admin / manager / owner, with or without trip)
 *           - expenses of finalized trips (settlement generated)
 *           + real cash/UPI/bank paid to the driver at settlement
 */
import fs from 'fs';
import path from 'path';
import http from 'http';
import bcrypt from 'bcryptjs';
import { testDatabaseUrl } from './setupTestDb';

const { test: TEST_URL } = testDatabaseUrl();
if (!TEST_URL.pathname.endsWith('_test')) throw new Error('Refusing to run: database name must end with _test');
process.env.DATABASE_URL = TEST_URL.toString();
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'ksp-money-flow-test-secret';

// Loaded after env is pointed at the test database (dotenv never overrides set vars).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const app = require('../src/app').default;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { query, default: pool } = require('../src/config/database');

type Role = 'admin' | 'owner' | 'manager' | 'driverUser' | 'owner2';
type Check = { scenario: string; check: string; expected: any; actual: any; ok: boolean };

let BASE = '';
const tokens: Record<Role, string> = {} as any;
const ids = { admin: 0, owner: 0, manager: 0, driverUser: 0, owner2: 0, O1: 0, O2: 0, D1: 0, V1: 0, V2: 0, P1: 0, R1: 0, U1: 0 };
const results: Check[] = [];
let currentScenario = '';

// ---------------------------------------------------------------- ledger model
const model = { adv: 0, exp: 0, cash: 0, mgrCredit: 0, mgrGiven: 0, pendingExp: new Map<number, number>(), tripAdv: new Map<number, { amt: number; byManager: boolean }>() };
const resetModel = () => {
  model.adv = 0; model.exp = 0; model.cash = 0; model.mgrCredit = 0; model.mgrGiven = 0;
  model.pendingExp.clear(); model.tripAdv.clear();
};
const expectedNet = () => model.adv - model.exp + model.cash;

// ---------------------------------------------------------------- helpers
let day = 0;
let frozenDate: string | null = null; // when set, every action happens on the same day
const nextDate = () => { if (frozenDate) return frozenDate; day++; const d = new Date(Date.UTC(2026, 0, 1 + day)); return d.toISOString().slice(0, 10); };

async function api(role: Role, method: string, url: string, body?: any): Promise<{ status: number; body: any }> {
  const res = await fetch(`${BASE}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[role]}`, 'x-client-platform': role === 'admin' ? 'ADMIN' : 'MOBILE' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: any = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, body: json };
}
async function must(role: Role, method: string, url: string, body?: any) {
  const r = await api(role, method, url, body);
  if (r.status >= 400) throw new Error(`${role} ${method} ${url} -> ${r.status} ${r.body?.message}`);
  return r.body?.data;
}

const num = (v: any) => (v === null || v === undefined || v === '' ? 0 : Math.round(parseFloat(String(v)) * 100) / 100);
function check(name: string, expected: any, actual: any) {
  const ok = typeof expected === 'number' ? Math.abs(num(actual) - expected) < 0.5 : expected === actual;
  results.push({ scenario: currentScenario, check: name, expected, actual: typeof expected === 'number' ? num(actual) : actual, ok });
}
function checkStatus(name: string, expectedStatuses: number[], actual: number) {
  results.push({ scenario: currentScenario, check: name, expected: `HTTP ${expectedStatuses.join('/')}`, actual: `HTTP ${actual}`, ok: expectedStatuses.includes(actual) });
}

// ---------------------------------------------------------------- db reset + seed
async function resetDb() {
  const t = await query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`);
  const names = t.rows.map((r: any) => `"${r.tablename}"`).join(', ');
  await query(`TRUNCATE ${names} RESTART IDENTITY CASCADE`);
  const hash = await bcrypt.hash('Test@123', 4);
  const one = async (sql: string, p: any[] = []) => (await query(sql, p)).rows[0].id;
  ids.O1 = await one(`INSERT INTO owners (name, mobile_number) VALUES ('Owner One', '9000000001') RETURNING id`);
  ids.O2 = await one(`INSERT INTO owners (name, mobile_number) VALUES ('Owner Two', '9000000002') RETURNING id`);
  ids.D1 = await one(`INSERT INTO drivers (name, mobile_number, license_number) VALUES ('Driver One', '9100000001', 'LIC1') RETURNING id`);
  ids.admin = await one(`INSERT INTO users (username, name, password_hash, role) VALUES ('t_admin', 'Admin T', $1, 'ADMIN') RETURNING id`, [hash]);
  ids.owner = await one(`INSERT INTO users (username, name, password_hash, role) VALUES ('t_owner', 'Owner T', $1, 'OWNER') RETURNING id`, [hash]);
  ids.manager = await one(`INSERT INTO users (username, name, password_hash, role) VALUES ('t_manager', 'Manager T', $1, 'MANAGER') RETURNING id`, [hash]);
  ids.driverUser = await one(`INSERT INTO users (username, name, password_hash, role, driver_id) VALUES ('t_driver', 'Driver Login', $1, 'TRANSPORT_USER', $2) RETURNING id`, [hash, ids.D1]);
  ids.owner2 = await one(`INSERT INTO users (username, name, password_hash, role) VALUES ('t_owner2', 'Owner2 T', $1, 'OWNER') RETURNING id`, [hash]);
  await query(`INSERT INTO user_owners (user_id, owner_id) VALUES ($1, $2), ($3, $4)`, [ids.owner, ids.O1, ids.owner2, ids.O2]);
  await query(`INSERT INTO manager_owners (user_id, owner_id) VALUES ($1, $2)`, [ids.manager, ids.O1]);
  ids.V1 = await one(`INSERT INTO vehicles (lorry_number, owner_id) VALUES ('TN01AA1111', $1) RETURNING id`, [ids.O1]);
  ids.V2 = await one(`INSERT INTO vehicles (lorry_number, owner_id) VALUES ('TN02BB2222', $1) RETURNING id`, [ids.O2]);
  ids.P1 = await one(`INSERT INTO parties (name) VALUES ('Party One') RETURNING id`);
  ids.R1 = await one(`INSERT INTO routes (from_location, to_location) VALUES ('Salem', 'Chennai') RETURNING id`);
  ids.U1 = await one(`INSERT INTO units (name, abbreviation) VALUES ('Ton', 'T') RETURNING id`);
  for (const [role, user] of [['admin', 't_admin'], ['owner', 't_owner'], ['manager', 't_manager'], ['driverUser', 't_driver'], ['owner2', 't_owner2']] as const) {
    const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: user, password: 'Test@123' }) });
    tokens[role] = (await r.json()).data.token;
  }
  resetModel();
  day = 0;
}

// ---------------------------------------------------------------- actions (each updates the ledger model)
const act = {
  ownerToManager: async (amount: number, by: Role = 'owner') => {
    await must(by, 'POST', '/owner-advances', { owner_id: ids.O1, manager_id: ids.manager, recipient_type: 'MANAGER', amount, advance_date: nextDate() });
    model.mgrCredit += amount;
  },
  ownerToDriver: async (amount: number, by: Role = 'owner') => {
    const d = await must(by, 'POST', '/owner-advances', { owner_id: ids.O1, driver_id: ids.D1, recipient_type: 'DRIVER', amount, advance_date: nextDate() });
    model.adv += amount;
    return d.id as number;
  },
  driverAdvance: async (by: Role, amount: number, tripId?: number) => {
    const d = await must(by, 'POST', '/driver-advances', { driver_id: ids.D1, amount, advance_date: nextDate(), trip_id: tripId, payment_mode: 'CASH' });
    model.adv += amount;
    if (by === 'manager') model.mgrGiven += amount;
    return d.id as number;
  },
  truckAdvance: async (by: Role, amount: number) => {
    const d = await must(by, 'POST', '/truck-advances', { vehicle_id: ids.V1, driver_id: ids.D1, amount, advance_date: nextDate() });
    model.adv += amount;
    if (by === 'manager') model.mgrGiven += amount;
    return d.id as number;
  },
  startTrip: async (by: Role, advance: number) => {
    const d = await must(by, 'POST', '/trips', {
      vehicle_id: ids.V1, driver_id: ids.D1, party_id: ids.P1, route_id: ids.R1, unit_id: ids.U1,
      freight_rate: 1000, goods_weight: 10, advance_paid: advance, trip_date: nextDate(),
    });
    model.adv += advance;
    if (by === 'manager') model.mgrGiven += advance;
    model.tripAdv.set(d.id, { amt: advance, byManager: by === 'manager' });
    model.pendingExp.set(d.id, 0);
    return d.id as number;
  },
  resubmitDraft: async (by: Role, oldTripId: number, advance: number) => {
    const old = model.tripAdv.get(oldTripId);
    const d = await must(by, 'POST', '/trips', {
      vehicle_id: ids.V1, driver_id: ids.D1, party_id: ids.P1, route_id: ids.R1, unit_id: ids.U1,
      freight_rate: 1000, goods_weight: 10, advance_paid: advance, trip_date: nextDate(), cancel_draft_trip_id: oldTripId,
    });
    if (old) { model.adv -= old.amt; if (old.byManager) model.mgrGiven -= old.amt; }
    model.pendingExp.delete(oldTripId);
    model.adv += advance;
    if (by === 'manager') model.mgrGiven += advance;
    model.tripAdv.set(d.id, { amt: advance, byManager: by === 'manager' });
    model.pendingExp.set(d.id, 0);
    return d.id as number;
  },
  discardDraft: async (by: Role, tripId: number) => {
    await must(by, 'DELETE', `/trips/draft/${tripId}`);
    const a = model.tripAdv.get(tripId);
    if (a) { model.adv -= a.amt; if (a.byManager) model.mgrGiven -= a.amt; }
    model.pendingExp.delete(tripId);
  },
  expense: async (by: Role, tripId: number, amount: number, type = 'LOADING') => {
    const d = await must(by, 'POST', `/expenses/trip/${tripId}`, { expense_type: type, amount, description: 'test' });
    model.pendingExp.set(tripId, (model.pendingExp.get(tripId) || 0) + amount);
    return d.id as number;
  },
  generate: async (by: Role, tripId: number) => {
    // Expense screen preview while the trip is still a draft must equal the generated slip.
    const pre = await must('admin', 'GET', `/expenses/trip/${tripId}`);
    const d = await must(by, 'POST', `/settlements/trip/${tripId}/generate`);
    model.exp += model.pendingExp.get(tripId) || 0;
    model.pendingExp.delete(tripId);
    const sl = await must('admin', 'GET', '/settlements?limit=200');
    const it = (sl?.items || []).find((x: any) => Number(x.trip_id) === tripId);
    const L = it?.ledger;
    check(`Trip #${tripId} slip has ledger after generate`, true, !!L);
    if (L) {
      const want = L.shortfall > 0 ? (L.need_to_pay > 0 ? L.need_to_pay : L.shortfall) : -L.in_hand_after;
      check(`Trip #${tripId} draft expense preview = slip balance`, want, num(pre?.balance_to_driver));
      check(`Trip #${tripId} draft preview: in hand before trip`, L.carried_in, num(pre?.carried_in));
      check(`Trip #${tripId} draft preview: advance used for prior dues`, L.applied_to_prior, num(pre?.applied_to_prior));
    }
    return d;
  },
  settle: async (by: Role, settlementId: number, amount: number, mode = 'CASH') => {
    await must(by, 'POST', `/settlements/${settlementId}/settle`, { payment_mode: mode, paid_amount: amount, payment_date: nextDate() });
    if (mode !== 'ADJUSTED_ADVANCE') model.cash += amount;
  },
  payDriverBalance: async (by: Role, amount: number) => {
    await must(by, 'POST', `/settlements/driver/${ids.D1}/settle`, { payment_mode: 'CASH', paid_amount: amount, payment_date: nextDate() });
    model.cash += amount;
  },
};

const settlementOf = async (tripId: number) => (await query(`SELECT * FROM settlements WHERE trip_id = $1`, [tripId])).rows[0];

// ---------------------------------------------------------------- the screens' views of the driver
async function verifyAllViews(opts: { wallet?: boolean } = {}) {
  const net = expectedNet();
  const d1 = ids.D1;

  // Driver Balance Master (admin web + owner + manager mobile)
  for (const role of ['admin', 'owner', 'manager'] as Role[]) {
    const bm = await must(role, 'GET', `/driver-advances/summary?driver_id=${d1}`);
    const row = (bm.drivers || []).find((r: any) => Number(r.driver_id) === d1);
    check(`[${role}] Balance Master: in hand − need to pay`, net, row ? num(row.balance_in_hand) - num(row.need_to_pay) : 0);
    if (role === 'admin') {
      check(`[${role}] Balance Master: total advance given`, model.adv, row?.total_advance_given);
      check(`[${role}] Balance Master: total expenses`, model.exp, row?.total_expenses_reported);
    }
  }
  // Driver statement / ledger (admin web + mobile)
  for (const role of ['admin', 'owner', 'manager'] as Role[]) {
    const st = await must(role, 'GET', `/driver-advances/driver/${d1}/statement`);
    const s = st?.summary || {};
    check(`[${role}] Driver Statement: surplus − deficit`, net, num(s.surplus_amount) - num(s.deficit_amount));
    if (role === 'admin') {
      check(`[${role}] Driver Statement: total advance given`, model.adv, s.total_advance_given);
      check(`[${role}] Driver Statement: total expenses`, model.exp, s.total_expenses);
    }
  }
  // Mobile home dashboard (manager / owner / admin / driver login)
  for (const role of ['manager', 'owner', 'admin', 'driverUser'] as Role[]) {
    const dash = await must(role, 'GET', `/dashboard/mobile`);
    const row = (dash?.driver_advance_balances || []).find((r: any) => Number(r.driver_id) === d1);
    // An Operator (TRANSPORT_USER) only lists drivers it has dealt with; when listed, the balance must still be the driver's full balance.
    if (role === 'driverUser' && !row) continue;
    check(`[${role === 'driverUser' ? 'operator' : role}] Mobile Home: driver balance`, net, row?.balance_in_manager_hand ?? 0);
    if (role === 'manager') check(`[${role}] Mobile Home: total advance given`, model.adv, row?.total_advance_given);
  }
  // Settlements list (admin web + owner)
  for (const role of ['admin', 'owner'] as Role[]) {
    const sl = await must(role, 'GET', `/settlements?driver_id=${d1}&limit=100`);
    const items: any[] = sl?.items || [];
    if (!items.length) continue;
    check(`[${role}] Settlements list: driver_current_balance`, net, items[0].driver_current_balance);
    const latest = [...items].sort((a, b) => String(b.trip_date).localeCompare(String(a.trip_date)) || b.trip_id - a.trip_id)[0];
    const owedSum = items.reduce((s, r) => s + num(r.need_to_pay), 0);
    check(`[${role}] Settlements list: latest in hand − Σ need to pay`, net, num(latest.in_hand) - owedSum);
    if (role === 'admin') {
      // Trip report (admin web Reports + mobile Reports): same per-trip need to pay, and its totals add up.
      const rep = await must(role, 'GET', `/reports/trips?driver_id=${d1}`);
      const rtrips: any[] = (rep?.trips || []).filter((t: any) => items.some((s) => Number(s.trip_id) === Number(t.trip_id)));
      check(`[${role}] Trip report: rows found for every settlement`, items.length, rtrips.length);
      const badNeed = rtrips.filter((t) => num(t.need_to_pay) !== num(items.find((s) => Number(s.trip_id) === Number(t.trip_id))?.need_to_pay));
      check(`[${role}] Trip report: need to pay matches settlement per trip`, 'ok', badNeed.length ? `trips ${badNeed.map((t) => t.trip_id).join(',')}` : 'ok');
      if (rtrips.length) {
        const rLatest = [...rtrips].sort((a, b) => String(b.trip_date).localeCompare(String(a.trip_date)) || b.trip_id - a.trip_id)[0];
        check(`[${role}] Trip report: latest in hand − Σ need to pay`, net, num(rLatest.in_hand) - rtrips.reduce((s, t) => s + num(t.need_to_pay), 0));
      }
      // Trip list (Driver Advances / Balance Master expanded rows) carries the same per-trip ledger.
      const tl = await must(role, 'GET', `/trips?driver_id=${d1}&limit=100`);
      const ltrips: any[] = (tl?.items || []).filter((t: any) => items.some((s) => Number(s.trip_id) === Number(t.id)));
      check(`[${role}] Trip list: rows found for every settlement`, items.length, ltrips.length);
      const badTrip = ltrips.filter((t) => {
        const s = items.find((x) => Number(x.trip_id) === Number(t.id));
        return !t.ledger || JSON.stringify(t.ledger) !== JSON.stringify(s?.ledger);
      });
      check(`[${role}] Trip list: per-trip ledger matches settlement`, 'ok', badTrip.length ? `trips ${badTrip.map((t) => t.id).join(',')}` : 'ok');
      if (ltrips.length) check(`[${role}] Trip list: driver_current_balance`, net, ltrips[0].driver_current_balance);
      // Expense screen: balance for the trip = ledger need to pay (or − in hand after the trip).
      const badExp: number[] = [];
      for (const s of items) {
        const ex = await must(role, 'GET', `/expenses/trip/${s.trip_id}`);
        const L = s.ledger;
        if (!L) { badExp.push(Number(s.trip_id)); continue; }
        const want = L.shortfall > 0 ? (L.need_to_pay > 0 ? L.need_to_pay : L.shortfall) : -L.in_hand_after;
        if (num(ex?.balance_to_driver) !== want || num(ex?.carried_in) !== L.carried_in) badExp.push(Number(s.trip_id));
      }
      check(`[${role}] Expense screen: balance matches ledger`, 'ok', badExp.length ? `trips ${badExp.join(',')}` : 'ok');
    }
    if (role === 'admin') {
      for (const it of items) {
        const L = it.ledger;
        if (!L) { check(`Trip #${it.trip_id} slip has ledger breakdown`, true, false); continue; }
        const st = (await settlementOf(it.trip_id)) || {};
        const problems: string[] = [];
        if (L.available !== L.effective_advance + L.carried_in) problems.push('available');
        if (L.effective_advance !== L.trip_advance - L.applied_to_prior) problems.push('effective');
        if (L.shortfall === 0 && L.in_hand_after !== L.available - L.expenses) problems.push('in_hand_after');
        if (L.shortfall > 0 && L.shortfall !== L.expenses - L.available) problems.push('shortfall');
        if (L.need_to_pay !== Math.max(0, L.shortfall - L.cash_paid - L.adjusted_later)) problems.push('need_to_pay');
        if (L.need_to_pay !== num(it.need_to_pay)) problems.push('row need_to_pay');
        if ((L.need_to_pay > 0) !== (st.settlement_status !== 'SETTLED')) problems.push('status');
        if (L.need_to_pay > 0 && L.need_to_pay !== num(st.net_balance_to_driver)) problems.push('stored owed');
        check(`Trip #${it.trip_id} slip breakdown adds up`, 'ok', problems.length ? problems.join(',') : 'ok');
      }
    }
  }
  if (opts.wallet) {
    const ms = await must('admin', 'GET', `/truck-advances/manager-summary?manager_id=${ids.manager}`);
    const m = (ms?.managers || [])[0];
    check(`[admin] Manager wallet: available balance`, model.mgrCredit - model.mgrGiven, m?.available_balance);
    const dash = await must('manager', 'GET', `/dashboard/mobile`);
    check(`[manager] Mobile Home: wallet balance`, model.mgrCredit - model.mgrGiven, dash?.manager_available_balance);
  }
}

// ---------------------------------------------------------------- scenarios
const scenarios: Array<[string, () => Promise<void>]> = [
  ['S1 Direct advances (no trip) from admin, manager and owner', async () => {
    await act.ownerToManager(10000);
    await act.driverAdvance('admin', 1000);
    await act.truckAdvance('manager', 2000);
    await act.driverAdvance('manager', 500);
    await act.ownerToDriver(1500);
    await act.truckAdvance('admin', 700);
    await verifyAllViews({ wallet: true });
  }],
  ['S2 Trip: advance 5000, expenses 3000 → driver holds 2000', async () => {
    await act.ownerToManager(10000);
    const t = await act.startTrip('manager', 5000);
    await act.expense('manager', t, 3000);
    await act.generate('manager', t);
    const s = await settlementOf(t);
    check('Settlement status', 'SETTLED', s.settlement_status);
    check('Settlement net_balance_to_driver (− = in hand)', -2000, s.net_balance_to_driver);
    await verifyAllViews({ wallet: true });
  }],
  ['S3 Trip: expenses 3500 > advance 2000, manager pays 1500 cash', async () => {
    await act.ownerToManager(10000);
    const t = await act.startTrip('manager', 2000);
    await act.expense('manager', t, 3500);
    await act.generate('manager', t);
    let s = await settlementOf(t);
    check('Settlement owed before payment', 1500, s.net_balance_to_driver);
    await act.settle('manager', s.id, 1500);
    s = await settlementOf(t);
    check('Settlement status after full cash', 'SETTLED', s.settlement_status);
    check('Slip: shortfall for this trip (balance_to_driver) is kept', 1500, s.balance_to_driver);
    check('Slip: paid amount', 1500, s.paid_amount);
    check('Slip: nothing left owed', 0, s.net_balance_to_driver);
    await verifyAllViews({ wallet: true });
  }],
  ['S4 Owed 3000, owner gives driver 5000, next trip expense 1000 → holds 1000', async () => {
    const t1 = await act.startTrip('manager', 0);
    await act.expense('manager', t1, 3000);
    await act.generate('manager', t1);
    await act.ownerToDriver(5000);
    const t2 = await act.startTrip('manager', 0);
    await act.expense('manager', t2, 1000);
    await act.generate('manager', t2);
    const s2 = await settlementOf(t2);
    check('Trip 2 settlement net_balance_to_driver (− = in hand)', -1000, s2.net_balance_to_driver);
    await verifyAllViews();
  }],
  ['S5 Partial cash payment: owed 3000, paid 1000 → still owes 2000', async () => {
    const t1 = await act.startTrip('manager', 0);
    await act.expense('manager', t1, 3000);
    await act.generate('manager', t1);
    const s = await settlementOf(t1);
    await act.settle('admin', s.id, 1000);
    const after = await settlementOf(t1);
    check('Trip 1 status after partial payment', 'PENDING', after.settlement_status);
    check('Trip 1 remaining owed', 2000, after.net_balance_to_driver);
    await verifyAllViews();
    const t2 = await act.startTrip('manager', 0);
    await act.expense('manager', t2, 500);
    await act.generate('manager', t2);
    currentScenario += ' (+trip 2 expense 500)';
    await verifyAllViews();
  }],
  ['S6 Extra driver advance linked to a trip that already had an advance', async () => {
    await act.ownerToManager(10000);
    const t = await act.startTrip('manager', 2000);
    await act.driverAdvance('admin', 1000, t);
    await act.expense('manager', t, 2500);
    await act.generate('manager', t);
    const s = await settlementOf(t);
    check('Settlement net_balance_to_driver (− = in hand)', -500, s.net_balance_to_driver);
    check('Slip: advance for this trip (trip advance + extra advance)', 3000, s.advance_paid);
    const row = ((await must('admin', 'GET', `/settlements?driver_id=${ids.D1}&limit=100`)).items || []).find((r: any) => Number(r.trip_id) === t);
    check('[admin] Settlements row: advance for this trip', 3000, row?.manager_advance);
    check('[admin] Settlements row: advance given total', 3000, row?.advance_given_total);
    await verifyAllViews({ wallet: true });
  }],
  ['S7 Draft trip discarded after its advance auto-paid an earlier trip', async () => {
    const t1 = await act.startTrip('manager', 0);
    await act.expense('manager', t1, 3000);
    await act.generate('manager', t1);
    await act.ownerToManager(10000);
    const t2 = await act.startTrip('manager', 5000);
    await act.discardDraft('manager', t2);
    const s1 = await settlementOf(t1);
    check('Trip 1 status after draft discarded', 'PENDING', s1.settlement_status);
    check('Trip 1 still owed', 3000, s1.net_balance_to_driver);
    await verifyAllViews({ wallet: true });
  }],
  ['S8 Cash payment deleted → settlement must reopen', async () => {
    const t = await act.startTrip('manager', 0);
    await act.expense('manager', t, 2000);
    await act.generate('manager', t);
    const s = await settlementOf(t);
    await act.settle('admin', s.id, 2000);
    const pay = (await query(`SELECT id FROM driver_settlement_payments WHERE settlement_id = $1 AND payment_mode = 'CASH'`, [s.id])).rows[0];
    await must('admin', 'DELETE', `/settlements/payments/${pay.id}`);
    model.cash -= 2000;
    const after = await settlementOf(t);
    check('Status after payment deleted', 'PENDING', after.settlement_status);
    check('Owed after payment deleted', 2000, after.net_balance_to_driver);
    await verifyAllViews();
  }],
  ['S9 Owner advance deleted after it auto-settled a trip', async () => {
    const t = await act.startTrip('manager', 0);
    await act.expense('manager', t, 3000);
    await act.generate('manager', t);
    const oaId = await act.ownerToDriver(3000);
    await must('admin', 'DELETE', `/owner-advances/${oaId}`);
    model.adv -= 3000;
    const after = await settlementOf(t);
    check('Status after advance deleted', 'PENDING', after.settlement_status);
    check('Owed after advance deleted', 3000, after.net_balance_to_driver);
    await verifyAllViews();
  }],
  ['S10 Settlements generated out of date order', async () => {
    await act.ownerToManager(10000);
    const t1 = await act.startTrip('manager', 0);
    await act.expense('manager', t1, 3000);
    const t2 = await act.startTrip('manager', 5000);
    await act.generate('manager', t2);
    await act.generate('manager', t1);
    await verifyAllViews({ wallet: true });
  }],
  ['S11 "Pay driver balance" button with 1000 when two trips owe 3000 + 2000', async () => {
    const t1 = await act.startTrip('manager', 0);
    await act.expense('manager', t1, 3000);
    await act.generate('manager', t1);
    const t2 = await act.startTrip('manager', 0);
    await act.expense('manager', t2, 2000);
    await act.generate('manager', t2);
    await act.payDriverBalance('manager', 1000);
    const owed = (await query(`SELECT COALESCE(SUM(net_balance_to_driver),0) AS s FROM settlements WHERE settlement_status = 'PENDING'`)).rows[0].s;
    check('Σ owed on pending settlements', 4000, owed);
    await verifyAllViews();
  }],
  ['S12 Full mixed flow: owner, admin, manager advances + 3 trips by 3 roles', async () => {
    await act.ownerToManager(20000);
    await act.ownerToDriver(2000);
    await act.driverAdvance('admin', 500);
    await act.truckAdvance('manager', 1000);
    const t1 = await act.startTrip('manager', 3000);
    await act.expense('manager', t1, 4000, 'LOADING');
    await act.expense('manager', t1, 1500, 'UNLOADING');
    await act.generate('manager', t1);
    const t2 = await act.startTrip('admin', 0);
    await act.expense('admin', t2, 1200);
    await act.generate('admin', t2);
    const t3 = await act.startTrip('owner', 1000);
    await act.expense('owner', t3, 800);
    await act.generate('owner', t3);
    await verifyAllViews({ wallet: true });
  }],
  ['S13 Permissions: who may change driver money', async () => {
    const t = await act.startTrip('manager', 0);
    const e = await act.expense('manager', t, 2000);
    await act.generate('manager', t);
    const s = await settlementOf(t);
    checkStatus('Trip cannot be marked SETTLED directly while driver is still owed', [400, 403, 409], (await api('driverUser', 'PATCH', `/trips/${t}/status`, { status: 'SETTLED' })).status);
    checkStatus('Expense on a finalized trip cannot be edited', [400, 403, 409], (await api('driverUser', 'PUT', `/expenses/${e}`, { amount: 1 })).status);
    checkStatus('Other owner cannot settle this owner\'s trip', [403, 404], (await api('owner2', 'POST', `/settlements/${s.id}/settle`, { payment_mode: 'CASH', paid_amount: 2000 })).status);
    checkStatus('Expense on a finalized trip cannot be deleted by manager', [400, 403, 409], (await api('manager', 'DELETE', `/expenses/${e}`)).status);
    checkStatus('Invalid paid amount is rejected', [400], (await api('admin', 'POST', `/settlements/${s.id}/settle`, { payment_mode: 'CASH', paid_amount: 'abc' })).status);
    const ok = await api('admin', 'POST', `/settlements/${s.id}/settle`, { payment_mode: 'CASH', paid_amount: 2000 });
    checkStatus('Admin can settle', [200], ok.status);
    checkStatus('Same settlement cannot be paid twice', [400, 409], (await api('admin', 'POST', `/settlements/${s.id}/settle`, { payment_mode: 'CASH', paid_amount: 2000 })).status);
  }],
  ['S14 Everything on the same day: trip owes, owner advance, next trip clears it', async () => {
    frozenDate = '2026-03-10';
    await act.ownerToManager(10000);
    const t1 = await act.startTrip('manager', 1000);
    await act.expense('manager', t1, 3000);
    await act.ownerToDriver(1500);
    await act.generate('manager', t1);
    const t2 = await act.startTrip('manager', 2000);
    await act.expense('manager', t2, 1000);
    await act.generate('manager', t2);
    check('Trip 1 status (dues cleared by owner advance + trip 2 advance)', 'SETTLED', (await settlementOf(t1)).settlement_status);
    check('Trip 2 settlement net_balance_to_driver (− = in hand)', -500, (await settlementOf(t2)).net_balance_to_driver);
    await verifyAllViews();
  }],
  ['S15 Operator (mobile login) funded by owner: direct advance, own trip, pays the balance', async () => {
    await must('owner', 'POST', '/owner-advances', { owner_id: ids.O1, manager_id: ids.driverUser, recipient_type: 'MANAGER', amount: 5000, advance_date: nextDate() });
    await act.driverAdvance('driverUser', 800);
    const t = await act.startTrip('driverUser', 1000);
    await act.expense('driverUser', t, 2500);
    await act.generate('driverUser', t);
    const s = await settlementOf(t);
    check('Owed after trip', 700, s.net_balance_to_driver);
    await verifyAllViews();
    await act.settle('driverUser', s.id, 700);
    check('Status after operator pays', 'SETTLED', (await settlementOf(t)).settlement_status);
    await verifyAllViews();
  }],
  ['S16 Manager goes back and resubmits a draft with a smaller advance', async () => {
    await act.ownerToManager(10000);
    const t1 = await act.startTrip('manager', 0);
    await act.expense('manager', t1, 3000);
    await act.generate('manager', t1);
    const draft = await act.startTrip('manager', 5000);
    check('Trip 1 settled by the draft advance', 'SETTLED', (await settlementOf(t1)).settlement_status);
    const t2 = await act.resubmitDraft('manager', draft, 1000);
    const s1 = await settlementOf(t1);
    check('Trip 1 reopened after resubmit', 'PENDING', s1.settlement_status);
    check('Trip 1 still owed after resubmit', 2000, s1.net_balance_to_driver);
    check('Old draft removed', 0, (await query('SELECT COUNT(*)::int AS n FROM trips WHERE id = $1', [draft])).rows[0].n);
    check('New trip records ₹1000 used for old dues', 1000, (await query('SELECT prior_deficit_deduction FROM trips WHERE id = $1', [t2])).rows[0].prior_deficit_deduction);
    await verifyAllViews({ wallet: true });
  }],
  ['S17 Expense corrected after the slip was generated', async () => {
    await act.ownerToManager(10000);
    const t = await act.startTrip('manager', 5000);
    const e = await act.expense('manager', t, 3000);
    await act.generate('manager', t);
    checkStatus('Manager cannot change expense after slip', [409], (await api('manager', 'PUT', `/expenses/${e}`, { amount: 4000 })).status);
    checkStatus('Manager cannot add expense after slip', [409], (await api('manager', 'POST', `/expenses/trip/${t}`, { expense_type: 'LOADING', amount: 100 })).status);
    await must('admin', 'PUT', `/expenses/${e}`, { amount: 4000 });
    model.exp += 1000;
    check('Slip total expenses refreshed', 4000, (await settlementOf(t)).total_expenses);
    check('Driver now holds', -1000, (await settlementOf(t)).net_balance_to_driver);
    await verifyAllViews();
    await must('admin', 'POST', `/expenses/trip/${t}`, { expense_type: 'UNLOADING', amount: 2000, description: 'correction' });
    model.exp += 2000;
    const s = await settlementOf(t);
    check('Slip reopened after admin adds expense', 'PENDING', s.settlement_status);
    check('Owed after admin adds expense', 1000, s.net_balance_to_driver);
    await verifyAllViews();
  }],
  ['S18 Truck advance deleted, trip date moved, settlement deleted', async () => {
    const ta = await act.truckAdvance('admin', 3000);
    const t1 = await act.startTrip('manager', 0);
    await act.expense('manager', t1, 2000);
    await act.generate('manager', t1);
    check('Trip 1 covered by truck advance', 'SETTLED', (await settlementOf(t1)).settlement_status);
    await must('admin', 'DELETE', `/truck-advances/${ta}`);
    model.adv -= 3000;
    check('Trip 1 reopened after truck advance deleted', 'PENDING', (await settlementOf(t1)).settlement_status);
    check('Trip 1 owed after truck advance deleted', 2000, (await settlementOf(t1)).net_balance_to_driver);
    await verifyAllViews();
    await act.ownerToManager(10000);
    const t2 = await act.startTrip('manager', 4000);
    await act.expense('manager', t2, 1000);
    await act.generate('manager', t2);
    check('Trip 1 cleared by trip 2 advance', 'SETTLED', (await settlementOf(t1)).settlement_status);
    await must('admin', 'PATCH', `/trips/${t2}`, { trip_date: '2025-12-01' });
    check('Trip 2 (now first) in hand after it', -3000, (await settlementOf(t2)).net_balance_to_driver);
    check('Trip 1 (now second) in hand after it', -1000, (await settlementOf(t1)).net_balance_to_driver);
    await verifyAllViews();
    const s2 = await settlementOf(t2);
    await must('admin', 'DELETE', `/settlements/${s2.id}`);
    await verifyAllViews();
  }],
];

// ---------------------------------------------------------------- runner
async function main() {
  const only = process.argv[2];
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  BASE = `http://127.0.0.1:${(server.address() as any).port}`;
  const origLog = console.log;
  console.log = (...a: any[]) => { if (!String(a[0] || '').startsWith('slow query')) origLog(...a); };

  for (const [name, fn] of scenarios) {
    if (only && !name.startsWith(only)) continue;
    currentScenario = name;
    try {
      frozenDate = null;
      await resetDb();
      await fn();
    } catch (e: any) {
      results.push({ scenario: currentScenario, check: 'scenario ran without API error', expected: 'ok', actual: e.message, ok: false });
    }
  }
  server.close();
  await pool.end();

  // report
  const lines: string[] = ['# Driver money-flow test report', '', `Run: ${new Date().toISOString()}`, ''];
  const byScenario = new Map<string, Check[]>();
  for (const r of results) { if (!byScenario.has(r.scenario)) byScenario.set(r.scenario, []); byScenario.get(r.scenario)!.push(r); }
  let pass = 0, fail = 0;
  for (const [sc, rows] of byScenario) {
    const f = rows.filter((r) => !r.ok).length;
    lines.push(`## ${f ? '❌' : '✅'} ${sc}  (${rows.length - f}/${rows.length} correct)`, '', '| Check | Expected | Actual | |', '|---|---|---|---|');
    for (const r of rows) {
      lines.push(`| ${r.check} | ${r.expected} | ${r.actual} | ${r.ok ? '✅' : '❌'} |`);
      r.ok ? pass++ : fail++;
    }
    lines.push('');
  }
  lines.splice(3, 0, `**${pass} correct, ${fail} wrong** across ${byScenario.size} scenarios.`, '');
  const out = path.join(__dirname, 'money-flow-report.md');
  fs.writeFileSync(out, lines.join('\n'));
  origLog(lines.join('\n'));
  origLog(`\nReport written to ${out}`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
