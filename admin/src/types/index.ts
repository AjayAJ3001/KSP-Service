export interface User {
  id: number;
  username: string;
  name: string;
  email?: string;
  mobile_number?: string;
  role: 'ADMIN' | 'MANAGER' | 'TRANSPORT_USER' | 'OWNER';
  owners?: { id: number; name: string }[];
  ownerIds?: number[];
  vehicleIds?: number[];
  driver_id?: number;
  driver_name?: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
  last_login?: string;
}

export interface Driver {
  id: number;
  name: string;
  mobile_number?: string;
  license_number?: string;
  license_type?: 'HEAVY' | 'REGULAR' | string;
  photo_url?: string;
  license_photo_url?: string;
  license_photo_back_url?: string;
  license_expiry_date?: string;
  days_remaining?: number;
  id_proof_type?: string;
  id_proof_url?: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
  // Live advance balance (populated by getDrivers)
  total_advance_given?: number;
  total_expenses_reported?: number;
  remaining_advance_balance?: number;
  driver_balance?: number;
  pending_owed_to_driver?: number;
}

export interface Vehicle {
  id: number;
  lorry_number: string;
  truck_image_url?: string;
  owner_id?: number;
  owner_name?: string;
  owner_mobile?: string;
  vehicle_type?: string;
  capacity_tons?: number;
  goodshed_loading_expense?: number;
  rc_number?: string;
  rc_photo_url?: string;
  rc_photo_back_url?: string;
  rc_expiry_date?: string;
  rc_reg_date?: string;
  account_number?: string;
  bank_name?: string;
  ifsc_code?: string;
  account_holder_name?: string;
  account_photo_url?: string;
  pan_number?: string;
  pan_card_url?: string;
  dts_number?: string;
  dts_expiry_date?: string;
  dts_certificate_url?: string;
  tds_number?: string;
  tds_expiry_date?: string;
  tds_certificate_url?: string;
  tds_certificate_url_2?: string;
  insurance_policy_number?: string;
  insurance_expiry_date?: string;
  insurance_photo_url?: string;
  permit_number?: string;
  permit_expiry_date?: string;
  permit_photo_url?: string;
  fc_number?: string;
  fc_expiry_date?: string;
  fc_photo_url?: string;
  tax_expiry_date?: string;
  tax_photo_url?: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface Party {
  id: number;
  name: string;
  contact_person?: string;
  mobile_number?: string;
  address?: string;
  routes_count?: number | string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface Owner {
  id: number;
  name: string;
  mobile_number?: string;
  status: 'ACTIVE' | 'INACTIVE';
  vehicle_count?: number;
  vehicles?: {
    id: number;
    lorry_number: string;
    vehicle_type?: string;
  }[];
  created_at: string;
  updated_at: string;
}

export interface OwnerAdvance {
  id: number;
  owner_id: number;
  owner_name?: string;
  recipient_type?: 'MANAGER' | 'DRIVER';
  manager_id?: number | null;
  manager_name?: string | null;
  driver_id?: number | null;
  driver_name?: string | null;
  driver_mobile?: string | null;
  vehicle_id?: number | null;
  lorry_number?: string | null;
  amount: number;
  advance_date: string;
  payment_mode?: string;
  screenshot_url?: string;
  notes?: string;
  created_by?: number;
  created_by_name?: string;
  created_at: string;
  updated_at: string;
}



export interface Unit {
  id: number;
  name: string;
  abbreviation?: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface Route {
  id: number;
  from_location: string;
  to_location: string;
  distance_km?: number;
  party_id?: number;
  party_name?: string;
  rate_per_unit?: number;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface FreightRate {
  id: number;
  route_id: number;
  unit_id: number;
  party_id?: number;
  rate_per_unit: number;
  effective_from: string;
  effective_to?: string;
  status: 'ACTIVE' | 'INACTIVE';
  from_location?: string;
  to_location?: string;
  unit_name?: string;
  party_name?: string;
  created_at: string;
  updated_at: string;
}

export interface ExpenseRate {
  id: number;
  expense_type: 'LOADING' | 'UNLOADING' | 'OTHER';
  name: string;
  rate_per_unit?: number;
  route_id?: number;
  unit_id?: number;
  from_location?: string;
  to_location?: string;
  unit_name?: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface CleaningExpenseRate {
  id: number;
  unit_name: string;
  cleaning_charge: number;
  description?: string;
  status: 'ACTIVE' | 'INACTIVE';
  party_id?: number | null;
  vehicle_id?: number | null;
  party_name?: string;
  lorry_number?: string;
  created_at: string;
  updated_at: string;
}

export interface UnloadingRate {
  id: number;
  party_id: number;
  party_name?: string;
  unit_number?: number;
  unit_name: string;
  route_id?: number;
  from_location?: string;
  to_location?: string;
  rate_per_ton: number;
  description?: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface DriverBataRate {
  id: number;
  party_id?: number | null;
  party_name?: string;
  rate_percentage: number;
  rate_multiplier: number;
  description?: string;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
}

export interface OtherExpenseLimit {
  id: number;
  party_id?: number | null;
  party_name?: string;
  max_amount: number;
  description?: string;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export interface Trip {
  id: number;
  trip_date: string;
  vehicle_id: number;
  driver_id: number;
  party_id: number;
  route_id: number;
  unit_id: number;
  freight_rate_id?: number;
  freight_rate: number;
  goods_weight: number;
  total_freight: number;
  advance_paid: number;
  status: 'NEW' | 'PAYMENT_PENDING' | 'PARTIALLY_PAID' | 'SETTLED' | 'CANCELLED';
  lorry_number?: string;
  owner_id?: number;
  owner_name?: string;
  owner_mobile?: string;
  driver_name?: string;
  driver_mobile?: string;
  party_name?: string;
  party_mobile?: string;
  from_location?: string;
  to_location?: string;
  unit_name?: string;
  unit_abbreviation?: string;
  total_received?: number;
  balance_due?: number;
  // Settlement data (populated by getTrips)
  settlement_id?: number;
  settlement_status?: 'PENDING' | 'VERIFIED' | 'SETTLED' | string;
  previous_driver_balance?: number;
  net_balance_to_driver?: number;
  settlement_paid_amount?: number;
  settlement_payment_mode?: string;
  prior_deficit_deduction?: number;
  initial_trip_advance?: number;
  additional_advance_paid?: number;
  balance_to_driver?: number;
  total_expenses?: number;
  trip_driver_balance?: number;
  expense_items?: {
    id: number;
    expense_type: string;
    description?: string;
    amount: number;
    created_at?: string;
  }[];
  truck_advances?: {
    id: number;
    amount: number;
    advance_date?: string;
    notes?: string;
    manager_name?: string;
  }[];
  created_by?: number;
  created_by_name?: string;
  created_by_role?: string;
  created_at: string;
  updated_at: string;
}

export interface TripPayment {
  id: number;
  trip_id: number;
  received_amount: number;
  payment_date: string;
  balance_due: number;
  payment_status: 'PENDING' | 'PARTIAL' | 'RECEIVED';
  notes?: string;
  created_by?: number;
  created_by_name?: string;
  created_at: string;
}

export interface DriverExpense {
  id: number;
  trip_id: number;
  expense_type: 'FREIGHT_BASED' | 'LOADING' | 'UNLOADING' | 'TOLL' | 'FOOD' | 'REPAIR' | 'OTHER';
  description?: string;
  amount: number;
  created_by?: number;
  created_by_name?: string;
  created_at: string;
}

export interface DriverSettlementPayment {
  id: number;
  settlement_id: number;
  trip_id: number;
  amount: number;
  payment_mode: 'CASH' | 'UPI' | 'BANK_TRANSFER';
  payment_date: string;
  reference_no?: string;
  notes?: string;
  created_by?: number;
  created_by_name?: string;
  created_at: string;
}

export interface Settlement {
  id: number;
  trip_id: number;
  total_freight: number;
  total_expenses: number;
  loading_expense?: number;
  unloading_expense?: number;
  advance_paid: number;
  initial_trip_advance?: number;
  additional_advance_paid?: number;
  manager_advance?: number;
  owner_applied?: number;
  owner_balance?: number;
  owner_leftover_used?: number;
  owner_given?: number;
  advance_owner_name?: string;
  advance_given_by?: { name: string; role?: string; amount?: number }[];
  advance_given_by_name?: string;
  advance_given_by_role?: string;
  driver_id?: number;
  balance_to_driver: number;
  previous_driver_balance?: number;
  net_balance_to_driver?: number;
  driver_current_balance?: number;
  without_trip_advance?: number;
  without_trip_given_by?: string | null;
  settlement_status: 'PENDING' | 'VERIFIED' | 'SETTLED';
  verified_by?: number;
  verified_at?: string;
  payment_mode?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'ADJUSTED_ADVANCE' | string;
  payment_date?: string;
  paid_amount?: number;
  prior_deficit_deduction?: number;
  reference_no?: string;
  notes?: string;
  settled_by?: number;
  settled_by_name?: string;
  trip_started_by_name?: string;
  trip_started_by_role?: string;
  settled_at?: string;
  created_by?: number;
  trip_date?: string;
  lorry_number?: string;
  owner_id?: number;
  owner_name?: string;
  owner_mobile?: string;
  driver_name?: string;
  driver_mobile?: string;
  party_name?: string;
  from_location?: string;
  to_location?: string;
  goods_weight?: number;
  freight_rate?: number;
  expense_items?: { expense_type: string; description: string; amount: number }[];
  payment_history?: DriverSettlementPayment[];
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: number;
  user_id?: number;
  username?: string;
  user_name?: string;
  user_role?: string;
  action: string;
  module: string;
  record_id?: string;
  source?: 'ADMIN' | 'MOBILE_ADMIN' | 'MOBILE' | string;
  details?: any;
  created_at: string;
}

export interface DashboardData {
  stats: {
    total_users: number;
    active_users: number;
    total_drivers: number;
    total_vehicles: number;
    total_parties: number;
    trips_today: number;
    pending_payments: number;
    settled_trips: number;
    pending_settlements: number;
  };
  financials: {
    total_freight: string | number;
    total_received: string | number;
    total_balance: string | number;
  };
  recent_trips: Trip[];
  compliance_alerts?: Array<{
    lorry_number: string;
    fc_expiry_date?: string | null;
    insurance_expiry_date?: string | null;
    permit_expiry_date?: string | null;
    tax_expiry_date?: string | null;
  }>;
  owner_advance_credit?: number;
  owner_advance_entries?: number;
  truck_advance_used?: number;
  manager_available_balance?: number;
  owner_advance_breakdown?: Array<{
    id?: number;
    owner_name?: string;
    amount?: number;
    advance_date?: string;
    payment_mode?: string;
    notes?: string;
  }>;
}

export interface ApiResponse<T = any> {
  success: boolean;
  message: string;
  data: T;
}

export interface PaginatedData<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface DriverAdvance {
  id: number;
  driver_id: number;
  manager_id: number;
  vehicle_id?: number;
  trip_id?: number;
  amount: number;
  advance_date: string;
  payment_mode?: 'CASH' | 'UPI' | 'BANK_TRANSFER' | string;
  notes?: string;
  driver_name: string;
  driver_mobile?: string;
  driver_license?: string;
  manager_name: string;
  manager_email?: string;
  lorry_number?: string;
  vehicle_type?: string;
  owner_id?: number;
  owner_name?: string;
  owner_mobile?: string;
  created_by_name?: string;
  created_at: string;
  // Trip details
  trip_date?: string;
  trip_status?: string;
  party_name?: string;
  from_location?: string;
  to_location?: string;
  goods_weight?: number | string;
  freight_rate?: number | string;
  total_freight?: number | string;
  unit_name?: string;
  unit_abbreviation?: string;
  trip_advance_paid?: number | string;
  trip_driver_expenses?: number | string;
  // Live balance
  driver_balance_in_hand?: number;
  source_type?: 'DIRECT_DRIVER_ADVANCE' | 'TRIP_TRUCK_ADVANCE' | 'OWNER_DIRECT_ADVANCE' | string;
  given_by?: string;
  given_by_role?: 'MANAGER' | 'OWNER' | string;
  given_by_name?: string;
  is_without_trip?: boolean;
  given_for?: string;
}

export interface DriverAdvanceSummary {
  row_key?: string;
  driver_id: number;
  driver_name: string;
  driver_mobile?: string;
  driver_license?: string;
  status: string;
  // Trip & truck info
  trip_id?: number;
  trip_date?: string;
  trip_status?: string;
  lorry_number?: string;
  vehicle_type?: string;
  owner_id?: number;
  owner_name?: string;
  owner_mobile?: string;
  party_name?: string;
  from_location?: string;
  to_location?: string;
  goods_weight?: number | string;
  freight_rate?: number | string;
  total_freight?: number | string;
  unit_name?: string;
  unit_abbreviation?: string;
  trip_advance_paid?: number | string;
  trip_driver_expenses?: number | string;
  is_active_trip?: boolean;
  // Financial summary
  total_advance_given: number;
  manager_advance_given?: number;
  owner_advance_given?: number;
  trip_advance_given?: number;
  without_trip_advance_given?: number;
  without_trip_given_by?: string | null;
  advance_count: number;
  total_trip_advance_used: number;
  trip_count: number;
  total_expenses_reported: number;
  loading_expense?: number | string;
  unloading_expense?: number | string;
  bata_expense?: number | string;
  cleaning_expense?: number | string;
  other_expense?: number | string;
  trip_balance?: number | string;
  overall_balance_in_hand?: number | string;
  remaining_advance_balance: number;
  balance_in_hand: number;
  need_to_pay?: number;
  previous_balance_in_hand?: number;
  settlement_net_balance: number;
  settlement_id?: number | null;
  settlement_status?: 'SETTLED' | 'PENDING' | 'VERIFIED' | 'CASH_IN_HAND' | string;
  latest_settlement_status?: string | null;
}

