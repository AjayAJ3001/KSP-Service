import { Response } from 'express';
import { query } from '../config/database';
import { asyncHandler } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import { hasFleetWideAccess, isFleetScoped, isManagerRole, sqlIsCompanyOperator, sqlManagerVisibleTrip, sqlOwnerVehicleIn, sqlSelfOrCompany } from '../utils/ownerScope';
import { getManagerWalletSnapshot } from '../utils/managerWallet';
import { computeDriverLedgers } from '../utils/driverLedger';

export const getDashboard = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const today = new Date().toISOString().split('T')[0];
  const ownerFleet = isFleetScoped(req);
  const ownerUserId = req.user?.id || 0;
  const tripScope = ownerFleet ? `AND ${sqlOwnerVehicleIn('t.vehicle_id', '$2')}` : '';
  const tripScope1 = ownerFleet ? `AND ${sqlOwnerVehicleIn('t.vehicle_id', '$1')}` : '';
  const vehScope = ownerFleet ? `AND ${sqlOwnerVehicleIn('id', '$1')}` : '';
  const tripParams1 = ownerFleet ? [ownerUserId] : [];
  const tripParamsToday = ownerFleet ? [today, ownerUserId] : [today];

  const [
    usersResult, driversResult, vehiclesResult, partiesResult,
    todayTripsResult, pendingPaymentsResult, settledTripsResult,
    pendingSettlementsResult, recentTripsResult, totalFreightResult,
    complianceAlertsResult
  ] = await Promise.all([
    ownerFleet
      ? query(`SELECT 0 as total, 0 as active`)
      : query(`SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE status = 'ACTIVE') as active FROM users`),
    ownerFleet
      ? query(
          `SELECT COUNT(DISTINCT t.driver_id) as total FROM trips t
           WHERE t.status NOT IN ('CANCELLED', 'DRAFT') AND ${sqlOwnerVehicleIn('t.vehicle_id', '$1')}`,
          [ownerUserId]
        )
      : query(`SELECT COUNT(*) as total FROM drivers WHERE status = 'ACTIVE'`),
    query(
      `SELECT COUNT(*) as total FROM vehicles WHERE status = 'ACTIVE' ${vehScope}`,
      tripParams1
    ),
    ownerFleet
      ? query(
          `SELECT COUNT(DISTINCT t.party_id) as total FROM trips t
           WHERE t.status NOT IN ('CANCELLED', 'DRAFT') AND ${sqlOwnerVehicleIn('t.vehicle_id', '$1')}`,
          [ownerUserId]
        )
      : query(`SELECT COUNT(*) as total FROM parties WHERE status = 'ACTIVE'`),
    query(
      `SELECT COUNT(*) as total FROM trips t WHERE t.trip_date = $1 AND t.status != 'DRAFT' ${tripScope}`,
      tripParamsToday
    ),
    query(
      `SELECT COUNT(*) as total FROM trips t WHERE t.status IN ('PAYMENT_PENDING', 'PARTIALLY_PAID') ${tripScope1}`,
      tripParams1
    ),
    query(
      `SELECT COUNT(*) as total FROM trips t WHERE t.status = 'SETTLED' ${tripScope1}`,
      tripParams1
    ),
    query(
      `SELECT COUNT(*) as total FROM settlements s
       JOIN trips t ON s.trip_id = t.id
       WHERE s.settlement_status = 'PENDING' ${tripScope1}`,
      tripParams1
    ),
    query(
      `SELECT t.id, t.trip_date, t.total_freight, t.status, t.advance_paid,
              t.goods_weight, t.freight_rate,
              v.lorry_number, d.name as driver_name, p.name as party_name,
              r.from_location, r.to_location,
              u.name as unit_name, u.abbreviation as unit_abbreviation,
              COALESCE(pay.total_received, 0) as total_received,
              (t.total_freight - COALESCE(pay.total_received, 0)) as balance_due
       FROM trips t
       JOIN vehicles v ON t.vehicle_id = v.id
       JOIN drivers d ON t.driver_id = d.id
       JOIN parties p ON t.party_id = p.id
       JOIN routes r ON t.route_id = r.id
       LEFT JOIN units u ON t.unit_id = u.id
       LEFT JOIN (
         SELECT trip_id, SUM(received_amount) as total_received
         FROM trip_payments
         GROUP BY trip_id
       ) pay ON pay.trip_id = t.id
       WHERE t.status != 'DRAFT' ${tripScope1}
        ORDER BY t.created_at DESC LIMIT 10`,
      tripParams1
    ),
    query(
      `SELECT COALESCE(SUM(t.total_freight), 0) as total_freight,
              COALESCE(SUM(tp.received), 0) as total_received,
              COALESCE(SUM(t.total_freight) - SUM(tp.received), 0) as total_balance
       FROM trips t
       LEFT JOIN (SELECT trip_id, SUM(received_amount) as received FROM trip_payments GROUP BY trip_id) tp
       ON t.id = tp.trip_id
       WHERE t.status NOT IN ('CANCELLED', 'DRAFT') ${tripScope1}`,
      tripParams1
    ),
    query(
      `SELECT lorry_number,
              fc_expiry_date, insurance_expiry_date, permit_expiry_date, tax_expiry_date
       FROM vehicles
       WHERE status = 'ACTIVE' ${vehScope}
         AND (
           (fc_expiry_date IS NOT NULL AND fc_expiry_date <= CURRENT_DATE + INTERVAL '30 days')
           OR (insurance_expiry_date IS NOT NULL AND insurance_expiry_date <= CURRENT_DATE + INTERVAL '30 days')
           OR (permit_expiry_date IS NOT NULL AND permit_expiry_date <= CURRENT_DATE + INTERVAL '30 days')
           OR (tax_expiry_date IS NOT NULL AND tax_expiry_date <= CURRENT_DATE + INTERVAL '30 days')
         )
       ORDER BY LEAST(
         COALESCE(fc_expiry_date, '9999-12-31'::date),
         COALESCE(insurance_expiry_date, '9999-12-31'::date),
         COALESCE(permit_expiry_date, '9999-12-31'::date),
         COALESCE(tax_expiry_date, '9999-12-31'::date)
       ) ASC`,
      tripParams1
    ),
  ]);

  const wallet = isManagerRole(req)
    ? await getManagerWalletSnapshot(ownerUserId)
    : {
        owner_advance_credit: 0,
        owner_advance_entries: 0,
        truck_advance_used: 0,
        manager_available_balance: 0,
        owner_advance_breakdown: [],
      };

  res.json({
    success: true,
    message: 'Dashboard data retrieved.',
    data: {
      stats: {
        total_users: parseInt(usersResult.rows[0].total),
        active_users: parseInt(usersResult.rows[0].active),
        total_drivers: parseInt(driversResult.rows[0].total),
        total_vehicles: parseInt(vehiclesResult.rows[0].total),
        total_parties: parseInt(partiesResult.rows[0].total),
        trips_today: parseInt(todayTripsResult.rows[0].total),
        pending_payments: parseInt(pendingPaymentsResult.rows[0].total),
        settled_trips: parseInt(settledTripsResult.rows[0].total),
        pending_settlements: parseInt(pendingSettlementsResult.rows[0].total),
      },
      financials: totalFreightResult.rows[0],
      recent_trips: recentTripsResult.rows,
      compliance_alerts: complianceAlertsResult.rows,
      ...wallet,
    },
  });
});

export const getMobileDashboard = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const today = new Date().toISOString().split('T')[0];
  const userId = req.user?.id;
  const managerOnly = !hasFleetWideAccess(req) && !isFleetScoped(req);
  const fleet = isFleetScoped(req);
  const tripCountSql = managerOnly
    ? `SELECT COUNT(*) as total FROM trips WHERE ${sqlManagerVisibleTrip('created_by', 'vehicle_id', '$1')} AND trip_date = $2`
    : fleet
      ? `SELECT COUNT(*) as total FROM trips WHERE trip_date = $1 AND ${sqlOwnerVehicleIn('vehicle_id', '$2')}`
      : `SELECT COUNT(*) as total FROM trips WHERE trip_date = $1`;
  const tripCountParams = managerOnly ? [userId, today] : fleet ? [today, userId] : [today];
  const recentTripFilter = managerOnly
    ? `AND ${sqlManagerVisibleTrip('t.created_by', 't.vehicle_id', '$1')}`
    : fleet
      ? `AND ${sqlOwnerVehicleIn('t.vehicle_id', '$1')}`
      : '';
  const recentTripParams = managerOnly ? [userId] : fleet ? [userId] : [];
  const daFilter = managerOnly
    ? `(${sqlSelfOrCompany('da.manager_id', '$1')} OR ${sqlIsCompanyOperator('da.created_by')})`
    : fleet
      ? `EXISTS (SELECT 1 FROM vehicles dav WHERE dav.id = da.vehicle_id AND dav.owner_id IN (SELECT uo.owner_id FROM user_owners uo WHERE uo.user_id = $1))`
      : '1=1';
  const taFilter = managerOnly
    ? `AND (${sqlSelfOrCompany('ta.manager_id', '$1')} OR ${sqlIsCompanyOperator('ta.created_by')})`
    : fleet
      ? `AND ${sqlOwnerVehicleIn('ta.vehicle_id', '$1')}`
      : '';
  const tripAdvFilter = managerOnly
    ? `AND ${sqlManagerVisibleTrip('tr.created_by', 'tr.vehicle_id', '$1')}`
    : fleet
      ? `AND ${sqlOwnerVehicleIn('tr.vehicle_id', '$1')}`
      : '';
  const oaFilter = managerOnly
    ? `AND (
         EXISTS (SELECT 1 FROM driver_advances x WHERE x.driver_id = oa.driver_id AND (${sqlSelfOrCompany('x.manager_id', '$1')} OR ${sqlIsCompanyOperator('x.created_by')}))
         OR EXISTS (SELECT 1 FROM truck_advances x WHERE x.driver_id = oa.driver_id AND (${sqlSelfOrCompany('x.manager_id', '$1')} OR ${sqlIsCompanyOperator('x.created_by')}))
         OR EXISTS (
           SELECT 1 FROM trips x
           WHERE x.driver_id = oa.driver_id
             AND ${sqlManagerVisibleTrip('x.created_by', 'x.vehicle_id', '$1')}
             AND x.status NOT IN ('CANCELLED', 'DRAFT')
         )
       )`
    : fleet
      ? 'AND oa.owner_id IN (SELECT uo.owner_id FROM user_owners uo WHERE uo.user_id = $1)'
      : '';
  const expenseFilter = managerOnly
    ? `AND (
                 ${sqlManagerVisibleTrip('t.created_by', 't.vehicle_id', '$1')}
                 OR EXISTS (SELECT 1 FROM manager_driver_advances mda WHERE mda.trip_id = t.id)
               )`
    : fleet
      ? `AND ${sqlOwnerVehicleIn('t.vehicle_id', '$1')}`
      : '';
  const driverExists = managerOnly
    ? `AND EXISTS (SELECT 1 FROM manager_driver_advances mda WHERE mda.driver_id = d.id)`
    : '';
  // Must match the placeholders used above: driver login and owner use $1; admin/manager use none.
  const balanceParams = managerOnly || fleet ? [userId] : [];

  const [todayTripsResult, balanceDueResult, recentTripsResult, wallet, driverBalancesResult] = await Promise.all([
    query(tripCountSql, tripCountParams),
    query(
      managerOnly
        ? `SELECT 0::numeric as balance_due`
        : `SELECT COALESCE(SUM(t.total_freight - COALESCE(tp.received, 0)), 0) as balance_due
           FROM trips t
           LEFT JOIN (SELECT trip_id, SUM(received_amount) as received FROM trip_payments GROUP BY trip_id) tp
           ON t.id = tp.trip_id
           WHERE t.status NOT IN ('SETTLED', 'CANCELLED')
             ${fleet ? `AND ${sqlOwnerVehicleIn('t.vehicle_id', '$1')}` : ''}`,
      fleet ? [userId] : []
    ),
    query(
      `SELECT t.id, t.trip_date, t.total_freight, t.status, t.advance_paid,
              t.goods_weight, t.freight_rate,
              v.lorry_number, d.name as driver_name, p.name as party_name,
              r.from_location, r.to_location,
              u.name as unit_name, u.abbreviation as unit_abbreviation,
              cu.name as created_by_name, cu.role as created_by_role,
              COALESCE((SELECT SUM(received_amount) FROM trip_payments WHERE trip_id = t.id), 0) as total_received,
              (t.total_freight - COALESCE((SELECT SUM(received_amount) FROM trip_payments WHERE trip_id = t.id), 0)) as balance_due
       FROM trips t
       JOIN vehicles v ON t.vehicle_id = v.id
       JOIN drivers d ON t.driver_id = d.id
       JOIN parties p ON t.party_id = p.id
       JOIN routes r ON t.route_id = r.id
       LEFT JOIN units u ON t.unit_id = u.id
       LEFT JOIN users cu ON t.created_by = cu.id
       WHERE t.status != 'DRAFT' ${recentTripFilter}
       ORDER BY t.created_at DESC LIMIT 10`,
      recentTripParams
    ),
    getManagerWalletSnapshot(userId || 0),
    // Per-driver advance balance for this manager:
    // balance_in_manager_hand = total advance given + total settled cash paid - total driver expenses
    // Positive: manager still has money in hand (expenses were less than advance)
    // Negative: expenses exceeded advance -> manager/office needs to pay balance amount to driver
    query(
      `WITH manager_driver_advances AS (
         SELECT da.driver_id,
                da.amount,
                da.trip_id,
                CASE WHEN da.trip_id IS NULL
                  THEN COALESCE(gu.name, cu.name, 'Manager') || CASE WHEN COALESCE(gu.role, cu.role) = 'ADMIN' THEN ' (Admin)' WHEN COALESCE(gu.role, cu.role) = 'OWNER' THEN ' (Owner)' ELSE ' (Manager)' END
                  ELSE NULL
                END as without_trip_giver_name
         FROM driver_advances da
         LEFT JOIN users gu ON gu.id = da.manager_id
         LEFT JOIN users cu ON cu.id = da.created_by
         WHERE ${daFilter}

         UNION ALL

         SELECT ta.driver_id,
                ta.amount,
                ta.trip_id,
                CASE WHEN ta.trip_id IS NULL
                  THEN COALESCE(gu.name, cu.name, 'Manager') || CASE WHEN COALESCE(gu.role, cu.role) = 'ADMIN' THEN ' (Admin)' WHEN COALESCE(gu.role, cu.role) = 'OWNER' THEN ' (Owner)' ELSE ' (Manager)' END
                  ELSE NULL
                END as without_trip_giver_name
         FROM truck_advances ta
         LEFT JOIN users gu ON gu.id = ta.manager_id
         LEFT JOIN users cu ON cu.id = ta.created_by
         WHERE ta.driver_id IS NOT NULL ${taFilter}

         UNION ALL

         SELECT tr.driver_id, COALESCE(tr.advance_paid, 0) as amount, tr.id as trip_id, NULL::text as without_trip_giver_name
         FROM trips tr
         WHERE tr.driver_id IS NOT NULL 
           AND tr.status NOT IN ('CANCELLED', 'DRAFT')
           ${managerOnly ? '' : 'AND tr.advance_paid > 0'}
           AND NOT EXISTS (SELECT 1 FROM truck_advances ta2 WHERE ta2.trip_id = tr.id)
           AND NOT EXISTS (SELECT 1 FROM driver_advances da2 WHERE da2.trip_id = tr.id)
           ${tripAdvFilter}

         UNION ALL

         SELECT oa.driver_id,
                oa.amount,
                NULL::integer as trip_id,
                COALESCE(o.name, 'Owner') || ' (Owner)' as without_trip_giver_name
         FROM owner_advances oa
         LEFT JOIN owners o ON o.id = oa.owner_id
         WHERE oa.driver_id IS NOT NULL
           ${oaFilter}
       ),
       driver_totals AS (
         SELECT
           d.id as driver_id,
           d.name as driver_name,
           d.mobile_number as driver_mobile,
           COALESCE((
             SELECT SUM(mda.amount)
             FROM manager_driver_advances mda
             WHERE mda.driver_id = d.id
           ), 0) as total_advance_given,
           COALESCE((
             SELECT SUM(mda.amount)
             FROM manager_driver_advances mda
             WHERE mda.driver_id = d.id AND mda.trip_id IS NOT NULL
           ), 0) as trip_advance_given,
           COALESCE((
             SELECT SUM(mda.amount)
             FROM manager_driver_advances mda
             WHERE mda.driver_id = d.id AND mda.trip_id IS NULL
           ), 0) as without_trip_advance_given,
           (
             SELECT STRING_AGG(DISTINCT mda.without_trip_giver_name, ', ')
             FROM manager_driver_advances mda
             WHERE mda.driver_id = d.id AND mda.trip_id IS NULL AND mda.without_trip_giver_name IS NOT NULL
           ) as without_trip_given_by,
           COALESCE((
             SELECT SUM(
               COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
             )
             FROM trips t
             LEFT JOIN settlements s ON s.trip_id = t.id
             WHERE t.driver_id = d.id
               AND t.status NOT IN ('CANCELLED', 'DRAFT')
               ${expenseFilter}
           ), 0) as total_expenses,
           COALESCE((
             SELECT SUM(dsp.amount)
             FROM driver_settlement_payments dsp
             JOIN settlements s ON dsp.settlement_id = s.id
             JOIN trips t ON s.trip_id = t.id
             WHERE t.driver_id = d.id
               AND dsp.payment_mode != 'ADJUSTED_ADVANCE'
               ${expenseFilter}
           ), 0) as total_settled_cash_paid
         FROM drivers d
         WHERE d.status = 'ACTIVE'
           ${driverExists}
       )
       SELECT
         driver_id,
         driver_name,
         driver_mobile,
         total_advance_given,
         trip_advance_given,
         without_trip_advance_given,
         without_trip_given_by,
         total_expenses,
         total_settled_cash_paid,
         (total_advance_given + total_settled_cash_paid - total_expenses) as balance_in_manager_hand
       FROM driver_totals
       ${managerOnly ? `WHERE (
         total_advance_given > 0
         OR total_expenses > 0
         OR EXISTS (SELECT 1 FROM manager_driver_advances mda WHERE mda.driver_id = driver_totals.driver_id)
       )` : ''}
       ORDER BY 
         CASE WHEN (total_advance_given > 0 OR total_expenses > 0) THEN 0 ELSE 1 END,
         driver_name ASC`,
      balanceParams
    ).catch((e: any) => {
      console.error('Mobile dashboard driver balances query failed:', e?.message || e);
      return { rows: [] };
    }),
  ]);

  // The query above decides WHICH drivers this login sees; the money comes from the single driver ledger
  // so the card shows the same balance as the Balance Master, Statement and Settlements pages.
  const balanceRows = driverBalancesResult.rows || [];
  const ledgers = await computeDriverLedgers({ query }, balanceRows.map((r: any) => Number(r.driver_id)));
  const driverBalances = balanceRows.map((r: any) => {
    const led = ledgers.get(Number(r.driver_id));
    return {
      driver_id: parseInt(r.driver_id),
      driver_name: r.driver_name,
      driver_mobile: r.driver_mobile,
      total_advance_given: led ? led.advances : parseFloat(r.total_advance_given),
      trip_advance_given: parseFloat(r.trip_advance_given || 0),
      without_trip_advance_given: parseFloat(r.without_trip_advance_given || 0),
      without_trip_given_by: r.without_trip_given_by || null,
      total_expenses: led ? led.expenses : parseFloat(r.total_expenses),
      total_settled_cash_paid: led ? led.cash : parseFloat(r.total_settled_cash_paid || 0),
      balance_in_manager_hand: led ? led.balance : parseFloat(r.balance_in_manager_hand),
    };
  });

  res.json({
    success: true,
    message: 'Mobile dashboard data retrieved.',
    data: {
      trips_today: parseInt(todayTripsResult.rows[0].total),
      balance_due: parseFloat(balanceDueResult.rows[0].balance_due),
      recent_trips: recentTripsResult.rows,
      owner_advance_credit: wallet.owner_advance_credit,
      owner_advance_entries: wallet.owner_advance_entries,
      truck_advance_used: wallet.truck_advance_used,
      manager_available_balance: wallet.manager_available_balance,
      owner_advance_breakdown: wallet.owner_advance_breakdown,
      driver_advance_balances: driverBalances,
    },
  });
});
