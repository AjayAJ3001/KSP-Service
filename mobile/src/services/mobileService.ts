import api from './api';
import {
  User, Driver, Vehicle, Party, Unit, Route, FreightRate, ExpenseRate,
  Trip, TripPayment, DriverExpense, Settlement, MobileDashboardData,
  ApiResponse
} from '../types';

export const mobileAuthService = {
  login: async (username: string, password: string): Promise<ApiResponse<{ token: string; user: User }>> => {
    const res = await api.post('/auth/login', { username, password });
    return res.data;
  },
  logout: async (): Promise<ApiResponse> => {
    const res = await api.post('/auth/logout');
    return res.data;
  },
  getMe: async (): Promise<ApiResponse<User>> => {
    const res = await api.get('/auth/me');
    return res.data;
  },
  changePassword: async (current_password: string, new_password: string): Promise<ApiResponse> => {
    const res = await api.post('/auth/change-password', { current_password, new_password });
    return res.data;
  },
};

export const mobileDashboardService = {
  getDashboard: async (): Promise<ApiResponse<MobileDashboardData>> => {
    const res = await api.get('/dashboard/mobile');
    return res.data;
  },
};

export const mobileLookupService = {
  getVehicles: async (): Promise<ApiResponse<{ items: Vehicle[] }>> => {
    const res = await api.get('/vehicles', { params: { limit: 100, status: 'ACTIVE' } });
    return res.data;
  },
  getExpiringVehicles: async (days: number = 30): Promise<ApiResponse<Vehicle[]>> => {
    const res = await api.get('/vehicles/expiring', { params: { days } });
    return res.data;
  },
  getDrivers: async (): Promise<ApiResponse<{ items: Driver[] }>> => {
    // for_advance=true bypasses fleet-scoping for OWNER role so all active drivers are returned
    const res = await api.get('/drivers', { params: { limit: 500, status: 'ACTIVE', for_advance: 'true' } });
    return res.data;
  },
  getParties: async (): Promise<ApiResponse<{ items: Party[] }>> => {
    const res = await api.get('/parties', { params: { limit: 100, status: 'ACTIVE' } });
    return res.data;
  },
  getRoutes: async (): Promise<ApiResponse<{ items: Route[] }>> => {
    const res = await api.get('/routes', { params: { limit: 100, status: 'ACTIVE' } });
    return res.data;
  },
  getUnits: async (): Promise<ApiResponse<Unit[]>> => {
    const res = await api.get('/units', { params: { status: 'ACTIVE' } });
    return res.data;
  },
  getFreightRates: async (): Promise<ApiResponse<{ items: FreightRate[] }>> => {
    const res = await api.get('/freight-rates', { params: { limit: 100, status: 'ACTIVE' } });
    return res.data;
  },
  getExpenseRates: async (): Promise<ApiResponse<ExpenseRate[]>> => {
    const res = await api.get('/expense-rates', { params: { status: 'ACTIVE' } });
    return res.data;
  },
  getEffectiveDriverBataRate: async (partyId?: number): Promise<ApiResponse<{ rate_percentage: number; rate_multiplier: number }>> => {
    const res = await api.get('/driver-bata-rates/effective', { params: { party_id: partyId } });
    return res.data;
  },
  getEffectiveOtherExpenseLimit: async (partyId?: number): Promise<ApiResponse<{ id: number; party_id: number | null; max_amount: number; description?: string }>> => {
    const res = await api.get('/other-expense-limits/effective', { params: { party_id: partyId } });
    return res.data;
  },
  getCleaningExpenseRates: async (): Promise<ApiResponse<{ id: number; unit_name: string; cleaning_charge: number; loading_expense?: number; status: string; party_id?: number | null; vehicle_id?: number | null; party_name?: string; lorry_number?: string }[]>> => {
    const res = await api.get('/cleaning-expense-rates', { params: { status: 'ACTIVE' } });
    return res.data;
  },
  getUnloadingRates: async (partyId?: number): Promise<ApiResponse<{ id: number; party_id: number; unit_number: number | null; unit_name: string; route_id: number | null; rate_per_ton: number; description?: string; status: string; party_name?: string }[]>> => {
    const params: any = { status: 'ACTIVE' };
    if (partyId) params.party_id = partyId;
    const res = await api.get('/unloading-rates', { params });
    return res.data;
  },
};

export const mobileTripService = {
  getTrips: async (status?: string): Promise<ApiResponse<{ items: Trip[]; total: number }>> => {
    const res = await api.get('/trips', { params: { status, limit: 50 } });
    return res.data;
  },
  getTripById: async (id: number): Promise<ApiResponse<Trip>> => {
    const res = await api.get(`/trips/${id}`);
    return res.data;
  },
  parseWeighBill: async (data: {
    image_base64: string;
    exclude_trip_id?: number;
    expected_vehicle_no?: string;
    expected_party_name?: string;
    expected_unit_name?: string;
  }) => {
    const res = await api.post('/trips/weigh-bill/parse', data, { timeout: 90000 });
    return res.data;
  },
  createTrip: async (data: {
    vehicle_id: number;
    driver_id: number;
    party_id: number;
    route_id: number;
    unit_id: number;
    freight_rate_id?: number;
    freight_rate: number;
    goods_weight: number;
    advance_paid?: number;
    trip_date: string;
    cancel_draft_trip_id?: number;
    weigh_bill_hash?: string;
    weigh_bill_slip_no?: string | null;
    weigh_bill_vehicle_no?: string | null;
    weigh_bill_net_weight?: number | null;
    weigh_bill_accepted_weight?: number | null;
    weigh_bill_image?: string | null;
    weigh_bill_party_name?: string | null;
    weigh_bill_unit_name?: string | null;
    weigh_bill_date?: string | null;
  }): Promise<ApiResponse<Trip>> => {
    const res = await api.post('/trips', data);
    return res.data;
  },
  deleteDraftTrip: async (tripId: number): Promise<ApiResponse<void>> => {
    const res = await api.delete(`/trips/draft/${tripId}`);
    return res.data;
  },
};

export const mobilePaymentService = {
  addPayment: async (tripId: number, data: { received_amount: number; payment_date?: string; notes?: string }): Promise<ApiResponse<TripPayment>> => {
    const res = await api.post(`/payments/trip/${tripId}`, data);
    return res.data;
  },
  getPartyLedger: async (partyId: number): Promise<ApiResponse<any[]>> => {
    const res = await api.get(`/payments/ledger/${partyId}`);
    return res.data;
  },
};

export const mobileExpenseService = {
  getTripExpenses: async (tripId: number): Promise<ApiResponse<{ expenses: DriverExpense[]; total_expenses: number; advance_paid: number; balance_to_driver: number; defaults?: any }>> => {
    const res = await api.get(`/expenses/trip/${tripId}`);
    return res.data;
  },
  applyDefaultExpenses: async (tripId: number): Promise<ApiResponse<{ expenses: DriverExpense[]; total_expenses: number; advance_paid: number; balance_to_driver: number; defaults?: any; applied?: string[] }>> => {
    const res = await api.post(`/expenses/trip/${tripId}/apply-defaults`);
    return res.data;
  },
  addExpense: async (tripId: number, data: { expense_type: string; description?: string; amount: number }): Promise<ApiResponse<DriverExpense>> => {
    const res = await api.post(`/expenses/trip/${tripId}`, data);
    return res.data;
  },
  deleteExpense: async (id: number): Promise<ApiResponse> => {
    const res = await api.delete(`/expenses/${id}`);
    return res.data;
  },
};

export const mobileOwnerAdvanceService = {
  // Fetch only the advances received by the logged-in manager (server filters by JWT user)
  getMyAdvances: async (params?: { page?: number; limit?: number }): Promise<ApiResponse<{ items: any[]; total: number; totalAmount: number }>> => {
    const res = await api.get('/owner-advances/mine', { params: { limit: params?.limit ?? 50, page: params?.page ?? 1 } });
    return res.data;
  },
};

export const mobileTruckAdvanceService = {
  // Manager gives advance to a specific truck/vehicle (optionally with driver)
  giveAdvance: async (data: {
    vehicle_id: number;
    driver_id?: number;
    amount: number;
    advance_date?: string;
    notes?: string;
  }): Promise<ApiResponse<any>> => {
    const res = await api.post('/truck-advances', data);
    return res.data;
  },
  // Fetch advances given by this manager
  getMyAdvances: async (params?: { page?: number; limit?: number }): Promise<ApiResponse<{ items: any[]; total: number; totalAmount: number }>> => {
    const res = await api.get('/truck-advances/mine', { params: { limit: params?.limit ?? 50, page: params?.page ?? 1 } });
    return res.data;
  },
};

export const mobileSettlementService = {
  getSettlementByTripId: async (tripId: number): Promise<ApiResponse<Settlement>> => {
    const res = await api.get(`/settlements/trip/${tripId}`);
    return res.data;
  },
  generateSettlement: async (tripId: number): Promise<ApiResponse<Settlement>> => {
    const res = await api.post(`/settlements/trip/${tripId}/generate`);
    return res.data;
  },
  settlePayment: async (
    settlementId: number,
    data: {
      payment_mode?: string;
      paid_amount?: number;
      payment_date?: string;
      notes?: string;
      reference_no?: string;
    }
  ): Promise<ApiResponse<any>> => {
    const res = await api.post(`/settlements/${settlementId}/settle`, data);
    return res.data;
  },
  settleDriverBalance: async (
    driverId: number,
    data: {
      payment_mode?: string;
      paid_amount?: number;
      payment_date?: string;
      notes?: string;
      reference_no?: string;
    }
  ): Promise<ApiResponse<any>> => {
    const res = await api.post(`/settlements/driver/${driverId}/settle`, data);
    return res.data;
  },
};

export const mobileDriverAdvanceService = {
  // Manager / Admin / Owner gives cash advance to a driver (truck optional)
  giveAdvance: async (data: {
    driver_id: number;
    vehicle_id?: number;
    amount: number;
    notes?: string;
    payment_mode?: string;
  }): Promise<ApiResponse<any>> => {
    const res = await api.post('/driver-advances', data);
    return res.data;
  },
  getDriverStatement: async (driverId: number): Promise<ApiResponse<{
    driver: Driver;
    summary: {
      total_advance_given: number;
      total_expenses: number;
      total_settled_cash_paid: number;
      balance_in_manager_hand: number;
      is_deficit: boolean;
      is_surplus: boolean;
      is_settled: boolean;
      deficit_amount: number;
      surplus_amount: number;
    };
    advances: any[];
    trips_and_expenses: any[];
    settlement_payments: any[];
    timeline: any[];
  }>> => {
    const res = await api.get(`/driver-advances/driver/${driverId}/statement`);
    return res.data;
  },
};

