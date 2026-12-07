import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest } from '../middleware/auth';
import { assertOwnerVehicleAsync, hasFleetWideAccess, isCompanyOperatorUserId, isFleetScoped } from './ownerScope';

export type TripAccessRow = { id?: number; vehicle_id: any; created_by: any; owner_id?: any; driver_id?: any; status?: string };

/**
 * Who may change money on a trip (expenses, settlement, payments):
 *  - admin / manager: any trip
 *  - owner: only trips on that owner's trucks
 *  - operator (TRANSPORT_USER): own trips, trips started by admin/owner, or trips on trucks of linked owners
 * Same rule the settlement generator already used.
 */
export async function assertCanManageTripMoney(req: AuthRequest, trip: TripAccessRow): Promise<void> {
  if (isFleetScoped(req)) {
    await assertOwnerVehicleAsync(req, trip.vehicle_id);
    return;
  }
  if (hasFleetWideAccess(req)) return;
  const uid = req.user?.id;
  if (uid && Number(trip.created_by) === Number(uid)) return;
  if (await isCompanyOperatorUserId(trip.created_by)) return;
  if (trip.owner_id && req.user?.ownerIds?.includes(Number(trip.owner_id))) return;
  throw new AppError('You do not have permission to change money on this trip.', 403);
}

export async function loadTripForAccess(tripId: any, db: { query: (t: string, p?: any[]) => Promise<{ rows: any[] }> } = { query }): Promise<TripAccessRow> {
  const r = await db.query(
    `SELECT t.id, t.vehicle_id, t.created_by, t.driver_id, t.status, v.owner_id
     FROM trips t LEFT JOIN vehicles v ON v.id = t.vehicle_id
     WHERE t.id = $1`,
    [tripId]
  );
  if (!r.rows.length) throw new AppError('Trip not found.', 404);
  return r.rows[0];
}

/** Parse a money amount from a request body. Returns null when absent; throws 400 when not a positive number. */
export function parseAmount(value: any, field = 'Amount'): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || n <= 0) throw new AppError(`${field} must be a positive number.`, 400);
  return Math.round(n * 100) / 100;
}
