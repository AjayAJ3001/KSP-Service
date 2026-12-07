import { Response } from 'express';
import { query, getClient } from '../config/database';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import { applyOwnerScope, applyVehicleScope, assertOwnerOwner, assertOwnerVehicle, hasFleetWideAccess, isCompanyOperatorUserId, isFleetScoped, sqlManagerVisibleTrip } from '../utils/ownerScope';
import { createAuditLog } from '../utils/auditLog';
import { computeDriverLedgers, lockDriverMoney, recomputeDriverSettlements, tripLedgerView } from '../utils/driverLedger';
import { assertCanManageTripMoney, parseAmount } from '../utils/tripAccess';

/**
 * Re-derive a driver's settlements from the driver ledger (see utils/driverLedger.ts).
 * Kept under the old name so every existing caller now runs the single, correct calculation.
 * With a client it runs inside the caller's transaction and errors propagate.
 */
export const reconcileDriverPendingSettlements = async (
  driverId: number,
  clientOrPool?: any,
  userId?: number
): Promise<{ settledCount: number; adjustedCount: number }> => {
  if (clientOrPool) {
    await recomputeDriverSettlements(driverId, clientOrPool, userId);
  } else {
    try {
      await recomputeDriverSettlements(driverId, null, userId);
    } catch (err) {
      console.error('Error recomputing driver settlements:', err);
    }
  }
  return { settledCount: 0, adjustedCount: 0 };
};

export const reconcileAllPendingSettlements = async (userId?: number): Promise<void> => {
  try {
    const res = await query(
      `SELECT DISTINCT t.driver_id 
       FROM settlements s 
       JOIN trips t ON s.trip_id = t.id 
       WHERE s.settlement_status = 'PENDING' AND t.driver_id IS NOT NULL`
    );
    for (const row of res.rows) {
      await reconcileDriverPendingSettlements(row.driver_id, null, userId);
    }
  } catch (err) {
    console.error('Error reconciling all pending settlements:', err);
  }
};

const numAmt = (val: any) => Math.round(parseFloat(String(val || 0)) || 0);

export const attachAdvanceBreakdown = async (rows: any[]): Promise<any[]> => {
  if (!rows.length) return rows;
  let driverIds = [...new Set(rows.map((r) => Number(r.driver_id || r.d_id)).filter((id) => id > 0))];
  const rowTripIds = [...new Set(rows.map((r) => Number(r.trip_id || r.id)).filter((id) => id > 0))];
  if (!driverIds.length && rowTripIds.length) {
    const fromTrips = await query(
      `SELECT DISTINCT driver_id FROM trips WHERE id = ANY($1::int[]) AND driver_id IS NOT NULL`,
      [rowTripIds]
    );
    driverIds = fromTrips.rows.map((r: any) => Number(r.driver_id)).filter((id: number) => id > 0);
    for (const row of rows) {
      if (!Number(row.driver_id)) {
        const match = fromTrips.rows[0];
        if (match) row.driver_id = Number(match.driver_id);
      }
    }
    if (fromTrips.rows.length > 1) {
      const byTrip = await query(
        `SELECT id, driver_id FROM trips WHERE id = ANY($1::int[])`,
        [rowTripIds]
      );
      const driverByTrip = new Map(byTrip.rows.map((r: any) => [Number(r.id), Number(r.driver_id)]));
      for (const row of rows) {
        const did = driverByTrip.get(Number(row.trip_id || row.id));
        if (did) row.driver_id = did;
      }
      driverIds = [...new Set([...driverIds, ...byTrip.rows.map((r: any) => Number(r.driver_id)).filter((id: number) => id > 0)])];
    }
  }

  const tripsRes = !driverIds.length ? { rows: [] as any[] } : await query(
    `SELECT t.id, t.driver_id, t.trip_date, t.created_at,
            (
              COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.trip_id = t.id), 0)
              + COALESCE((
                  SELECT SUM(da.amount) FROM driver_advances da
                  WHERE da.trip_id = t.id
                ), 0)
              + CASE
                  WHEN NOT EXISTS (SELECT 1 FROM truck_advances ta3 WHERE ta3.trip_id = t.id)
                   AND NOT EXISTS (SELECT 1 FROM driver_advances da3 WHERE da3.trip_id = t.id)
                  THEN COALESCE(t.advance_paid, 0)
                  ELSE 0
                END
            ) as trip_advance,
            COALESCE(s.total_expenses, (SELECT COALESCE(SUM(de.amount), 0) FROM driver_expenses de WHERE de.trip_id = t.id), 0) as expenses
     FROM trips t
     LEFT JOIN settlements s ON s.trip_id = t.id
     WHERE t.driver_id = ANY($1::int[])
       AND t.status NOT IN ('CANCELLED', 'DRAFT')
     ORDER BY t.driver_id, t.trip_date ASC, t.id ASC`,
    [driverIds]
  );

  const unmatchedAdvRes = !driverIds.length ? { rows: [] as any[] } : await query(
    `SELECT driver_id,
            COALESCE(SUM(amount), 0) as amount,
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT giver_label), NULL) as givers
     FROM (
       SELECT da.driver_id,
              da.amount,
              COALESCE(gu.name, cu.name, 'Manager') || CASE WHEN COALESCE(gu.role, cu.role) = 'ADMIN' THEN ' (Admin)' WHEN COALESCE(gu.role, cu.role) = 'OWNER' THEN ' (Owner)' ELSE ' (Manager)' END as giver_label
       FROM driver_advances da
       LEFT JOIN users gu ON gu.id = da.manager_id
       LEFT JOIN users cu ON cu.id = da.created_by
       WHERE da.driver_id = ANY($1::int[])
         AND (
           da.trip_id IS NULL
           OR EXISTS (
             SELECT 1 FROM trips cx
             WHERE cx.id = da.trip_id AND cx.status IN ('CANCELLED', 'DRAFT')
           )
         )
       UNION ALL
       SELECT ta.driver_id,
              ta.amount,
              COALESCE(gu.name, cu.name, 'Manager') || CASE WHEN COALESCE(gu.role, cu.role) = 'ADMIN' THEN ' (Admin)' WHEN COALESCE(gu.role, cu.role) = 'OWNER' THEN ' (Owner)' ELSE ' (Manager)' END as giver_label
       FROM truck_advances ta
       LEFT JOIN users gu ON gu.id = ta.manager_id
       LEFT JOIN users cu ON cu.id = ta.created_by
       WHERE ta.driver_id = ANY($1::int[])
         AND ta.driver_id IS NOT NULL
         AND (
           ta.trip_id IS NULL
           OR EXISTS (
             SELECT 1 FROM trips cx
             WHERE cx.id = ta.trip_id AND cx.status IN ('CANCELLED', 'DRAFT')
           )
         )
     ) u
     GROUP BY driver_id`,
    [driverIds]
  );
  const unmatchedByDriver = new Map<number, number>();
  const unmatchedGiversByDriver = new Map<number, string[]>();
  for (const row of unmatchedAdvRes.rows) {
    const dId = Number(row.driver_id);
    unmatchedByDriver.set(dId, numAmt(row.amount));
    if (Array.isArray(row.givers)) {
      unmatchedGiversByDriver.set(dId, row.givers.filter(Boolean));
    }
  }
  const ownerUnmatchedByDriver = new Map<number, number>();
  const ownerUnmatchedRes = !driverIds.length ? { rows: [] as any[] } : await query(
    `SELECT driver_id, COALESCE(SUM(amount), 0) as amount
     FROM owner_advances
     WHERE driver_id = ANY($1::int[])
     GROUP BY driver_id`,
    [driverIds]
  );
  for (const row of ownerUnmatchedRes.rows) {
    ownerUnmatchedByDriver.set(Number(row.driver_id), numAmt(row.amount));
  }

  const ownerRes = !driverIds.length ? { rows: [] as any[] } : await query(
    `SELECT oa.driver_id, oa.amount, oa.advance_date, oa.created_at, oa.owner_id, o.name as owner_name
     FROM owner_advances oa
     LEFT JOIN owners o ON o.id = oa.owner_id
     WHERE oa.driver_id = ANY($1::int[])
     ORDER BY oa.driver_id, oa.advance_date ASC, oa.created_at ASC, oa.id ASC`,
    [driverIds]
  );

  type Rec = {
    manager_advance: number;
    effective_manager_advance: number;
    owner_applied: number;
    owner_balance: number;
    owner_leftover_used: number;
    owner_given: number;
    expenses: number;
    applied_to_prior: number;
    received_from_later: number;
    need_to_pay: number;
    in_hand: number;
    ownerNames: string[];
  };
  const byTrip = new Map<number, Rec>();
  const addOwnerName = (rec: Rec, name?: string) => {
    const n = String(name || '').trim();
    if (n && !rec.ownerNames.includes(n)) rec.ownerNames.push(n);
  };
  const ensure = (tripId: number): Rec => {
    if (!byTrip.has(tripId)) {
      byTrip.set(tripId, {
        manager_advance: 0,
        effective_manager_advance: 0,
        owner_applied: 0,
        owner_balance: 0,
        owner_leftover_used: 0,
        owner_given: 0,
        expenses: 0,
        applied_to_prior: 0,
        received_from_later: 0,
        need_to_pay: 0,
        in_hand: 0,
        ownerNames: [],
      });
    }
    return byTrip.get(tripId)!;
  };

  for (const driverId of driverIds) {
    const trips = tripsRes.rows.filter((r: any) => Number(r.driver_id) === driverId);
    const events: { date: number; created: number; kind: 'TRIP' | 'OWNER'; trip?: any; ownerAmt?: number; ownerName?: string }[] = [];
    for (const t of trips) {
      events.push({
        date: new Date(t.trip_date || t.created_at || 0).getTime(),
        created: new Date(t.created_at || t.trip_date || 0).getTime(),
        kind: 'TRIP',
        trip: t,
      });
    }
    for (const o of ownerRes.rows.filter((r: any) => Number(r.driver_id) === driverId)) {
      events.push({
        date: new Date(o.advance_date || o.created_at || 0).getTime(),
        created: new Date(o.created_at || o.advance_date || 0).getTime(),
        kind: 'OWNER',
        ownerAmt: numAmt(o.amount),
        ownerName: o.owner_name || '',
      });
    }
    events.sort((a, b) => {
      if (a.date !== b.date) return a.date - b.date;
      if (a.created !== b.created) return a.created - b.created;
      if (a.kind === b.kind) return 0;
      return a.kind === 'TRIP' ? -1 : 1;
    });

    let currentTripId: number | null = null;
    const pendingOwners: { amt: number; name: string }[] = [];
    const applyOwner = (amt: number, name: string) => {
      if (amt <= 0) return;
      if (currentTripId == null) {
        pendingOwners.push({ amt, name });
        return;
      }
      const rec = ensure(currentTripId);
      rec.owner_given += amt;
      addOwnerName(rec, name);
    };

    for (const ev of events) {
      if (ev.kind === 'OWNER') {
        applyOwner(ev.ownerAmt || 0, ev.ownerName || '');
        continue;
      }
      const trip = ev.trip;
      currentTripId = Number(trip.id);
      const rec = ensure(currentTripId);
      rec.manager_advance = numAmt(trip.trip_advance);
      rec.expenses = numAmt(trip.expenses);
      if (pendingOwners.length) {
        pendingOwners.forEach((p) => {
          rec.owner_given += p.amt;
          addOwnerName(rec, p.name);
        });
        pendingOwners.length = 0;
      }
    }

    // Same sequential cash as Driver Balance Master: leftover prior advances first, then this trip's advance.
    const dues: Array<{ id: number; remaining: number }> = [];
    let carry = unmatchedByDriver.get(driverId) || 0;
    for (const t of trips) {
      const rec = ensure(Number(t.id));
      const ownAdv = Math.round(rec.manager_advance + rec.owner_given);
      const expenses = Math.round(rec.expenses);
      let remainingNew = ownAdv;
      let remainingCarry = Math.round(Math.max(0, carry));
      let appliedToPrior = 0;

      for (const due of dues) {
        if (due.remaining <= 0) continue;
        if (remainingNew > 0) {
          const take = Math.min(remainingNew, due.remaining);
          remainingNew -= take;
          due.remaining -= take;
          appliedToPrior += take;
          const dueRec = ensure(due.id);
          dueRec.received_from_later += take;
          dueRec.need_to_pay = due.remaining;
          dueRec.in_hand = due.remaining > 0 ? 0 : dueRec.in_hand;
          dueRec.owner_balance = dueRec.in_hand;
        }
        if (due.remaining > 0 && remainingCarry > 0) {
          const take = Math.min(remainingCarry, due.remaining);
          remainingCarry -= take;
          due.remaining -= take;
          const dueRec = ensure(due.id);
          dueRec.received_from_later += take;
          dueRec.need_to_pay = due.remaining;
          dueRec.in_hand = due.remaining > 0 ? 0 : dueRec.in_hand;
          dueRec.owner_balance = dueRec.in_hand;
        }
      }

      const pool = remainingNew + remainingCarry;
      const cover = Math.min(pool, expenses);
      const need = Math.round(expenses - cover);
      const left = Math.round(pool - cover);
      rec.applied_to_prior = appliedToPrior;
      rec.effective_manager_advance = Math.max(0, rec.manager_advance - appliedToPrior);
      rec.owner_applied = Math.min(rec.owner_given, Math.max(0, expenses - remainingCarry - rec.effective_manager_advance));
      rec.owner_leftover_used = Math.min(remainingCarry, expenses);
      rec.need_to_pay = need;
      rec.in_hand = need > 0 ? 0 : left;
      rec.owner_balance = rec.in_hand;
      if (need > 0) dues.push({ id: Number(t.id), remaining: need });
      carry = need > 0 ? 0 : left;
    }
  }

  let mapped = rows.map((row) => {
    const rec = byTrip.get(Number(row.trip_id || row.id)) || {
      manager_advance: numAmt(row.initial_trip_advance),
      effective_manager_advance: numAmt(row.initial_trip_advance),
      owner_applied: 0,
      owner_balance: 0,
      owner_leftover_used: 0,
      owner_given: 0,
      expenses: 0,
      applied_to_prior: 0,
      received_from_later: 0,
      need_to_pay: 0,
      in_hand: 0,
      ownerNames: [] as string[],
    };
    const { ownerNames, expenses: _expenses, ...rest } = rec;
    let expenseItems = row.expense_items;
    if (typeof expenseItems === 'string') {
      try { expenseItems = JSON.parse(expenseItems); } catch { expenseItems = []; }
    }
    if (!Array.isArray(expenseItems)) expenseItems = [];
    const payMode = String(row.payment_mode || row.settlement_payment_mode || '').toUpperCase();
    const cashPaid = payMode === 'ADJUSTED_ADVANCE'
      ? 0
      : Math.round(numAmt(row.paid_amount ?? row.settlement_paid_amount));
    const settled = String(row.settlement_status || '').toUpperCase() === 'SETTLED';
    const rawNeed = Math.round(rec.need_to_pay);
    const remainingNeed = settled ? 0 : Math.max(0, rawNeed - cashPaid);
    const dGivers = unmatchedGiversByDriver.get(Number(row.driver_id)) || [];
    const ownerLabels = ownerNames.filter(Boolean).map((n) => `${n} (Owner)`);
    const combinedWithoutTripGivers = [...new Set([...dGivers, ...ownerLabels])];
    return {
      ...row,
      expense_items: expenseItems,
      ...rest,
      owner_given: rec.owner_given,
      advance_given_total: Math.round(rec.manager_advance + rec.owner_given),
      advance_owner_name: ownerNames.filter(Boolean).join(' + '),
      without_trip_given_by: combinedWithoutTripGivers.join(', ') || null,
      without_trip_advance: Math.max(
        Math.round(
          (unmatchedByDriver.get(Number(row.driver_id)) || 0)
          + (ownerUnmatchedByDriver.get(Number(row.driver_id)) || 0)
        ),
        Math.round(numAmt(row.without_trip_advance) || numAmt(row.sql_without_trip_advance))
      ),
      need_to_pay: remainingNeed,
      in_hand: remainingNeed > 0 ? 0 : Math.round(rec.in_hand),
    };
  });

  const tripIds = [...new Set(mapped.map((r) => Number(r.trip_id || r.id)).filter((id) => id > 0))];
  if (!tripIds.length) return mapped;

  const expenseLinesRes = await query(
    `SELECT trip_id, expense_type, description, amount
     FROM driver_expenses
     WHERE trip_id = ANY($1::int[])
     ORDER BY id ASC`,
    [tripIds]
  );
  const expensesByTrip = new Map<number, any[]>();
  const expSumsByTrip = new Map<number, { loading: number; unloading: number; bata: number; cleaning: number; other: number }>();
  for (const e of expenseLinesRes.rows) {
    const tripId = Number(e.trip_id);
    if (!expensesByTrip.has(tripId)) expensesByTrip.set(tripId, []);
    expensesByTrip.get(tripId)!.push({
      expense_type: e.expense_type,
      description: e.description,
      amount: numAmt(e.amount),
    });
    if (!expSumsByTrip.has(tripId)) {
      expSumsByTrip.set(tripId, { loading: 0, unloading: 0, bata: 0, cleaning: 0, other: 0 });
    }
    const sums = expSumsByTrip.get(tripId)!;
    const key = String(e.expense_type || '').toUpperCase().trim();
    const amt = numAmt(e.amount);
    if (key === 'LOADING') sums.loading += amt;
    else if (key === 'UNLOADING') sums.unloading += amt;
    else if (key === 'DRIVER_BATA' || key === 'DRIVER_BETA') sums.bata += amt;
    else if (key === 'CLEANING_CHARGE' || key === 'CLEANING') sums.cleaning += amt;
    else sums.other += amt;
  }
  mapped = mapped.map((row) => {
    const tripId = Number(row.trip_id || row.id);
    const lines = expensesByTrip.get(tripId) || [];
    const sums = expSumsByTrip.get(tripId);
    const existing = Array.isArray(row.expense_items) ? row.expense_items : [];
    return {
      ...row,
      expense_items: lines.length ? lines : existing,
      loading_expense: Math.round(sums?.loading ?? numAmt(row.loading_expense)),
      unloading_expense: Math.round(sums?.unloading ?? numAmt(row.unloading_expense)),
      bata_expense: Math.round(sums?.bata ?? numAmt(row.bata_expense)),
      cleaning_expense: Math.round(sums?.cleaning ?? numAmt(row.cleaning_expense)),
      other_expense: Math.round(sums?.other ?? numAmt(row.other_expense)),
    };
  });

  const giverRes = await query(
    `SELECT g.trip_id, g.amount, g.given_by_name, g.given_by_role
     FROM (
       SELECT ta.trip_id, ta.amount,
              COALESCE(cu.name, mu.name) as given_by_name,
              COALESCE(cu.role, mu.role, 'MANAGER') as given_by_role
       FROM truck_advances ta
       LEFT JOIN users cu ON cu.id = ta.created_by
       LEFT JOIN users mu ON mu.id = ta.manager_id
       WHERE ta.trip_id = ANY($1::int[])
       UNION ALL
       SELECT t.id, t.advance_paid,
              u.name as given_by_name,
              COALESCE(u.role, 'MANAGER') as given_by_role
       FROM trips t
       LEFT JOIN users u ON u.id = t.created_by
       WHERE t.id = ANY($1::int[])
         AND COALESCE(t.advance_paid, 0) > 0
         AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = t.id)
     ) g`,
    [tripIds]
  );

  const giversByTrip = new Map<number, Array<{ name: string; role: string; amount: number }>>();
  for (const g of giverRes.rows) {
    const tripId = Number(g.trip_id);
    const name = String(g.given_by_name || '').trim();
    if (!name) continue;
    if (!giversByTrip.has(tripId)) giversByTrip.set(tripId, []);
    const list = giversByTrip.get(tripId)!;
    if (!list.some((x) => x.name === name)) {
      list.push({ name, role: String(g.given_by_role || 'MANAGER'), amount: numAmt(g.amount) });
    }
  }

  // Money figures come from the single driver ledger so this list agrees with every other page.
  const ledgers = await computeDriverLedgers({ query }, driverIds);

  return mapped.map((row) => {
    const givers = giversByTrip.get(Number(row.trip_id)) || [];
    const dId = Number(row.driver_id || row.d_id);
    const led = ledgers.get(dId);
    const tripId = Number(row.trip_id || row.id);
    const tl = led?.byTrip.get(tripId);
    const money: Record<string, any> = {};
    if (led) money.driver_current_balance = Math.round(led.balance);
    const view = led ? tripLedgerView(led, tripId) : null;
    if (view && tl) {
      money.need_to_pay = view.need_to_pay;
      money.in_hand = view.in_hand;
      money.owner_balance = money.in_hand;
      money.applied_to_prior = Math.round(tl.appliedToPrior);
      money.received_from_later = Math.round(tl.adjustedFromAdvance + Math.max(0, tl.paidByCash));
      money.effective_manager_advance = Math.max(0, Math.round(tl.advance - tl.appliedToPrior));
      money.ledger = view.ledger;
    }
    return {
      ...row,
      ...money,
      advance_given_by: givers,
      advance_given_by_name: givers.map((g) => g.name).join(' + '),
      advance_given_by_role: givers[0]?.role || null,
    };
  });
};

export const getSettlements = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const status = req.query.status as string;
  const from_date = req.query.from_date as string;
  const to_date = req.query.to_date as string;
  const driver_id = req.query.driver_id as string;
  const vehicle_id = req.query.vehicle_id as string;
  const owner_id = req.query.owner_id as string;
  const party_id = req.query.party_id as string;
  const search = (req.query.search as string || '').trim();

  let conditions = ['1=1'];
  const params: any[] = [];
  let paramIdx = 1;

  if (isFleetScoped(req)) {
    paramIdx = applyVehicleScope(req, conditions, params, paramIdx, 't.vehicle_id');
    paramIdx = applyOwnerScope(req, conditions, params, paramIdx, 'v.owner_id');
  } else if (!hasFleetWideAccess(req) && req.user?.id) {
    conditions.push(sqlManagerVisibleTrip('t.created_by', 't.vehicle_id', `$${paramIdx}`));
    params.push(req.user.id);
    paramIdx++;
  }
  if (status) { conditions.push(`s.settlement_status = $${paramIdx}`); params.push(status); paramIdx++; }
  if (from_date) { conditions.push(`t.trip_date >= $${paramIdx}`); params.push(from_date); paramIdx++; }
  if (to_date) { conditions.push(`t.trip_date <= $${paramIdx}`); params.push(to_date); paramIdx++; }
  if (driver_id) { conditions.push(`t.driver_id = $${paramIdx}`); params.push(parseInt(driver_id)); paramIdx++; }
  if (vehicle_id) { conditions.push(`t.vehicle_id = $${paramIdx}`); params.push(parseInt(vehicle_id)); paramIdx++; }
  if (owner_id) { conditions.push(`v.owner_id = $${paramIdx}`); params.push(parseInt(owner_id)); paramIdx++; }
  if (party_id) { conditions.push(`t.party_id = $${paramIdx}`); params.push(parseInt(party_id)); paramIdx++; }
  if (search) {
    conditions.push(`(v.lorry_number ILIKE $${paramIdx} OR d.name ILIKE $${paramIdx} OR p.name ILIKE $${paramIdx} OR o.name ILIKE $${paramIdx} OR s.id::text ILIKE $${paramIdx} OR t.id::text ILIKE $${paramIdx})`);
    params.push(`%${search}%`);
    paramIdx++;
  }

  const where = conditions.join(' AND ');
  const countResult = await query(
    `SELECT COUNT(*) FROM settlements s
     JOIN trips t ON s.trip_id = t.id
     JOIN vehicles v ON t.vehicle_id = v.id
     LEFT JOIN owners o ON v.owner_id = o.id
     WHERE ${where}`,
    params
  );
  const total = parseInt(countResult.rows[0].count);

  const result = await query(
    `SELECT s.*, 
            t.trip_date,
            t.driver_id,
            t.advance_paid as initial_trip_advance,
            s.advance_paid as advance_paid,
            GREATEST(0, s.advance_paid - COALESCE(t.advance_paid, 0)) as additional_advance_paid,
            t.total_freight, t.goods_weight, t.freight_rate,
            COALESCE(s.prior_deficit_deduction, t.prior_deficit_deduction, 0) as prior_deficit_deduction,
            v.lorry_number, v.owner_id, o.name as owner_name, o.mobile_number as owner_mobile,
            d.name as driver_name, d.mobile_number as driver_mobile,
            d.id as driver_id,
            p.name as party_name, r.from_location, r.to_location,
            u.name as settled_by_name,
            cu.name as trip_started_by_name,
            cu.role as trip_started_by_role,
            (
              SELECT COALESCE(
                json_agg(
                  json_build_object(
                    'expense_type', de.expense_type,
                    'description', de.description,
                    'amount', de.amount
                  ) ORDER BY de.id ASC
                ),
                '[]'::json
              )
              FROM driver_expenses de
              WHERE de.trip_id = t.id
            ) as expense_items,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) = 'LOADING'), 0) as loading_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) = 'UNLOADING'), 0) as unloading_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) IN ('DRIVER_BATA','DRIVER_BETA')), 0) as bata_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) IN ('CLEANING_CHARGE','CLEANING')), 0) as cleaning_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) NOT IN ('LOADING','UNLOADING','DRIVER_BATA','DRIVER_BETA','CLEANING_CHARGE','CLEANING')), 0) as other_expense,
            (
              COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) -
              COALESCE((
                SELECT SUM(
                  COALESCE(st.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = tr.id), 0)
                )
                FROM trips tr
                LEFT JOIN settlements st ON st.trip_id = tr.id
                WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0)
            ) as driver_current_balance
     FROM settlements s
     JOIN trips t ON s.trip_id = t.id
     JOIN vehicles v ON t.vehicle_id = v.id
     LEFT JOIN owners o ON v.owner_id = o.id
     JOIN drivers d ON t.driver_id = d.id
     JOIN parties p ON t.party_id = p.id
     JOIN routes r ON t.route_id = r.id
     LEFT JOIN users u ON s.settled_by = u.id
     LEFT JOIN users cu ON t.created_by = cu.id
     WHERE ${where}
     ORDER BY s.created_at DESC LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
    [...params, limit, offset]
  );

  const items = await attachAdvanceBreakdown(result.rows);
  res.json({ success: true, message: 'Settlements retrieved.', data: { items, total, page, limit, totalPages: Math.ceil(total / limit) } });
});

export const getSettlementByTripId = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { trip_id } = req.params;

  const result = await query(
    `SELECT s.*, 
            t.trip_date,
            t.driver_id,
            t.advance_paid as initial_trip_advance,
            s.advance_paid as advance_paid,
            GREATEST(0, s.advance_paid - COALESCE(t.advance_paid, 0)) as additional_advance_paid,
            t.total_freight, t.goods_weight, t.freight_rate,
            COALESCE(s.prior_deficit_deduction, t.prior_deficit_deduction, 0) as prior_deficit_deduction,
            v.lorry_number, v.owner_id, o.name as owner_name, o.mobile_number as owner_mobile,
            d.name as driver_name, d.mobile_number as driver_mobile,
            d.id as driver_id,
            p.name as party_name, r.from_location, r.to_location,
            u.name as settled_by_name,
            cu.name as trip_started_by_name,
            cu.role as trip_started_by_role,
            (
              COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) -
              COALESCE((
                SELECT SUM(
                  COALESCE(st.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = tr.id), 0)
                )
                FROM trips tr
                LEFT JOIN settlements st ON st.trip_id = tr.id
                WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0)
            ) as driver_current_balance,
            COALESCE((
              SELECT json_agg(json_build_object('expense_type', de.expense_type, 'description', de.description, 'amount', de.amount) ORDER BY de.id ASC)
              FROM driver_expenses de WHERE de.trip_id = t.id
            ), '[]'::json) as expense_items,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) = 'LOADING'), 0) as loading_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) = 'UNLOADING'), 0) as unloading_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) IN ('DRIVER_BATA','DRIVER_BETA')), 0) as bata_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) IN ('CLEANING_CHARGE','CLEANING')), 0) as cleaning_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) NOT IN ('LOADING','UNLOADING','DRIVER_BATA','DRIVER_BETA','CLEANING_CHARGE','CLEANING')), 0) as other_expense,
            (SELECT json_agg(json_build_object('id', dsp.id, 'amount', dsp.amount, 'payment_mode', dsp.payment_mode, 'payment_date', dsp.payment_date, 'reference_no', dsp.reference_no, 'notes', dsp.notes, 'created_at', dsp.created_at, 'created_by_name', pu.name))
             FROM driver_settlement_payments dsp
             LEFT JOIN users pu ON pu.id = dsp.created_by
             WHERE dsp.settlement_id = s.id) as payment_history
     FROM settlements s
     JOIN trips t ON s.trip_id = t.id
     JOIN vehicles v ON t.vehicle_id = v.id
     LEFT JOIN owners o ON v.owner_id = o.id
     JOIN drivers d ON t.driver_id = d.id
     JOIN parties p ON t.party_id = p.id
     JOIN routes r ON t.route_id = r.id
     LEFT JOIN users u ON s.settled_by = u.id
     LEFT JOIN users cu ON t.created_by = cu.id
     WHERE s.trip_id = $1`,
    [trip_id]
  );

  if (result.rows.length === 0) throw new AppError('Settlement not found for this trip.', 404);
  assertOwnerOwner(req, result.rows[0].owner_id);
  const [tripSettlement] = await attachAdvanceBreakdown(result.rows);
  res.json({ success: true, message: 'Settlement retrieved.', data: tripSettlement });
});

export const getSettlementById = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;

  const result = await query(
    `SELECT s.*, 
            t.trip_date,
            t.driver_id,
            t.advance_paid as initial_trip_advance,
            s.advance_paid as advance_paid,
            GREATEST(0, s.advance_paid - COALESCE(t.advance_paid, 0)) as additional_advance_paid,
            t.total_freight, t.goods_weight, t.freight_rate,
            COALESCE(s.prior_deficit_deduction, t.prior_deficit_deduction, 0) as prior_deficit_deduction,
            v.lorry_number, v.owner_id, o.name as owner_name, o.mobile_number as owner_mobile,
            d.name as driver_name, d.mobile_number as driver_mobile,
            d.id as driver_id,
            p.name as party_name, r.from_location, r.to_location,
            u.name as settled_by_name,
            cu.name as trip_started_by_name,
            cu.role as trip_started_by_role,
            (
              COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) -
              COALESCE((
                SELECT SUM(
                  COALESCE(st.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = tr.id), 0)
                )
                FROM trips tr
                LEFT JOIN settlements st ON st.trip_id = tr.id
                WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0)
            ) as driver_current_balance,
            COALESCE((
              SELECT json_agg(json_build_object('expense_type', de.expense_type, 'description', de.description, 'amount', de.amount) ORDER BY de.id ASC)
              FROM driver_expenses de WHERE de.trip_id = t.id
            ), '[]'::json) as expense_items,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) = 'LOADING'), 0) as loading_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) = 'UNLOADING'), 0) as unloading_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) IN ('DRIVER_BATA','DRIVER_BETA')), 0) as bata_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) IN ('CLEANING_CHARGE','CLEANING')), 0) as cleaning_expense,
            COALESCE((SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id AND UPPER(TRIM(de.expense_type)) NOT IN ('LOADING','UNLOADING','DRIVER_BATA','DRIVER_BETA','CLEANING_CHARGE','CLEANING')), 0) as other_expense,
            (SELECT json_agg(json_build_object('id', dsp.id, 'amount', dsp.amount, 'payment_mode', dsp.payment_mode, 'payment_date', dsp.payment_date, 'reference_no', dsp.reference_no, 'notes', dsp.notes, 'created_at', dsp.created_at, 'created_by_name', pu.name))
             FROM driver_settlement_payments dsp
             LEFT JOIN users pu ON pu.id = dsp.created_by
             WHERE dsp.settlement_id = s.id) as payment_history
     FROM settlements s
     JOIN trips t ON s.trip_id = t.id
     JOIN vehicles v ON t.vehicle_id = v.id
     LEFT JOIN owners o ON v.owner_id = o.id
     JOIN drivers d ON t.driver_id = d.id
     JOIN parties p ON t.party_id = p.id
     JOIN routes r ON t.route_id = r.id
     LEFT JOIN users u ON s.settled_by = u.id
     LEFT JOIN users cu ON t.created_by = cu.id
     WHERE s.id = $1`,
    [id]
  );

  if (result.rows.length === 0) throw new AppError('Settlement not found.', 404);
  assertOwnerOwner(req, result.rows[0].owner_id);
  const [byIdSettlement] = await attachAdvanceBreakdown(result.rows);
  res.json({ success: true, message: 'Settlement retrieved.', data: byIdSettlement });
});

export const generateSettlement = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { trip_id } = req.params;

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const pre = await client.query('SELECT driver_id FROM trips WHERE id = $1', [trip_id]);
    await lockDriverMoney(client, pre.rows[0]?.driver_id);

    // Get trip with expense totals
    const tripResult = await client.query(
      `SELECT t.*, v.lorry_number, v.owner_id, d.name as driver_name, d.id as d_id, p.name as party_name, r.from_location, r.to_location
       FROM trips t
       JOIN vehicles v ON t.vehicle_id = v.id
       JOIN drivers d ON t.driver_id = d.id
       JOIN parties p ON t.party_id = p.id
       JOIN routes r ON t.route_id = r.id
       WHERE t.id = $1 FOR UPDATE`,
      [trip_id]
    );

    if (tripResult.rows.length === 0) throw new AppError('Trip not found.', 404);
    const trip = tripResult.rows[0];

    // Check authorization
    if (isFleetScoped(req)) {
      assertOwnerVehicle(req, trip.vehicle_id);
    } else if (!hasFleetWideAccess(req) && req.user?.id && trip.created_by !== req.user.id) {
      const companyTrip = await isCompanyOperatorUserId(trip.created_by);
      const linkedOwnerTrip =
        req.user.ownerIds?.length &&
        trip.owner_id &&
        req.user.ownerIds.includes(parseInt(String(trip.owner_id), 10));
      if (!companyTrip && !linkedOwnerTrip) {
        throw new AppError('You do not have permission to settle this trip.', 403);
      }
    }

    // Check for existing settlement
    const existingSettlement = await client.query('SELECT id FROM settlements WHERE trip_id = $1', [trip_id]);
    if (existingSettlement.rows.length > 0) throw new AppError('Settlement already exists for this trip.', 409);

    const expenseResult = await client.query(
      `SELECT COALESCE(SUM(amount), 0) as total FROM driver_expenses WHERE trip_id = $1`,
      [trip_id]
    );
    const total_expenses = Math.round(parseFloat(expenseResult.rows[0].total) || 0);
    const trip_advance_paid = Math.round(parseFloat(trip.advance_paid) || 0);

    // Make sure the trip advance exists as a truck_advances row (manager wallet + driver ledger read it there).
    if (trip_advance_paid > 0) {
      const advCheck = await client.query(
        'SELECT 1 FROM truck_advances WHERE trip_id = $1 UNION ALL SELECT 1 FROM driver_advances WHERE trip_id = $1 LIMIT 1',
        [trip_id]
      );
      if (advCheck.rows.length === 0) {
        await client.query(
          `INSERT INTO truck_advances (vehicle_id, driver_id, manager_id, amount, advance_date, notes, created_by, trip_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            trip.vehicle_id,
            trip.driver_id,
            trip.created_by || req.user?.id,
            trip_advance_paid,
            trip.trip_date || new Date(),
            `Advance for Trip #${trip_id} (${trip.lorry_number || ''})`,
            req.user?.id,
            trip_id,
          ]
        );
      }
    }

    // The trip is now committed: DRAFT → PAYMENT_PENDING. Its expenses count from here on.
    await client.query(
      `UPDATE trips SET status = CASE WHEN status = 'DRAFT' THEN 'PAYMENT_PENDING' ELSE status END, updated_at = NOW() WHERE id = $1`,
      [trip_id]
    );

    // Insert the slip; every money figure on it (carry-forward, owed / in hand, status) comes from the driver ledger.
    const inserted = await client.query(
      `INSERT INTO settlements (trip_id, total_freight, total_expenses, advance_paid, settlement_status, created_by)
       VALUES ($1, $2, $3, $4, 'PENDING', $5) RETURNING id`,
      [trip_id, Math.round(parseFloat(trip.total_freight) || 0), total_expenses, trip_advance_paid, req.user?.id]
    );
    await recomputeDriverSettlements(trip.driver_id, client, req.user?.id);

    const settlementResult = await client.query('SELECT * FROM settlements WHERE id = $1', [inserted.rows[0].id]);
    const sRow = settlementResult.rows[0];
    const auto_settle = sRow.settlement_status === 'SETTLED';
    const net_balance_to_driver = parseFloat(sRow.net_balance_to_driver || 0);
    const balance_to_driver = auto_settle ? 0 : net_balance_to_driver; // still owed for this trip
    const previous_driver_balance = parseFloat(sRow.previous_driver_balance || 0);
    const priorDeduction = parseFloat(sRow.prior_deficit_deduction || 0);
    const fmt = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
    const initialNotes = auto_settle
      ? `${previous_driver_balance > 0 ? `Advance brought forward from prior trips: ${fmt(previous_driver_balance)}. ` : ''}Expenses ${fmt(total_expenses)} covered by driver advance. Driver holds ${fmt(Math.abs(net_balance_to_driver))} in hand.`
      : `${priorDeduction > 0 ? `${fmt(priorDeduction)} of this trip's advance cleared prior trip dues. ` : ''}Balance to pay driver for this trip: ${fmt(balance_to_driver)}.`;
    await client.query('UPDATE settlements SET notes = $1 WHERE id = $2', [initialNotes, sRow.id]);
    sRow.notes = initialNotes;

    const expensesResult = await client.query(
      `SELECT expense_type, description, amount FROM driver_expenses WHERE trip_id = $1 ORDER BY id ASC`,
      [trip_id]
    );

    await client.query('COMMIT');

    await createAuditLog(req.user?.id, 'GENERATE_SETTLEMENT', 'SETTLEMENTS', settlementResult.rows[0].id, {
      trip_id, balance_to_driver, previous_driver_balance, net_balance_to_driver, auto_settle,
    });

    res.status(201).json({
      success: true,
      message: auto_settle
        ? `Trip settlement generated and settled automatically (₹${total_expenses.toFixed(2)} expenses covered by advance).`
        : 'Trip settlement slip generated successfully.',
      data: {
        ...settlementResult.rows[0],
        lorry_number: trip.lorry_number,
        driver_name: trip.driver_name,
        party_name: trip.party_name,
        from_location: trip.from_location,
        to_location: trip.to_location,
        trip_date: trip.trip_date,
        goods_weight: trip.goods_weight,
        freight_rate: trip.freight_rate,
        expense_items: expensesResult.rows,
      },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});


const CASH_MODES = ['CASH', 'UPI', 'BANK_TRANSFER'];

const lockSettlement = async (client: any, id: any) => {
  // Driver lock before the row lock, same order as every other money write (avoids deadlocks).
  const pre = await client.query(`SELECT t.driver_id FROM settlements s JOIN trips t ON t.id = s.trip_id WHERE s.id = $1`, [id]);
  if (!pre.rows.length) throw new AppError('Settlement not found.', 404);
  await lockDriverMoney(client, pre.rows[0].driver_id);
  const r = await client.query(
    `SELECT s.*, t.driver_id, t.vehicle_id, t.created_by AS trip_created_by, t.status AS trip_status, v.owner_id
     FROM settlements s
     JOIN trips t ON t.id = s.trip_id
     LEFT JOIN vehicles v ON v.id = t.vehicle_id
     WHERE s.id = $1
     FOR UPDATE OF s`,
    [id]
  );
  if (!r.rows.length) throw new AppError('Settlement not found.', 404);
  return r.rows[0];
};
const accessRow = (s: any) => ({ vehicle_id: s.vehicle_id, created_by: s.trip_created_by, owner_id: s.owner_id });
const rupees = (n: number) => `₹${(Math.round(n * 100) / 100).toLocaleString('en-IN')}`;

export const verifySettlement = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const s = await lockSettlement(client, id);
    await assertCanManageTripMoney(req, accessRow(s));
    if (s.settlement_status !== 'PENDING') {
      throw new AppError(`Only a PENDING settlement can be verified (this one is ${s.settlement_status}).`, 409);
    }
    const result = await client.query(
      `UPDATE settlements SET settlement_status = 'VERIFIED', verified_by = $1, verified_at = NOW(), updated_at = NOW()
       WHERE id = $2 RETURNING *`,
      [req.user?.id, id]
    );
    await client.query('COMMIT');
    await createAuditLog(req.user?.id, 'VERIFY_SETTLEMENT', 'SETTLEMENTS', id);
    res.json({ success: true, message: 'Settlement verified.', data: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

/**
 * Record money paid to the driver for one trip settlement.
 * Partial payments keep the remainder PENDING; paying more than is owed or paying a settled slip is refused.
 * ADJUSTED_ADVANCE only succeeds when the driver's advance in hand really covers the dues.
 */
export const settlePayment = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const { payment_mode, payment_date, paid_amount, reference_no, notes } = req.body;

  const mode = String(payment_mode || 'CASH').toUpperCase();
  if (![...CASH_MODES, 'ADJUSTED_ADVANCE'].includes(mode)) {
    throw new AppError('Payment mode must be CASH, UPI, BANK_TRANSFER, or ADJUSTED_ADVANCE.', 400);
  }
  const requested = parseAmount(paid_amount, 'Paid amount');

  const client = await getClient();
  try {
    await client.query('BEGIN');
    let s = await lockSettlement(client, id);
    await assertCanManageTripMoney(req, accessRow(s));

    // Bring the slip up to date before judging what is owed.
    await recomputeDriverSettlements(s.driver_id, client, req.user?.id);
    s = await lockSettlement(client, id);
    const owed = s.settlement_status === 'SETTLED' ? 0 : Math.max(0, parseFloat(s.net_balance_to_driver || 0));
    if (s.settlement_status === 'SETTLED' || owed <= 0) {
      if (mode === 'ADJUSTED_ADVANCE') {
        // "Settle from advance": the ledger already covered this trip from the driver's advance.
        await client.query('COMMIT');
        res.json({ success: true, message: "This trip is already covered by the driver's advance. No cash payout needed.", data: s });
        return;
      }
      throw new AppError('This settlement is already settled; nothing is owed to the driver.', 409);
    }

    const payDate = payment_date || new Date().toISOString().split('T')[0];
    if (mode === 'ADJUSTED_ADVANCE') {
      throw new AppError(
        `Driver has no advance left in hand to adjust; ${rupees(owed)} is still owed. Record a CASH / UPI / BANK_TRANSFER payment instead.`,
        400
      );
    }

    const amount = requested ?? owed;
    if (amount > owed + 0.005) {
      throw new AppError(`Only ${rupees(owed)} is owed on this trip; you entered ${rupees(amount)}. Give any extra as a driver advance.`, 400);
    }

    await client.query(
      `INSERT INTO driver_settlement_payments (settlement_id, trip_id, amount, payment_mode, payment_date, reference_no, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [s.id, s.trip_id, amount, mode, payDate, reference_no || null, notes || null, req.user?.id]
    );
    await client.query(
      `UPDATE settlements SET payment_mode = $1, payment_date = $2, reference_no = $3,
              notes = COALESCE($4, notes), settled_by = $5, updated_at = NOW()
       WHERE id = $6`,
      [mode, payDate, reference_no || null, notes || null, req.user?.id, s.id]
    );
    await recomputeDriverSettlements(s.driver_id, client, req.user?.id);
    const updated = (await client.query('SELECT * FROM settlements WHERE id = $1', [s.id])).rows[0];
    await client.query('COMMIT');

    await createAuditLog(req.user?.id, 'SETTLE_DRIVER_PAYMENT', 'SETTLEMENTS', id, {
      trip_id: s.trip_id, payment_mode: mode, amount, payment_date: payDate,
      remaining_owed: updated.settlement_status === 'SETTLED' ? 0 : Math.max(0, parseFloat(updated.net_balance_to_driver || 0)),
    });

    const remaining = updated.settlement_status === 'SETTLED' ? 0 : Math.max(0, parseFloat(updated.net_balance_to_driver || 0));
    res.json({
      success: true,
      message: remaining > 0
        ? `Part payment of ${rupees(amount)} recorded via ${mode}. ${rupees(remaining)} is still to be paid to the driver.`
        : `Driver settlement of ${rupees(amount)} recorded via ${mode}. Trip settled.`,
      data: updated,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

/**
 * "Pay driver balance": one payment against everything the driver is owed.
 * Recorded on the oldest unpaid trip; the ledger applies it oldest-first across trips.
 */
export const settleDriverBalance = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { driverId } = req.params;
  const { payment_mode, payment_date, paid_amount, reference_no, notes } = req.body;

  const mode = String(payment_mode || 'CASH').toUpperCase();
  if (!CASH_MODES.includes(mode)) {
    throw new AppError('Payment mode must be CASH, UPI or BANK_TRANSFER.', 400);
  }
  const amount = parseAmount(paid_amount, 'Paid amount');
  if (amount === null) throw new AppError('Paid amount is required.', 400);

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await lockDriverMoney(client, driverId);
    const led = await recomputeDriverSettlements(driverId, client, req.user?.id);
    const totalOwed = led?.owed || 0;
    if (totalOwed <= 0) {
      throw new AppError('Nothing is owed to this driver. To give the driver money, record a driver advance.', 409);
    }
    if (amount > totalOwed + 0.005) {
      throw new AppError(`Only ${rupees(totalOwed)} is owed to this driver; you entered ${rupees(amount)}.`, 400);
    }

    const target = await client.query(
      `SELECT s.id FROM settlements s JOIN trips t ON t.id = s.trip_id
       WHERE t.driver_id = $1 AND s.settlement_status <> 'SETTLED' AND COALESCE(s.net_balance_to_driver, 0) > 0
       ORDER BY t.trip_date ASC, t.id ASC LIMIT 1`,
      [driverId]
    );
    if (!target.rows.length) throw new AppError('No unpaid trip settlement found for this driver.', 404);
    const s = await lockSettlement(client, target.rows[0].id);
    await assertCanManageTripMoney(req, accessRow(s));

    const payDate = payment_date || new Date().toISOString().split('T')[0];
    await client.query(
      `INSERT INTO driver_settlement_payments (settlement_id, trip_id, amount, payment_mode, payment_date, reference_no, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [s.id, s.trip_id, amount, mode, payDate, reference_no || null, notes || 'Balance payment to driver', req.user?.id]
    );
    const after = await recomputeDriverSettlements(driverId, client, req.user?.id);
    await client.query('COMMIT');

    await createAuditLog(req.user?.id, 'SETTLE_DRIVER_PAYMENT', 'SETTLEMENTS', String(s.id), {
      trip_id: s.trip_id, driver_id: driverId, payment_mode: mode, amount, payment_date: payDate,
      remaining_owed: after?.owed || 0,
    });

    const remaining = after?.owed || 0;
    res.json({
      success: true,
      message: remaining > 0
        ? `${rupees(amount)} paid to driver. ${rupees(remaining)} is still owed.`
        : `Balance of ${rupees(amount)} paid. Driver is fully settled.`,
      data: { settlement_id: s.id, amount, status: remaining > 0 ? 'PENDING' : 'SETTLED', remaining_owed: remaining },
    });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

export const getSettlementPayments = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const result = await query(
    `SELECT dsp.*, u.name as created_by_name
     FROM driver_settlement_payments dsp
     LEFT JOIN users u ON dsp.created_by = u.id
     WHERE dsp.settlement_id = $1
     ORDER BY dsp.created_at DESC`,
    [id]
  );
  res.json({ success: true, message: 'Settlement payments retrieved.', data: result.rows });
});

export const deleteSettlementPayment = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { paymentId } = req.params;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const pmt = await client.query('SELECT * FROM driver_settlement_payments WHERE id = $1', [paymentId]);
    if (pmt.rows.length === 0) throw new AppError('Payment not found.', 404);
    const payment = pmt.rows[0];
    const s = await lockSettlement(client, payment.settlement_id);
    await assertCanManageTripMoney(req, accessRow(s));
    if (payment.payment_mode === 'ADJUSTED_ADVANCE') {
      throw new AppError('This row only records an advance adjustment. Delete or change the advance itself instead.', 400);
    }

    await client.query('DELETE FROM driver_settlement_payments WHERE id = $1', [paymentId]);
    const latest = await client.query(
      `SELECT * FROM driver_settlement_payments
       WHERE settlement_id = $1 AND payment_mode <> 'ADJUSTED_ADVANCE'
       ORDER BY created_at DESC LIMIT 1`,
      [payment.settlement_id]
    );
    const l = latest.rows[0];
    await client.query(
      `UPDATE settlements SET payment_mode = $1, payment_date = $2, reference_no = $3,
              paid_amount = (SELECT COALESCE(SUM(amount), 0) FROM driver_settlement_payments
                             WHERE settlement_id = $4 AND payment_mode <> 'ADJUSTED_ADVANCE'),
              updated_at = NOW()
       WHERE id = $4`,
      [l?.payment_mode || null, l?.payment_date || null, l?.reference_no || null, payment.settlement_id]
    );
    // Reopens the slip (and any trip it had cleared) when the money is no longer there.
    await recomputeDriverSettlements(s.driver_id, client, req.user?.id);
    await client.query('COMMIT');
    await createAuditLog(req.user?.id, 'DELETE_SETTLEMENT_PAYMENT', 'SETTLEMENTS', String(payment.settlement_id), payment);
    res.json({ success: true, message: 'Settlement payment receipt deleted.' });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

export const deleteSettlement = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const s = await lockSettlement(client, id);
    await assertCanManageTripMoney(req, accessRow(s));
    const cash = await client.query(
      `SELECT COUNT(*)::int AS n FROM driver_settlement_payments WHERE settlement_id = $1 AND payment_mode <> 'ADJUSTED_ADVANCE'`,
      [id]
    );
    if (cash.rows[0].n > 0) {
      throw new AppError('Money was already paid on this settlement. Delete those payments first.', 409);
    }
    await client.query('DELETE FROM settlements WHERE id = $1', [id]);
    await recomputeDriverSettlements(s.driver_id, client, req.user?.id);
    await client.query('COMMIT');
    await createAuditLog(req.user?.id, 'DELETE_SETTLEMENT', 'SETTLEMENTS', id, { id: s.id, trip_id: s.trip_id });
    res.json({ success: true, message: 'Settlement deleted successfully.' });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});
