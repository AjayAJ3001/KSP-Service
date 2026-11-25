import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import * as XLSX from 'xlsx';
import {
  CheckCircle, Printer, Eye, PlusCircle, Trash2,
  Banknote, Smartphone, Clock, IndianRupee, History, Download, Share2,
  Calendar, RefreshCw, FileSpreadsheet, Database, Search, Loader2,
} from 'lucide-react';
import { settlementService, tripService, driverService, vehicleService, ownerService, partyService } from '../services/adminService';
import { Settlement, Trip, DriverSettlementPayment, Driver, Vehicle, Owner, Party } from '../types';
import { DataTable, Column } from '../components/Common/DataTable';
import { Modal } from '../components/Common/Modal';
import { StatusBadge } from '../components/Common/StatusBadge';
import { formatDateDMY } from '../utils/dateUtils';
import { DateField } from '../components/Common/DateField';
import { PRINT_BRAND_CSS, printBrandLockup } from '../utils/printBrand';
import { settlementExpenseBreakdown } from '../utils/expenseBreakdown';
import { PdfPreviewModal } from '../components/Common/PdfPreviewModal';
import { useAuth } from '../context/AuthContext';

function getThisWeekRange() {
  const today = new Date();
  const day = today.getDay();
  const diffToMonday = (day === 0 ? -6 : 1) - day;
  const start = new Date(today);
  start.setDate(today.getDate() + diffToMonday);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return { from: fmt(start), to: fmt(end) };
}

export const SettlementsPage: React.FC = () => {
  const { user } = useAuth();
  const isOwnerUser = user?.role === 'OWNER';
  const [searchParams] = useSearchParams();
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [unsettledTrips, setUnsettledTrips] = useState<Trip[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [driverFilter, setDriverFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [partyFilter, setPartyFilter] = useState('');
  const [fromDate, setFromDate] = useState(() => searchParams.get('from_date') || '');
  const [toDate, setToDate] = useState(() => searchParams.get('to_date') || '');
  const [isLoading, setIsLoading] = useState(false);

  // Lookups
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [parties, setParties] = useState<Party[]>([]);

  // Modals
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [isSlipModalOpen, setIsSlipModalOpen] = useState(false);
  const [selectedSettlement, setSelectedSettlement] = useState<Settlement | null>(null);
  const [pdfHtml, setPdfHtml] = useState<string | null>(null);
  const [pdfTitle, setPdfTitle] = useState('Settlement PDF');
  const [selectedTripToSettle, setSelectedTripToSettle] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [slipLoading, setSlipLoading] = useState<{ [id: number]: 'print' | 'download' | 'share' | null }>({});

  // Pay Driver Modal
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Settlement | null>(null);
  const [payMode, setPayMode] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER'>('CASH');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().split('T')[0]);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState('');
  const [isPaying, setIsPaying] = useState(false);

  // Payment History Modal
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [paymentHistory, setPaymentHistory] = useState<DriverSettlementPayment[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Search & Excel Export with Local Storage tracking
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebouncedValue(searchTerm, 400);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isPrintingMaster, setIsPrintingMaster] = useState(false);
  const [excelNotice, setExcelNotice] = useState<string | null>(null);
  const [isLocalStorageModalOpen, setIsLocalStorageModalOpen] = useState(false);
  const [localExports, setLocalExports] = useState<any[]>([]);

  const thisWeek = getThisWeekRange();
  const isThisWeekActive = fromDate === thisWeek.from && toDate === thisWeek.to;

  const filteredVehicles = useMemo(() => {
    if (!ownerFilter) return vehicles;
    return vehicles.filter((v) => String(v.owner_id) === String(ownerFilter));
  }, [vehicles, ownerFilter]);

  useEffect(() => {
    loadLookups();
  }, []);

  const loadLookups = async () => {
    try {
      const [dRes, vRes, oRes, pRes] = await Promise.all([
        driverService.getDrivers({ limit: 200 }),
        vehicleService.getVehicles({ limit: 200 }),
        ownerService.getOwners({ limit: 200 }),
        partyService.getParties({ limit: 200 }),
      ]);
      setDrivers(dRes.data.items || (Array.isArray(dRes.data) ? dRes.data : []));
      setVehicles(vRes.data.items || (Array.isArray(vRes.data) ? vRes.data : []));
      setOwners(oRes.data.items || (Array.isArray(oRes.data) ? oRes.data : []));
      setParties(pRes.data.items || (Array.isArray(pRes.data) ? pRes.data : []));
    } catch (err) {
      console.error('Failed to load lookups', err);
    }
  };

  useEffect(() => {
    loadSettlements();
  }, [page, statusFilter, driverFilter, vehicleFilter, ownerFilter, partyFilter, fromDate, toDate, debouncedSearch]);

  useEffect(() => {
    loadUnsettledTrips();
  }, [statusFilter, driverFilter, vehicleFilter, ownerFilter, partyFilter, fromDate, toDate]);

  const loadSettlements = async () => {
    try {
      setIsLoading(true);
      const res = await settlementService.getSettlements({
        page,
        limit: 10,
        status: statusFilter || undefined,
        driver_id: driverFilter || undefined,
        vehicle_id: vehicleFilter || undefined,
        owner_id: ownerFilter || undefined,
        party_id: partyFilter || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        search: debouncedSearch || undefined,
      });
      setSettlements(res.data.items);
      setTotal(res.data.total);
    } catch (err) {
      console.error('Failed to load settlements', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleThisWeekClick = () => {
    if (isThisWeekActive) {
      setFromDate('');
      setToDate('');
    } else {
      setFromDate(thisWeek.from);
      setToDate(thisWeek.to);
    }
    setPage(1);
  };

  const resetFilters = () => {
    const hadFilter = Boolean(fromDate || toDate || statusFilter || driverFilter || vehicleFilter || ownerFilter || partyFilter || searchTerm || page !== 1);
    setFromDate('');
    setToDate('');
    setStatusFilter('');
    setDriverFilter('');
    setVehicleFilter('');
    setOwnerFilter('');
    setPartyFilter('');
    setSearchTerm('');
    setPage(1);
    if (!hadFilter) {
      loadSettlements();
    }
  };

  // ── Download Excel Option & Save Record into Local Storage ──
  const handleExportExcel = async () => {
    try {
      setIsExportingExcel(true);
      // Fetch all matching records for the current filter criteria
      const res = await settlementService.getSettlements({
        page: 1,
        limit: 10000,
        status: statusFilter || undefined,
        driver_id: driverFilter || undefined,
        vehicle_id: vehicleFilter || undefined,
        owner_id: ownerFilter || undefined,
        party_id: partyFilter || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        search: searchTerm || undefined,
      });

      const items: Settlement[] = res.data.items || [];
      if (items.length === 0) {
        alert('No settlement records found matching your filters to export.');
        setIsExportingExcel(false);
        return;
      }

      const totalCount = items.length;
      const totalWeight = items.reduce((sum, s) => sum + Number(s.goods_weight || 0), 0);
      const totalFreight = items.reduce((sum, s) => sum + Number(s.total_freight || 0), 0);
      const totalAdvance = items.reduce((sum, s) => {
          const manager = Number(s.manager_advance ?? s.initial_trip_advance ?? 0);
          const leftover = Number(s.owner_leftover_used ?? 0);
          return sum + (manager > 0 ? manager : leftover);
        }, 0);
      const totalExpenses = items.reduce((sum, s) => sum + Number(s.total_expenses || 0), 0);
      const totalLoading = items.reduce((sum, s) => sum + settlementExpenseBreakdown(s).loading, 0);
      const totalUnloading = items.reduce((sum, s) => sum + settlementExpenseBreakdown(s).unloading, 0);
      const totalBalance = items.reduce((sum, s) => sum + Number(s.balance_to_driver || 0), 0);
      const totalPaid = items.reduce((sum, s) => sum + Number(s.paid_amount || 0), 0);

      // Format data rows for executive Excel sheet
      const excelRows: any[] = items.map((s) => {
        const exp = settlementExpenseBreakdown(s);
        return {
        'Settlement ID': `SET-${s.id}`,
        'Trip ID': `TRIP-${s.trip_id}`,
        'Trip Date': s.trip_date ? s.trip_date.slice(0, 10) : '-',
        'Lorry Number': s.lorry_number || '-',
        'Truck Owner': s.owner_name || '-',
        'Driver Name': s.driver_name || '-',
        'Driver Mobile': s.driver_mobile || '-',
        'Party Name': s.party_name || '-',
        'From Location': s.from_location || '-',
        'To Location': s.to_location || '-',
        'Goods Weight (MT)': Number(s.goods_weight || 0),
        'Freight Rate (Rs)': Number(s.freight_rate || 0),
        'Total Freight (Rs)': Number(s.total_freight || 0),
        'Advance Paid (Rs)': (Number(s.manager_advance ?? s.initial_trip_advance ?? 0) > 0
          ? Number(s.manager_advance ?? s.initial_trip_advance ?? 0)
          : Number(s.owner_leftover_used ?? 0)),
        'Prior Advance in Hand (Rs)': Number(s.previous_driver_balance || 0),
        'Loading (Rs)': exp.loading,
        'Unloading (Rs)': exp.unloading,
        'Full Expenses (Rs)': exp.total,
        'Already in Hand Taken (Rs)': Number(s.previous_driver_balance || 0) > 0 ? Math.min(Number(s.previous_driver_balance || 0), Math.max(0, Number(s.total_expenses || 0) - Number(s.initial_trip_advance ?? 0))) : 0,
        'Balance Need to Pay (Rs)': (s.net_balance_to_driver !== undefined && Number(s.net_balance_to_driver) > 0) ? Number(s.net_balance_to_driver) : Number(s.balance_to_driver || 0),
        'Balance in Driver Hand (Rs)': (s.net_balance_to_driver !== undefined && Number(s.net_balance_to_driver) < 0) ? Math.abs(Number(s.net_balance_to_driver)) : 0,
        'Settlement Status': s.settlement_status,
        'Payment Mode': s.payment_mode || '-',
        'Payment Date': s.payment_date ? s.payment_date.slice(0, 10) : '-',
        'Paid Amount (Rs)': Number(s.paid_amount || 0),
        'Reference No / UTR': s.reference_no || '-',
        'Settled By': s.settled_by_name || '-',
        'Notes': s.notes || '-',
        'Created At': s.created_at ? new Date(s.created_at).toLocaleString('en-IN') : '-',
      };
      });

      // Add a blank separator row
      excelRows.push({
        'Settlement ID': '',
        'Trip ID': '',
        'Trip Date': '',
        'Lorry Number': '',
        'Truck Owner': '',
        'Driver Name': '',
        'Driver Mobile': '',
        'Party Name': '',
        'From Location': '',
        'To Location': '',
        'Goods Weight (MT)': '',
        'Freight Rate (Rs)': '',
        'Total Freight (Rs)': '',
        'Advance Paid (Rs)': '',
        'Loading (Rs)': '',
        'Unloading (Rs)': '',
        'Full Expenses (Rs)': '',
        'Balance Payable (Rs)': '',
        'Settlement Status': '',
        'Payment Mode': '',
        'Payment Date': '',
        'Paid Amount (Rs)': '',
        'Reference No / UTR': '',
        'Settled By': '',
        'Notes': '',
        'Created At': '',
      } as any);

      // Add Grand Total row with Total Settlements Count prominently included
      excelRows.push({
        'Settlement ID': 'TOTAL SUMMARY',
        'Trip ID': `Total Count: ${totalCount}`,
        'Trip Date': `Count: ${totalCount} Settlements`,
        'Lorry Number': `Count: ${totalCount}`,
        'Truck Owner': '',
        'Driver Name': '',
        'Driver Mobile': '',
        'Party Name': '',
        'From Location': '',
        'To Location': '',
        'Goods Weight (MT)': Number(totalWeight.toFixed(3)),
        'Freight Rate (Rs)': '',
        'Total Freight (Rs)': Number(totalFreight.toFixed(2)),
        'Advance Paid (Rs)': Number(totalAdvance.toFixed(2)),
        'Loading (Rs)': Number(totalLoading.toFixed(2)),
        'Unloading (Rs)': Number(totalUnloading.toFixed(2)),
        'Full Expenses (Rs)': Number(totalExpenses.toFixed(2)),
        'Balance Payable (Rs)': Number(totalBalance.toFixed(2)),
        'Settlement Status': `Total: ${totalCount} Settlements`,
        'Payment Mode': '',
        'Payment Date': '',
        'Paid Amount (Rs)': Number(totalPaid.toFixed(2)),
        'Reference No / UTR': '',
        'Settled By': '',
        'Notes': '',
        'Created At': '',
      } as any);

      // Generate Worksheet
      const worksheet = XLSX.utils.json_to_sheet(excelRows);

      // Auto Column Widths
      worksheet['!cols'] = [
        { wch: 16 }, // Settlement ID
        { wch: 18 }, // Trip ID
        { wch: 22 }, // Trip Date / Count
        { wch: 16 }, // Lorry Number
        { wch: 20 }, // Truck Owner
        { wch: 22 }, // Driver Name
        { wch: 15 }, // Driver Mobile
        { wch: 24 }, // Party Name
        { wch: 20 }, // From Location
        { wch: 20 }, // To Location
        { wch: 18 }, // Goods Weight
        { wch: 16 }, // Freight Rate
        { wch: 18 }, // Total Freight
        { wch: 18 }, // Advance Paid
        { wch: 16 }, // Loading
        { wch: 16 }, // Unloading
        { wch: 18 }, // Full Expenses
        { wch: 20 }, // Balance Payable
        { wch: 22 }, // Status
        { wch: 15 }, // Payment Mode
        { wch: 15 }, // Payment Date
        { wch: 16 }, // Paid Amount
        { wch: 22 }, // Reference No
        { wch: 20 }, // Settled By
        { wch: 25 }, // Notes
        { wch: 22 }, // Created At
      ];

      // Create Workbook
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Settlements');

      // Create Executive Summary Sheet
      const selectedTruck = vehicleFilter ? vehicles.find(v => String(v.id) === String(vehicleFilter))?.lorry_number : 'All';
      const selectedOwner = ownerFilter ? owners.find(o => String(o.id) === String(ownerFilter))?.name : 'All';
      const selectedDriver = driverFilter ? drivers.find(d => String(d.id) === String(driverFilter))?.name : 'All';
      const selectedParty = partyFilter ? parties.find(p => String(p.id) === String(partyFilter))?.name : 'All';

      const summaryRows = [
        { 'Summary Field': 'TOTAL SETTLEMENTS COUNT', 'Value': `${totalCount} Settlements` },
        { 'Summary Field': 'Total Goods Weight', 'Value': `${totalWeight.toFixed(3)} MT` },
        { 'Summary Field': 'Total Freight Amount', 'Value': `₹${totalFreight.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Advance Paid to Driver', 'Value': `₹${totalAdvance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Loading Expenses', 'Value': `₹${totalLoading.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Unloading Expenses', 'Value': `₹${totalUnloading.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Full Trip Expenses', 'Value': `₹${totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Balance Payable to Driver', 'Value': `₹${totalBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Total Paid Amount', 'Value': `₹${totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}` },
        { 'Summary Field': 'Status Filter', 'Value': statusFilter || 'All' },
        { 'Summary Field': 'Lorry Filter', 'Value': selectedTruck || 'All' },
        { 'Summary Field': 'Truck Owner Filter', 'Value': selectedOwner || 'All' },
        { 'Summary Field': 'Driver Filter', 'Value': selectedDriver || 'All' },
        { 'Summary Field': 'Party Filter', 'Value': selectedParty || 'All' },
        { 'Summary Field': 'From Date', 'Value': fromDate ? formatDateDMY(fromDate) : 'All' },
        { 'Summary Field': 'To Date', 'Value': toDate ? formatDateDMY(toDate) : 'All' },
        { 'Summary Field': 'Search Keyword', 'Value': searchTerm || 'None' },
        { 'Summary Field': 'Export Timestamp', 'Value': new Date().toLocaleString('en-IN') },
      ];
      const summaryWorksheet = XLSX.utils.json_to_sheet(summaryRows);
      summaryWorksheet['!cols'] = [{ wch: 35 }, { wch: 35 }];
      XLSX.utils.book_append_sheet(workbook, summaryWorksheet, 'Summary');

      const dateTag = new Date().toISOString().slice(0, 10);
      const filename = `KSP_Settlements_Export_${dateTag}.xlsx`;

      // 1. Trigger download to local drive / downloads folder (local storage)
      XLSX.writeFile(workbook, filename);

      // 2. Save export record and summary metadata to browser LocalStorage
      const exportLog = {
        id: Date.now().toString(),
        filename,
        saved_at: new Date().toLocaleString('en-IN'),
        timestamp: new Date().toISOString(),
        record_count: items.length,
        filters_used: {
          fromDate: fromDate || 'All',
          toDate: toDate || 'All',
          status: statusFilter || 'All',
          lorry: selectedTruck,
          driver: selectedDriver,
          party: selectedParty,
          search: searchTerm || 'None',
        },
        totals: {
          freight: totalFreight,
          expenses: totalExpenses,
          balance: totalBalance,
          paid: totalPaid,
        }
      };

      try {
        const stored = JSON.parse(localStorage.getItem('ksp_settlements_excel_history') || '[]');
        const updated = [exportLog, ...stored].slice(0, 30);
        localStorage.setItem('ksp_settlements_excel_history', JSON.stringify(updated));

        // Save last snapshot data to local storage
        localStorage.setItem('ksp_last_settlements_excel_data', JSON.stringify({
          filename,
          saved_at: new Date().toISOString(),
          record_count: items.length,
          preview: excelRows.slice(0, 50),
        }));
      } catch (storageErr) {
        console.warn('LocalStorage error:', storageErr);
      }

      setExcelNotice(`Excel downloaded successfully to your computer & saved to Local Storage (${items.length} records with totals).`);
      setTimeout(() => setExcelNotice(null), 6000);
    } catch (err: any) {
      console.error('Failed to export Excel:', err);
      alert(err.message || 'Error occurred while exporting Excel.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  // ── Direct Print Option for Settlements Master ──
  const handlePrintMaster = async () => {
    try {
      setIsPrintingMaster(true);
      const res = await settlementService.getSettlements({
        page: 1,
        limit: 10000,
        status: statusFilter || undefined,
        driver_id: driverFilter || undefined,
        vehicle_id: vehicleFilter || undefined,
        owner_id: ownerFilter || undefined,
        party_id: partyFilter || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        search: searchTerm || undefined,
      });

      const items: Settlement[] = res.data.items || [];
      if (items.length === 0) {
        alert('No settlement records found matching your filters to print.');
        setIsPrintingMaster(false);
        return;
      }

      const totalCount = items.length;
      const totalWeight = items.reduce((sum, s) => sum + Number(s.goods_weight || 0), 0);
      const totalFreight = items.reduce((sum, s) => sum + Number(s.total_freight || 0), 0);
      const totalAdvance = items.reduce((sum, s) => {
          const manager = Number(s.manager_advance ?? s.initial_trip_advance ?? 0);
          const leftover = Number(s.owner_leftover_used ?? 0);
          return sum + (manager > 0 ? manager : leftover);
        }, 0);
      const totalExpenses = items.reduce((sum, s) => sum + Number(s.total_expenses || 0), 0);
      const totalLoading = items.reduce((sum, s) => sum + settlementExpenseBreakdown(s).loading, 0);
      const totalUnloading = items.reduce((sum, s) => sum + settlementExpenseBreakdown(s).unloading, 0);
      const totalNeedToPay = items.reduce((sum, s) => sum + settlementOutcome(s).needToPay, 0);
      const totalInHand = items.reduce((sum, s) => sum + settlementOutcome(s).inHand, 0);
      const totalPaid = items.reduce((sum, s) => sum + Number(s.paid_amount || 0), 0);

      const selectedTruck = vehicleFilter ? vehicles.find((v) => String(v.id) === String(vehicleFilter))?.lorry_number : 'All';
      const selectedOwner = ownerFilter ? owners.find((o) => String(o.id) === String(ownerFilter))?.name : 'All';
      const selectedDriver = driverFilter ? drivers.find((d) => String(d.id) === String(driverFilter))?.name : 'All';
      const selectedParty = partyFilter ? parties.find((p) => String(p.id) === String(partyFilter))?.name : 'All';
      const dateRangeText = fromDate && toDate ? `${formatDateDMY(fromDate)} to ${formatDateDMY(toDate)}` : fromDate ? `From ${formatDateDMY(fromDate)}` : toDate ? `Up to ${formatDateDMY(toDate)}` : 'All Dates';

      const printHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>KSP Logistics - Settlements Master Audit Report</title>
  <style>
    ${PRINT_BRAND_CSS}
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; margin: 0; padding: 20px; color: #1e293b; background: #fff; font-size: 11.5px; }
    @page { size: landscape; margin: 10mm; }
    .header-bar { display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; border-bottom: 3px solid #0f172a; margin-bottom: 14px; }
    .company-title { font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: 0.5px; margin: 0 0 4px 0; }
    .report-subtitle { font-size: 13px; font-weight: 700; color: #059669; margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 0.5px; }
    .meta-text { font-size: 11px; color: #64748b; margin: 0; }
    .kpi-highlight .kpi-value { color: #047857; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 10px; }
    th { background: #0f172a; color: #ffffff; font-weight: 700; text-align: left; padding: 7px 8px; font-size: 10.5px; }
    th.num, td.num { text-align: right; }
    th.center, td.center { text-align: center; }
    td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
    tr:nth-child(even) td { background: #fbfcfe; }
    .footer-row td { background: #f1f5f9 !important; font-weight: 800; border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; color: #0f172a; }
    .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 9.5px; font-weight: 700; text-align: center; }
    .badge-paid { background: #dcfce7; color: #166534; }
    .badge-pending { background: #fef9c3; color: #854d0e; }
    .badge-partial { background: #e0e7ff; color: #3730a3; }
    .badge-verified { background: #f0fdf4; color: #15803d; border: 1px solid #86efac; }
    .print-btn-bar { display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 16px; }
    .print-btn { background: #059669; color: #fff; border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 12px; }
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
      <div class="report-subtitle">SETTLEMENTS MASTER AUDIT REPORT</div>
      <p class="meta-text">
        <strong>Filters:</strong> Lorry: ${selectedTruck} | Owner: ${selectedOwner} | Driver: ${selectedDriver} | Party: ${selectedParty} | Status: ${statusFilter || 'All'} | Date: ${dateRangeText}
      </p>
    </div>
    <div style="text-align: right;">
      <div style="font-weight: 800; font-size: 13px; color: #0f172a;">Total Settlements: ${totalCount}</div>
      <p class="meta-text" style="margin-top: 4px;">Generated on: ${new Date().toLocaleString('en-IN')}</p>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="center" style="width: 35px;">S.No</th>
        <th style="width: 75px;">Settlement ID</th>
        <th style="width: 75px;">Date</th>
        <th style="width: 85px;">Lorry No</th>
        <th style="width: 95px;">Truck Owner</th>
        <th>Driver Name</th>
        <th>Destination</th>
        <th class="num" style="width: 75px;">Freight (₹)</th>
        <th class="num" style="width: 70px;">Advance (₹)</th>
        <th class="num" style="width: 70px;">Loading (₹)</th>
        <th class="num" style="width: 75px;">Unloading (₹)</th>
        <th class="num" style="width: 80px;">Full Expenses (₹)</th>
        <th class="num" style="width: 80px;">Need to Pay (₹)</th>
        <th class="num" style="width: 85px;">Balance in Hand (₹)</th>
        <th class="num" style="width: 70px;">Paid (₹)</th>
        <th class="center" style="width: 80px;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${items.map((s, idx) => {
        let badgeClass = 'badge-pending';
        if (s.settlement_status === 'SETTLED') badgeClass = 'badge-paid';
        else if (s.settlement_status === 'VERIFIED') badgeClass = 'badge-verified';

        return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td><strong>SET-${s.id}</strong></td>
          <td>${s.trip_date ? s.trip_date.slice(0, 10) : '-'}</td>
          <td><strong>${s.lorry_number || '-'}</strong></td>
          <td>${s.owner_name || '-'}</td>
          <td>${s.driver_name || '-'}</td>
          <td>${s.to_location || s.from_location || '-'}</td>
          <td class="num">${Number(s.total_freight || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="num">${(() => {
            const manager = Number(s.manager_advance ?? s.initial_trip_advance ?? 0);
            const leftover = Number(s.owner_leftover_used ?? 0);
            const adv = manager > 0 ? manager : leftover;
            const ownerBal = Number(s.owner_balance ?? 0);
            const ownerAdv = Number(s.owner_given || 0);
            const leftoverOnly = leftover > 0 && ownerAdv <= 0 && manager <= 0;
            const ownName = String(s.advance_owner_name || '').trim();
            const ownAdvLabel = ownName ? `Owner Advance (${ownName})` : 'Owner Advance';
            const ownBalLabel = ownName ? `Advance Balance in Hand (${ownName})` : 'Advance Balance in Hand';
            const lessAmt = Number(s.owner_applied || 0);
            const priorDeficit = Number(s.prior_deficit_deduction || 0);
            const giver = String(s.advance_given_by_name || '').trim();
            return `<div style="font-size:9px;color:#1d4ed8">Advance: ₹${manager.toLocaleString('en-IN')}${giver ? ` · ${giver}` : ''}</div>${!leftoverOnly && ownerAdv > 0 ? `<div style="font-size:9px;color:#6d28d9">${ownAdvLabel}: ₹${ownerAdv.toLocaleString('en-IN')}</div>` : ''}${priorDeficit > 0 ? `<div style="font-size:9px;color:#c2410c">Less (prior dues): ₹${priorDeficit.toLocaleString('en-IN')}</div>` : ''}${!leftoverOnly && lessAmt > 0 ? `<div style="font-size:9px;color:#c2410c">Less: ₹${lessAmt.toLocaleString('en-IN')}</div>` : ''}${ownerBal > 0 ? `<div style="font-size:9px;color:#047857">${ownBalLabel}: ₹${ownerBal.toLocaleString('en-IN')}</div>` : ''}${leftoverOnly ? `<div style="font-size:9px;color:#047857">${ownBalLabel}: ₹${leftover.toLocaleString('en-IN')}</div>` : ''}${s.settled_by_name ? `<div style="font-size:9px;color:#15803d">Settled by: ${s.settled_by_name}</div>` : ''}`;
          })()}</td>
          <td class="num" style="color:#b45309">${(() => {
            const exp = settlementExpenseBreakdown(s);
            return exp.loading.toLocaleString('en-IN', { minimumFractionDigits: 2 });
          })()}</td>
          <td class="num" style="color:#b45309">${(() => {
            const exp = settlementExpenseBreakdown(s);
            return exp.unloading.toLocaleString('en-IN', { minimumFractionDigits: 2 });
          })()}</td>
          <td class="num" style="color:#9a3412;font-weight:800">${(() => {
            const exp = settlementExpenseBreakdown(s);
            return exp.total.toLocaleString('en-IN', { minimumFractionDigits: 2 });
          })()}</td>
          <td class="num" style="color:#b91c1c;font-weight:800">${(() => {
            const o = settlementOutcome(s);
            return `₹${o.needToPay.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
          })()}</td>
          <td class="num" style="color:#047857;font-weight:800">${(() => {
            const o = settlementOutcome(s);
            return `₹${o.inHand.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
          })()}</td>
          <td class="num">${Number(s.paid_amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="center"><span class="badge ${badgeClass}">${s.settlement_status}</span></td>
        </tr>
        `;
      }).join('')}
      <tr class="footer-row">
        <td class="center" colspan="7"><strong>TOTAL · ${totalCount} Settlements</strong></td>
        <td class="num"><strong>₹${totalFreight.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num"><strong>₹${totalAdvance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num"><strong>₹${totalLoading.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num"><strong>₹${totalUnloading.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num"><strong>₹${totalExpenses.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num" style="color:#b91c1c"><strong>₹${totalNeedToPay.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num" style="color:#047857"><strong>₹${totalInHand.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="num"><strong>₹${totalPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></td>
        <td class="center"><strong>${totalCount} Settlements</strong></td>
      </tr>
    </tbody>
  </table>
  
  <div style="margin-top: 24px; display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 8px;">
    <span>KSP Service Management ERP</span>
    <span>Settlements Master Audit Record</span>
  </div>
</body>
</html>
      `;

      const printWin = window.open('', '_blank', 'width=1100,height=850');
      if (!printWin) {
        alert('Please allow pop-ups for this website to print.');
        setIsPrintingMaster(false);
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
      console.error('Failed to print settlements master', err);
      alert(err.message || 'Failed to print settlements.');
    } finally {
      setIsPrintingMaster(false);
    }
  };

  const openLocalStorageHistory = () => {
    try {
      const history = JSON.parse(localStorage.getItem('ksp_settlements_excel_history') || '[]');
      setLocalExports(history);
    } catch {
      setLocalExports([]);
    }
    setIsLocalStorageModalOpen(true);
  };

  const clearLocalStorageHistory = () => {
    if (window.confirm('Are you sure you want to clear your local storage Excel export history?')) {
      localStorage.removeItem('ksp_settlements_excel_history');
      localStorage.removeItem('ksp_last_settlements_excel_data');
      setLocalExports([]);
    }
  };

  const loadUnsettledTrips = async () => {
    try {
      const res = await tripService.getTrips({ limit: 100 });
      // Show trips not yet settled
      const eligible = res.data.items.filter((t) => t.status !== 'SETTLED' && t.status !== 'CANCELLED');
      setUnsettledTrips(eligible);
    } catch (err) {
      console.error('Failed to load unsettled trips', err);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTripToSettle) return;

    try {
      setIsSubmitting(true);
      await settlementService.generateSettlement(parseInt(selectedTripToSettle));
      setIsGenerateModalOpen(false);
      setSelectedTripToSettle('');
      loadSettlements();
      loadUnsettledTrips();
    } catch (err: any) {
      alert(err.message || 'Failed to generate settlement.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerify = async (id: number) => {
    if (!confirm('Are you sure you want to mark this settlement as VERIFIED?')) return;
    try {
      await settlementService.verifySettlement(id);
      loadSettlements();
    } catch (err: any) {
      alert(err.message || 'Failed to verify settlement.');
    }
  };

  const handleDeleteSettlement = async (settlement: Settlement) => {
    if (!confirm(`Are you sure you want to delete Settlement #${settlement.id} for Trip #${settlement.trip_id}?`)) return;
    try {
      await settlementService.deleteSettlement(settlement.id);
      loadSettlements();
      loadUnsettledTrips();
    } catch (err: any) {
      alert(err.message || 'Failed to delete settlement.');
    }
  };

  const openSlipModal = (settlement: Settlement) => {
    setSelectedSettlement(settlement);
    setIsSlipModalOpen(true);
  };

  const settlementOutcome = (s: Settlement) => {
    const net = getNetBalance(s);
    const needToPay = net > 0 ? net : 0;
    const inHand = net < 0 ? Math.abs(net) : 0;
    return { needToPay, inHand };
  };

  const getSlipCalc = (s: Settlement) => {
    const expenses = Math.round(Number(s.total_expenses || 0));
    const tripAdvance = Math.round(Number(s.manager_advance ?? s.initial_trip_advance ?? 0));
    const ownerAdvance = Math.round(Number(s.owner_given || 0));
    const ownerApplied = Math.round(Number(s.owner_applied || 0));
    const leftoverRaw = Math.round(Number(s.owner_leftover_used || s.previous_driver_balance || 0));
    const ownerBalance = Math.round(Number(s.owner_balance || 0));
    const priorDeficit = Math.round(Number(s.prior_deficit_deduction || 0));
    const effectiveAdvance = Math.max(0, tripAdvance - priorDeficit);
    const paidAmount = Math.round(Number(s.paid_amount || 0));
    const mode = String(s.payment_mode || '').toUpperCase();
    const isCashDisbursement = ['CASH', 'UPI', 'BANK_TRANSFER'].includes(mode);
    const laterAdvanceAdjusted = paidAmount > 0 && !isCashDisbursement;
    const { needToPay, inHand } = settlementOutcome(s);
    const ownerName = String(s.advance_owner_name || '').trim();
    const withoutTripGivenBy = String((s as any).without_trip_given_by || '').trim();
    const givenRole = String(s.advance_given_by_role || '').toUpperCase();
    const givenRoleLabel = givenRole === 'OWNER' ? 'Owner' : givenRole === 'ADMIN' ? 'Admin' : givenRole === 'MANAGER' ? 'Manager' : '';
    const givenName = String(s.advance_given_by_name || '').trim();
    const advanceGivenBy = givenName ? (givenRoleLabel ? `${givenName} (${givenRoleLabel})` : givenName) : '';
    const settledBy = String(s.settled_by_name || '').trim();
    const startedName = String((s as any).trip_started_by_name || '').trim();
    const startedRole = String((s as any).trip_started_by_role || '').toUpperCase();
    const startedRoleLabel = startedRole === 'OWNER' ? 'Owner' : startedRole === 'ADMIN' ? 'Admin' : startedRole === 'MANAGER' || startedRole === 'TRANSPORT_USER' ? 'Manager' : '';
    const tripStartedBy = startedName ? (startedRoleLabel ? `${startedName} (${startedRoleLabel})` : startedName) : '';
    const withoutTrip = Math.max(0, Math.round(Number(s.without_trip_advance || 0)), ownerAdvance);
    const leftoverUsed = leftoverRaw > 0 && (leftoverRaw === ownerAdvance || leftoverRaw === withoutTrip) ? 0 : leftoverRaw;
    const withTrip = tripAdvance;
    return {
      expenses, tripAdvance, ownerAdvance, ownerApplied, leftoverUsed, ownerBalance,
      priorDeficit, effectiveAdvance, paidAmount, isCashDisbursement, laterAdvanceAdjusted,
      needToPay, inHand, ownerName, withoutTripGivenBy, mode, advanceGivenBy, settledBy, tripStartedBy, withoutTrip, withTrip,
    };
  };

  const getNetBalance = (s: Settlement) => {
    const expenses = Math.round(Number(s.total_expenses || 0));
    const managerGiven = Math.round(Number(s.manager_advance ?? s.initial_trip_advance ?? 0));
    const priorDeficit = Math.round(Number(s.prior_deficit_deduction || 0));
    const manager = (s as any).effective_manager_advance != null
      ? Math.round(Number((s as any).effective_manager_advance))
      : Math.max(0, managerGiven - priorDeficit);
    const ownerGiven = Math.round(Number(s.owner_given || 0));
    const leftoverUsed = Math.round(Number(s.owner_leftover_used || 0));
    const withoutTrip = Math.max(0, Math.round(Number(s.without_trip_advance || 0)), ownerGiven);
    const leftoverIsSameAsWithoutTrip = leftoverUsed > 0 && (leftoverUsed === ownerGiven || leftoverUsed === withoutTrip);
    const priorInHand = leftoverIsSameAsWithoutTrip ? 0 : leftoverUsed > 0
      ? leftoverUsed
      : Math.round(Number(s.previous_driver_balance || 0));
    const cashPaid = s.payment_mode !== 'ADJUSTED_ADVANCE' ? Math.round(Number(s.paid_amount || 0)) : 0;
    const totalAdvance = manager + withoutTrip + priorInHand;
    const remaining = totalAdvance - expenses;
    if (remaining > 0) return -remaining;
    return Math.max(0, expenses - totalAdvance - cashPaid);
  };

  const getTripAdvancePaid = (s: Settlement) => {
    const manager = Math.round(parseFloat(String(s.manager_advance ?? s.initial_trip_advance ?? 0)) || 0);
    const leftoverUsed = Math.round(parseFloat(String(s.owner_leftover_used ?? 0)) || 0);
    return manager > 0 ? manager : leftoverUsed;
  };

  const openPayModal = (settlement: Settlement) => {
    setPayTarget(settlement);
    const netBal = getNetBalance(settlement);
    if (netBal <= 0) {
      setPayAmount('0');
      setPayMode('ADJUSTED_ADVANCE' as any);
      setPayNotes('Trip expenses deducted from driver advance balance');
    } else {
      setPayAmount(netBal.toFixed(2));
      setPayMode('CASH');
      setPayNotes('');
    }
    setPayDate(new Date().toISOString().split('T')[0]);
    setPayRef('');
    setPayError('');
    setIsPayModalOpen(true);
  };

  const handleSettleFromAdvance = async (settlement: Settlement) => {
    const netBal = getNetBalance(settlement);
    const surplus = Math.abs(netBal);
    const driverCurrentBal = parseFloat(String(settlement.driver_current_balance ?? 0));
    const isCoveredByAdvance = netBal > 0 && driverCurrentBal >= 0;

    const msg = isCoveredByAdvance
      ? `Settle Trip #${settlement.trip_id} by adjusting ₹${netBal.toLocaleString('en-IN')} pending dues from driver advance balance?\n\nDriver currently holds ₹${driverCurrentBal.toLocaleString('en-IN')} advance balance.\nNo cash payout required.`
      : surplus > 0
      ? `Settle Trip #${settlement.trip_id} by deducting ₹${Number(settlement.total_expenses).toLocaleString('en-IN')} expenses from driver advance balance?\n\nDriver holds ₹${surplus.toLocaleString('en-IN')} remaining advance in hand.\nNo cash payout will be made.`
      : `Settle Trip #${settlement.trip_id} by deducting expenses from driver advance balance?\nNo cash payout required.`;
    
    if (!window.confirm(msg)) {
      return;
    }
    try {
      setIsPaying(true);
      await settlementService.settlePayment(settlement.id, {
        payment_mode: 'ADJUSTED_ADVANCE' as any,
        payment_date: new Date().toISOString().split('T')[0],
        paid_amount: isCoveredByAdvance ? netBal : 0,
        notes: isCoveredByAdvance
          ? `Pending dues of ₹${netBal.toFixed(2)} adjusted and settled from driver advance balance.`
          : `Trip expenses of ₹${Number(settlement.total_expenses).toFixed(2)} deducted from driver advance balance. Remaining driver advance: ₹${surplus.toFixed(2)}.`,
      });
      loadSettlements();
    } catch (err: any) {
      alert(err.response?.data?.message || err.message || 'Failed to settle from advance.');
    } finally {
      setIsPaying(false);
    }
  };

  const handlePayDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    const isAdjusted = (payMode as string) === 'ADJUSTED_ADVANCE';
    const amount = parseFloat(payAmount) || 0;
    if (!isAdjusted && amount <= 0) {
      setPayError('Please enter a valid amount.');
      return;
    }
    setPayError('');
    try {
      setIsPaying(true);
      await settlementService.settlePayment(payTarget.id, {
        payment_mode: payMode,
        payment_date: payDate,
        paid_amount: isAdjusted ? 0 : amount,
        reference_no: payRef || undefined,
        notes: payNotes || undefined,
      });
      setIsPayModalOpen(false);
      loadSettlements();
    } catch (err: any) {
      setPayError(err.response?.data?.message || err.message || 'Failed to record payment.');
    } finally {
      setIsPaying(false);
    }
  };

  const openHistoryModal = async (settlement: Settlement) => {
    setPayTarget(settlement);
    setIsHistoryModalOpen(true);
    setHistoryLoading(true);
    try {
      const res = await settlementService.getSettlementPayments(settlement.id);
      setPaymentHistory(res.data || []);
    } catch { setPaymentHistory([]); }
    finally { setHistoryLoading(false); }
  };

  const handleDownloadPDF = async () => {
    const el = document.getElementById('printable-settlement-slip');
    if (!el || !selectedSettlement) return;
    try {
      setIsDownloading(true);
      const html2canvas = (await import('html2canvas')).default;
      const { jsPDF } = await import('jspdf');
      const canvas = await html2canvas(el, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgW = pageW - 20;
      const imgH = (canvas.height * imgW) / canvas.width;
      const finalH = imgH > pageH - 20 ? pageH - 20 : imgH;
      pdf.addImage(imgData, 'PNG', 10, 10, imgW, finalH);
      pdf.save(`KSP-Settlement-${selectedSettlement.id}-Trip${selectedSettlement.trip_id}.pdf`);
    } catch (err) {
      console.error('PDF generation failed', err);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  const buildChallanHtml = (s: Settlement): string => {
    const isSettled = s.settlement_status === 'SETTLED';
    const tripDate = s.trip_date ? formatDateDMY(s.trip_date) : '—';
    const payDate = s.payment_date ? formatDateDMY(s.payment_date) : '';
    const netPayable = getNetBalance(s);
    const { needToPay, inHand } = settlementOutcome(s);
    const priorDeficitDeduction = Math.round(parseFloat(String(s.prior_deficit_deduction || 0)));
    const initialTripAdvance = Math.round(parseFloat(String(s.initial_trip_advance || 0)));
    const advancePaid = initialTripAdvance;
    const additionalAdvance = 0;
    const effectiveAdvance = Math.max(0, advancePaid - priorDeficitDeduction);
    const totalExpenses = Math.round(parseFloat(String(s.total_expenses || 0)));
    const paidAmount = Math.round(parseFloat(String(s.paid_amount || 0)));

    const expenseBreak = settlementExpenseBreakdown(s);
    const expenseRows = expenseBreak.rows.map((item, idx) => `
          <tr>
            <td style="text-align: center; padding: 6px 8px; border: 1px solid #cbd5e1; font-size: 11px;">${idx + 1}</td>
            <td style="padding: 6px 8px; border: 1px solid #cbd5e1; font-weight: 700; font-size: 11.5px; color: #0f172a;">${item.type}</td>
            <td style="padding: 6px 8px; border: 1px solid #cbd5e1; font-size: 11px; color: #475569;">${item.description || '—'}</td>
            <td style="text-align: right; padding: 6px 8px; border: 1px solid #cbd5e1; font-weight: 700; font-size: 11.5px;">${formatCurrency(item.amount)}</td>
          </tr>
        `).join('');

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>KSP Settlement Challan #${s.id} - Trip #${s.trip_id}</title>
  <style>
    ${PRINT_BRAND_CSS}
    @page { size: A4 portrait; margin: 10mm 12mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      padding: 12px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .challan-card {
      border: 2px solid #0f172a;
      border-radius: 4px;
      padding: 20px 24px;
      background: #ffffff;
      max-width: 780px;
      margin: 0 auto;
    }
    .header-table {
      width: 100%;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 12px;
      margin-bottom: 14px;
    }
    .company-title {
      font-size: 22px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: 0.8px;
      text-transform: uppercase;
    }
    .company-sub {
      font-size: 11px;
      font-weight: 700;
      color: #b45309;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      margin-top: 2px;
    }
    .company-meta {
      font-size: 10.5px;
      color: #475569;
      margin-top: 4px;
      line-height: 1.4;
    }
    .voucher-box {
      border: 1.5px solid #0f172a;
      background: #f8fafc;
      padding: 8px 12px;
      text-align: right;
      border-radius: 4px;
      min-width: 220px;
    }
    .voucher-title {
      font-size: 13px;
      font-weight: 900;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .voucher-meta {
      font-size: 11px;
      color: #334155;
      margin-top: 4px;
      line-height: 1.5;
    }
    .status-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 3px;
      margin-top: 4px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .status-settled {
      background: #dcfce7;
      color: #15803d;
      border: 1px solid #86efac;
    }
    .status-pending {
      background: #fef3c7;
      color: #b45309;
      border: 1px solid #fcd34d;
    }
    .info-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      border: 1px solid #cbd5e1;
    }
    .info-table td {
      padding: 6px 10px;
      font-size: 11.5px;
      border: 1px solid #cbd5e1;
      vertical-align: middle;
    }
    .info-label {
      background: #f8fafc;
      font-weight: 700;
      color: #475569;
      width: 20%;
      text-transform: uppercase;
      font-size: 10.5px;
    }
    .info-val {
      font-weight: 700;
      color: #0f172a;
      width: 30%;
    }
    .plate-box {
      display: inline-block;
      background: #f1f5f9;
      border: 1px solid #94a3b8;
      padding: 2px 8px;
      border-radius: 3px;
      font-family: monospace, monospace;
      font-size: 12px;
      font-weight: 900;
      letter-spacing: 1px;
    }
    .grid-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    .grid-table th {
      background: #f1f5f9;
      color: #0f172a;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      padding: 7px 8px;
      border: 1px solid #cbd5e1;
      letter-spacing: 0.3px;
    }
    .grid-table td {
      padding: 6px 8px;
      font-size: 11.5px;
      border: 1px solid #cbd5e1;
    }
    .calc-box {
      border: 1.5px solid #0f172a;
      background: #fafafa;
      margin-bottom: 14px;
      border-radius: 4px;
      overflow: hidden;
    }
    .calc-row {
      display: flex;
      justify-content: space-between;
      padding: 7px 14px;
      font-size: 12px;
      border-bottom: 1px solid #e2e8f0;
    }
    .calc-row:last-child {
      border-bottom: none;
    }
    .calc-row.highlight {
      background: #f0fdf4;
      font-weight: 900;
      font-size: 14.5px;
      color: #15803d;
      border-top: 1.5px solid #0f172a;
      padding: 10px 14px;
    }
    .discharge-box {
      border: 1.5px solid #16a34a;
      background: #f0fdf4;
      border-radius: 4px;
      padding: 10px 14px;
      margin-bottom: 16px;
      font-size: 11.5px;
      color: #166534;
    }
    .discharge-title {
      font-size: 12px;
      font-weight: 900;
      text-transform: uppercase;
      margin-bottom: 4px;
      color: #15803d;
      letter-spacing: 0.5px;
    }
    .declaration {
      font-size: 10px;
      color: #64748b;
      line-height: 1.45;
      margin-bottom: 24px;
      padding: 8px 10px;
      background: #f8fafc;
      border-left: 3px solid #94a3b8;
      border-radius: 2px;
    }
    .sig-table {
      width: 100%;
      margin-top: 20px;
    }
    .sig-table td {
      vertical-align: bottom;
      width: 50%;
    }
    .sig-line {
      width: 200px;
      border-bottom: 1px solid #0f172a;
      margin-bottom: 6px;
    }
    .sig-title {
      font-size: 11px;
      font-weight: 800;
      color: #0f172a;
      text-transform: uppercase;
    }
    .sig-sub {
      font-size: 10px;
      color: #64748b;
      margin-top: 2px;
    }
    .stamp-box {
      display: inline-block;
      border: 1px dashed #94a3b8;
      padding: 6px 12px;
      font-size: 10px;
      color: #94a3b8;
      border-radius: 4px;
      margin-top: 6px;
    }
    .footer-note {
      text-align: center;
      font-size: 9.5px;
      color: #94a3b8;
      margin-top: 14px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
  </style>
</head>
<body>
  <div class="challan-card">
    <table class="header-table" cellpadding="0" cellspacing="0">
      <tr>
        <td style="vertical-align: top;">
          ${printBrandLockup('Fleet Logistics &amp; Transport Contractors')}
          <div class="company-meta">
            Head Office: Namakkal • Tamil Nadu<br />
            Fleet Operations &amp; Freight Settlement Dept.<br />
            Phone: +91 94432 00000 | Email: accounts@ksptransport.com
          </div>
        </td>
        <td style="vertical-align: top; text-align: right;" width="260">
          <div class="voucher-box">
            <div class="voucher-title">TRIP SETTLEMENT CHALLAN</div>
            <div class="voucher-meta">
              <strong>Voucher #:</strong> SETTLE-${s.id}<br />
              <strong>Trip Ref:</strong> #TRIP-${s.trip_id}<br />
              <strong>Settlement Date:</strong> ${payDate || tripDate}
            </div>
            <div>
              <span class="status-badge ${isSettled ? 'status-settled' : 'status-pending'}">
                ${isSettled ? '✔ SETTLED' : '⏳ PENDING'}
              </span>
            </div>
          </div>
        </td>
      </tr>
    </table>

    <table class="info-table" cellpadding="0" cellspacing="0">
      <tr>
        <td class="info-label">Lorry Number</td>
        <td class="info-val">
          <span class="plate-box">${s.lorry_number}</span>
          ${s.owner_name ? `<div style="font-size: 10px; color: #4338ca; font-weight: 700; margin-top: 3px;">👤 ${s.owner_name}${s.owner_mobile ? ` (${s.owner_mobile})` : ''}</div>` : ''}
        </td>
        <td class="info-label">Driver Name</td>
        <td class="info-val">${s.driver_name}</td>
      </tr>
      <tr>
        <td class="info-label">Destination / Unit</td>
        <td class="info-val">${s.to_location || s.from_location || '—'}</td>
        <td class="info-label">Trip Dispatch Date</td>
        <td class="info-val">${tripDate}</td>
      </tr>
      <tr>
        <td class="info-label">Settlement Mode</td>
        <td class="info-val">${s.payment_mode || (isSettled ? 'CASH' : 'PENDING')}</td>
        <td class="info-label">Trip Started By</td>
        <td class="info-val">${getSlipCalc(s).tripStartedBy || '—'}</td>
      </tr>
      ${getSlipCalc(s).advanceGivenBy || getSlipCalc(s).settledBy ? `
      <tr>
        <td class="info-label">Advance Given By</td>
        <td class="info-val">${getSlipCalc(s).advanceGivenBy || '—'}</td>
        <td class="info-label">Settlement Done By</td>
        <td class="info-val">${getSlipCalc(s).settledBy || '—'}</td>
      </tr>
      ` : ''}
    </table>

    <div style="font-size: 11px; font-weight: 800; color: #0f172a; text-transform: uppercase; margin-bottom: 6px; letter-spacing: 0.3px;">
      1. Driver Trip Expenses Breakdown
    </div>
    <table class="grid-table" cellpadding="0" cellspacing="0">
      <thead>
        <tr>
          <th width="40">#</th>
          <th>Expense Category</th>
          <th>Description / Remarks</th>
          <th width="120" style="text-align: right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${expenseRows}
        <tr style="background: #f8fafc; font-weight: 800;">
          <td colspan="3" style="text-align: right; padding: 7px 8px; font-size: 11.5px; text-transform: uppercase;">Full Trip Expenses:</td>
          <td style="text-align: right; padding: 7px 8px; font-size: 12.5px; color: #b45309;">${formatCurrency(expenseBreak.total)}</td>
        </tr>
      </tbody>
    </table>

    <div style="font-size: 11px; font-weight: 800; color: #0f172a; text-transform: uppercase; margin-bottom: 6px; letter-spacing: 0.3px;">
      2. Final Settlement Account Statement
    </div>
    <div class="calc-box">
      ${(() => {
        const c = getSlipCalc(s);
        const row = (label: string, valueHtml: string, extra = '') =>
          `<div class="calc-row"${extra}><span>${label}</span><strong>${valueHtml}</strong></div>`;
        let html = row('Total Driver Expenses Incurred:', `<span style="color:#b45309">${formatCurrency(c.expenses)}</span>`);
        html += row('Advance given with trip:', `<span style="color:#1d4ed8">${formatCurrency(c.withTrip)}</span>`);
        if (c.advanceGivenBy) {
          html += row(`· Given by: ${c.advanceGivenBy}`, '', ' style="color:#1d4ed8;font-size:11px"');
        }
        html += row('Advance given without trip:', `<span style="color:#c2410c">${formatCurrency(c.withoutTrip)}</span>`, ' style="background:#fff7ed"');
        if (c.ownerName || c.ownerAdvance > 0) {
          html += row(`· Given by: Owner${c.ownerName ? ` — ${c.ownerName}` : ''}`, '', ' style="background:#fff7ed;color:#c2410c;font-size:11px"');
        }
        if (c.priorDeficit > 0) {
          html += row('Less: This trip advance adjusted to prior trip dues:', `<span style="color:#dc2626">(-) ${formatCurrency(c.priorDeficit)}</span>`, ' style="background:#fff7ed;color:#c2410c"');
          html += row('Effective Advance Available for This Trip:', formatCurrency(c.effectiveAdvance), ' style="background:#f8fafc;font-weight:700"');
        }
        if (c.ownerApplied > 0) {
          html += row('Less: Owner advance used on this trip:', `<span style="color:#c2410c">(-) ${formatCurrency(c.ownerApplied)}</span>`, ' style="background:#fff7ed;color:#c2410c"');
        }
        if (c.leftoverUsed > 0 && c.priorDeficit <= 0) {
          html += row('Less: Previous surplus used on this trip:', `<span style="color:#c2410c">(-) ${formatCurrency(c.leftoverUsed)}</span>`, ' style="background:#fff7ed;color:#c2410c"');
        }
        if (c.laterAdvanceAdjusted) {
          html += row('Less: Adjusted from later trip advance:', `<span style="color:#c2410c">(-) ${formatCurrency(c.paidAmount)}</span>`, ' style="background:#fff7ed;color:#c2410c"');
        }
        if (c.isCashDisbursement && c.paidAmount > 0) {
          html += row(`Less: Paid to Driver (${c.mode})${c.settledBy ? ` — settled by ${c.settledBy}` : ''}:`, `<span style="color:#16a34a">(-) ${formatCurrency(c.paidAmount)}</span>`, ' style="background:#f0fdf4;color:#15803d"');
        }
        if (c.needToPay > 0) {
          html += row('Need to Pay:', `<span style="color:#b91c1c">${formatCurrency(c.needToPay)}</span>`, ' style="background:#fef2f2;color:#b91c1c;font-weight:800;border-top:1.5px solid #fecaca"');
        }
        html += `<div class="calc-row highlight" style="background:#ecfdf5;color:#047857"><span>Balance in Hand:</span><span>${formatCurrency(c.inHand)}</span></div>`;
        return html;
      })()}
    </div>

    ${priorDeficitDeduction > 0 ? `
    <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 4px; padding: 8px 12px; margin-bottom: 14px; font-size: 11px; color: #92400e; line-height: 1.45;">
      <strong>⚠ Advance Adjustment Notice:</strong> Trip advance of ${formatCurrency(advancePaid)} was reduced by <strong>${formatCurrency(priorDeficitDeduction)}</strong> to settle prior trip dues. Effective advance available for this trip was ${formatCurrency(effectiveAdvance)}. Full trip expenses of ${formatCurrency(totalExpenses)} are payable to driver for this trip.
    </div>
    ` : ''}

    ${getSlipCalc(s).laterAdvanceAdjusted ? `
    <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 4px; padding: 8px 12px; margin-bottom: 14px; font-size: 11px; color: #92400e; line-height: 1.45;">
      <strong>✔ Later Trip Advance Adjustment:</strong> <strong>${formatCurrency(getSlipCalc(s).paidAmount)}</strong> from a later trip advance was applied to this trip's pending dues. Remaining need to pay: <strong>${formatCurrency(needToPay)}</strong>.
    </div>
    ` : ''}
    ${getSlipCalc(s).isCashDisbursement && paidAmount > 0 ? `
    <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 4px; padding: 8px 12px; margin-bottom: 14px; font-size: 11px; color: #166534; line-height: 1.45;">
      <strong>✔ Payment Recorded:</strong> <strong>${formatCurrency(paidAmount)}</strong> paid to driver via ${s.payment_mode}${s.settled_by_name ? ` by <strong>${s.settled_by_name}</strong>` : ''}. Remaining balance payable to driver: <strong>${formatCurrency(needToPay)}</strong>.
    </div>
    ` : ''}

    ${isSettled && s.payment_mode ? `
      <div class="discharge-box">
        <div class="discharge-title">✔ ${s.payment_mode === 'ADJUSTED_ADVANCE' ? 'OFFICIAL ADVANCE ADJUSTMENT RECORD' : 'OFFICIAL DISBURSEMENT RECEIPT'}</div>
        <div style="line-height: 1.6;">
          ${s.payment_mode === 'ADJUSTED_ADVANCE'
            ? `Status: <strong>Trip Expenses (${formatCurrency(s.total_expenses)}) Adjusted from Driver Advance</strong> · Driver holds <strong>₹${Math.abs(netPayable).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> advance remaining in hand`
            : `Paid Amount: <strong>${formatCurrency(s.paid_amount || netPayable)}</strong> via <strong>${s.payment_mode}</strong>`}
          ${s.payment_date ? ` · Settled on <strong>${formatDateDMY(s.payment_date)}</strong>` : ''}
          ${s.reference_no ? ` · Ref/UTR: <strong>${s.reference_no}</strong>` : ''}
          ${s.advance_given_by_name ? ` · Advance given by: <strong>${s.advance_given_by_name}</strong>` : ''}
          ${s.settled_by_name ? ` · Settlement done by: <strong>${s.settled_by_name}</strong>` : ''}
        </div>
      </div>
    ` : ''}

    <div class="declaration">
      <strong>Declaration &amp; Acknowledgment:</strong>
      Certified that all vehicle fuel, driver allowances, unloading/loading dues and miscellaneous expenses for Trip #${s.trip_id} have been verified against original vouchers and settled in full. The driver acknowledges receipt of the net amount without further claims.
    </div>

    <table class="sig-table">
      <tr>
        <td>
          <div class="sig-line"></div>
          <div class="sig-title">Driver's Signature</div>
          <div class="sig-sub">Name: <strong>${s.driver_name}</strong></div>
          <div class="sig-sub">Date: ____/____/2026</div>
        </td>
        <td style="text-align: right;">
          <div class="sig-line" style="margin-left: auto;"></div>
          <div class="sig-title">Authorized Signatory</div>
          <div class="sig-sub">For <strong>KSP TRANSPORT</strong></div>
          <div class="stamp-box">[ OFFICIAL SEAL &amp; STAMP ]</div>
        </td>
      </tr>
    </table>

    <div class="footer-note">
      Official Transport Settlement Voucher • KSP Fleet Management System • Triplicate Copy
    </div>
  </div>
</body>
</html>`;
  };

  const handlePrint = () => {
    if (!selectedSettlement) return;
    const printWindow = window.open('', '_blank', 'width=850,height=950');
    if (!printWindow) { window.print(); return; }
    printWindow.document.write(buildChallanHtml(selectedSettlement));
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => { printWindow.print(); printWindow.close(); }, 350);
  };

  const handleShare = async () => {
    const el = document.getElementById('printable-settlement-slip');
    if (!el || !selectedSettlement) return;
    try {
      setIsDownloading(true);
      const html2canvas = (await import('html2canvas')).default;
      const { jsPDF } = await import('jspdf');
      const canvas = await html2canvas(el, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgW = pageW - 20;
      const imgH = (canvas.height * imgW) / canvas.width;
      const finalH = imgH > pageH - 20 ? pageH - 20 : imgH;
      pdf.addImage(imgData, 'PNG', 10, 10, imgW, finalH);
      const blob = pdf.output('blob');
      const file = new File([blob], `KSP-Settlement-${selectedSettlement.id}.pdf`, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `KSP Settlement #${selectedSettlement.id}`,
          text: `Trip Settlement for ${selectedSettlement.driver_name} — ${selectedSettlement.lorry_number}`,
          files: [file],
        });
      } else if (navigator.share) {
        await navigator.share({
          title: `KSP Settlement #${selectedSettlement.id}`,
          text: `Trip Settlement for ${selectedSettlement.driver_name} — ${selectedSettlement.lorry_number}`,
        });
      } else {
        // Fallback: download the file
        pdf.save(`KSP-Settlement-${selectedSettlement.id}-Trip${selectedSettlement.trip_id}.pdf`);
        alert('Sharing not supported on this device. PDF downloaded instead.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') console.error('Share failed', err);
    } finally {
      setIsDownloading(false);
    }
  };

  const settlementPdfBlob = async (s: Settlement): Promise<Blob> => {
    const html2canvas = (await import('html2canvas')).default;
    const { jsPDF } = await import('jspdf');
    const wrap = document.createElement('div');
    wrap.style.position = 'fixed';
    wrap.style.left = '-10000px';
    wrap.style.top = '0';
    wrap.style.width = '800px';
    wrap.style.background = '#fff';
    wrap.innerHTML = buildChallanHtml(s);
    document.body.appendChild(wrap);
    const card = wrap.querySelector('.challan-card') as HTMLElement;
    const canvas = await html2canvas(card || wrap, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
    document.body.removeChild(wrap);
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgW = pageW - 20;
    const imgH = (canvas.height * imgW) / canvas.width;
    const sliceH = pageH - 20;
    const imgData = canvas.toDataURL('image/png');
    if (imgH <= sliceH) {
      pdf.addImage(imgData, 'PNG', 10, 10, imgW, imgH);
    } else {
      let drawn = 0;
      while (drawn < imgH - 1) {
        if (drawn > 0) pdf.addPage();
        pdf.addImage(imgData, 'PNG', 10, 10 - drawn, imgW, imgH);
        drawn += sliceH;
      }
    }
    return pdf.output('blob');
  };

  const downloadSettlementPdf = async (s: Settlement) => {
    try {
      setSlipLoading((p) => ({ ...p, [s.id]: 'download' }));
      const blob = await settlementPdfBlob(s);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `KSP-Settlement-${s.id}-Trip${s.trip_id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err?.message || 'Failed to download settlement PDF.');
    } finally {
      setSlipLoading((p) => ({ ...p, [s.id]: null }));
    }
  };

  const shareSettlementPdf = async (s: Settlement) => {
    try {
      setSlipLoading((p) => ({ ...p, [s.id]: 'share' }));
      const blob = await settlementPdfBlob(s);
      const file = new File([blob], `KSP-Settlement-${s.id}-Trip${s.trip_id}.pdf`, { type: 'application/pdf' });
      if (navigator.share && (navigator as any).canShare?.({ files: [file] })) {
        await navigator.share({
          title: `KSP Settlement #${s.id}`,
          text: `Trip Settlement for ${s.driver_name} — ${s.lorry_number}`,
          files: [file],
        });
      } else if (navigator.share) {
        await navigator.share({
          title: `KSP Settlement #${s.id}`,
          text: `Trip Settlement for ${s.driver_name} — ${s.lorry_number}`,
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
        URL.revokeObjectURL(url);
        alert('Sharing not supported on this device. PDF downloaded instead.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') alert(err?.message || 'Failed to share settlement PDF.');
    } finally {
      setSlipLoading((p) => ({ ...p, [s.id]: null }));
    }
  };

  const printSettlementPdf = (s: Settlement) => {
    const printWindow = window.open('', '_blank', 'width=850,height=950');
    if (!printWindow) return;
    printWindow.document.write(buildChallanHtml(s));
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 350);
  };

  const payModeIcon = (mode: string) => {
    if (mode === 'ADJUSTED_ADVANCE') return <CheckCircle size={13} style={{ verticalAlign: 'middle', marginRight: 4, color: '#2563eb' }} />;
    if (mode === 'UPI') return <Smartphone size={13} style={{ verticalAlign: 'middle', marginRight: 4, color: '#7c3aed' }} />;
    if (mode === 'CASH') return <Banknote size={13} style={{ verticalAlign: 'middle', marginRight: 4, color: '#15803d' }} />;
    return <IndianRupee size={13} style={{ verticalAlign: 'middle', marginRight: 4, color: '#1e40af' }} />;
  };

  const personRoleLabel = (role?: string | null) => {
    const r = String(role || '').toUpperCase();
    if (r === 'OWNER') return 'Owner';
    if (r === 'ADMIN') return 'Admin';
    if (r === 'MANAGER') return 'Manager';
    return '';
  };

  const advanceGiverText = (s: Settlement) => {
    const named = String(s.advance_given_by_name || '').trim();
    if (named) {
      const tag = personRoleLabel(s.advance_given_by_role);
      return tag ? `${tag}: ${named}` : named;
    }
    return '';
  };

  const settledByText = (s: Settlement) => {
    const name = String(s.settled_by_name || '').trim();
    if (!name) return '';
    return `Settled by: ${name}`;
  };

  const formatCurrency = (val: number | string) => {
    const num = parseFloat(String(val)) || 0;
    return `₹${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const columns: Column<Settlement>[] = [
    {
      header: 'Trip',
      accessor: 'lorry_number',
      render: (s) => (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '10.5px', fontWeight: 700, color: '#64748b' }}>#{s.id}</span>
            <strong style={{ color: '#0f172a', fontSize: '12.5px' }}>T{s.trip_id}</strong>
            <span style={{ fontWeight: 800, color: '#1d4ed8', letterSpacing: '0.2px', fontSize: '12.5px' }}>{s.lorry_number}</span>
          </div>
          <div style={{ fontSize: '11px', color: '#475569', fontWeight: 600, lineHeight: 1.35 }}>
            {[s.driver_name, s.owner_name, s.to_location || s.from_location].filter(Boolean).join(' · ')}
          </div>
          {getSlipCalc(s).tripStartedBy ? (
            <div style={{ fontSize: '10.5px', color: '#1d4ed8', fontWeight: 700 }}>
              Started by: {getSlipCalc(s).tripStartedBy}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      header: 'Date',
      width: '92px',
      render: (s) => (
        <span style={{ whiteSpace: 'nowrap', fontSize: '12px' }}>
          {s.trip_date ? formatDateDMY(s.trip_date) : '—'}
        </span>
      ),
    },
    { header: 'Freight', width: '100px', render: (s) => <span style={{ whiteSpace: 'nowrap' }}>{formatCurrency(s.total_freight)}</span> },
    {
      header: 'Expenses',
      width: '150px',
      render: (s) => {
        const exp = settlementExpenseBreakdown(s);
        return (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2, minWidth: 120 }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: '#92400e', whiteSpace: 'nowrap' }}>Loading {formatCurrency(exp.loading)}</span>
            <span style={{ fontSize: 10, fontWeight: 700, color: '#92400e', whiteSpace: 'nowrap' }}>Unloading {formatCurrency(exp.unloading)}</span>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#9a3412', whiteSpace: 'nowrap' }}>Full {formatCurrency(exp.total)}</span>
          </div>
        );
      },
    },
    {
      header: 'Advance',
      render: (s) => {
        const manager = Math.round(parseFloat(String(s.manager_advance ?? s.initial_trip_advance ?? 0)) || 0);
        const leftoverUsed = Math.round(parseFloat(String(s.owner_leftover_used ?? s.previous_driver_balance ?? 0)) || 0);
        const ownerAdvance = Math.round(Number(s.owner_given || 0));
        const isOwnerLeftover = leftoverUsed > 0 && ownerAdvance <= 0 && manager <= 0;
        const giver = advanceGiverText(s);
        const withoutTrip = Math.max(0, Math.round(Number(s.without_trip_advance || 0)));
        const ownName = String(s.advance_owner_name || '').trim();
        const withoutTripGivenBy = String((s as any).without_trip_given_by || '').trim();
        const rows: { label: string; value: number; color: string; bg: string; sub?: string }[] = [
          { label: 'With trip', value: manager, color: '#1d4ed8', bg: '#eff6ff', sub: giver || undefined },
          { label: 'Without trip', value: Math.max(withoutTrip, ownerAdvance), color: '#c2410c', bg: '#fff7ed', sub: withoutTripGivenBy ? `Given by: ${withoutTripGivenBy}` : ownName ? `Owner: ${ownName}` : undefined },
        ];
        const ownBalLabel = 'Balance in hand';
        const lessAmt = Math.round(Number(s.owner_applied || 0));
        const priorDeficit = Math.round(Number(s.prior_deficit_deduction || 0));
        if (priorDeficit > 0) {
          rows.push({ label: 'Prior dues', value: priorDeficit, color: '#c2410c', bg: '#fff7ed' });
        }
        if (!isOwnerLeftover && lessAmt > 0) {
          rows.push({ label: 'Less', value: lessAmt, color: '#c2410c', bg: '#fff7ed' });
        }
        const leftoverIsSameAsWithoutTrip = leftoverUsed > 0 && (leftoverUsed === ownerAdvance || leftoverUsed === Math.max(withoutTrip, ownerAdvance));
        const { inHand } = settlementOutcome(s);
        if (inHand > 0) {
          rows.push({ label: ownBalLabel, value: inHand, color: '#047857', bg: '#ecfdf5' });
        }
        if (leftoverUsed > 0 && !isOwnerLeftover && !leftoverIsSameAsWithoutTrip) {
          rows.push({ label: 'Prior advance', value: leftoverUsed, color: '#047857', bg: '#ecfdf5' });
        }
        if (isOwnerLeftover) {
          rows.push({ label: ownBalLabel, value: leftoverUsed, color: '#047857', bg: '#ecfdf5' });
        }
        return (
          <div className="adv-stack">
            {rows.map((row) => (
              <div
                key={row.label}
                className="adv-chip"
                style={{ background: row.bg, flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}
                title={row.sub || ownName || row.label}
              >
                <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: '10px', fontWeight: 700, color: row.color }}>{row.label}</span>
                  <span style={{ fontSize: '11px', fontWeight: 800, color: row.color, whiteSpace: 'nowrap' }}>{formatCurrency(row.value)}</span>
                </div>
                {row.sub ? (
                  <span style={{ fontSize: '9px', fontWeight: 700, color: row.color, lineHeight: 1.25 }}>{row.sub}</span>
                ) : null}
              </div>
            ))}
          </div>
        );
      },
    },
    {
      header: 'Balance',
      render: (s) => {
        const netBal = getNetBalance(s);
        const isSettled = s.settlement_status === 'SETTLED';
        const paidAmt = parseFloat(String(s.paid_amount || 0));
        const driverCurrentBalance = parseFloat(String(s.driver_current_balance ?? 0));
        const isCoveredByAdvance = !isSettled && netBal > 0 && driverCurrentBalance >= 0;

        if (isSettled) {
          const by = settledByText(s);
          if (s.payment_mode === 'ADJUSTED_ADVANCE' && paidAmt > 0) {
            return (
              <div>
                <strong style={{ color: '#059669', fontSize: '12.5px' }}>{formatCurrency(paidAmt)}</strong>
                <div style={{ fontSize: '10px', color: '#059669', fontWeight: 700 }}>Settled</div>
                {by ? <div style={{ fontSize: '9px', color: '#047857', fontWeight: 700 }}>{by}</div> : null}
              </div>
            );
          }
          if (paidAmt > 0) {
            return (
              <div>
                <strong style={{ color: '#15803d', fontSize: '12.5px' }}>{formatCurrency(paidAmt)}</strong>
                <div style={{ fontSize: '10px', color: '#15803d', fontWeight: 700 }}>Paid</div>
                {by ? <div style={{ fontSize: '9px', color: '#15803d', fontWeight: 700 }}>{by}</div> : null}
              </div>
            );
          }
          if (netBal < 0) {
            return (
              <div>
                <span style={{ color: '#1d4ed8', fontWeight: 800, fontSize: '12.5px' }}>{formatCurrency(Math.abs(netBal))}</span>
                <div style={{ fontSize: '10px', color: '#1d4ed8', fontWeight: 700 }}>In hand</div>
                {by ? <div style={{ fontSize: '9px', color: '#1d4ed8', fontWeight: 700 }}>{by}</div> : null}
              </div>
            );
          }
          return (
            <div>
              <strong style={{ color: '#059669', fontSize: '12.5px' }}>{formatCurrency(0)}</strong>
              <div style={{ fontSize: '10px', color: '#059669', fontWeight: 700 }}>Settled</div>
              {by ? <div style={{ fontSize: '9px', color: '#047857', fontWeight: 700 }}>{by}</div> : null}
            </div>
          );
        }

        if (isCoveredByAdvance) {
          return (
            <div>
              <strong style={{ color: '#059669', fontSize: '12.5px' }}>{formatCurrency(netBal)}</strong>
              <div style={{ fontSize: '10px', color: '#059669', fontWeight: 700 }}>Covered</div>
            </div>
          );
        }

        if (netBal > 0) {
          return (
            <div>
              <strong style={{ color: '#b91c1c', fontSize: '12.5px' }}>{formatCurrency(netBal)}</strong>
              <div style={{ fontSize: '10px', color: '#b91c1c', fontWeight: 700 }}>Need to pay</div>
            </div>
          );
        }

        const inHand = Math.abs(netBal);
        return (
          <div>
            <span style={{ color: '#1d4ed8', fontWeight: 800, fontSize: '12.5px' }}>{formatCurrency(inHand)}</span>
            <div style={{ fontSize: '10px', color: '#1d4ed8', fontWeight: 700 }}>In hand</div>
          </div>
        );
      },
    },
    {
      header: 'Payment',
      render: (s) => (
        s.settlement_status === 'SETTLED' && s.payment_mode ? (
          <span style={{ fontSize: '12px' }}>
            {payModeIcon(s.payment_mode)}
            <span style={{ fontWeight: 600 }}>{s.payment_mode === 'ADJUSTED_ADVANCE' ? 'ADVANCE ADJUSTED' : s.payment_mode}</span>
            {s.payment_date && <div style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{formatDateDMY(s.payment_date)}</div>}
            {settledByText(s) ? (
              <div style={{ color: '#334155', fontSize: '10px', fontWeight: 700 }}>{settledByText(s)}</div>
            ) : null}
          </span>
        ) : <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>—</span>
      ),
    },
    {
      header: 'Status',
      accessor: 'settlement_status',
      render: (s) => {
        const netBal = getNetBalance(s);
        const isSettled = s.settlement_status === 'SETTLED';
        const driverCurrentBal = parseFloat(String(s.driver_current_balance ?? 0));
        const isCoveredByAdvance = !isSettled && netBal > 0 && driverCurrentBal >= 0;

        if (isCoveredByAdvance) {
          return (
            <span
              style={{
                display: 'inline-block',
                padding: '3px 8px',
                borderRadius: '4px',
                fontSize: '11px',
                fontWeight: 700,
                background: '#ecfdf5',
                color: '#059669',
                border: '1px solid #a7f3d0',
                whiteSpace: 'nowrap',
              }}
            >
              COVERED
            </span>
          );
        }
        return <StatusBadge status={s.settlement_status} />;
      },
    },
    {
      header: 'Actions',
      width: '280px',
      className: 'actions-cell',
      render: (s) => (
        <div className="table-actions" style={{ flexWrap: 'wrap', gap: 4 }}>
          <button onClick={() => { setPdfTitle(`Settlement SETTLE-${s.id}`); setPdfHtml(buildChallanHtml(s)); }} className="btn btn-outline btn-sm" title="View Settlement PDF" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#1d4ed8', borderColor: '#93c5fd', background: '#eff6ff', fontWeight: 700 }}>
            <Eye size={13} /> View
          </button>
          <button
            type="button"
            title="Print this settlement"
            onClick={() => printSettlementPdf(s)}
            className="btn btn-outline btn-sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#1d4ed8', borderColor: '#93c5fd', background: '#eff6ff', fontWeight: 700 }}
          >
            <Printer size={13} /> Print
          </button>
          <button
            type="button"
            title="Download this settlement PDF"
            onClick={() => downloadSettlementPdf(s)}
            disabled={slipLoading[s.id] === 'download'}
            className="btn btn-outline btn-sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#15803d', borderColor: '#86efac', background: '#ecfdf5', fontWeight: 700 }}
          >
            {slipLoading[s.id] === 'download' ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Download
          </button>
          <button
            type="button"
            title="Share this settlement PDF"
            onClick={() => shareSettlementPdf(s)}
            disabled={slipLoading[s.id] === 'share'}
            className="btn btn-outline btn-sm"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#7c3aed', borderColor: '#ddd6fe', background: '#f5f3ff', fontWeight: 700 }}
          >
            {slipLoading[s.id] === 'share' ? <Loader2 size={13} className="animate-spin" /> : <Share2 size={13} />} Share
          </button>
          {(s.settlement_status === 'PENDING' || s.settlement_status === 'VERIFIED') && (() => {
            const netBal = getNetBalance(s);
            const driverCurrentBal = parseFloat(String(s.driver_current_balance ?? 0));
            const isCoveredByAdvance = netBal > 0 && driverCurrentBal >= 0;

            if (netBal > 0 && !isCoveredByAdvance) {
              return (
                <button
                  onClick={() => openPayModal(s)}
                  className="btn btn-sm"
                  title={`Pay driver ${formatCurrency(netBal)}`}
                  style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: '6px', padding: '4px 8px', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '11px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  <IndianRupee size={12} /> {formatCurrency(netBal)}
                </button>
              );
            }
            return (
              <button
                onClick={() => handleSettleFromAdvance(s)}
                className="btn btn-sm"
                title={isCoveredByAdvance ? 'Amount covered by driver advance — click to settle' : 'Settle (Adjusted from Driver Advance Balance)'}
                style={{ background: isCoveredByAdvance ? '#059669' : '#2563eb', color: '#fff', border: 'none', borderRadius: '6px', padding: '4px 8px', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '11px', cursor: 'pointer', whiteSpace: 'nowrap' }}
              >
                <CheckCircle size={12} /> Settle
              </button>
            );
          })()}
          <button
            onClick={() => handleDeleteSettlement(s)}
            className="btn btn-danger btn-sm"
            title="Delete Settlement"
          >
            <Trash2 size={13} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="settlements-page">
      <div className="card-header" style={{ marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <h2 style={{ fontSize: '22px', fontWeight: 800, margin: 0 }}>Trip Settlements</h2>
            <span
              style={{
                fontSize: '13px',
                fontWeight: 700,
                color: '#059669',
                background: '#ecfdf5',
                padding: '3px 10px',
                borderRadius: '12px',
                border: '1px solid #a7f3d0',
              }}
            >
              Total: {total} Settlements
            </span>
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: '13.5px', marginTop: '4px' }}>
            Generate final trip settlement slips, audit driver balances, export Excel reports & print settlement vouchers
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={openLocalStorageHistory}
            className="btn btn-outline"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            title="View settlements Excel export logs stored in local storage"
          >
            <Database size={15} /> Local Storage Logs
          </button>
          <button onClick={() => setIsGenerateModalOpen(true)} className="btn btn-primary">
            <PlusCircle size={18} /> Settle Trip
          </button>
        </div>
      </div>

      {excelNotice && (
        <div
          style={{
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            padding: '12px 18px',
            borderRadius: '8px',
            marginBottom: '18px',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          }}
        >
          <CheckCircle size={18} color="#059669" />
          <span>{excelNotice}</span>
        </div>
      )}

      <div className="card">
        {/* ── Professional Filter Toolbar (Date, Status, Truck, Driver, Party, Search) ─── */}
        <div className="settlements-filters" style={{ padding: '10px 12px', background: 'var(--surface-color, #ffffff)', border: '1px solid var(--border-color, #e5e7eb)', borderRadius: '8px', marginBottom: '10px' }}>
          <div className="filter-grid" style={{ marginBottom: '8px' }}>
            {/* Status Dropdown */}
            <select
              className="form-control form-select"
              style={{ width: '100%', height: '34px', fontSize: '13px' }}
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            >
              <option value="">All Statuses</option>
              <option value="PENDING">PENDING</option>
              <option value="VERIFIED">VERIFIED</option>
              <option value="SETTLED">SETTLED</option>
            </select>

            {/* Truck Owner Dropdown */}
            <select
              className="form-control form-select"
              style={{ width: '100%', height: '34px', fontSize: '13px' }}
              value={ownerFilter}
              onChange={(e) => {
                const val = e.target.value;
                setOwnerFilter(val);
                if (val && vehicleFilter) {
                  const currVehicle = vehicles.find((v) => String(v.id) === String(vehicleFilter));
                  if (currVehicle && String(currVehicle.owner_id) !== String(val)) {
                    setVehicleFilter('');
                  }
                }
                setPage(1);
              }}
            >
              <option value="">{isOwnerUser ? 'My Trucks' : 'All Truck Owners'}</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>{o.name} {o.mobile_number ? `(${o.mobile_number})` : ''}</option>
              ))}
            </select>

            {/* Truck Dropdown */}
            <select
              className="form-control form-select"
              style={{ width: '100%', height: '34px', fontSize: '13px' }}
              value={vehicleFilter}
              onChange={(e) => {
                const val = e.target.value;
                setVehicleFilter(val);
                if (val && !ownerFilter) {
                  const cur = vehicles.find((v) => String(v.id) === String(val));
                  if (cur?.owner_id) {
                    setOwnerFilter(String(cur.owner_id));
                  }
                }
                setPage(1);
              }}
            >
              <option value="">{ownerFilter ? 'All Vehicles of Owner' : 'All Trucks / Lorries'}</option>
              {filteredVehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.lorry_number} {v.owner_name ? `• ${v.owner_name}` : ''}</option>
              ))}
            </select>

            {/* Driver Dropdown */}
            <select
              className="form-control form-select"
              style={{ width: '100%', height: '34px', fontSize: '13px' }}
              value={driverFilter}
              onChange={(e) => { setDriverFilter(e.target.value); setPage(1); }}
            >
              <option value="">All Drivers</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>

            {/* Party Dropdown */}
            <select
              className="form-control form-select"
              style={{ width: '100%', height: '34px', fontSize: '13px' }}
              value={partyFilter}
              onChange={(e) => { setPartyFilter(e.target.value); setPage(1); }}
            >
              <option value="">All Parties</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>

            {/* Keyword Search */}
            <div style={{ position: 'relative', width: '100%' }}>
              <input
                type="text"
                className="form-control"
                placeholder="Search Lorry, Driver, ID..."
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
                style={{ height: '36px', fontSize: '13px', paddingLeft: '32px' }}
              />
              <Search
                size={14}
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }}
              />
            </div>
          </div>

          {/* Row 2: From Date, To Date, This Week, Clear Filters, Print, Excel */}
          <div style={{ display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>From Date</label>
              <DateField
                style={{ width: '150px', height: '36px' }}
                value={fromDate}
                onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
              />
            </div>
            <div>
              <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>To Date</label>
              <DateField
                style={{ width: '150px', height: '36px' }}
                value={toDate}
                onChange={(e) => { setToDate(e.target.value); setPage(1); }}
              />
            </div>

            <button
              type="button"
              onClick={handleThisWeekClick}
              className={`btn btn-sm ${isThisWeekActive ? 'btn-primary' : 'btn-outline'}`}
              style={{ height: '36px', padding: '0 12px', fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}
              title="Filter by current week"
            >
              <Calendar size={13} /> This Week
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="btn btn-outline"
              style={{ height: '36px', padding: '0 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}
              title="Reset all filters"
            >
              <RefreshCw size={13} /> Clear Filters
            </button>

            <button
              type="button"
              onClick={handlePrintMaster}
              disabled={isPrintingMaster}
              className="btn btn-outline"
              style={{ height: '36px', padding: '0 12px', fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px', borderColor: '#3b82f6', color: '#1d4ed8', background: '#eff6ff', flexShrink: 0 }}
              title="Print Settlements Master audit records"
            >
              {isPrintingMaster ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
              {isPrintingMaster ? 'Preparing...' : 'Print'}
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExportingExcel}
              className="btn btn-outline"
              style={{ height: '36px', padding: '0 12px', fontSize: '12px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px', color: '#059669', borderColor: '#10b981', background: '#f0fdf4', flexShrink: 0 }}
              title="Download filtered settlements to Excel"
            >
              <FileSpreadsheet size={14} /> {isExportingExcel ? 'Exporting...' : 'Excel'}
            </button>
          </div>
        </div>


        <DataTable
          columns={columns}
          data={settlements}
          isLoading={isLoading}
          total={total}
          page={page}
          limit={10}
          onPageChange={setPage}
        />
      </div>

      {/* Settle Trip Modal */}
      <Modal
        isOpen={isGenerateModalOpen}
        onClose={() => setIsGenerateModalOpen(false)}
        title="Generate Trip Settlement"
      >
        <form onSubmit={handleGenerate}>
          <div className="form-group">
            <label className="form-label">Select Trip to Settle *</label>
            <select
              className="form-control form-select"
              required
              value={selectedTripToSettle}
              onChange={(e) => setSelectedTripToSettle(e.target.value)}
            >
              <option value="">-- Choose a Trip --</option>
              {unsettledTrips.map((t) => (
                <option key={t.id} value={t.id}>
                  Trip #{t.id} — {t.lorry_number} ({t.driver_name}) | {t.party_name} | {formatCurrency(t.total_freight)}
                </option>
              ))}
            </select>
          </div>

          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px' }}>
            Settling this trip will automatically tally all recorded driver expenses, deduct the trip advance, and create an official verified settlement voucher.
          </p>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            <button type="button" onClick={() => setIsGenerateModalOpen(false)} className="btn btn-outline">
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting || !selectedTripToSettle}>
              {isSubmitting ? 'Calculating...' : 'Generate Settlement'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Pay Driver Modal */}
      <Modal
        isOpen={isPayModalOpen}
        onClose={() => setIsPayModalOpen(false)}
        title="Pay Driver Settlement"
        maxWidth="480px"
      >
        {payTarget && (
          <form onSubmit={handlePayDriver}>
            {(() => {
              const netBal = getNetBalance(payTarget);
              const isAdvanceCovered = netBal <= 0;
              return (
                <>
                  {isAdvanceCovered ? (
                    <div style={{
                      background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                      border: '1.5px solid #93c5fd',
                      borderRadius: '10px',
                      padding: '14px 18px',
                      marginBottom: '20px',
                    }}>
                      <div style={{ fontSize: '13px', color: '#1e40af', marginBottom: '4px', fontWeight: 700 }}>
                        Settlement #{payTarget.id} — Trip #{payTarget.trip_id}
                      </div>
                      <div style={{ fontSize: '13px', color: '#1e3a8a' }}>
                        <strong>{payTarget.driver_name}</strong> &nbsp;|&nbsp; {payTarget.lorry_number}
                      </div>
                      <div style={{ fontSize: '13px', color: '#15803d', marginTop: '8px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <CheckCircle size={16} /> Trip expenses ({formatCurrency(payTarget.total_expenses)}) fully covered by driver advance
                      </div>
                      <div style={{ fontSize: '12px', color: '#1e40af', marginTop: '4px' }}>
                        Driver holds <strong>₹{Math.abs(netBal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong> remaining advance in hand for next trips.
                      </div>
                      <div style={{ fontSize: '11.5px', color: '#64748b', marginTop: '6px', fontStyle: 'italic' }}>
                        No cash disbursement is needed from office. Confirming will settle this trip voucher and carry forward the driver's advance balance.
                      </div>
                    </div>
                  ) : (
                    <div style={{
                      background: 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
                      border: '1px solid #fca5a5',
                      borderRadius: '10px',
                      padding: '14px 18px',
                      marginBottom: '20px',
                    }}>
                      <div style={{ fontSize: '13px', color: '#991b1b', marginBottom: '4px', fontWeight: 600 }}>
                        Settlement #{payTarget.id} — Trip #{payTarget.trip_id}
                      </div>
                      <div style={{ fontSize: '13px', color: '#374151' }}>
                        <strong>{payTarget.driver_name}</strong> &nbsp;|&nbsp; {payTarget.lorry_number}
                      </div>
                      <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '4px' }}>
                        Net balance payable to driver: <strong style={{ color: '#b91c1c', fontSize: '16px' }}>{formatCurrency(netBal)}</strong>
                      </div>
                    </div>
                  )}

                  {!isAdvanceCovered && (
                    <div className="form-group" style={{ marginBottom: '18px' }}>
                      <label className="form-label" style={{ marginBottom: '10px' }}>Payment Mode *</label>
                      <div style={{ display: 'flex', gap: '10px' }}>
                        {(['CASH', 'UPI', 'BANK_TRANSFER'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setPayMode(mode)}
                            style={{
                              flex: 1,
                              padding: '10px 8px',
                              borderRadius: '8px',
                              border: payMode === mode ? '2px solid var(--primary-600, #2563eb)' : '2px solid #e5e7eb',
                              background: payMode === mode ? '#eff6ff' : '#fff',
                              cursor: 'pointer',
                              fontWeight: payMode === mode ? 700 : 500,
                              fontSize: '13px',
                              color: payMode === mode ? '#1d4ed8' : '#374151',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              gap: '4px',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            {mode === 'CASH' && <Banknote size={22} color={payMode === 'CASH' ? '#15803d' : '#9ca3af'} />}
                            {mode === 'UPI' && <Smartphone size={22} color={payMode === 'UPI' ? '#7c3aed' : '#9ca3af'} />}
                            {mode === 'BANK_TRANSFER' && <IndianRupee size={22} color={payMode === 'BANK_TRANSFER' ? '#1e40af' : '#9ca3af'} />}
                            {mode === 'CASH' ? 'Cash' : mode === 'UPI' ? 'UPI' : 'Bank Transfer'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!isAdvanceCovered && (
                    <div className="form-group">
                      <label className="form-label">Amount to Pay (₹) *</label>
                      <input
                        type="number"
                        className="form-control"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        min="0.01"
                        step="0.01"
                        required
                        placeholder="Enter amount"
                      />
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label">Settlement Date *</label>
                    <input
                      type="date"
                      className="form-control"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      required
                    />
                  </div>

                  {!isAdvanceCovered && (payMode === 'UPI' || payMode === 'BANK_TRANSFER') && (
                    <div className="form-group">
                      <label className="form-label">
                        {payMode === 'UPI' ? 'UPI Transaction ID / Reference (optional)' : 'Bank Reference No. (optional)'}
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder={payMode === 'UPI' ? 'e.g. 123456789012' : 'e.g. NEFT123456'}
                      />
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label">Notes (optional)</label>
                    <input
                      type="text"
                      className="form-control"
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                      placeholder={isAdvanceCovered ? 'e.g. Expenses deducted from driver advance balance' : 'e.g. Final settlement for trip'}
                    />
                  </div>

                  {isAdvanceCovered && (
                    <div style={{
                      background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '6px',
                      padding: '8px 12px', fontSize: '12px', color: '#1e40af', marginBottom: '14px',
                    }}>
                      <CheckCircle size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                      Advance Adjusted Settlement — no office cash payout needed.
                    </div>
                  )}

                  {!isAdvanceCovered && payMode === 'CASH' && (
                    <div style={{
                      background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '6px',
                      padding: '8px 12px', fontSize: '12px', color: '#166534', marginBottom: '14px',
                    }}>
                      <Banknote size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
                      Cash payment — will be recorded and settlement marked as SETTLED.
                    </div>
                  )}

                  {payError && (
                    <div style={{
                      background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: '6px',
                      padding: '10px 14px', color: '#b91c1c', fontSize: '13px', marginBottom: '12px',
                    }}>
                      {payError}
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
                    <button type="button" onClick={() => setIsPayModalOpen(false)} className="btn btn-outline">Cancel</button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={isPaying}
                      style={{
                        background: isAdvanceCovered ? '#2563eb' : '#15803d',
                        borderColor: isAdvanceCovered ? '#2563eb' : '#15803d',
                      }}
                    >
                      {isPaying ? 'Recording...' : isAdvanceCovered ? 'Settle (Advance Adjusted)' : `Pay via ${payMode === 'BANK_TRANSFER' ? 'Bank Transfer' : payMode}`}
                    </button>
                  </div>
                </>
              );
            })()}
          </form>
        )}
      </Modal>

      {/* Payment History Modal */}
      <Modal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        title="Driver Payment History"
        maxWidth="580px"
      >
        {payTarget && (
          <div>
            <div style={{ background: '#f8fafc', borderRadius: '8px', padding: '12px 16px', marginBottom: '18px', fontSize: '13px' }}>
              <strong>Settlement #{payTarget.id}</strong> — Trip #{payTarget.trip_id} &nbsp;|&nbsp;
              {payTarget.driver_name} &nbsp;|&nbsp; {payTarget.lorry_number}
            </div>
            {historyLoading ? (
              <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>Loading payments...</div>
            ) : paymentHistory.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                <Clock size={32} style={{ marginBottom: 8, opacity: 0.4 }} />
                <div>No payments recorded yet.</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {paymentHistory.map((p) => (
                  <div key={p.id} style={{
                    border: '1px solid #e5e7eb', borderRadius: '8px', padding: '12px 16px',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff',
                  }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '14px', color: '#15803d' }}>{formatCurrency(p.amount)}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {payModeIcon(p.payment_mode)}{p.payment_mode}
                        {p.reference_no && ` · Ref: ${p.reference_no}`}
                        {p.notes && ` · ${p.notes}`}
                      </div>
                      {p.created_by_name && <div style={{ fontSize: '11px', color: '#9ca3af', marginTop: '2px' }}>By: {p.created_by_name}</div>}
                    </div>
                    <div style={{ textAlign: 'right', fontSize: '12px', color: 'var(--text-muted)' }}>
                      {formatDateDMY(p.payment_date)}
                    </div>
                  </div>
                ))}
                <div style={{ borderTop: '2px solid #e5e7eb', paddingTop: '12px', display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '14px' }}>
                  <span>Total Paid:</span>
                  <span style={{ color: '#15803d' }}>{formatCurrency(paymentHistory.reduce((s, p) => s + parseFloat(String(p.amount)), 0))}</span>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
              <button onClick={() => setIsHistoryModalOpen(false)} className="btn btn-outline">Close</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Official Settlement Slip Modal */}
      <Modal
        isOpen={isSlipModalOpen}
        onClose={() => setIsSlipModalOpen(false)}
        title="Trip Settlement Slip"
        maxWidth="680px"
      >
        {selectedSettlement && (
          <div>
            <div
              id="printable-settlement-slip"
              style={{
                border: '2px solid #0f172a',
                borderRadius: '4px',
                padding: '20px 24px',
                background: '#ffffff',
                color: '#0f172a',
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
              }}
            >
              {/* Header Letterhead */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f172a', paddingBottom: '12px', marginBottom: '14px', flexWrap: 'wrap', gap: '12px' }}>
                <div>
                  <div style={{ fontSize: '22px', fontWeight: 900, color: '#0f172a', letterSpacing: '0.8px', textTransform: 'uppercase' }}>
                    KSP TRANSPORT
                  </div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#b45309', letterSpacing: '0.8px', textTransform: 'uppercase', marginTop: '2px' }}>
                    Fleet Logistics &amp; Transport Contractors
                  </div>
                  <div style={{ fontSize: '10.5px', color: '#475569', marginTop: '4px', lineHeight: 1.4 }}>
                    Head Office: Namakkal • Tamil Nadu<br />
                    Fleet Operations &amp; Freight Settlement Dept.<br />
                    Phone: +91 94432 00000 | Email: accounts@ksptransport.com
                  </div>
                </div>

                <div style={{
                  border: '1.5px solid #0f172a',
                  background: '#f8fafc',
                  padding: '8px 12px',
                  textAlign: 'right',
                  borderRadius: '4px',
                  minWidth: '220px',
                }}>
                  <div style={{ fontSize: '13px', fontWeight: 900, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    TRIP SETTLEMENT CHALLAN
                  </div>
                  <div style={{ fontSize: '11px', color: '#334155', marginTop: '4px', lineHeight: 1.5 }}>
                    <strong>Voucher #:</strong> SETTLE-{selectedSettlement.id}<br />
                    <strong>Trip Ref:</strong> #TRIP-{selectedSettlement.trip_id}<br />
                    <strong>Settlement Date:</strong> {selectedSettlement.payment_date ? formatDateDMY(selectedSettlement.payment_date) : (selectedSettlement.trip_date ? formatDateDMY(selectedSettlement.trip_date) : '—')}
                  </div>
                  <div>
                    <span style={{
                      display: 'inline-block',
                      fontSize: '11px',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '3px',
                      marginTop: '4px',
                      textTransform: 'uppercase',
                      letterSpacing: '0.5px',
                      background: selectedSettlement.settlement_status === 'SETTLED' ? '#dcfce7' : '#fef3c7',
                      color: selectedSettlement.settlement_status === 'SETTLED' ? '#15803d' : '#b45309',
                      border: selectedSettlement.settlement_status === 'SETTLED' ? '1px solid #86efac' : '1px solid #fcd34d',
                    }}>
                      {selectedSettlement.settlement_status === 'SETTLED' ? '✔ SETTLED' : '⏳ PENDING'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Vehicle & Trip Particulars Table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px', border: '1px solid #cbd5e1' }}>
                <tbody>
                  <tr>
                    <td style={{ padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, background: '#f8fafc', color: '#475569', textTransform: 'uppercase', width: '20%', border: '1px solid #cbd5e1' }}>
                      Lorry Number
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: '#0f172a', width: '30%', border: '1px solid #cbd5e1' }}>
                      <span style={{ display: 'inline-block', background: '#f1f5f9', border: '1px solid #94a3b8', padding: '2px 8px', borderRadius: '3px', fontFamily: 'monospace', fontSize: '12px', fontWeight: 900, letterSpacing: '1px' }}>
                        {selectedSettlement.lorry_number}
                      </span>
                      {selectedSettlement.owner_name && (
                        <div style={{ fontSize: '11px', color: '#6b21a8', fontWeight: 700, marginTop: '3px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                          <span>👤</span>
                          <span>{selectedSettlement.owner_name}{selectedSettlement.owner_mobile ? ` (${selectedSettlement.owner_mobile})` : ''}</span>
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, background: '#f8fafc', color: '#475569', textTransform: 'uppercase', width: '20%', border: '1px solid #cbd5e1' }}>
                      Driver Name
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: '#0f172a', width: '30%', border: '1px solid #cbd5e1' }}>
                      {selectedSettlement.driver_name}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, background: '#f8fafc', color: '#475569', textTransform: 'uppercase', border: '1px solid #cbd5e1' }}>
                      Destination / Unit
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: '#0f172a', border: '1px solid #cbd5e1' }}>
                      {selectedSettlement.to_location || selectedSettlement.from_location || '—'}
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, background: '#f8fafc', color: '#475569', textTransform: 'uppercase', border: '1px solid #cbd5e1' }}>
                      Trip Dispatch Date
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: '#0f172a', border: '1px solid #cbd5e1' }}>
                      {selectedSettlement.trip_date ? formatDateDMY(selectedSettlement.trip_date) : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, background: '#f8fafc', color: '#475569', textTransform: 'uppercase', border: '1px solid #cbd5e1' }}>
                      Settlement Mode
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: '#0f172a', border: '1px solid #cbd5e1' }}>
                      {selectedSettlement.payment_mode || (selectedSettlement.settlement_status === 'SETTLED' ? 'CASH' : 'PENDING')}
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, background: '#f8fafc', color: '#475569', textTransform: 'uppercase', border: '1px solid #cbd5e1' }}>
                      Trip Started By
                    </td>
                    <td style={{ padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: '#1d4ed8', border: '1px solid #cbd5e1' }}>
                      {getSlipCalc(selectedSettlement).tripStartedBy || '—'}
                    </td>
                  </tr>
                  {(getSlipCalc(selectedSettlement).advanceGivenBy || getSlipCalc(selectedSettlement).settledBy) && (
                    <tr>
                      <td style={{ padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, background: '#f8fafc', color: '#475569', textTransform: 'uppercase', border: '1px solid #cbd5e1' }}>
                        Advance Given By
                      </td>
                      <td style={{ padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: '#1d4ed8', border: '1px solid #cbd5e1' }}>
                        {getSlipCalc(selectedSettlement).advanceGivenBy || '—'}
                      </td>
                      <td style={{ padding: '6px 10px', fontSize: '10.5px', fontWeight: 700, background: '#f8fafc', color: '#475569', textTransform: 'uppercase', border: '1px solid #cbd5e1' }}>
                        Settlement Done By
                      </td>
                      <td style={{ padding: '6px 10px', fontSize: '11.5px', fontWeight: 700, color: '#15803d', border: '1px solid #cbd5e1' }}>
                        {getSlipCalc(selectedSettlement).settledBy || '—'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Driver Expenses Breakdown Table */}
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', marginBottom: '6px', letterSpacing: '0.3px' }}>
                1. Driver Trip Expenses Breakdown
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '14px' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9' }}>
                    <th style={{ width: '40px', padding: '7px 8px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', border: '1px solid #cbd5e1', textAlign: 'center' }}>#</th>
                    <th style={{ padding: '7px 8px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', border: '1px solid #cbd5e1', textAlign: 'left' }}>Expense Category</th>
                    <th style={{ padding: '7px 8px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', border: '1px solid #cbd5e1', textAlign: 'left' }}>Description / Remarks</th>
                    <th style={{ width: '130px', padding: '7px 8px', fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const exp = settlementExpenseBreakdown(selectedSettlement);
                    return (
                      <>
                        {exp.rows.map((it, idx) => (
                          <tr key={idx}>
                            <td style={{ textAlign: 'center', padding: '6px 8px', border: '1px solid #cbd5e1', fontSize: '11px' }}>{idx + 1}</td>
                            <td style={{ padding: '6px 8px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '11.5px', color: '#0f172a' }}>{it.type}</td>
                            <td style={{ padding: '6px 8px', border: '1px solid #cbd5e1', fontSize: '11px', color: '#475569' }}>{it.description || '—'}</td>
                            <td style={{ textAlign: 'right', padding: '6px 8px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '11.5px' }}>{formatCurrency(it.amount)}</td>
                          </tr>
                        ))}
                        <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                          <td colSpan={3} style={{ textAlign: 'right', padding: '7px 8px', fontSize: '11.5px', textTransform: 'uppercase', border: '1px solid #cbd5e1' }}>Full Trip Expenses:</td>
                          <td style={{ textAlign: 'right', padding: '7px 8px', fontSize: '12.5px', color: '#b45309', border: '1px solid #cbd5e1' }}>{formatCurrency(exp.total)}</td>
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>

              {/* Financial Calculation Statement */}
              <div style={{ fontSize: '11px', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase', marginBottom: '6px', letterSpacing: '0.3px' }}>
                2. Final Settlement Account Statement
              </div>
              <div style={{ border: '1.5px solid #0f172a', background: '#fafafa', marginBottom: '14px', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 14px', fontSize: '12px', borderBottom: '1px solid #e2e8f0' }}>
                  <span>Total Driver Expenses Incurred:</span>
                  <strong style={{ color: '#b45309' }}>{formatCurrency(selectedSettlement.total_expenses)}</strong>
                </div>
                {(() => {
                  const c = getSlipCalc(selectedSettlement);
                  const row = (label: string, value: number, opts?: { bg?: string; color?: string; minus?: boolean; bold?: boolean }) => (
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '7px 14px',
                      fontSize: opts?.bold ? '13px' : '12px',
                      fontWeight: opts?.bold ? 800 : 500,
                      borderBottom: '1px solid #e2e8f0',
                      background: opts?.bg,
                      color: opts?.color,
                    }}>
                      <span>{label}</span>
                      <strong style={{ color: opts?.color }}>{opts?.minus ? '(-) ' : ''}{formatCurrency(value)}</strong>
                    </div>
                  );
                  return (
                    <>
                      {row('Advance given with trip:', c.withTrip, { color: '#1d4ed8' })}
                      {!!c.advanceGivenBy && (
                        <div style={{ padding: '2px 14px 7px', fontSize: 11, fontWeight: 700, color: '#1d4ed8' }}>
                          · Given by: {c.advanceGivenBy}
                        </div>
                      )}
                      {row('Advance given without trip:', c.withoutTrip, { bg: '#fff7ed', color: '#c2410c' })}
                      {!!(c.withoutTripGivenBy || c.ownerName || c.ownerAdvance > 0) && (
                        <div style={{ padding: '2px 14px 7px', fontSize: 11, fontWeight: 700, color: '#c2410c', background: '#fff7ed' }}>
                          · Given by: {c.withoutTripGivenBy || `Owner${c.ownerName ? ` — ${c.ownerName}` : ''}`}
                        </div>
                      )}
                      {c.priorDeficit > 0 && row('Less: This trip advance adjusted to prior trip dues:', c.priorDeficit, { bg: '#fff7ed', color: '#c2410c', minus: true })}
                      {c.priorDeficit > 0 && row('Effective Advance Available for This Trip:', c.effectiveAdvance, { bg: '#f8fafc', color: '#0f172a', bold: true })}
                      {c.ownerApplied > 0 && row('Less: Owner advance used on this trip:', c.ownerApplied, { bg: '#fff7ed', color: '#c2410c', minus: true })}
                      {c.leftoverUsed > 0 && c.priorDeficit <= 0 && row('Less: Previous surplus used on this trip:', c.leftoverUsed, { bg: '#fff7ed', color: '#c2410c', minus: true })}
                      {c.laterAdvanceAdjusted && row('Less: Adjusted from later trip advance:', c.paidAmount, { bg: '#fff7ed', color: '#c2410c', minus: true })}
                      {c.isCashDisbursement && c.paidAmount > 0 && row(`Less: Paid to Driver (${c.mode})${c.settledBy ? ` — settled by ${c.settledBy}` : ''}:`, c.paidAmount, { bg: '#f0fdf4', color: '#15803d', minus: true })}
                      {c.needToPay > 0 && row('Need to Pay:', c.needToPay, { bg: '#fef2f2', color: '#b91c1c', bold: true })}
                      {row('Balance in Hand:', c.inHand, { bg: '#ecfdf5', color: '#047857', bold: true })}
                    </>
                  );
                })()}
              </div>

              {Number(selectedSettlement.prior_deficit_deduction || 0) > 0 && (
                <div style={{
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  borderRadius: '4px',
                  padding: '9px 12px',
                  marginBottom: '14px',
                  fontSize: '11.5px',
                  color: '#92400e',
                  lineHeight: 1.45,
                }}>
                  <strong>⚠ Advance Adjustment Notice:</strong> This trip's advance of {formatCurrency(selectedSettlement.manager_advance ?? selectedSettlement.initial_trip_advance ?? selectedSettlement.advance_paid)} was applied to prior trip dues ({formatCurrency(selectedSettlement.prior_deficit_deduction || 0)}). Effective advance for this trip is {formatCurrency(Math.max(0, Number(selectedSettlement.manager_advance ?? selectedSettlement.initial_trip_advance ?? 0) - Number(selectedSettlement.prior_deficit_deduction || 0)))}. This trip's expenses of {formatCurrency(selectedSettlement.total_expenses)} are payable to the driver.
                </div>
              )}

              {getSlipCalc(selectedSettlement).laterAdvanceAdjusted && (
                <div style={{
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  borderRadius: '4px',
                  padding: '9px 12px',
                  marginBottom: '14px',
                  fontSize: '11.5px',
                  color: '#92400e',
                  lineHeight: 1.45,
                }}>
                  <strong>✔ Later Trip Advance Adjustment:</strong> <strong>{formatCurrency(getSlipCalc(selectedSettlement).paidAmount)}</strong> from a later trip advance was applied to this trip's pending dues. Remaining need to pay: <strong>{formatCurrency(settlementOutcome(selectedSettlement).needToPay)}</strong>.
                </div>
              )}

              {getSlipCalc(selectedSettlement).isCashDisbursement && Number(selectedSettlement.paid_amount || 0) > 0 && (
                <div style={{
                  background: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: '4px',
                  padding: '9px 12px',
                  marginBottom: '14px',
                  fontSize: '11.5px',
                  color: '#166534',
                  lineHeight: 1.45,
                }}>
                  <strong>✔ Payment Recorded:</strong> <strong>{formatCurrency(selectedSettlement.paid_amount || 0)}</strong> paid to driver via {selectedSettlement.payment_mode}{selectedSettlement.settled_by_name ? <> by <strong>{selectedSettlement.settled_by_name}</strong></> : null}. Remaining balance payable to driver: <strong>{formatCurrency(settlementOutcome(selectedSettlement).needToPay)}</strong>.
                </div>
              )}

              {/* Payment Info if SETTLED */}
              {selectedSettlement.settlement_status === 'SETTLED' && selectedSettlement.payment_mode && (
                <div style={{
                  border: '1.5px solid #16a34a',
                  background: '#f0fdf4',
                  borderRadius: '4px',
                  padding: '10px 14px',
                  marginBottom: '16px',
                  fontSize: '11.5px',
                  color: '#166534',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                }}>
                  {selectedSettlement.payment_mode === 'CASH'
                    ? <Banknote size={24} color="#15803d" />
                    : selectedSettlement.payment_mode === 'UPI'
                    ? <Smartphone size={24} color="#7c3aed" />
                    : <IndianRupee size={24} color="#1e40af" />}
                  <div>
                    <div style={{ fontSize: '12px', fontWeight: 900, textTransform: 'uppercase', color: '#15803d', letterSpacing: '0.5px' }}>
                      ✔ Official Disbursement Receipt
                    </div>
                    <div style={{ lineHeight: 1.5, marginTop: '2px' }}>
                      Paid Amount: <strong>{formatCurrency(selectedSettlement.paid_amount || selectedSettlement.balance_to_driver)}</strong> via <strong>{selectedSettlement.payment_mode}</strong>
                      {selectedSettlement.payment_date && ` · Paid on ${formatDateDMY(selectedSettlement.payment_date)}`}
                      {selectedSettlement.reference_no && ` · Ref/UTR: ${selectedSettlement.reference_no}`}
                      {selectedSettlement.advance_given_by_name && ` · Advance given by: ${selectedSettlement.advance_given_by_name}`}
                      {selectedSettlement.settled_by_name && ` · Settlement done by: ${selectedSettlement.settled_by_name}`}
                    </div>
                  </div>
                </div>
              )}

              {/* Declaration */}
              <div style={{
                fontSize: '10px',
                color: '#64748b',
                lineHeight: 1.45,
                marginBottom: '20px',
                padding: '8px 10px',
                background: '#f8fafc',
                borderLeft: '3px solid #94a3b8',
                borderRadius: '2px',
              }}>
                <strong>Declaration &amp; Acknowledgment:</strong> Certified that all vehicle fuel, driver allowances, unloading/loading dues and miscellaneous expenses for Trip #{selectedSettlement.trip_id} have been verified against original vouchers and settled in full. The driver acknowledges receipt of the net amount without further claims.
              </div>

              {/* Signatures */}
              <table style={{ width: '100%', marginTop: '16px' }}>
                <tbody>
                  <tr>
                    <td style={{ verticalAlign: 'bottom', width: '50%' }}>
                      <div style={{ width: '200px', borderBottom: '1px solid #0f172a', marginBottom: '6px' }} />
                      <div style={{ fontSize: '11px', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase' }}>Driver's Signature</div>
                      <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>Name: <strong>{selectedSettlement.driver_name}</strong></div>
                      <div style={{ fontSize: '10px', color: '#64748b' }}>Date: ____/____/2026</div>
                    </td>
                    <td style={{ verticalAlign: 'bottom', width: '50%', textAlign: 'right' }}>
                      <div style={{ width: '200px', borderBottom: '1px solid #0f172a', marginBottom: '6px', marginLeft: 'auto' }} />
                      <div style={{ fontSize: '11px', fontWeight: 800, color: '#0f172a', textTransform: 'uppercase' }}>Authorized Signatory</div>
                      {selectedSettlement.settled_by_name && (
                        <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>Settled by: <strong>{selectedSettlement.settled_by_name}</strong></div>
                      )}
                      <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>For <strong>KSP TRANSPORT</strong></div>
                      <div style={{ display: 'inline-block', border: '1px dashed #94a3b8', padding: '4px 10px', fontSize: '9.5px', color: '#94a3b8', borderRadius: '4px', marginTop: '4px' }}>
                        [ OFFICIAL SEAL &amp; STAMP ]
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>

              <div style={{ textAlign: 'center', fontSize: '9.5px', color: '#94a3b8', marginTop: '14px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                Official Transport Settlement Voucher • KSP Fleet Management System • Triplicate Copy
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px' }}>
              <div style={{ display: 'flex', gap: '8px' }}>
                {(selectedSettlement.settlement_status === 'PENDING' || selectedSettlement.settlement_status === 'VERIFIED') && (
                  (getNetBalance(selectedSettlement) > 0) ? (
                    <button
                      onClick={() => { setIsSlipModalOpen(false); openPayModal(selectedSettlement); }}
                      className="btn btn-primary"
                      style={{ background: '#15803d', borderColor: '#15803d', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      <IndianRupee size={15} /> Pay Driver (₹{getNetBalance(selectedSettlement).toLocaleString('en-IN')})
                    </button>
                  ) : (
                    <button
                      onClick={() => { setIsSlipModalOpen(false); handleSettleFromAdvance(selectedSettlement); }}
                      className="btn btn-primary"
                      style={{ background: '#2563eb', borderColor: '#2563eb', display: 'flex', alignItems: 'center', gap: '6px' }}
                    >
                      <CheckCircle size={15} /> Settle (Advance Adjusted)
                    </button>
                  )
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  onClick={handlePrint}
                  className="btn btn-outline"
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Printer size={15} /> Print
                </button>
                <button
                  onClick={handleShare}
                  className="btn btn-outline"
                  disabled={isDownloading}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Share2 size={15} /> Share
                </button>
                <button
                  onClick={handleDownloadPDF}
                  className="btn btn-outline"
                  disabled={isDownloading}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Download size={15} />
                  {isDownloading ? 'Please wait...' : 'Download'}
                </button>
                <button onClick={() => setIsSlipModalOpen(false)} className="btn btn-secondary">
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ── Local Storage Excel Export History Modal ─── */}
      <Modal
        isOpen={isLocalStorageModalOpen}
        onClose={() => setIsLocalStorageModalOpen(false)}
        title="Local Storage – Excel Export History"
        maxWidth="800px"
      >
        <div style={{ padding: '4px 0' }}>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
            The last <strong>30 Excel exports</strong> are recorded automatically in your browser's local storage. These records persist across sessions.
          </p>

          {localExports.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: '40px 20px',
              color: 'var(--text-muted)',
              background: 'var(--bg-color, #f9fafb)',
              borderRadius: '8px',
              border: '1px dashed var(--border-color, #e5e7eb)',
            }}>
              <Database size={36} style={{ marginBottom: '12px', opacity: 0.4 }} />
              <p style={{ fontWeight: 600, fontSize: '14px' }}>No export history found.</p>
              <p style={{ fontSize: '12px', marginTop: '4px' }}>Click <strong>"Download Excel"</strong> to export and record an entry here.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '420px', overflowY: 'auto' }}>
              {localExports.map((exp: any, idx: number) => (
                <div key={exp.id || idx} style={{
                  background: 'var(--bg-color, #f9fafb)',
                  border: '1px solid var(--border-color, #e5e7eb)',
                  borderRadius: '8px',
                  padding: '12px 16px',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <FileSpreadsheet size={16} color="#059669" />
                      <span style={{ fontSize: '13px', fontWeight: 700, color: '#059669' }}>{exp.filename}</span>
                    </div>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>{exp.saved_at}</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '12px' }}>
                    <span style={{ background: '#dbeafe', color: '#1e40af', borderRadius: '4px', padding: '2px 8px', fontWeight: 600 }}>
                      {exp.record_count} records
                    </span>
                    {exp.filters_used?.status && exp.filters_used.status !== 'All' && (
                      <span style={{ background: '#fef3c7', color: '#92400e', borderRadius: '4px', padding: '2px 8px' }}>
                        Status: {exp.filters_used.status}
                      </span>
                    )}
                    {exp.filters_used?.lorry && exp.filters_used.lorry !== 'All' && (
                      <span style={{ background: '#ede9fe', color: '#5b21b6', borderRadius: '4px', padding: '2px 8px' }}>
                        Truck: {exp.filters_used.lorry}
                      </span>
                    )}
                    {exp.filters_used?.driver && exp.filters_used.driver !== 'All' && (
                      <span style={{ background: '#fce7f3', color: '#9d174d', borderRadius: '4px', padding: '2px 8px' }}>
                        Driver: {exp.filters_used.driver}
                      </span>
                    )}
                    {exp.filters_used?.party && exp.filters_used.party !== 'All' && (
                      <span style={{ background: '#d1fae5', color: '#064e3b', borderRadius: '4px', padding: '2px 8px' }}>
                        Party: {exp.filters_used.party}
                      </span>
                    )}
                    {exp.filters_used?.fromDate && exp.filters_used.fromDate !== 'All' && (
                      <span style={{ background: '#f0f9ff', color: '#0369a1', borderRadius: '4px', padding: '2px 8px' }}>
                        {exp.filters_used.fromDate} → {exp.filters_used.toDate}
                      </span>
                    )}
                  </div>
                  {exp.totals && (
                    <div style={{ display: 'flex', gap: '16px', marginTop: '8px', fontSize: '12px', color: 'var(--text-muted)' }}>
                      <span>Freight: <strong style={{ color: '#1f2937' }}>₹{Number(exp.totals.freight || 0).toLocaleString('en-IN')}</strong></span>
                      <span>Expenses: <strong style={{ color: '#1f2937' }}>₹{Number(exp.totals.expenses || 0).toLocaleString('en-IN')}</strong></span>
                      <span>Balance: <strong style={{ color: '#1f2937' }}>₹{Number(exp.totals.balance || 0).toLocaleString('en-IN')}</strong></span>
                      <span>Paid: <strong style={{ color: '#059669' }}>₹{Number(exp.totals.paid || 0).toLocaleString('en-IN')}</strong></span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '18px', paddingTop: '16px', borderTop: '1px solid var(--border-color, #e5e7eb)' }}>
            <button
              type="button"
              onClick={clearLocalStorageHistory}
              className="btn btn-danger"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}
              disabled={localExports.length === 0}
            >
              <Trash2 size={14} /> Clear History
            </button>
            <button
              type="button"
              onClick={() => setIsLocalStorageModalOpen(false)}
              className="btn btn-secondary"
            >
              Close
            </button>
          </div>
        </div>
      </Modal>
      <PdfPreviewModal
        isOpen={!!pdfHtml}
        title={pdfTitle}
        html={pdfHtml}
        onClose={() => setPdfHtml(null)}
      />
    </div>
  );
};
