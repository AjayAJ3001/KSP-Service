import { Response } from 'express';
import { query } from '../config/database';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import { createAuditLog } from '../utils/auditLog';
import { applyOwnerScope, assertOwnerOwner, assertOwnerVehicle, isFleetScoped, isOwnerUser, sqlOwnerVehicleIn } from '../utils/ownerScope';
import { computeDriverLedgers } from '../utils/driverLedger';

/** Driver money columns come from the single driver ledger (same numbers as Balance Master / Statement). */
const applyDriverLedger = async (rows: any[]) => {
  const ledgers = await computeDriverLedgers({ query }, rows.map((r) => Number(r.id)));
  for (const r of rows) {
    const led = ledgers.get(Number(r.id));
    if (!led) continue;
    r.total_advance_given = Math.round((led.advances + led.cash) * 100) / 100; // money given to the driver, incl. cash paid
    r.total_expenses_reported = led.expenses;
    r.driver_balance = led.balance;
    r.remaining_advance_balance = Math.max(0, led.balance);
    r.pending_owed_to_driver = led.owed;
  }
};

// ===== DRIVERS =====
export const getDrivers = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const search = req.query.search as string;
  const status = req.query.status as string;

  let conditions = ['1=1'];
  const params: any[] = [];
  let paramIdx = 1;

  if (search) { conditions.push(`(name ILIKE $${paramIdx} OR mobile_number ILIKE $${paramIdx} OR license_number ILIKE $${paramIdx})`); params.push(`%${search}%`); paramIdx++; }
  if (status) { conditions.push(`status = $${paramIdx}`); params.push(status); paramIdx++; }
  // Skip fleet scope when fetching drivers for advance-giving so OWNER sees all active drivers
  const forAdvance = req.query.for_advance === 'true';
  if (isFleetScoped(req) && !forAdvance) {
    conditions.push(`id IN (
      SELECT t.driver_id FROM trips t
      WHERE ${sqlOwnerVehicleIn('t.vehicle_id', `$${paramIdx}`)} AND t.status NOT IN ('CANCELLED', 'DRAFT')
      UNION
      SELECT ta.driver_id FROM truck_advances ta WHERE ${sqlOwnerVehicleIn('ta.vehicle_id', `$${paramIdx}`)}
    )`);
    params.push(req.user?.id || 0);
    paramIdx++;
  }

  const where = conditions.join(' AND ');
  const countResult = await query(`SELECT COUNT(*) FROM drivers WHERE ${where}`, params);
  const total = parseInt(countResult.rows[0].count);

  const result = await query(
    `SELECT d.*,
            (
              COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) +
              COALESCE((SELECT SUM(dsp.amount) FROM driver_settlement_payments dsp JOIN settlements st ON dsp.settlement_id = st.id JOIN trips tr ON st.trip_id = tr.id WHERE tr.driver_id = d.id), 0)
            ) as total_advance_given,
            COALESCE((
              SELECT SUM(
                COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
              )
              FROM trips t LEFT JOIN settlements s ON s.trip_id = t.id
              WHERE t.driver_id = d.id AND t.status NOT IN ('CANCELLED', 'DRAFT')
            ), 0) as total_expenses_reported,
            GREATEST(0,
              COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) +
              COALESCE((SELECT SUM(dsp.amount) FROM driver_settlement_payments dsp JOIN settlements st ON dsp.settlement_id = st.id JOIN trips tr ON st.trip_id = tr.id WHERE tr.driver_id = d.id), 0) -
              COALESCE((
                SELECT SUM(
                  COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
                )
                FROM trips t LEFT JOIN settlements s ON s.trip_id = t.id
                WHERE t.driver_id = d.id AND t.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0)
            ) as remaining_advance_balance,
            (
              (
                COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
                COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
                COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) +
                COALESCE((SELECT SUM(dsp.amount) FROM driver_settlement_payments dsp JOIN settlements st ON dsp.settlement_id = st.id JOIN trips tr ON st.trip_id = tr.id WHERE tr.driver_id = d.id), 0)
              ) -
              COALESCE((
                SELECT SUM(
                  COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
                )
                FROM trips t LEFT JOIN settlements s ON s.trip_id = t.id
                WHERE t.driver_id = d.id AND t.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0)
            ) as driver_balance,
            GREATEST(0,
              COALESCE((
                SELECT SUM(
                  COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
                )
                FROM trips t LEFT JOIN settlements s ON s.trip_id = t.id
                WHERE t.driver_id = d.id AND t.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0) -
              (
                COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
                COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
                COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) +
                COALESCE((SELECT SUM(dsp.amount) FROM driver_settlement_payments dsp JOIN settlements st ON dsp.settlement_id = st.id JOIN trips tr ON st.trip_id = tr.id WHERE tr.driver_id = d.id), 0)
              )
            ) as pending_owed_to_driver
     FROM drivers d WHERE ${where} ORDER BY name ASC LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
    [...params, limit, offset]
  );

  await applyDriverLedger(result.rows);
  res.json({ success: true, message: 'Drivers retrieved.', data: { items: result.rows, total, page, limit, totalPages: Math.ceil(total / limit) } });
});

export const getDriverById = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const result = await query(
    `SELECT d.*,
            (
              COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) +
              COALESCE((SELECT SUM(dsp.amount) FROM driver_settlement_payments dsp JOIN settlements st ON dsp.settlement_id = st.id JOIN trips tr ON st.trip_id = tr.id WHERE tr.driver_id = d.id), 0)
            ) as total_advance_given,
            COALESCE((
              SELECT SUM(
                COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
              )
              FROM trips t LEFT JOIN settlements s ON s.trip_id = t.id
              WHERE t.driver_id = d.id AND t.status NOT IN ('CANCELLED', 'DRAFT')
            ), 0) as total_expenses_reported,
            GREATEST(0,
              COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) +
              COALESCE((SELECT SUM(dsp.amount) FROM driver_settlement_payments dsp JOIN settlements st ON dsp.settlement_id = st.id JOIN trips tr ON st.trip_id = tr.id WHERE tr.driver_id = d.id), 0) -
              COALESCE((
                SELECT SUM(
                  COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
                )
                FROM trips t LEFT JOIN settlements s ON s.trip_id = t.id
                WHERE t.driver_id = d.id AND t.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0)
            ) as remaining_advance_balance,
            (
              (
                COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
                COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
                COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) +
                COALESCE((SELECT SUM(dsp.amount) FROM driver_settlement_payments dsp JOIN settlements st ON dsp.settlement_id = st.id JOIN trips tr ON st.trip_id = tr.id WHERE tr.driver_id = d.id), 0)
              ) -
              COALESCE((
                SELECT SUM(
                  COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
                )
                FROM trips t LEFT JOIN settlements s ON s.trip_id = t.id
                WHERE t.driver_id = d.id AND t.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0)
            ) as driver_balance,
            GREATEST(0,
              COALESCE((
                SELECT SUM(
                  COALESCE(s.total_expenses, (SELECT SUM(de.amount) FROM driver_expenses de WHERE de.trip_id = t.id), 0)
                )
                FROM trips t LEFT JOIN settlements s ON s.trip_id = t.id
                WHERE t.driver_id = d.id AND t.status NOT IN ('CANCELLED', 'DRAFT')
              ), 0) -
              (
                COALESCE((SELECT SUM(da.amount) FROM driver_advances da WHERE da.driver_id = d.id), 0) +
              COALESCE((SELECT SUM(oa.amount) FROM owner_advances oa WHERE oa.driver_id = d.id), 0) +
                COALESCE((SELECT SUM(ta.amount) FROM truck_advances ta WHERE ta.driver_id = d.id), 0) +
                COALESCE((SELECT SUM(tr.advance_paid) FROM trips tr WHERE tr.driver_id = d.id AND tr.status NOT IN ('CANCELLED', 'DRAFT') AND NOT EXISTS (SELECT 1 FROM truck_advances ta WHERE ta.trip_id = tr.id)), 0) +
                COALESCE((SELECT SUM(dsp.amount) FROM driver_settlement_payments dsp JOIN settlements st ON dsp.settlement_id = st.id JOIN trips tr ON st.trip_id = tr.id WHERE tr.driver_id = d.id), 0)
              )
            ) as pending_owed_to_driver
     FROM drivers d WHERE id = $1`,
    [req.params.id]
  );
  if (result.rows.length === 0) throw new AppError('Driver not found.', 404);
  await applyDriverLedger(result.rows);
  res.json({ success: true, message: 'Driver retrieved.', data: result.rows[0] });
});

export const getExpiringDrivers = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const days = parseInt(req.query.days as string) || 30;
  const result = await query(
    `SELECT *,
      (license_expiry_date - CURRENT_DATE) as days_remaining
     FROM drivers
     WHERE status = 'ACTIVE'
       AND license_expiry_date IS NOT NULL
       AND license_expiry_date <= CURRENT_DATE + ($1 || ' days')::INTERVAL
     ORDER BY license_expiry_date ASC`,
    [days]
  );
  res.json({ success: true, message: 'Expiring drivers retrieved.', data: result.rows });
});

export const createDriver = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { name, mobile_number, license_number, photo_url, license_photo_url, license_photo_back_url, license_expiry_date, license_type, id_proof_type, id_proof_url } = req.body;
  if (!name) throw new AppError('Driver name is required.', 400);

  const result = await query(
    `INSERT INTO drivers (name, mobile_number, license_number, photo_url, license_photo_url, license_photo_back_url, license_expiry_date, license_type, id_proof_type, id_proof_url) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [
      name.trim(),
      mobile_number || null,
      license_number || null,
      photo_url || null,
      license_photo_url || null,
      license_photo_back_url || null,
      license_expiry_date || null,
      license_type || null,
      id_proof_type || null,
      id_proof_url || null
    ]
  );

  await createAuditLog(req.user?.id, 'CREATE_DRIVER', 'DRIVERS', result.rows[0].id, { name });
  res.status(201).json({ success: true, message: 'Driver created successfully.', data: result.rows[0] });
});

export const updateDriver = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { name, mobile_number, license_number, photo_url, license_photo_url, license_photo_back_url, license_expiry_date, license_type, id_proof_type, id_proof_url } = req.body;
  const result = await query(
    `UPDATE drivers SET
     name = COALESCE($1, name),
     mobile_number = COALESCE($2, mobile_number),
     license_number = COALESCE($3, license_number),
     photo_url = COALESCE($4, photo_url),
     license_photo_url = COALESCE($5, license_photo_url),
     license_photo_back_url = COALESCE($6, license_photo_back_url),
     license_expiry_date = COALESCE($7, license_expiry_date),
     license_type = COALESCE($8, license_type),
     id_proof_type = COALESCE($9, id_proof_type),
     id_proof_url = COALESCE($10, id_proof_url),
     updated_at = NOW()
     WHERE id = $11 RETURNING *`,
    [
      name,
      mobile_number,
      license_number,
      photo_url || null,
      license_photo_url || null,
      license_photo_back_url || null,
      license_expiry_date || null,
      license_type || null,
      id_proof_type || null,
      id_proof_url || null,
      req.params.id
    ]
  );
  if (result.rows.length === 0) throw new AppError('Driver not found.', 404);
  await createAuditLog(req.user?.id, 'UPDATE_DRIVER', 'DRIVERS', req.params.id, { name });
  res.json({ success: true, message: 'Driver updated.', data: result.rows[0] });
});

export const updateDriverStatus = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { status } = req.body;
  if (!['ACTIVE', 'INACTIVE'].includes(status)) throw new AppError('Invalid status.', 400);
  const result = await query(`UPDATE drivers SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (result.rows.length === 0) throw new AppError('Driver not found.', 404);
  await createAuditLog(req.user?.id, `${status}_DRIVER`, 'DRIVERS', req.params.id);
  res.json({ success: true, message: `Driver ${status.toLowerCase()}d.`, data: result.rows[0] });
});

// ===== VEHICLES =====
export const getVehicles = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const search = req.query.search as string;
  const status = req.query.status as string;
  const owner_id = req.query.owner_id as string;

  let conditions = ['1=1'];
  const params: any[] = [];
  let paramIdx = 1;

  if (search) { conditions.push(`(v.lorry_number ILIKE $${paramIdx} OR v.vehicle_type ILIKE $${paramIdx} OR o.name ILIKE $${paramIdx})`); params.push(`%${search}%`); paramIdx++; }
  if (status) { conditions.push(`v.status = $${paramIdx}`); params.push(status); paramIdx++; }
  if (owner_id) { conditions.push(`v.owner_id = $${paramIdx}`); params.push(parseInt(owner_id)); paramIdx++; }
  paramIdx = applyOwnerScope(req, conditions, params, paramIdx, 'v.owner_id');

  const where = conditions.join(' AND ');
  const countResult = await query(`SELECT COUNT(*) FROM vehicles v LEFT JOIN owners o ON v.owner_id = o.id WHERE ${where}`, params);
  const total = parseInt(countResult.rows[0].count);

  const result = await query(
    `SELECT v.*, o.id as owner_id, o.name as owner_name, o.mobile_number as owner_mobile
     FROM vehicles v
     LEFT JOIN owners o ON v.owner_id = o.id
     WHERE ${where} ORDER BY v.lorry_number ASC LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
    [...params, limit, offset]
  );

  res.json({ success: true, message: 'Vehicles retrieved.', data: { items: result.rows, total, page, limit, totalPages: Math.ceil(total / limit) } });
});

export const getVehicleById = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const result = await query(
    `SELECT v.*, o.id as owner_id, o.name as owner_name, o.mobile_number as owner_mobile
     FROM vehicles v LEFT JOIN owners o ON v.owner_id = o.id WHERE v.id = $1`,
    [req.params.id]
  );
  if (result.rows.length === 0) throw new AppError('Vehicle not found.', 404);
  assertOwnerVehicle(req, result.rows[0].id);
  res.json({ success: true, message: 'Vehicle retrieved.', data: result.rows[0] });
});

export const getExpiringVehicles = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const days = parseInt(req.query.days as string) || 30;
  const interval = `'${days} days'`;
  const result = await query(
    `SELECT
       id, lorry_number, vehicle_type, status,
       COALESCE(tds_expiry_date, dts_expiry_date) as tds_expiry_date,
       COALESCE(tds_expiry_date, dts_expiry_date) as dts_expiry_date,
       COALESCE(tds_number, dts_number) as tds_number,
       COALESCE(tds_number, dts_number) as dts_number,
       insurance_expiry_date, insurance_policy_number,
       permit_expiry_date, permit_number,
       fc_expiry_date, fc_number,
       tax_expiry_date,
       rc_number,
       COALESCE(rc_reg_date, rc_expiry_date) as rc_reg_date
     FROM vehicles
     WHERE status = 'ACTIVE'
       ${isFleetScoped(req) && req.user?.id ? `AND ${sqlOwnerVehicleIn('id', '$1')}` : isFleetScoped(req) ? 'AND FALSE' : ''}
       AND (
         (COALESCE(tds_expiry_date, dts_expiry_date) IS NOT NULL AND COALESCE(tds_expiry_date, dts_expiry_date) <= CURRENT_DATE + (${interval})::INTERVAL)
         OR (insurance_expiry_date IS NOT NULL AND insurance_expiry_date <= CURRENT_DATE + (${interval})::INTERVAL)
         OR (permit_expiry_date IS NOT NULL AND permit_expiry_date <= CURRENT_DATE + (${interval})::INTERVAL)
         OR (fc_expiry_date IS NOT NULL AND fc_expiry_date <= CURRENT_DATE + (${interval})::INTERVAL)
         OR (tax_expiry_date IS NOT NULL AND tax_expiry_date <= CURRENT_DATE + (${interval})::INTERVAL)
       )
     ORDER BY LEAST(
       COALESCE(tds_expiry_date, dts_expiry_date, 'infinity'::date),
       COALESCE(insurance_expiry_date, 'infinity'::date),
       COALESCE(permit_expiry_date, 'infinity'::date),
       COALESCE(fc_expiry_date, 'infinity'::date),
       COALESCE(tax_expiry_date, 'infinity'::date)
     ) ASC`,
    isFleetScoped(req) && req.user?.id ? [req.user.id] : []
  );
  res.json({ success: true, message: 'Expiring vehicles retrieved.', data: result.rows });
});

/**
 * Road Tax and TDS certificates always expire on March 31st (end of financial year).
 * Any year specified snaps to YYYY-03-31; null/empty defaults to the upcoming March 31st.
 */
const snapToMarch31Backend = (d?: string | null): string => {
  if (!d) {
    const today = new Date();
    const y = today.getFullYear();
    const march31 = new Date(y, 2, 31, 23, 59, 59);
    return today.getTime() <= march31.getTime() ? `${y}-03-31` : `${y + 1}-03-31`;
  }
  const clean = String(d).trim();
  const m = clean.match(/^(\d{4})/);
  if (m) {
    return `${m[1]}-03-31`;
  }
  return clean;
};

export const createVehicle = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const {
    lorry_number, truck_image_url, vehicle_type, capacity_tons, goodshed_loading_expense,
    rc_number, rc_photo_url, rc_photo_back_url,
    account_number, bank_name, ifsc_code, account_holder_name, account_photo_url,
    pan_number, pan_card_url,
    insurance_policy_number, insurance_expiry_date, insurance_photo_url,
    permit_number, permit_expiry_date, permit_photo_url,
    fc_number, fc_expiry_date, fc_photo_url,
    tax_expiry_date, tax_photo_url,
    owner_id,
  } = req.body;
  if (!lorry_number) throw new AppError('Lorry number is required.', 400);
  if (isOwnerUser(req)) {
    if (!owner_id) throw new AppError('Owner is required.', 400);
    assertOwnerOwner(req, owner_id);
  }

  const existing = await query('SELECT id FROM vehicles WHERE UPPER(REPLACE(lorry_number, \' \', \'\')) = UPPER(REPLACE($1, \' \', \'\'))', [lorry_number.trim()]);
  if (existing.rows.length > 0) throw new AppError('Vehicle with this lorry number already exists.', 409);

  const rc_reg_date = req.body.rc_reg_date || req.body.rc_expiry_date || null;
  const tds_number = req.body.tds_number || req.body.dts_number || null;
  const tds_expiry_date = snapToMarch31Backend(req.body.tds_expiry_date || req.body.dts_expiry_date);
  const clean_tax_expiry_date = snapToMarch31Backend(tax_expiry_date);
  const tds_certificate_url = req.body.tds_certificate_url || req.body.dts_certificate_url || null;
  const tds_certificate_url_2 = req.body.tds_certificate_url_2 || null;

  const result = await query(
    `INSERT INTO vehicles (
      lorry_number, truck_image_url, vehicle_type, capacity_tons, goodshed_loading_expense,
      rc_number, rc_photo_url, rc_photo_back_url,
      account_number, bank_name, ifsc_code, account_holder_name, account_photo_url,
      pan_number, pan_card_url,
      dts_number, dts_expiry_date, dts_certificate_url,
      tds_number, tds_expiry_date, tds_certificate_url, tds_certificate_url_2,
      insurance_policy_number, insurance_expiry_date, insurance_photo_url,
      permit_number, permit_expiry_date, permit_photo_url,
      fc_number, fc_expiry_date, fc_photo_url,
      tax_expiry_date, tax_photo_url,
      rc_reg_date, rc_expiry_date, owner_id
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8,
      $9, $10, $11, $12, $13,
      $14, $15,
      $16, $17, $18,
      $19, $20, $21, $22,
      $23, $24, $25,
      $26, $27, $28,
      $29, $30, $31,
      $32, $33,
      $34, $35, $36
    ) RETURNING *`,
    [
      lorry_number.trim().toUpperCase(),
      truck_image_url || null,
      vehicle_type || null,
      capacity_tons || null,
      goodshed_loading_expense !== undefined ? goodshed_loading_expense : 0,
      rc_number || null,
      rc_photo_url || null,
      rc_photo_back_url || null,
      account_number || null,
      bank_name || null,
      ifsc_code || null,
      account_holder_name || null,
      account_photo_url || null,
      pan_number || null,
      pan_card_url || null,
      tds_number,
      tds_expiry_date,
      tds_certificate_url,
      tds_number,
      tds_expiry_date,
      tds_certificate_url,
      tds_certificate_url_2,
      insurance_policy_number || null,
      insurance_expiry_date || null,
      insurance_photo_url || null,
      permit_number || null,
      permit_expiry_date || null,
      permit_photo_url || null,
      fc_number || null,
      fc_expiry_date || null,
      fc_photo_url || null,
      clean_tax_expiry_date,
      tax_photo_url || null,
      rc_reg_date,
      rc_reg_date,
      owner_id ? parseInt(owner_id) : null,
    ]
  );

  await createAuditLog(req.user?.id, 'CREATE_VEHICLE', 'VEHICLES', result.rows[0].id, { lorry_number });
  res.status(201).json({ success: true, message: 'Vehicle created successfully.', data: result.rows[0] });
});

export const updateVehicle = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  assertOwnerVehicle(req, req.params.id);
  const {
    lorry_number, truck_image_url, vehicle_type, capacity_tons, goodshed_loading_expense,
    rc_number, rc_photo_url, rc_photo_back_url,
    account_number, bank_name, ifsc_code, account_holder_name, account_photo_url,
    pan_number, pan_card_url,
    insurance_policy_number, insurance_expiry_date, insurance_photo_url,
    permit_number, permit_expiry_date, permit_photo_url,
    fc_number, fc_expiry_date, fc_photo_url,
    tax_expiry_date, tax_photo_url,
    owner_id,
  } = req.body;

  const rc_reg_date = req.body.rc_reg_date !== undefined ? req.body.rc_reg_date : (req.body.rc_expiry_date !== undefined ? req.body.rc_expiry_date : undefined);
  const tds_number = req.body.tds_number !== undefined ? req.body.tds_number : (req.body.dts_number !== undefined ? req.body.dts_number : undefined);
  const raw_tds = req.body.tds_expiry_date !== undefined ? req.body.tds_expiry_date : req.body.dts_expiry_date;
  const tds_expiry_date = raw_tds !== undefined ? (raw_tds ? snapToMarch31Backend(raw_tds) : null) : undefined;
  const clean_tax_expiry_date = tax_expiry_date !== undefined ? (tax_expiry_date ? snapToMarch31Backend(tax_expiry_date) : null) : undefined;
  const tds_certificate_url = req.body.tds_certificate_url !== undefined ? req.body.tds_certificate_url : (req.body.dts_certificate_url !== undefined ? req.body.dts_certificate_url : undefined);
  const tds_certificate_url_2 = req.body.tds_certificate_url_2 !== undefined ? req.body.tds_certificate_url_2 : undefined;
  const result = await query(
    `UPDATE vehicles SET
      lorry_number = COALESCE($1, lorry_number),
      vehicle_type = COALESCE($2, vehicle_type),
      capacity_tons = COALESCE($3, capacity_tons),
      goodshed_loading_expense = COALESCE($4, goodshed_loading_expense),
      rc_number = COALESCE($5, rc_number),
      rc_photo_url = COALESCE($6, rc_photo_url),
      rc_photo_back_url = COALESCE($7, rc_photo_back_url),
      account_number = COALESCE($8, account_number),
      bank_name = COALESCE($9, bank_name),
      ifsc_code = COALESCE($10, ifsc_code),
      account_holder_name = COALESCE($11, account_holder_name),
      account_photo_url = COALESCE($12, account_photo_url),
      pan_number = COALESCE($13, pan_number),
      pan_card_url = COALESCE($14, pan_card_url),
      dts_number = COALESCE($15, dts_number),
      dts_expiry_date = COALESCE($16, dts_expiry_date),
      dts_certificate_url = COALESCE($17, dts_certificate_url),
      tds_number = COALESCE($15, tds_number),
      tds_expiry_date = COALESCE($16, tds_expiry_date),
      tds_certificate_url = COALESCE($17, tds_certificate_url),
      tds_certificate_url_2 = COALESCE($33, tds_certificate_url_2),
      insurance_policy_number = COALESCE($18, insurance_policy_number),
      insurance_expiry_date = COALESCE($19, insurance_expiry_date),
      insurance_photo_url = COALESCE($20, insurance_photo_url),
      permit_number = COALESCE($21, permit_number),
      permit_expiry_date = COALESCE($22, permit_expiry_date),
      permit_photo_url = COALESCE($23, permit_photo_url),
      fc_number = COALESCE($24, fc_number),
      fc_expiry_date = COALESCE($25, fc_expiry_date),
      fc_photo_url = COALESCE($26, fc_photo_url),
      tax_expiry_date = COALESCE($27, tax_expiry_date),
      tax_photo_url = COALESCE($28, tax_photo_url),
      rc_reg_date = COALESCE($29, rc_reg_date),
      rc_expiry_date = COALESCE($29, rc_expiry_date),
      truck_image_url = CASE WHEN $31 = true THEN $32 ELSE truck_image_url END,
      owner_id = CASE WHEN $34 THEN $35 ELSE owner_id END,
      updated_at = NOW()
     WHERE id = $30 RETURNING *`,
    [
      lorry_number ? lorry_number.toUpperCase() : null,
      vehicle_type !== undefined ? vehicle_type : null,
      capacity_tons !== undefined ? capacity_tons : null,
      goodshed_loading_expense !== undefined ? goodshed_loading_expense : null,
      rc_number !== undefined ? rc_number : null,
      rc_photo_url !== undefined ? rc_photo_url : null,
      rc_photo_back_url !== undefined ? rc_photo_back_url : null,
      account_number !== undefined ? account_number : null,
      bank_name !== undefined ? bank_name : null,
      ifsc_code !== undefined ? ifsc_code : null,
      account_holder_name !== undefined ? account_holder_name : null,
      account_photo_url !== undefined ? account_photo_url : null,
      pan_number !== undefined ? pan_number : null,
      pan_card_url !== undefined ? pan_card_url : null,
      tds_number !== undefined ? tds_number : null,
      tds_expiry_date !== undefined ? tds_expiry_date : null,
      tds_certificate_url !== undefined ? tds_certificate_url : null,
      insurance_policy_number !== undefined ? insurance_policy_number : null,
      insurance_expiry_date !== undefined ? insurance_expiry_date : null,
      insurance_photo_url !== undefined ? insurance_photo_url : null,
      permit_number !== undefined ? permit_number : null,
      permit_expiry_date !== undefined ? permit_expiry_date : null,
      permit_photo_url !== undefined ? permit_photo_url : null,
      fc_number !== undefined ? fc_number : null,
      fc_expiry_date !== undefined ? fc_expiry_date : null,
      fc_photo_url !== undefined ? fc_photo_url : null,
      clean_tax_expiry_date !== undefined ? clean_tax_expiry_date : null,
      tax_photo_url !== undefined ? tax_photo_url : null,
      rc_reg_date !== undefined ? rc_reg_date : null,
      req.params.id,
      truck_image_url !== undefined,
      truck_image_url || null,
      tds_certificate_url_2 !== undefined ? tds_certificate_url_2 : null,
      owner_id !== undefined,  // $34: whether to update owner_id
      owner_id !== undefined ? (owner_id ? parseInt(owner_id) : null) : null,  // $35: new owner_id value
    ]
  );
  if (result.rows.length === 0) throw new AppError('Vehicle not found.', 404);
  await createAuditLog(req.user?.id, 'UPDATE_VEHICLE', 'VEHICLES', req.params.id, req.body);
  res.json({ success: true, message: 'Vehicle updated.', data: result.rows[0] });
});

export const updateVehicleStatus = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  assertOwnerVehicle(req, req.params.id);
  const { status } = req.body;
  if (!['ACTIVE', 'INACTIVE'].includes(status)) throw new AppError('Invalid status.', 400);
  const result = await query(`UPDATE vehicles SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (result.rows.length === 0) throw new AppError('Vehicle not found.', 404);
  await createAuditLog(req.user?.id, `${status}_VEHICLE`, 'VEHICLES', req.params.id);
  res.json({ success: true, message: `Vehicle ${status.toLowerCase()}d.`, data: result.rows[0] });
});

// ===== PARTIES =====
export const getParties = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const offset = (page - 1) * limit;
  const search = req.query.search as string;
  const status = req.query.status as string;

  let conditions = ['1=1'];
  const params: any[] = [];
  let paramIdx = 1;

  if (search) { conditions.push(`(name ILIKE $${paramIdx} OR contact_person ILIKE $${paramIdx} OR mobile_number ILIKE $${paramIdx})`); params.push(`%${search}%`); paramIdx++; }
  if (status) { conditions.push(`status = $${paramIdx}`); params.push(status); paramIdx++; }

  const where = conditions.join(' AND ');
  const countResult = await query(`SELECT COUNT(*) FROM parties WHERE ${where}`, params);
  const total = parseInt(countResult.rows[0].count);

  const result = await query(
    `SELECT p.*,
            (SELECT COUNT(DISTINCT fr.route_id) FROM freight_rates fr WHERE fr.party_id = p.id) as routes_count
     FROM parties p WHERE ${where} ORDER BY p.name ASC LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`,
    [...params, limit, offset]
  );

  res.json({ success: true, message: 'Parties retrieved.', data: { items: result.rows, total, page, limit, totalPages: Math.ceil(total / limit) } });
});

export const getPartyById = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const result = await query('SELECT * FROM parties WHERE id = $1', [req.params.id]);
  if (result.rows.length === 0) throw new AppError('Party not found.', 404);
  res.json({ success: true, message: 'Party retrieved.', data: result.rows[0] });
});

export const createParty = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { name, contact_person, mobile_number, address } = req.body;
  if (!name) throw new AppError('Party name is required.', 400);

  const result = await query(
    `INSERT INTO parties (name, contact_person, mobile_number, address) VALUES ($1, $2, $3, $4) RETURNING *`,
    [name.trim(), contact_person || null, mobile_number || null, address || null]
  );

  await createAuditLog(req.user?.id, 'CREATE_PARTY', 'PARTIES', result.rows[0].id, { name });
  res.status(201).json({ success: true, message: 'Party created successfully.', data: result.rows[0] });
});

export const updateParty = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { name, contact_person, mobile_number, address } = req.body;
  const result = await query(
    `UPDATE parties SET name = COALESCE($1, name), contact_person = COALESCE($2, contact_person),
     mobile_number = COALESCE($3, mobile_number), address = COALESCE($4, address), updated_at = NOW()
     WHERE id = $5 RETURNING *`,
    [name, contact_person, mobile_number, address, req.params.id]
  );
  if (result.rows.length === 0) throw new AppError('Party not found.', 404);
  await createAuditLog(req.user?.id, 'UPDATE_PARTY', 'PARTIES', req.params.id, req.body);
  res.json({ success: true, message: 'Party updated.', data: result.rows[0] });
});

export const updatePartyStatus = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { status } = req.body;
  if (!['ACTIVE', 'INACTIVE'].includes(status)) throw new AppError('Invalid status.', 400);
  const result = await query(`UPDATE parties SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`, [status, req.params.id]);
  if (result.rows.length === 0) throw new AppError('Party not found.', 404);
  await createAuditLog(req.user?.id, `${status}_PARTY`, 'PARTIES', req.params.id);
  res.json({ success: true, message: `Party ${status.toLowerCase()}d.`, data: result.rows[0] });
});

export const deleteDriver = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const existing = await query('SELECT id, name FROM drivers WHERE id = $1', [id]);
  if (existing.rows.length === 0) throw new AppError('Driver not found.', 404);

  // Cascade delete any linked trips, expenses, payments, settlements
  await query(`DELETE FROM driver_expenses WHERE trip_id IN (SELECT id FROM trips WHERE driver_id = $1)`, [id]);
  await query(`DELETE FROM trip_payments WHERE trip_id IN (SELECT id FROM trips WHERE driver_id = $1)`, [id]);
  await query(`DELETE FROM settlements WHERE trip_id IN (SELECT id FROM trips WHERE driver_id = $1)`, [id]);
  await query(`DELETE FROM trips WHERE driver_id = $1`, [id]);
  await query('UPDATE users SET driver_id = NULL WHERE driver_id = $1', [id]);
  await query('DELETE FROM drivers WHERE id = $1', [id]);

  await createAuditLog(req.user?.id, 'DELETE_DRIVER', 'DRIVERS', id, { name: existing.rows[0].name });
  res.json({ success: true, message: 'Driver deleted successfully.' });
});

export const deleteVehicle = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  assertOwnerVehicle(req, req.params.id);
  const { id } = req.params;
  const existing = await query('SELECT id, lorry_number FROM vehicles WHERE id = $1', [id]);
  if (existing.rows.length === 0) throw new AppError('Vehicle not found.', 404);

  // Cascade delete any linked trips, expenses, payments, settlements
  await query(`DELETE FROM driver_expenses WHERE trip_id IN (SELECT id FROM trips WHERE vehicle_id = $1)`, [id]);
  await query(`DELETE FROM trip_payments WHERE trip_id IN (SELECT id FROM trips WHERE vehicle_id = $1)`, [id]);
  await query(`DELETE FROM settlements WHERE trip_id IN (SELECT id FROM trips WHERE vehicle_id = $1)`, [id]);
  await query(`DELETE FROM trips WHERE vehicle_id = $1`, [id]);
  await query('DELETE FROM vehicles WHERE id = $1', [id]);

  await createAuditLog(req.user?.id, 'DELETE_VEHICLE', 'VEHICLES', id, { lorry_number: existing.rows[0].lorry_number });
  res.json({ success: true, message: 'Vehicle deleted successfully.' });
});

export const deleteParty = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const existing = await query('SELECT id, name FROM parties WHERE id = $1', [id]);
  if (existing.rows.length === 0) throw new AppError('Party not found.', 404);

  // Cascade delete any linked trips, expenses, payments, settlements
  await query(`DELETE FROM driver_expenses WHERE trip_id IN (SELECT id FROM trips WHERE party_id = $1)`, [id]);
  await query(`DELETE FROM trip_payments WHERE trip_id IN (SELECT id FROM trips WHERE party_id = $1)`, [id]);
  await query(`DELETE FROM settlements WHERE trip_id IN (SELECT id FROM trips WHERE party_id = $1)`, [id]);
  await query(`DELETE FROM trips WHERE party_id = $1`, [id]);
  await query('DELETE FROM freight_rates WHERE party_id = $1', [id]);
  await query('DELETE FROM parties WHERE id = $1', [id]);

  await createAuditLog(req.user?.id, 'DELETE_PARTY', 'PARTIES', id, { name: existing.rows[0].name });
  res.json({ success: true, message: 'Party deleted successfully.' });
});

