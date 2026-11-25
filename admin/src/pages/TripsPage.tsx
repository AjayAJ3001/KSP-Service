import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { Navigation, Plus, Eye, CheckCircle, Search, Filter, Trash2, AlertTriangle, Calendar, Truck, Printer, FileSpreadsheet, Loader2, RefreshCw, HandCoins, Zap } from 'lucide-react';
import { tripService, vehicleService, driverService, partyService, routeService, unitService, freightRateService, ownerService, driverAdvanceService } from '../services/adminService';
import { Trip, Vehicle, Driver, Party, Route, Unit, FreightRate, Owner } from '../types';
import { DataTable, Column } from '../components/Common/DataTable';
import { Modal } from '../components/Common/Modal';
import { StatusBadge } from '../components/Common/StatusBadge';
import { formatDateDMY } from '../utils/dateUtils';
import { tripStartedByLabel } from '../utils/tripStartedBy';
import { DateField } from '../components/Common/DateField';
import { PRINT_BRAND_CSS, printBrandLockup } from '../utils/printBrand';
import { useAuth } from '../context/AuthContext';

export const TripsPage: React.FC = () => {
  const { user } = useAuth();
  const isOwnerUser = user?.role === 'OWNER';
  const [searchParams, setSearchParams] = useSearchParams();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [partyFilter, setPartyFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [fromDate, setFromDate] = useState(() => searchParams.get('from_date') || '');
  const [toDate, setToDate] = useState(() => searchParams.get('to_date') || '');
  const [isLoading, setIsLoading] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  // Lookups
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [freightRates, setFreightRates] = useState<FreightRate[]>([]);

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [editTripDate, setEditTripDate] = useState('');
  const [isSavingTripDate, setIsSavingTripDate] = useState(false);

  // Form
  const [formData, setFormData] = useState({
    trip_date: new Date().toISOString().split('T')[0],
    vehicle_id: '',
    driver_id: '',
    party_id: '',
    route_id: '',
    unit_id: '',
    freight_rate_id: '',
    freight_rate: '',
    goods_weight: '',
    advance_paid: '0',
  });
  const [createStep, setCreateStep] = useState<'advance' | 'trip'>('advance');
  const [advanceMode, setAdvanceMode] = useState<'WITH_TRIP' | 'WITHOUT_TRIP'>('WITH_TRIP');
  const [advanceNotes, setAdvanceNotes] = useState('');

  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Driver License Expiry Alert state for manager selecting driver
  const [driverAlertInfo, setDriverAlertInfo] = useState<{
    driver: Driver;
    days: number;
    isExpired: boolean;
  } | null>(null);

  const [vehicleAlertInfo, setVehicleAlertInfo] = useState<{
    vehicle: Vehicle;
    alerts: { name: string; date: string; days: number; isExpired: boolean }[];
  } | null>(null);

  const getDaysDifference = (expiryDateStr: string): number => {
    try {
      const expiry = new Date(expiryDateStr);
      const today = new Date();
      expiry.setHours(0, 0, 0, 0);
      today.setHours(0, 0, 0, 0);
      return Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    } catch {
      return 999;
    }
  };

  const getVehicleDocAlerts = (v: Vehicle) => {
    const docs: { name: string; date?: string }[] = [
      { name: 'Insurance Policy', date: v.insurance_expiry_date },
      { name: 'Road Permit', date: v.permit_expiry_date },
      { name: 'Yearly Road Tax', date: v.tax_expiry_date },
      { name: 'RC (Registration)', date: v.rc_expiry_date },
    ];
    const alerts: { name: string; date: string; days: number; isExpired: boolean }[] = [];
    for (const doc of docs) {
      if (!doc.date) continue;
      const days = getDaysDifference(doc.date);
      if (days <= 30) {
        alerts.push({
          name: doc.name,
          date: formatDateDMY(doc.date),
          days,
          isExpired: days < 0,
        });
      }
    }
    return alerts.sort((a, b) => a.days - b.days);
  };

  const handleVehicleChange = (vehicleId: string) => {
    setFormData((prev) => ({ ...prev, vehicle_id: vehicleId }));
    if (!vehicleId) {
      setVehicleAlertInfo(null);
      return;
    }
    const selVehicle = vehicles.find((v) => v.id === Number(vehicleId));
    if (!selVehicle) return;
    const alerts = getVehicleDocAlerts(selVehicle);
    if (alerts.length > 0) {
      setVehicleAlertInfo({ vehicle: selVehicle, alerts });
    } else {
      setVehicleAlertInfo(null);
    }
  };

  const handleDriverChange = (driverId: string) => {
    setFormData((prev) => ({ ...prev, driver_id: driverId }));
    if (!driverId) return;
    const selDriver = drivers.find((d) => d.id === Number(driverId));
    if (selDriver && selDriver.license_expiry_date) {
      const days = getDaysDifference(selDriver.license_expiry_date);
      if (days <= 30) {
        setDriverAlertInfo({
          driver: selDriver,
          days,
          isExpired: days < 0,
        });
      }
    }
  };

  useEffect(() => {
    loadTrips();
    loadLookups();
  }, [page, statusFilter, partyFilter, ownerFilter, fromDate, toDate]);

  // Support prefilled Create Trip from Driver Balance Master / Advances
  useEffect(() => {
    if (searchParams.get('create') === 'true') {
      const pDriverId = searchParams.get('driver_id') || '';
      const pVehicleId = searchParams.get('vehicle_id') || '';
      const pAdvance = searchParams.get('advance_paid') || '';
      setFormData((prev) => ({
        ...prev,
        driver_id: pDriverId || prev.driver_id,
        vehicle_id: pVehicleId || prev.vehicle_id,
        advance_paid: pAdvance || prev.advance_paid,
      }));
      setCreateStep('trip');
      setIsCreateModalOpen(true);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('create');
      nextParams.delete('driver_id');
      nextParams.delete('vehicle_id');
      nextParams.delete('advance_paid');
      setSearchParams(nextParams, { replace: true });
    }
  }, [searchParams]);

  const loadTrips = async () => {
    try {
      setIsLoading(true);
      const res = await tripService.getTrips({
        page,
        limit: 10,
        status: statusFilter || undefined,
        party_id: partyFilter || undefined,
        owner_id: ownerFilter || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      });
      setTrips(res.data.items);
      setTotal(res.data.total);
    } catch (err) {
      console.error('Failed to load trips', err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadLookups = async () => {
    try {
      const [vRes, oRes, dRes, pRes, rRes, uRes, frRes] = await Promise.all([
        vehicleService.getVehicles({ limit: 100, status: 'ACTIVE' }),
        ownerService.getOwners({ limit: 100, status: 'ACTIVE' }),
        driverService.getDrivers({ limit: 100, status: 'ACTIVE' }),
        partyService.getParties({ limit: 100, status: 'ACTIVE' }),
        routeService.getRoutes({ limit: 100, status: 'ACTIVE' }),
        unitService.getUnits('ACTIVE'),
        freightRateService.getFreightRates({ limit: 100, status: 'ACTIVE' }),
      ]);
      setVehicles(vRes.data.items);
      setOwners(oRes.data.items);
      setDrivers(dRes.data.items);
      setParties(pRes.data.items);
      setRoutes(rRes.data.items);
      setUnits(uRes.data);
      setFreightRates(frRes.data.items);
    } catch (err) {
      console.error('Failed to load lookups', err);
    }
  };

  // Auto-fill freight rate when route or unit changes
  const handleRouteChange = (routeId: string) => {
    setFormData((prev) => {
      const updated = { ...prev, route_id: routeId };
      findAndApplyRate(updated.route_id, updated.unit_id, updated.party_id);
      return updated;
    });
  };

  const handleUnitChange = (unitId: string) => {
    setFormData((prev) => {
      const updated = { ...prev, unit_id: unitId };
      findAndApplyRate(updated.route_id, updated.unit_id, updated.party_id);
      return updated;
    });
  };

  const handlePartyChange = (partyId: string) => {
    setFormData((prev) => {
      const updated = { ...prev, party_id: partyId };
      findAndApplyRate(updated.route_id, updated.unit_id, updated.party_id);
      return updated;
    });
  };

  const findAndApplyRate = (routeId: string, unitId: string, partyId: string) => {
    if (!routeId) return;
    const rId = Number(routeId);
    const uId = unitId ? Number(unitId) : null;
    const pId = partyId ? Number(partyId) : null;

    // Find party-specific rate first, then generic rate
    let match = freightRates.find((r) => r.route_id === rId && (!uId || r.unit_id === uId) && r.party_id === pId);
    if (!match && pId) {
      match = freightRates.find((r) => r.route_id === rId && (!uId || r.unit_id === uId) && !r.party_id);
    }

    if (match) {
      setFormData((prev) => ({
        ...prev,
        freight_rate_id: String(match.id),
        freight_rate: String(match.rate_per_unit),
      }));
    } else {
      // Fallback directly to the unit/destination configured under Parties and Units
      const selRoute = routes.find((r) => r.id === rId);
      if (selRoute && selRoute.rate_per_unit) {
        setFormData((prev) => ({
          ...prev,
          freight_rate: String(selRoute.rate_per_unit),
        }));
      }
    }
  };

  // Calculate live total freight preview
  const previewTotalFreight = () => {
    const weight = parseFloat(formData.goods_weight) || 0;
    const rate = parseFloat(formData.freight_rate) || 0;
    return Math.round(weight * rate).toFixed(0);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.vehicle_id || !formData.driver_id || !formData.party_id || !formData.route_id || !formData.unit_id || !formData.freight_rate || !formData.goods_weight) {
      setFormError('Please fill in all mandatory trip details.');
      return;
    }
    if (parseFloat(formData.goods_weight) <= 0) {
      setFormError('Goods weight must be greater than 0.');
      return;
    }

    try {
      setIsSubmitting(true);
      setFormError('');
      await tripService.createTrip({
        trip_date: formData.trip_date,
        vehicle_id: Number(formData.vehicle_id),
        driver_id: Number(formData.driver_id),
        party_id: Number(formData.party_id),
        route_id: Number(formData.route_id),
        unit_id: Number(formData.unit_id),
        freight_rate_id: formData.freight_rate_id ? Number(formData.freight_rate_id) : undefined,
        freight_rate: parseFloat(formData.freight_rate),
        goods_weight: parseFloat(formData.goods_weight),
        advance_paid: parseFloat(formData.advance_paid) || 0,
      });

      setIsCreateModalOpen(false);
      resetForm();
      loadTrips();
    } catch (err: any) {
      setFormError(err.message || 'Failed to create trip.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setFormData({
      trip_date: new Date().toISOString().split('T')[0],
      vehicle_id: '',
      driver_id: '',
      party_id: '',
      route_id: '',
      unit_id: '',
      freight_rate_id: '',
      freight_rate: '',
      goods_weight: '',
      advance_paid: '0',
    });
    setCreateStep('advance');
    setAdvanceMode('WITH_TRIP');
    setAdvanceNotes('');
    setFormError('');
  };

  const openCreateModal = () => {
    resetForm();
    setIsCreateModalOpen(true);
  };

  const handleAdvanceContinue = async () => {
    const amt = parseFloat(formData.advance_paid) || 0;
    if (!amt || amt <= 0) {
      setFormError('Please enter a valid advance amount.');
      return;
    }
    if (advanceMode === 'WITH_TRIP') {
      if (!formData.vehicle_id) {
        setFormError('Please select a truck / vehicle.');
        return;
      }
      setFormError('');
      setCreateStep('trip');
      return;
    }
    if (!formData.driver_id) {
      setFormError('Please select a driver.');
      return;
    }
    try {
      setIsSubmitting(true);
      setFormError('');
      await driverAdvanceService.createDriverAdvance({
        driver_id: Number(formData.driver_id),
        vehicle_id: formData.vehicle_id ? Number(formData.vehicle_id) : undefined,
        amount: amt,
        advance_date: formData.trip_date,
        payment_mode: 'CASH',
        notes: advanceNotes.trim() || undefined,
      });
      setIsCreateModalOpen(false);
      resetForm();
    } catch (err: any) {
      setFormError(err.message || 'Failed to give advance.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteTrip = async (trip: Trip) => {
    if (!confirm(`Are you sure you want to delete Trip #${trip.id} (${trip.lorry_number} - ${trip.party_name})? This will also remove associated payments and expenses.`)) {
      return;
    }
    try {
      await tripService.deleteTrip(trip.id);
      loadTrips();
    } catch (err: any) {
      alert(err.message || 'Failed to delete trip.');
    }
  };

  const openViewModal = (trip: Trip) => {
    setSelectedTrip(trip);
    setEditTripDate(String(trip.trip_date || '').slice(0, 10));
    setIsViewModalOpen(true);
  };

  const handleSaveTripDate = async () => {
    if (!selectedTrip || !editTripDate) {
      alert('Please select a trip date.');
      return;
    }
    try {
      setIsSavingTripDate(true);
      const res = await tripService.updateTrip(selectedTrip.id, { trip_date: editTripDate });
      if (res.success) {
        const updated = { ...selectedTrip, trip_date: editTripDate };
        setSelectedTrip(updated);
        setTrips((prev) => prev.map((t) => (t.id === selectedTrip.id ? { ...t, trip_date: editTripDate } : t)));
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update trip date.');
    } finally {
      setIsSavingTripDate(false);
    }
  };

  const formatCurrency = (val: number | string) => {
    const num = parseFloat(String(val)) || 0;
    return `₹${Math.round(num).toLocaleString('en-IN')}`;
  };

  const resetFilters = () => {
    const hadFilter = Boolean(statusFilter || partyFilter || ownerFilter || fromDate || toDate || page !== 1);
    setStatusFilter('');
    setPartyFilter('');
    setOwnerFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
    if (!hadFilter) {
      loadTrips();
    }
  };

  const handleExportExcel = async () => {
    try {
      setIsExportingExcel(true);
      const res = await tripService.getTrips({
        page: 1,
        limit: 10000,
        status: statusFilter || undefined,
        party_id: partyFilter || undefined,
        owner_id: ownerFilter || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      });

      const items: Trip[] = res.data.items || [];
      if (items.length === 0) {
        alert('No trip records found matching your filters to export.');
        setIsExportingExcel(false);
        return;
      }

      const totalTripsCount = items.length;
      const totalWeight = items.reduce((sum, t) => sum + (Number(t.goods_weight) || 0), 0);
      const totalFreight = items.reduce((sum, t) => sum + (Number(t.total_freight) || 0), 0);
      const totalAdvance = items.reduce((sum, t) => sum + (Number(t.advance_paid) || 0), 0);
      const totalReceived = items.reduce((sum, t) => sum + (Number(t.total_received) || 0), 0);
      const totalBalanceDue = items.reduce((sum, t) => sum + (Number(t.balance_due) || 0), 0);

      // Format data rows
      const excelRows: any[] = items.map((t, index) => ({
        'S.No': index + 1,
        'Trip ID': `TRIP-${t.id}`,
        'Trip Date': formatDateDMY(t.trip_date),
        'Lorry Number': t.lorry_number || '-',
        'Truck Owner': t.owner_name || '-',
        'Party Name': t.party_name || '-',
        'Unit / Destination': t.to_location || t.from_location || t.unit_name || '-',
        'Driver Name': t.driver_name || '-',
        'Goods Weight': Number(t.goods_weight || 0),
        'Unit': t.unit_abbreviation || 'Tons',
        'Freight Rate (Rs)': Number(t.freight_rate || 0),
        'Total Freight (Rs)': Number(t.total_freight || 0),
        'Advance Paid (Rs)': Number(t.advance_paid || 0),
        'Received (Rs)': Number(t.total_received || 0),
        'Balance Due (Rs)': Number(t.balance_due || 0),
        'Status': t.status,
      }));

      // Add blank separator row
      excelRows.push({
        'S.No': '',
        'Trip ID': '',
        'Trip Date': '',
        'Lorry Number': '',
        'Party Name': '',
        'Unit / Destination': '',
        'Driver Name': '',
        'Goods Weight': '',
        'Unit': '',
        'Freight Rate (Rs)': '',
        'Total Freight (Rs)': '',
        'Advance Paid (Rs)': '',
        'Received (Rs)': '',
        'Balance Due (Rs)': '',
        'Status': '',
      });

      // Add Grand Total row with Total Trips Count prominently included
      excelRows.push({
        'S.No': '',
        'Trip ID': 'TOTAL SUMMARY',
        'Trip Date': `Total Trips: ${totalTripsCount}`,
        'Lorry Number': `Count: ${totalTripsCount}`,
        'Party Name': '',
        'Unit / Destination': '',
        'Driver Name': '',
        'Goods Weight': Number(totalWeight.toFixed(3)),
        'Unit': 'Total MT',
        'Freight Rate (Rs)': '',
        'Total Freight (Rs)': Number(totalFreight.toFixed(2)),
        'Advance Paid (Rs)': Number(totalAdvance.toFixed(2)),
        'Received (Rs)': Number(totalReceived.toFixed(2)),
        'Balance Due (Rs)': Number(totalBalanceDue.toFixed(2)),
        'Status': `Total: ${totalTripsCount} Trips`,
      });

      // Generate Worksheet
      const worksheet = XLSX.utils.json_to_sheet(excelRows);

      // Auto Column Widths
      worksheet['!cols'] = [
        { wch: 8 },  // S.No
        { wch: 16 }, // Trip ID
        { wch: 22 }, // Trip Date / Total Trips
        { wch: 18 }, // Lorry Number
        { wch: 26 }, // Party Name
        { wch: 25 }, // Unit / Destination
        { wch: 22 }, // Driver Name
        { wch: 16 }, // Goods Weight
        { wch: 12 }, // Unit
        { wch: 18 }, // Freight Rate
        { wch: 20 }, // Total Freight
        { wch: 18 }, // Advance Paid
        { wch: 16 }, // Received
        { wch: 16 }, // Balance Due
        { wch: 22 }, // Status
      ];

      // Create Workbook
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Trips Master');

      // Create Executive Summary Sheet
      const selectedPartyName = partyFilter ? parties.find((p) => String(p.id) === String(partyFilter))?.name : 'All';
      const selectedOwnerName = ownerFilter ? owners.find((o) => String(o.id) === String(ownerFilter))?.name : 'All';
      const summaryRows = [
        { 'Summary Field': 'TOTAL TRIPS COUNT', 'Value': `${totalTripsCount} Trips` },
        { 'Summary Field': 'Total Goods Weight', 'Value': `${totalWeight.toFixed(3)} MT/Tons` },
        { 'Summary Field': 'Total Freight Amount', 'Value': `₹${totalFreight.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Advance Paid to Drivers', 'Value': `₹${totalAdvance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Amount Received', 'Value': `₹${totalReceived.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Balance Due', 'Value': `₹${totalBalanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Status Filter', 'Value': statusFilter || 'All Statuses' },
        { 'Summary Field': 'Party Filter', 'Value': selectedPartyName || 'All Parties' },
        { 'Summary Field': 'Truck Owner Filter', 'Value': selectedOwnerName || 'All Owners' },
        { 'Summary Field': 'From Date', 'Value': fromDate ? formatDateDMY(fromDate) : 'All' },
        { 'Summary Field': 'To Date', 'Value': toDate ? formatDateDMY(toDate) : 'All' },
        { 'Summary Field': 'Generated Date & Time', 'Value': new Date().toLocaleString('en-IN') },
      ];
      const summaryWorksheet = XLSX.utils.json_to_sheet(summaryRows);
      summaryWorksheet['!cols'] = [{ wch: 32 }, { wch: 35 }];
      XLSX.utils.book_append_sheet(workbook, summaryWorksheet, 'Summary');

      const dateTag = new Date().toISOString().slice(0, 10);
      const filename = `KSP_Trips_Master_Export_${dateTag}.xlsx`;

      XLSX.writeFile(workbook, filename);
    } catch (err: any) {
      console.error('Failed to export trips to Excel', err);
      alert(err.message || 'Failed to export trips to Excel.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handlePrint = async () => {
    try {
      setIsPrinting(true);
      const res = await tripService.getTrips({
        page: 1,
        limit: 10000,
        status: statusFilter || undefined,
        party_id: partyFilter || undefined,
        owner_id: ownerFilter || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      });

      const items: Trip[] = res.data.items || [];
      if (items.length === 0) {
        alert('No trip records found matching your filters to print.');
        setIsPrinting(false);
        return;
      }

      const totalTripsCount = items.length;
      const totalWeight = items.reduce((sum, t) => sum + (Number(t.goods_weight) || 0), 0);
      const totalFreight = items.reduce((sum, t) => sum + (Number(t.total_freight) || 0), 0);
      const totalAdvance = items.reduce((sum, t) => sum + (Number(t.advance_paid) || 0), 0);
      const totalReceived = items.reduce((sum, t) => sum + (Number(t.total_received) || 0), 0);
      const totalBalanceDue = items.reduce((sum, t) => sum + (Number(t.balance_due) || 0), 0);

      const selectedPartyName = partyFilter ? parties.find((p) => String(p.id) === String(partyFilter))?.name : 'All';
      const selectedOwnerName = ownerFilter ? owners.find((o) => String(o.id) === String(ownerFilter))?.name : 'All';
      const dateRangeText = fromDate && toDate ? `${formatDateDMY(fromDate)} to ${formatDateDMY(toDate)}` : fromDate ? `From ${formatDateDMY(fromDate)}` : toDate ? `Up to ${formatDateDMY(toDate)}` : 'All Dates';

      const printHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>KSP Logistics - Trips Master Dispatch Report</title>
  <style>
    ${PRINT_BRAND_CSS}
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 0; padding: 20px; color: #1e293b; background: #fff; font-size: 12px; }
    @page { size: landscape; margin: 10mm; }
    .header-bar { display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; border-bottom: 3px solid #0f172a; margin-bottom: 14px; }
    .company-title { font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: 0.5px; margin: 0 0 4px 0; }
    .report-subtitle { font-size: 13px; font-weight: 700; color: #2563eb; margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 0.5px; }
    .meta-text { font-size: 11px; color: #64748b; margin: 0; }
    .kpi-highlight .kpi-value { color: #1d4ed8; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 10px; }
    th { background: #0f172a; color: #ffffff; font-weight: 700; text-align: left; padding: 7px 8px; font-size: 11px; }
    th.num, td.num { text-align: right; }
    th.center, td.center { text-align: center; }
    td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
    tr:nth-child(even) td { background: #fbfcfe; }
    .footer-row td { background: #f1f5f9 !important; font-weight: 800; border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; color: #0f172a; }
    .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 9.5px; font-weight: 700; text-align: center; }
    .badge-paid { background: #dcfce7; color: #166534; }
    .badge-pending { background: #fef9c3; color: #854d0e; }
    .badge-partial { background: #e0e7ff; color: #3730a3; }
    .badge-settled { background: #f1f5f9; color: #475569; }
    .badge-cancel { background: #fee2e2; color: #991b1b; }
    .print-btn-bar { display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 16px; }
    .print-btn { background: #2563eb; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 12px; }
    @media print {
      .print-btn-bar { display: none !important; }
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="print-btn-bar">
    <button class="print-btn" onclick="window.print()">Print Report / Save as PDF</button>
    <button class="print-btn" style="background:#64748b" onclick="window.close()">Close</button>
  </div>

  <div class="header-bar">
    <div>
      ${printBrandLockup()}
      <div class="report-subtitle">TRIPS MASTER DISPATCH REPORT</div>
      <p class="meta-text">
        <strong>Filters:</strong> Status: ${statusFilter || 'All'} | Party: ${selectedPartyName || 'All'} | Owner: ${selectedOwnerName || 'All'} | Date Range: ${dateRangeText}
      </p>
    </div>
    <div style="text-align: right;">
      <div style="font-weight: 800; font-size: 13px; color: #0f172a;">Total Trips: ${totalTripsCount}</div>
      <p class="meta-text" style="margin-top: 4px;">Generated on: ${new Date().toLocaleString('en-IN')}</p>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="center" style="width: 35px;">S.No</th>
        <th style="width: 70px;">Date</th>
        <th style="width: 90px;">Lorry No</th>
        <th style="width: 100px;">Truck Owner</th>
        <th>Party Name</th>
        <th>Unit / Destination</th>
        <th>Driver</th>
        <th class="num" style="width: 70px;">Weight</th>
        <th class="num" style="width: 65px;">Rate (₹)</th>
        <th class="num" style="width: 85px;">Freight (₹)</th>
        <th class="num" style="width: 75px;">Advance (₹)</th>
        <th class="num" style="width: 75px;">Received (₹)</th>
        <th class="num" style="width: 75px;">Balance (₹)</th>
        <th class="center" style="width: 75px;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${items.map((t, idx) => {
        let badgeClass = 'badge-settled';
        if (t.status === 'SETTLED') badgeClass = 'badge-settled';
        else if (t.status === 'PAYMENT_PENDING') badgeClass = 'badge-pending';
        else if (t.status === 'PARTIALLY_PAID') badgeClass = 'badge-partial';
        else if (t.status === 'CANCELLED') badgeClass = 'badge-cancel';

        return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td>${formatDateDMY(t.trip_date)}</td>
          <td><strong>${t.lorry_number || '-'}</strong></td>
          <td>${t.owner_name || '-'}</td>
          <td>${t.party_name || '-'}</td>
          <td>${t.to_location || t.from_location || t.unit_name || '-'}</td>
          <td>${t.driver_name || '-'}</td>
          <td class="num">${Number(t.goods_weight || 0).toFixed(2)} ${t.unit_abbreviation || 'T'}</td>
          <td class="num">${Number(t.freight_rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="num"><strong>${Number(t.total_freight || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
          <td class="num">${Number(t.advance_paid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="num">${Number(t.total_received || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="num"><strong>${Number(t.balance_due || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
          <td class="center"><span class="badge ${badgeClass}">${t.status}</span></td>
        </tr>
        `;
      }).join('')}
      <tr class="footer-row">
        <td class="center" colspan="2">TOTAL</td>
        <td colspan="5"><strong>Total Count: ${totalTripsCount} Trips</strong></td>
        <td class="num"><strong>${totalWeight.toFixed(2)} MT</strong></td>
        <td></td>
        <td class="num"><strong>₹${totalFreight.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num"><strong>₹${totalAdvance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num"><strong>₹${totalReceived.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num"><strong>₹${totalBalanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="center"><strong>${totalTripsCount} Trips</strong></td>
      </tr>
    </tbody>
  </table>
  
  <div style="margin-top: 24px; display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 8px;">
    <span>KSP Service Management ERP</span>
    <span>Page 1 of 1 (Report generated by Admin)</span>
  </div>
</body>
</html>
      `;

      const printWin = window.open('', '_blank', 'width=1100,height=850');
      if (!printWin) {
        alert('Please allow pop-ups for this website to print.');
        setIsPrinting(false);
        return;
      }
      printWin.document.open();
      printWin.document.write(printHtml);
      printWin.document.close();
      printWin.focus();
      setTimeout(() => {
        printWin.print();
      }, 500);
    } catch (err: any) {
      console.error('Failed to print trips', err);
      alert(err.message || 'Failed to print trips.');
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePrintSingleTrip = (trip: Trip) => {
    const singleTripHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Trip Voucher #${trip.id} - ${trip.lorry_number}</title>
  <style>
    ${PRINT_BRAND_CSS}
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 0; padding: 24px; color: #1e293b; background: #fff; font-size: 13px; }
    @page { size: portrait; margin: 12mm; }
    .card { border: 2px solid #0f172a; border-radius: 8px; padding: 20px; }
    .header { text-align: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
    .title { font-size: 22px; font-weight: 800; color: #0f172a; margin: 0; }
    .sub { font-size: 12px; color: #64748b; margin-top: 4px; text-transform: uppercase; font-weight: 700; letter-spacing: 0.5px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
    .row-item { display: flex; justify-content: space-between; border-bottom: 1px dashed #cbd5e1; padding: 6px 0; }
    .label { color: #64748b; font-weight: 600; }
    .val { font-weight: 700; color: #0f172a; }
    .totals-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px 16px; margin: 16px 0; }
    .totals-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 14px; }
    .grand { font-size: 16px; font-weight: 800; color: #0f172a; border-top: 1px solid #94a3b8; padding-top: 8px; margin-top: 4px; }
    .signatures { display: flex; justify-content: space-between; margin-top: 40px; padding-top: 20px; }
    .sig-line { border-top: 1px solid #0f172a; width: 180px; text-align: center; font-size: 11px; padding-top: 6px; color: #475569; }
    .print-btn-bar { display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 16px; }
    .btn { background: #2563eb; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; }
    @media print { .print-btn-bar { display: none !important; } }
  </style>
</head>
<body>
  <div class="print-btn-bar">
    <button class="btn" onclick="window.print()">Print Voucher</button>
    <button class="btn" style="background:#64748b" onclick="window.close()">Close</button>
  </div>
  <div class="card">
    <div class="header">
      ${printBrandLockup()}
      <div class="sub">OFFICIAL FREIGHT DISPATCH VOUCHER / CHALLAN</div>
      <div style="margin-top: 6px; font-size: 12px; font-weight: 700; color: #2563eb;">Trip Reference #TRIP-${trip.id}</div>
    </div>
    <div class="grid">
      <div class="row-item"><span class="label">Trip Date:</span><span class="val">${formatDateDMY(trip.trip_date)}</span></div>
      <div class="row-item"><span class="label">Lorry Number:</span><span class="val">${trip.lorry_number}</span></div>
      ${trip.owner_name ? `<div class="row-item"><span class="label">Truck Owner:</span><span class="val" style="color:#4338ca;font-weight:800">${trip.owner_name}</span></div>` : ''}
      <div class="row-item"><span class="label">Party Name:</span><span class="val">${trip.party_name}</span></div>
      <div class="row-item"><span class="label">Driver Name:</span><span class="val">${trip.driver_name}</span></div>
      <div class="row-item"><span class="label">Trip Started By:</span><span class="val">${tripStartedByLabel((trip as any).created_by_name, (trip as any).created_by_role) || '—'}</span></div>
      <div class="row-item"><span class="label">Unit / Destination:</span><span class="val">${trip.to_location || trip.from_location}</span></div>
      <div class="row-item"><span class="label">Status:</span><span class="val">${trip.status}</span></div>
      <div class="row-item"><span class="label">Goods Weight:</span><span class="val">${trip.goods_weight} ${trip.unit_abbreviation || 'Tons'}</span></div>
      <div class="row-item"><span class="label">Freight Rate:</span><span class="val">₹${parseFloat(String(trip.freight_rate)).toLocaleString('en-IN')}/${trip.unit_abbreviation || 'T'}</span></div>
    </div>

    <div class="totals-box">
      <div class="totals-row"><span>Total Freight Billed:</span><strong>₹${parseFloat(String(trip.total_freight || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></div>
      <div class="totals-row"><span>Advance Paid to Driver:</span><strong>₹${parseFloat(String(trip.advance_paid || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></div>
      <div class="totals-row"><span>Amount Received:</span><strong style="color:#15803d">₹${parseFloat(String(trip.total_received || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></div>
      <div class="totals-row grand"><span>Balance Due from Party:</span><strong style="color:#b91c1c">₹${parseFloat(String(trip.balance_due || 0)).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></div>
    </div>

    <div class="signatures">
      <div class="sig-line">Driver's Signature</div>
      <div class="sig-line">Prepared By (Manager)</div>
      <div class="sig-line">Authorized Signatory</div>
    </div>
  </div>
</body>
</html>
    `;

    const printWin = window.open('', '_blank', 'width=800,height=900');
    if (!printWin) return;
    printWin.document.open();
    printWin.document.write(singleTripHtml);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => { printWin.print(); }, 400);
  };

  const columns: Column<Trip>[] = [
    {
      header: 'Trip Date',
      accessor: (t) => formatDateDMY(t.trip_date),
      render: (t) => (
        <button
          type="button"
          onClick={() => openViewModal(t)}
          className="btn btn-outline btn-sm"
          title="Edit trip date"
          style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Calendar size={13} />
          {formatDateDMY(t.trip_date)}
        </button>
      ),
    },
    {
      header: 'Lorry Number',
      accessor: 'lorry_number',
      render: (t) => (
        <div>
          <strong style={{ fontSize: '13.5px' }}>{t.lorry_number}</strong>
          {t.owner_name && (
            <div style={{ fontSize: '11px', color: '#6366f1', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px', marginTop: '2px' }}>
              <span>👤</span><span>{t.owner_name}</span>
            </div>
          )}
        </div>
      ),
    },
    { header: 'Party Name', accessor: 'party_name' },
    {
      header: 'Unit Name / Destination',
      render: (t) => (
        <span
          style={{
            fontWeight: 700,
            color: '#1e40af',
            background: '#eff6ff',
            padding: '3px 8px',
            borderRadius: '6px',
            fontSize: '13px',
          }}
        >
          {t.to_location || t.from_location}
        </span>
      ),
    },
    { header: 'Driver', accessor: 'driver_name' },
    {
      header: 'Started By',
      render: (t) => tripStartedByLabel((t as any).created_by_name, (t as any).created_by_role) || '—',
    },
    {
      header: 'Weight / Qty',
      render: (t) => `${t.goods_weight} ${t.unit_abbreviation || 'Tons'}`,
    },
    {
      header: 'Total Freight',
      render: (t) => <strong style={{ color: 'var(--accent-hover)' }}>{formatCurrency(t.total_freight)}</strong>,
    },
    {
      header: 'Advance Paid',
      render: (t) => formatCurrency(t.advance_paid),
    },
    {
      header: 'Status',
      accessor: 'status',
      render: (t) => <StatusBadge status={t.status} />,
    },
    {
      header: 'Actions',
      render: (t) => (
        <div style={{ display: 'flex', gap: '6px' }}>
          <button onClick={() => openViewModal(t)} className="btn btn-outline btn-sm" title="View Details" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#1d4ed8', borderColor: '#93c5fd', background: '#eff6ff', fontWeight: 700 }}>
            <Eye size={14} /> View
          </button>
          <button
            onClick={() => handlePrintSingleTrip(t)}
            className="btn btn-outline btn-sm"
            title="Print Trip Voucher"
            style={{ color: '#1d4ed8', borderColor: '#bfdbfe' }}
          >
            <Printer size={14} />
          </button>
          <button
            onClick={() => handleDeleteTrip(t)}
            className="btn btn-danger btn-sm"
            title="Delete Trip"
          >
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="card-header" style={{ marginBottom: '24px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: '22px', fontWeight: 800, margin: 0 }}>Trip Management</h2>
            <span
              style={{
                fontSize: '13px',
                fontWeight: 700,
                color: '#1d4ed8',
                background: '#eff6ff',
                padding: '3px 10px',
                borderRadius: '12px',
                border: '1px solid #bfdbfe',
              }}
            >
              Total: {total} Trips
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '13.5px', marginTop: '4px' }}>
            Create and track freight dispatch trips, lorry allocations & delivery status
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Plus size={16} />
          New Trip Entry
        </button>
      </div>

      <div className="card">
        <div
          style={{
            display: 'flex',
            gap: '12px',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            marginBottom: '16px',
            width: '100%',
          }}
        >
          <div style={{ width: '200px', flexShrink: 0 }}>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Status
            </label>
            <select
              className="form-control form-select"
              style={{ width: '100%' }}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Statuses</option>
              <option value="PAYMENT_PENDING">PAYMENT_PENDING</option>
              <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
              <option value="SETTLED">SETTLED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>

          <div style={{ width: '200px', flexShrink: 0 }}>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Party
            </label>
            <select
              className="form-control form-select"
              style={{ width: '100%' }}
              value={partyFilter}
              onChange={(e) => {
                setPartyFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All Parties</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ width: '200px', flexShrink: 0 }}>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              Truck Owner
            </label>
            <select
              className="form-control form-select"
              style={{ width: '100%' }}
              value={ownerFilter}
              onChange={(e) => {
                setOwnerFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">{isOwnerUser ? 'My Trucks' : 'All Owners'}</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Second filter row: From Date, To Date, Clear Filters, Print, Download */}
        <div
          style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            marginBottom: '16px',
          }}
        >
          {/* From Date */}
          <div style={{ minWidth: '140px' }}>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              From Date
            </label>
            <DateField
              style={{ width: '100%', height: '38px' }}
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
            />
          </div>

          {/* To Date */}
          <div style={{ minWidth: '140px' }}>
            <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
              To Date
            </label>
            <DateField
              style={{ width: '100%', height: '38px' }}
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
            />
          </div>

          {/* Clear Filters */}
          <button
            type="button"
            onClick={resetFilters}
            disabled={!statusFilter && !partyFilter && !ownerFilter && !fromDate && !toDate}
            className="btn btn-outline"
            style={{
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              height: '38px',
              flexShrink: 0,
              cursor: (!statusFilter && !partyFilter && !ownerFilter && !fromDate && !toDate) ? 'not-allowed' : 'pointer',
              opacity: (!statusFilter && !partyFilter && !ownerFilter && !fromDate && !toDate) ? 0.6 : 1,
            }}
            title="Clear all filters"
          >
            <RefreshCw size={14} /> Clear Filters
          </button>

          {/* Print */}
          <button
            type="button"
            onClick={handlePrint}
            disabled={isPrinting}
            className="btn btn-outline"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              borderColor: '#3b82f6',
              color: '#1d4ed8',
              background: '#eff6ff',
              fontWeight: 600,
              height: '38px',
              padding: '0 14px',
              fontSize: '13px',
              flexShrink: 0,
            }}
            title="Print Trips Master dispatch list"
          >
            {isPrinting ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
            {isPrinting ? 'Preparing...' : 'Print'}
          </button>

          {/* Download */}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExportingExcel}
            className="btn btn-outline"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              borderColor: '#10b981',
              color: '#059669',
              background: '#ecfdf5',
              fontWeight: 600,
              height: '38px',
              padding: '0 14px',
              fontSize: '13px',
              flexShrink: 0,
            }}
            title="Download trips as an Excel spreadsheet with total count"
          >
            {isExportingExcel ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
            {isExportingExcel ? 'Exporting...' : 'Download'}
          </button>
        </div>

        <DataTable
          columns={columns}
          data={trips}
          isLoading={isLoading}
          total={total}
          page={page}
          limit={10}
          onPageChange={setPage}
        />
      </div>

      {/* Create Trip Modal */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title={createStep === 'advance' ? 'Give Advance' : 'New Trip Entry'}
        maxWidth="700px"
      >
        {formError && (
          <div style={{ color: '#b91c1c', background: '#fef2f2', padding: '10px', borderRadius: '8px', marginBottom: '16px', fontSize: '13px' }}>
            {formError}
          </div>
        )}
        {createStep === 'advance' ? (
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', letterSpacing: 0.5, marginBottom: 8 }}>
              HOW WILL THIS ADVANCE BE DISBURSED?
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <button
                type="button"
                onClick={() => { setAdvanceMode('WITH_TRIP'); setFormError(''); }}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: advanceMode === 'WITH_TRIP' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                  background: advanceMode === 'WITH_TRIP' ? '#0284c7' : '#fff',
                  color: advanceMode === 'WITH_TRIP' ? '#fff' : '#334155',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <Zap size={16} color={advanceMode === 'WITH_TRIP' ? '#fff' : '#0284c7'} />
                <span>
                  <div>Start Trip Now</div>
                  <div style={{ fontSize: 11, fontWeight: 500, opacity: 0.85 }}>Advance with new trip</div>
                </span>
              </button>
              <button
                type="button"
                onClick={() => { setAdvanceMode('WITHOUT_TRIP'); setFormError(''); }}
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: advanceMode === 'WITHOUT_TRIP' ? '2px solid #059669' : '1px solid #cbd5e1',
                  background: advanceMode === 'WITHOUT_TRIP' ? '#059669' : '#fff',
                  color: advanceMode === 'WITHOUT_TRIP' ? '#fff' : '#334155',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <HandCoins size={16} color={advanceMode === 'WITHOUT_TRIP' ? '#fff' : '#059669'} />
                <span>
                  <div>Without Trip</div>
                  <div style={{ fontSize: 11, fontWeight: 500, opacity: 0.85 }}>Direct advance (no trip)</div>
                </span>
              </button>
            </div>

            {advanceMode === 'WITH_TRIP' && (
              <div className="form-group">
                <label className="form-label">Lorry Number *</label>
                <select
                  className="form-control form-select"
                  value={formData.vehicle_id}
                  onChange={(e) => handleVehicleChange(e.target.value)}
                >
                  <option value="">Select Vehicle / Lorry</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.lorry_number} {v.owner_name ? `• ${v.owner_name}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Driver Name {advanceMode === 'WITHOUT_TRIP' ? '*' : ''}</label>
              <select
                className="form-control form-select"
                value={formData.driver_id}
                onChange={(e) => handleDriverChange(e.target.value)}
              >
                <option value="">Select Driver</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Advance Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                placeholder="e.g. 5000.00"
                value={formData.advance_paid === '0' ? '' : formData.advance_paid}
                onChange={(e) => setFormData({ ...formData, advance_paid: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Notes / Reason (Optional)</label>
              <textarea
                className="form-control"
                rows={2}
                placeholder="e.g., Highway diesel, toll advance, trip pre-payment..."
                value={advanceNotes}
                onChange={(e) => setAdvanceNotes(e.target.value)}
              />
            </div>

            <div style={{ fontSize: 12, color: '#0284c7', marginBottom: 14 }}>
              {advanceMode === 'WITH_TRIP'
                ? 'Advance will be finalized when the trip slip is generated.'
                : 'This will post a direct driver advance with no trip.'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-outline" onClick={() => setIsCreateModalOpen(false)}>Cancel</button>
              {advanceMode === 'WITH_TRIP' && (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => { setFormError(''); setCreateStep('trip'); }}
                >
                  Skip advance, start trip
                </button>
              )}
              <button type="button" className="btn btn-primary" disabled={isSubmitting} onClick={handleAdvanceContinue}>
                {isSubmitting
                  ? 'Saving...'
                  : advanceMode === 'WITH_TRIP'
                    ? 'Proceed to Trip Dispatch'
                    : 'Disburse Advance (Without Trip)'}
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleCreate}>
          <div className="grid-cols-2">
            <div className="form-group">
              <label className="form-label">Trip Date *</label>
              <DateField
                required
                value={formData.trip_date}
                onChange={(e) => setFormData({ ...formData, trip_date: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Lorry Number *</label>
              <select
                className="form-control form-select"
                required
                value={formData.vehicle_id}
                onChange={(e) => handleVehicleChange(e.target.value)}
              >
                <option value="">Select Vehicle / Lorry</option>
                {vehicles.map((v) => {
                  const alerts = getVehicleDocAlerts(v);
                  const hasExpired = alerts.some((a) => a.isExpired);
                  const expBadge = hasExpired
                    ? ' [⚠️ DOC EXPIRED]'
                    : alerts.length > 0
                    ? ` [⚠️ ${alerts.length} doc${alerts.length === 1 ? '' : 's'} ≤30d]`
                    : '';
                  return (
                    <option key={v.id} value={v.id}>
                      {v.lorry_number} {v.owner_name ? `• ${v.owner_name}` : ''} ({v.capacity_tons || 0} Tons){expBadge}
                    </option>
                  );
                })}
              </select>
              {(() => {
                const selVehicle = vehicles.find((v) => v.id === Number(formData.vehicle_id));
                if (!selVehicle || !selVehicle.owner_name) return null;
                return (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: '#4338ca',
                      background: '#e0e7ff',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: '1px solid #c7d2fe',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <span>👤 Truck Owner: <strong>{selVehicle.owner_name}</strong></span>
                    {selVehicle.owner_mobile && <span style={{ opacity: 0.8, fontSize: '11px' }}>({selVehicle.owner_mobile})</span>}
                  </div>
                );
              })()}
              {(() => {
                const selVehicle = vehicles.find((v) => v.id === Number(formData.vehicle_id));
                if (!selVehicle) return null;
                const alerts = getVehicleDocAlerts(selVehicle);
                if (alerts.length === 0) return null;
                const hasExpired = alerts.some((a) => a.isExpired);
                return (
                  <div
                    style={{
                      marginTop: '6px',
                      fontSize: '12px',
                      color: hasExpired ? '#b91c1c' : '#b45309',
                      background: hasExpired ? '#fef2f2' : '#fffbeb',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      border: `1px solid ${hasExpired ? '#fecaca' : '#fde047'}`,
                      fontWeight: 600,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                      <AlertTriangle size={14} color={hasExpired ? '#dc2626' : '#d97706'} />
                      <span>
                        {hasExpired
                          ? 'Truck documents EXPIRED or expiring within 30 days'
                          : 'Truck documents expiring within 30 days'}
                      </span>
                    </div>
                    {alerts.map((a) => (
                      <div key={a.name} style={{ fontWeight: 500, marginLeft: '20px' }}>
                        • {a.name}: {a.isExpired ? `EXPIRED (${a.date})` : a.days === 0 ? `Today (${a.date})` : `${a.days}d left (${a.date})`}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="grid-cols-2">
            <div className="form-group">
              <label className="form-label">Driver Name *</label>
              <select
                className="form-control form-select"
                required
                value={formData.driver_id}
                onChange={(e) => handleDriverChange(e.target.value)}
              >
                <option value="">Select Driver</option>
                {drivers.map((d) => {
                  const days = d.license_expiry_date ? getDaysDifference(d.license_expiry_date) : null;
                  const isExp = days !== null && days < 0;
                  const isSoon = days !== null && days >= 0 && days <= 30;
                  const expBadge = isExp ? ' [⚠️ EXPIRED]' : isSoon ? ` [⚠️ Exp in ${days}d]` : '';
                  const typeBadge = d.license_type === 'REGULAR' ? ' [🚗 Regular]' : ' [🚛 Heavy]';
                  return (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.mobile_number || 'No Mobile'}){typeBadge}{expBadge}
                    </option>
                  );
                })}
              </select>

              {(() => {
                const selDriver = drivers.find((d) => d.id === Number(formData.driver_id));
                if (selDriver && selDriver.license_expiry_date) {
                  const days = getDaysDifference(selDriver.license_expiry_date);
                  if (days < 0) {
                    return (
                      <div style={{ marginTop: '6px', fontSize: '12px', color: '#b91c1c', background: '#fef2f2', padding: '6px 10px', borderRadius: '6px', border: '1px solid #fecaca', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                        <AlertTriangle size={14} color="#dc2626" />
                        <span>Driver license EXPIRED ({formatDateDMY(selDriver.license_expiry_date)})</span>
                      </div>
                    );
                  } else if (days <= 30) {
                    return (
                      <div style={{ marginTop: '6px', fontSize: '12px', color: '#b45309', background: '#fffbeb', padding: '6px 10px', borderRadius: '6px', border: '1px solid #fde047', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                        <AlertTriangle size={14} color="#d97706" />
                        <span>Driver license expires in ${days} day${days === 1 ? '' : 's'} (${formatDateDMY(selDriver.license_expiry_date)})</span>
                      </div>
                    );
                  }
                }
                const owed = parseFloat(String(selDriver?.pending_owed_to_driver || 0));
                if (owed > 0) {
                  return (
                    <div style={{ marginTop: '6px', fontSize: '12px', color: '#c2410c', background: '#fff7ed', padding: '6px 10px', borderRadius: '6px', border: '1px solid #fed7aa', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                      <span>⚠️ Office owes driver: ₹{owed.toLocaleString('en-IN', { maximumFractionDigits: 0 })} (from prior trip dues)</span>
                    </div>
                  );
                }
                if (selDriver && Number(selDriver.remaining_advance_balance || 0) > 0) {
                  const bal = parseFloat(String(selDriver.remaining_advance_balance));
                  return (
                    <div style={{ marginTop: '6px', fontSize: '12px', color: '#1d4ed8', background: '#eff6ff', padding: '6px 10px', borderRadius: '6px', border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                      <span>💰 Driver Advance in Hand: ₹{bal.toLocaleString('en-IN', { maximumFractionDigits: 0 })} (Trip expenses can be deducted from this balance)</span>
                    </div>
                  );
                }
                return null;
              })()}
            </div>

            <div className="form-group">
              <label className="form-label">Party Name *</label>
              <select
                className="form-control form-select"
                required
                value={formData.party_id}
                onChange={(e) => handlePartyChange(e.target.value)}
              >
                <option value="">Select Party</option>
                {parties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid-cols-2">
            <div className="form-group">
              <label className="form-label">Unit Name / Destination *</label>
              <select
                className="form-control form-select"
                required
                value={formData.route_id}
                onChange={(e) => handleRouteChange(e.target.value)}
              >
                <option value="">Select Unit / Destination</option>
                {routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.to_location}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Measurement Unit *</label>
              <select
                className="form-control form-select"
                required
                value={formData.unit_id}
                onChange={(e) => handleUnitChange(e.target.value)}
              >
                <option value="">Select Unit</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.abbreviation || ''})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid-cols-3">
            <div className="form-group">
              <label className="form-label">Goods Weight / Qty *</label>
              <input
                type="number"
                step="0.001"
                min="0.001"
                className="form-control"
                required
                placeholder="e.g. 25.00"
                value={formData.goods_weight}
                onChange={(e) => setFormData({ ...formData, goods_weight: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Freight Rate (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                required
                placeholder="e.g. 1250.00"
                value={formData.freight_rate}
                onChange={(e) => setFormData({ ...formData, freight_rate: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Advance Paid to Driver (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                placeholder="e.g. 5000.00"
                value={formData.advance_paid}
                onChange={(e) => setFormData({ ...formData, advance_paid: e.target.value })}
              />
              {(() => {
                const selDriver = drivers.find((d) => d.id === Number(formData.driver_id));
                const owed = parseFloat(String(selDriver?.pending_owed_to_driver || 0));
                const bal = parseFloat(String(selDriver?.remaining_advance_balance ?? 0));
                const entered = parseFloat(formData.advance_paid) || 0;
                if (owed > 0) {
                  const deducted = Math.min(entered, owed);
                  const effective = Math.max(0, entered - deducted);
                  return (
                    <div style={{ marginTop: '8px', padding: '10px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '8px', fontSize: '11.5px' }}>
                      <div style={{ color: '#9a3412', fontWeight: 700, marginBottom: '4px' }}>
                        Advance Adjustment Breakdown:
                      </div>
                      <div style={{ color: '#7c2d12' }}>• Cash given: ₹{entered.toLocaleString('en-IN')}</div>
                      <div style={{ color: '#c2410c', fontWeight: 600 }}>• Settles prior trip dues: −₹{deducted.toLocaleString('en-IN')} (auto-settles prior trip)</div>
                      <div style={{ color: '#15803d', fontWeight: 800, marginTop: '2px' }}>• Effective advance for this trip: ₹{effective.toLocaleString('en-IN')}</div>
                    </div>
                  );
                }
                if (bal > 0) {
                  return (
                    <div style={{ marginTop: '4px', fontSize: '11.5px', color: '#1d4ed8' }}>
                      Driver holds <strong>₹{bal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</strong> advance in hand. Leave as <strong>0</strong> if trip expenses should be taken from this existing balance.
                    </div>
                  );
                }
                return null;
              })()}
            </div>
          </div>

          {/* Live Calculated Total Banner */}
          <div
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
              color: '#fff',
              padding: '16px 20px',
              borderRadius: '12px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              margin: '16px 0',
            }}
          >
            <div>
              <div style={{ fontSize: '12px', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Calculated Total Freight
              </div>
              <div style={{ fontSize: '11.5px', color: '#cbd5e1', marginTop: '2px' }}>
                Formula: {formData.goods_weight || 0} tons × ₹{formData.freight_rate || 0}
              </div>
            </div>
            <div style={{ fontSize: '24px', fontWeight: 800, color: '#f59e0b', fontFamily: 'var(--font-heading)' }}>
              ₹{Math.round(parseFloat(previewTotalFreight())).toLocaleString('en-IN')}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
            <button type="button" onClick={() => { setFormError(''); setCreateStep('advance'); }} className="btn btn-outline">
              Back to Advance
            </button>
            <button type="button" onClick={() => setIsCreateModalOpen(false)} className="btn btn-outline">
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Creating...' : 'Save & Create Trip'}
            </button>
          </div>
        </form>
        )}
      </Modal>

      {/* View Trip Details Modal */}
      <Modal
        isOpen={isViewModalOpen}
        onClose={() => setIsViewModalOpen(false)}
        title={`Trip Details #${selectedTrip?.id}`}
        maxWidth="650px"
      >
        {selectedTrip && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '16px', borderBottom: '1px solid var(--border-light)' }}>
              <div>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Status: </span>
                <StatusBadge status={selectedTrip.status} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '13px', color: 'var(--text-muted)', fontWeight: 600 }}>Trip Date:</span>
                <div style={{ minWidth: '160px' }}>
                  <DateField
                    value={editTripDate}
                    onChange={(e) => setEditTripDate(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleSaveTripDate}
                  disabled={isSavingTripDate}
                >
                  {isSavingTripDate ? 'Saving...' : 'Save Date'}
                </button>
              </div>
            </div>

            <div className="slip-grid" style={{ marginBottom: '20px' }}>
              <div className="slip-row">
                <span>Lorry Number:</span>
                <strong>{selectedTrip.lorry_number}</strong>
              </div>
              {selectedTrip.owner_name && (
                <div className="slip-row">
                  <span>Truck Owner:</span>
                  <strong style={{ color: '#4338ca', fontWeight: 800 }}>
                    {selectedTrip.owner_name} {selectedTrip.owner_mobile ? `(${selectedTrip.owner_mobile})` : ''}
                  </strong>
                </div>
              )}
              <div className="slip-row">
                <span>Driver:</span>
                <strong>{selectedTrip.driver_name}</strong>
              </div>
              <div className="slip-row">
                <span>Trip Started By:</span>
                <strong>{tripStartedByLabel((selectedTrip as any).created_by_name, (selectedTrip as any).created_by_role) || '—'}</strong>
              </div>
              <div className="slip-row">
                <span>Party Name:</span>
                <strong>{selectedTrip.party_name}</strong>
              </div>
              <div className="slip-row">
                <span>Unit / Destination:</span>
                <strong>{selectedTrip.to_location || selectedTrip.from_location}</strong>
              </div>
              <div className="slip-row">
                <span>Goods Weight:</span>
                <strong>{selectedTrip.goods_weight} {selectedTrip.unit_abbreviation || 'Tons'}</strong>
              </div>
              <div className="slip-row">
                <span>Freight Rate:</span>
                <strong>₹{parseFloat(String(selectedTrip.freight_rate)).toLocaleString('en-IN')}/{selectedTrip.unit_abbreviation || 'T'}</strong>
              </div>
            </div>

            <div style={{ background: '#f8fafc', padding: '16px', borderRadius: '12px', marginBottom: '16px' }}>
              <div className="slip-row" style={{ border: 'none' }}>
                <span>Total Freight Billed:</span>
                <strong style={{ fontSize: '16px', color: 'var(--primary-900)' }}>{formatCurrency(selectedTrip.total_freight)}</strong>
              </div>
              <div className="slip-row" style={{ border: 'none' }}>
                <span>Advance Paid to Driver:</span>
                <strong>{formatCurrency(selectedTrip.advance_paid)}</strong>
              </div>
              <div className="slip-row" style={{ border: 'none' }}>
                <span>Amount Received from Party:</span>
                <strong style={{ color: 'var(--success-700)' }}>{formatCurrency(selectedTrip.total_received || 0)}</strong>
              </div>
              <div className="slip-row" style={{ borderTop: '1px solid var(--border-medium)', paddingTop: '10px', marginTop: '6px' }}>
                <span>Balance Due from Party:</span>
                <strong style={{ color: 'var(--danger-700)', fontSize: '15px' }}>{formatCurrency(selectedTrip.balance_due || 0)}</strong>
              </div>
            </div>

            {selectedTrip.expense_items && selectedTrip.expense_items.length > 0 ? (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#92400e', marginBottom: 8 }}>Driver Expenses</div>
                {selectedTrip.expense_items.map((it, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #fde68a', fontSize: 13 }}>
                    <span style={{ fontWeight: 700, color: '#78350f' }}>{String(it.expense_type || 'Expense').replace(/_/g, ' ')}</span>
                    <strong style={{ color: '#b45309' }}>{formatCurrency(it.amount)}</strong>
                  </div>
                ))}
              </div>
            ) : null}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px' }}>
              <button
                type="button"
                onClick={() => handlePrintSingleTrip(selectedTrip)}
                className="btn btn-outline"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#1d4ed8', borderColor: '#bfdbfe' }}
              >
                <Printer size={15} /> Print Trip Voucher
              </button>
              <button type="button" onClick={() => setIsViewModalOpen(false)} className="btn btn-outline">
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Driver License Expiry Alert Popup for Manager */}
      {driverAlertInfo && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10005,
            background: 'rgba(15, 23, 42, 0.7)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            animation: 'fadeIn 0.2s ease',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '520px',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.35)',
              border: `1px solid ${driverAlertInfo.isExpired ? '#fca5a5' : '#fde047'}`,
              overflow: 'hidden',
              animation: 'slideUp 0.25s ease',
            }}
          >
            <div
              style={{
                background: driverAlertInfo.isExpired
                  ? 'linear-gradient(135deg, #b91c1c, #dc2626)'
                  : 'linear-gradient(135deg, #d97706, #f59e0b)',
                padding: '18px 22px',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={24} color="#ffffff" />
              </div>
              <div>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', opacity: 0.9, fontWeight: 700 }}>
                  Driver License Expiry Alert
                </div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#ffffff' }}>
                  {driverAlertInfo.isExpired ? 'Driving License Has Expired!' : 'License Expiring Soon (Within 30 Days)'}
                </h3>
              </div>
            </div>

            <div style={{ padding: '20px 22px' }}>
              <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#334155', lineHeight: 1.5 }}>
                You have selected driver <strong>{driverAlertInfo.driver.name}</strong> for this trip. The system detected an active license expiry warning:
              </p>

              <div
                style={{
                  background: driverAlertInfo.isExpired ? '#fef2f2' : '#fffbeb',
                  border: `1px solid ${driverAlertInfo.isExpired ? '#fecaca' : '#fef08a'}`,
                  borderRadius: '10px',
                  padding: '14px',
                  marginBottom: '18px',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '13px' }}>
                  <div>
                    <span style={{ color: '#64748b', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: '2px' }}>
                      Driver Name
                    </span>
                    <strong>{driverAlertInfo.driver.name}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: '2px' }}>
                      Phone Number
                    </span>
                    <strong>{driverAlertInfo.driver.mobile_number || 'N/A'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: '2px' }}>
                      License Expiry
                    </span>
                    <strong style={{ color: driverAlertInfo.isExpired ? '#dc2626' : '#d97706' }}>
                      {formatDateDMY(driverAlertInfo.driver.license_expiry_date)}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b', fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, display: 'block', marginBottom: '2px' }}>
                      Status
                    </span>
                    <strong style={{ color: driverAlertInfo.isExpired ? '#dc2626' : '#d97706' }}>
                      {driverAlertInfo.isExpired
                        ? `Expired ${Math.abs(driverAlertInfo.days)} days ago`
                        : driverAlertInfo.days === 0
                        ? 'Expires today'
                        : `Expires in ${driverAlertInfo.days} days`}
                    </strong>
                  </div>
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '12px', color: '#64748b', lineHeight: 1.4 }}>
                {driverAlertInfo.isExpired
                  ? 'Dispatching a driver with an expired license poses legal and insurance compliance risks. Please ensure renewal before trip.'
                  : 'Please notify the driver to start the license renewal process with the RTO before expiry.'}
              </p>
            </div>

            <div
              style={{
                padding: '14px 22px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setFormData((prev) => ({ ...prev, driver_id: '' }));
                  setDriverAlertInfo(null);
                }}
                className="btn btn-outline"
              >
                Choose Another Driver
              </button>
              <button
                type="button"
                onClick={() => setDriverAlertInfo(null)}
                className="btn btn-primary"
                style={{
                  background: driverAlertInfo.isExpired ? '#dc2626' : '#d97706',
                  borderColor: driverAlertInfo.isExpired ? '#dc2626' : '#d97706',
                }}
              >
                Acknowledge & Proceed
              </button>
            </div>
          </div>
        </div>
      )}
      {vehicleAlertInfo && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 11000,
            background: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '560px',
              overflow: 'hidden',
              boxShadow: '0 24px 60px rgba(0,0,0,0.3)',
            }}
          >
            <div
              style={{
                background: vehicleAlertInfo.alerts.some((a) => a.isExpired)
                  ? 'linear-gradient(135deg, #b91c1c, #dc2626)'
                  : 'linear-gradient(135deg, #d97706, #f59e0b)',
                padding: '18px 22px',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <div
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Truck size={22} color="#ffffff" />
              </div>
              <div>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', opacity: 0.9, fontWeight: 700 }}>
                  Truck / Lorry Compliance Alert
                </div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#ffffff' }}>
                  {vehicleAlertInfo.alerts.some((a) => a.isExpired)
                    ? 'Documents Expired or Due Within 30 Days'
                    : 'Insurance / Permit / Tax / RC — Within 30 Days'}
                </h3>
              </div>
            </div>

            <div style={{ padding: '20px 22px' }}>
              <p style={{ margin: '0 0 16px', fontSize: '13.5px', color: '#334155', lineHeight: 1.5 }}>
                You selected lorry <strong>{vehicleAlertInfo.vehicle.lorry_number}</strong>. Please review these documents before dispatch:
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                {vehicleAlertInfo.alerts.map((a) => (
                  <div
                    key={a.name}
                    style={{
                      background: a.isExpired ? '#fef2f2' : '#fffbeb',
                      border: `1px solid ${a.isExpired ? '#fecaca' : '#fef08a'}`,
                      borderRadius: '10px',
                      padding: '12px 14px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                    }}
                  >
                    <strong style={{ fontSize: '13px', color: '#1e293b' }}>{a.name}</strong>
                    <span style={{ fontSize: '12px', fontWeight: 700, color: a.isExpired ? '#dc2626' : '#d97706' }}>
                      {a.isExpired
                        ? `Expired ${Math.abs(a.days)} days ago (${a.date})`
                        : a.days === 0
                        ? `Expires today (${a.date})`
                        : `Expires in ${a.days} days (${a.date})`}
                    </span>
                  </div>
                ))}
              </div>
              <p style={{ margin: 0, fontSize: '12px', color: '#64748b', lineHeight: 1.4 }}>
                Renew insurance, permit, yearly tax, and RC before expiry to avoid legal and dispatch issues.
              </p>
            </div>

            <div
              style={{
                padding: '14px 22px',
                background: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setFormData((prev) => ({ ...prev, vehicle_id: '' }));
                  setVehicleAlertInfo(null);
                }}
                className="btn btn-outline"
              >
                Choose Another Truck
              </button>
              <button
                type="button"
                onClick={() => setVehicleAlertInfo(null)}
                className="btn btn-primary"
                style={{
                  background: vehicleAlertInfo.alerts.some((a) => a.isExpired) ? '#dc2626' : '#d97706',
                  borderColor: vehicleAlertInfo.alerts.some((a) => a.isExpired) ? '#dc2626' : '#d97706',
                }}
              >
                Acknowledge & Proceed
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
