/**
 * One-time re-check of stored driver settlements against the driver ledger (src/utils/driverLedger.ts).
 *
 *   npx ts-node --transpile-only recompute_driver_ledgers.ts           # DRY RUN: read-only, prints counts only
 *   npx ts-node --transpile-only recompute_driver_ledgers.ts --apply   # writes the corrected figures
 *
 * Without --apply, the same corrections are written anyway for a driver the next time
 * an advance, payment, trip or expense of that driver is saved. Take a database backup before --apply.
 */
import dotenv from 'dotenv';
dotenv.config();
import { query, getClient } from './src/config/database';
import { computeDriverLedgers, loadStoredSettlements, planSettlement, recomputeDriverSettlements } from './src/utils/driverLedger';

const apply = process.argv.includes('--apply');

async function main() {
  const db = (await query(`SELECT current_database() AS db`)).rows[0].db;
  console.log(`Database: ${db}   Mode: ${apply ? 'APPLY (writes)' : 'DRY RUN (read-only)'}`);

  const drivers = (await query(
    `SELECT DISTINCT t.driver_id FROM settlements s JOIN trips t ON t.id = s.trip_id WHERE t.driver_id IS NOT NULL`
  )).rows.map((r) => Number(r.driver_id));
  const ledgers = await computeDriverLedgers({ query }, drivers);
  const stored = await loadStoredSettlements({ query }, drivers, false);

  const transitions = new Map<string, number>();
  const fieldCounts = new Map<string, number>();
  let rowsToWrite = 0;
  let adjustedRowsToRewrite = 0;
  let storedOwed = 0;
  let ledgerOwed = 0;
  const driversAffected = new Set<number>();
  for (const s of stored) {
    const tl = ledgers.get(Number(s.t_driver_id))?.byTrip.get(Number(s.trip_id));
    if (!tl || !tl.finalized) continue;
    const plan = planSettlement(s, tl);
    storedOwed += s.settlement_status === 'SETTLED' ? 0 : Math.max(0, parseFloat(s.net_balance_to_driver || 0));
    ledgerOwed += tl.owed;
    if (plan.status !== s.settlement_status) {
      const k = `${s.settlement_status} -> ${plan.status}`;
      transitions.set(k, (transitions.get(k) || 0) + 1);
    }
    if (plan.changedFields.length) {
      rowsToWrite++;
      driversAffected.add(Number(s.t_driver_id));
      for (const fld of plan.changedFields) fieldCounts.set(fld, (fieldCounts.get(fld) || 0) + 1);
    }
    if (plan.adjustedChanged) { adjustedRowsToRewrite++; driversAffected.add(Number(s.t_driver_id)); }
  }

  const legacyCash = (await query(
    `SELECT COUNT(*)::int AS n FROM settlements s
     WHERE s.settlement_status = 'SETTLED' AND COALESCE(s.paid_amount, 0) > 0
       AND COALESCE(s.payment_mode, '') <> 'ADJUSTED_ADVANCE'
       AND NOT EXISTS (SELECT 1 FROM driver_settlement_payments x WHERE x.settlement_id = s.id)`
  )).rows[0].n;
  const nonzeroAdjusted = (await query(
    `SELECT COUNT(*)::int AS n FROM driver_settlement_payments WHERE payment_mode = 'ADJUSTED_ADVANCE' AND amount <> 0`
  )).rows[0].n;

  console.log(`Drivers with settlements:                    ${drivers.length}`);
  console.log(`Settlements checked:                         ${stored.length}`);
  console.log(`Settlements whose STATUS changes:            ${[...transitions.values()].reduce((a, b) => a + b, 0)}`);
  for (const [k, n] of transitions) console.log(`    ${k}: ${n}`);
  console.log(`Settlement rows that would be rewritten:     ${rowsToWrite}`);
  for (const [k, n] of fieldCounts) console.log(`    field ${k}: ${n}`);
  console.log(`Settlements whose "adjusted from advance" record is rewritten: ${adjustedRowsToRewrite}`);
  console.log(`Drivers affected:                            ${driversAffected.size}`);
  console.log(`Total still owed to drivers — stored: ₹${Math.round(storedOwed).toLocaleString('en-IN')}   ledger: ₹${Math.round(ledgerOwed).toLocaleString('en-IN')}`);
  console.log(`Old "adjusted from advance" rows carrying an amount: ${nonzeroAdjusted}`);
  console.log(`Legacy settled slips with cash but no payment rows:  ${legacyCash}`);

  if (apply) {
    let done = 0;
    for (const d of drivers) {
      const client = await getClient();
      try {
        await client.query('BEGIN');
        await recomputeDriverSettlements(d, client, null);
        await client.query('COMMIT');
        done++;
      } catch (e: any) {
        await client.query('ROLLBACK');
        console.error(`Driver ${d}: ${e.message}`);
      } finally {
        client.release();
      }
    }
    console.log(`Recomputed ${done}/${drivers.length} drivers.`);
  } else {
    console.log('Nothing was written.');
  }
  process.exit(0);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
