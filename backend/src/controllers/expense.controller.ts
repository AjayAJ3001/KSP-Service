import { Response } from 'express';
import { query, getClient } from '../config/database';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import { createAuditLog } from '../utils/auditLog';
import { assertTripInOwnerScope } from '../utils/ownerScope';
import { applyTripExpenseDefaults, buildTripExpenseDefaults, getTripExpensePayload } from '../utils/tripExpenseDefaults';
import { assertCanManageTripMoney, loadTripForAccess } from '../utils/tripAccess';
import { lockDriverMoney, recomputeDriverSettlements } from '../utils/driverLedger';

const roleOf = (req: AuthRequest) => String(req.user?.role || '').toUpperCase();
const validAmount = (amount: any): number => {
  const n = Number(amount);
  if (amount === '' || amount === null || !Number.isFinite(n) || n < 0) throw new AppError('Amount must be a number >= 0.', 400);
  return Math.round(n);
};

/**
 * Expenses decide what the driver is owed. Once the settlement slip is generated (trip no longer DRAFT)
 * only an admin may correct them, and the slip + driver ledger are re-derived in the same transaction.
 */
const guardExpenseChange = async (req: AuthRequest, tripId: any) => {
  const trip = await loadTripForAccess(tripId);
  await assertCanManageTripMoney(req, trip);
  if (trip.status === 'CANCELLED') throw new AppError('Cannot change expenses of a cancelled trip.', 400);
  if (trip.status !== 'DRAFT' && roleOf(req) !== 'ADMIN') {
    throw new AppError('The settlement for this trip is already generated. Only an admin can correct its expenses.', 409);
  }
  return trip;
};
const afterExpenseChange = async (trip: any, userId?: number) => {
  if (trip.status === 'DRAFT') return;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await lockDriverMoney(client, trip.driver_id);
    await client.query(
      `UPDATE settlements SET total_expenses = (SELECT COALESCE(SUM(amount), 0) FROM driver_expenses WHERE trip_id = $1), updated_at = NOW()
       WHERE trip_id = $1`,
      [trip.id]
    );
    await recomputeDriverSettlements(trip.driver_id, client, userId);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};

export const getTripExpenses = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { trip_id } = req.params;
  await assertTripInOwnerScope(req, trip_id);
  try {
    const data = await getTripExpensePayload(Number(trip_id));
    res.json({ success: true, message: 'Expenses retrieved.', data });
  } catch (err: any) {
    if (String(err.message || '').includes('Trip not found')) throw new AppError('Trip not found.', 404);
    throw err;
  }
});

export const applyDefaultTripExpenses = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { trip_id } = req.params;
  await assertTripInOwnerScope(req, trip_id);
  if (!req.user?.id) throw new AppError('Unauthorized.', 401);
  // Defaults are only added while the trip is a draft; after the slip is generated they would change what the driver is owed.
  const tripStatus = (await query('SELECT status FROM trips WHERE id = $1', [trip_id])).rows[0]?.status;
  if (tripStatus && tripStatus !== 'DRAFT') {
    const data = await getTripExpensePayload(Number(trip_id));
    res.json({ success: true, message: 'Expenses retrieved.', data: { ...data, applied: [] } });
    return;
  }
  try {
    const { defaults, applied } = await applyTripExpenseDefaults(Number(trip_id), req.user.id);
    const data = await getTripExpensePayload(Number(trip_id), defaults);
    if (applied.length) {
      await createAuditLog(req.user.id, 'ADD_EXPENSE', 'EXPENSES', trip_id, {
        trip_id,
        auto_applied: applied,
      });
    }
    res.json({
      success: true,
      message: applied.length ? 'Default expenses applied.' : 'Expenses retrieved.',
      data: { ...data, applied },
    });
  } catch (err: any) {
    if (String(err.message || '').includes('Trip not found')) throw new AppError('Trip not found.', 404);
    throw err;
  }
});

export const addExpense = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { trip_id } = req.params;
  await assertTripInOwnerScope(req, trip_id);
  const { expense_type, description, amount } = req.body;

  if (!expense_type || amount === undefined || amount === null) {
    throw new AppError('Expense type and amount are required.', 400);
  }
  const roundedAmount = validAmount(amount);

  const validTypes = ['FREIGHT_BASED', 'LOADING', 'UNLOADING', 'TOLL', 'FOOD', 'REPAIR', 'CLEANING', 'CLEANING_CHARGE', 'DRIVER_BETA', 'DRIVER_BATA', 'OTHER'];
  if (!validTypes.includes(expense_type)) {
    throw new AppError('Invalid expense type.', 400);
  }

  const trip = await guardExpenseChange(req, trip_id);

  const otherTypes = ['OTHER', 'TOLL', 'FOOD', 'REPAIR', 'FREIGHT_BASED'];
  if (otherTypes.includes(expense_type)) {
    const defaults = await buildTripExpenseDefaults(Number(trip_id));
    if (roundedAmount > defaults.other_limit) {
      throw new AppError(`Other expense cannot exceed ₹${defaults.other_limit}. Contact admin to increase the limit.`, 400);
    }
  }

  const result = await query(
    `INSERT INTO driver_expenses (trip_id, expense_type, description, amount, created_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [trip_id, expense_type, description || null, roundedAmount, req.user?.id]
  );

  await afterExpenseChange(trip, req.user?.id);
  await createAuditLog(req.user?.id, 'ADD_EXPENSE', 'EXPENSES', result.rows[0].id, { trip_id, expense_type, amount: roundedAmount });
  res.status(201).json({ success: true, message: 'Expense added.', data: result.rows[0] });
});

export const updateExpense = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const { expense_type, description, amount } = req.body;

  const roundedAmount = amount !== undefined ? validAmount(amount) : undefined;
  const existing = await query('SELECT trip_id FROM driver_expenses WHERE id = $1', [id]);
  if (existing.rows.length === 0) throw new AppError('Expense not found.', 404);
  const trip = await guardExpenseChange(req, existing.rows[0].trip_id);

  const result = await query(
    `UPDATE driver_expenses SET expense_type = COALESCE($1, expense_type),
     description = COALESCE($2, description), amount = COALESCE($3, amount), updated_at = NOW()
     WHERE id = $4 RETURNING *`,
    [expense_type, description, roundedAmount, id]
  );
  await afterExpenseChange(trip, req.user?.id);

  await createAuditLog(req.user?.id, 'UPDATE_EXPENSE', 'EXPENSES', id, req.body);
  res.json({ success: true, message: 'Expense updated.', data: result.rows[0] });
});

export const deleteExpense = asyncHandler(async (req: AuthRequest, res: Response): Promise<void> => {
  const { id } = req.params;
  const existing = await query('SELECT trip_id FROM driver_expenses WHERE id = $1', [id]);
  if (existing.rows.length === 0) throw new AppError('Expense not found.', 404);
  const trip = await guardExpenseChange(req, existing.rows[0].trip_id);
  await query(`DELETE FROM driver_expenses WHERE id = $1`, [id]);
  await afterExpenseChange(trip, req.user?.id);
  await createAuditLog(req.user?.id, 'DELETE_EXPENSE', 'EXPENSES', id);
  res.json({ success: true, message: 'Expense deleted.' });
});
