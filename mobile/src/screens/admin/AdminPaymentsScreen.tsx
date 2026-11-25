import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  FlatList,
} from 'react-native';
import {
  CreditCard,
  Search,
  Truck,
  Building2,
  X,
  ChevronDown,
  Check,
  RotateCcw,
  Calendar,
  Share2,
  Download,
  Printer,
  Trash2,
} from 'lucide-react-native';
import { adminTripService, adminOwnerService, adminVehicleService, adminPaymentService } from '../../services/adminService';
import { useAuth } from '../../context/AuthContext';
import { Trip, Owner, Vehicle, TripPayment } from '../../types';
import { COLORS, SPACING, RADIUS, SHADOWS } from '../../constants/theme';
import { formatDateDMY } from '../../utils/dateUtils';
import { DatePickerModal, toDisplayDate } from '../../components/DatePickerModal';
import { shareTripPdf, downloadTripPdf, printTripPdf } from '../../utils/pdfGenerator';
import { PdfExportButtons } from '../../components/PdfExportButtons';
import { DetailsSheet } from '../../components/DetailsSheet';
import { ViewChip } from '../../components/ViewChip';

type StatusFilter = 'ALL' | 'PENDING' | 'PAYMENT_PENDING' | 'PARTIALLY_PAID' | 'SETTLED';

const formatCurrency = (val: number | string) => {
  const num = parseFloat(String(val)) || 0;
  return `₹${Math.round(num).toLocaleString('en-IN')}`;
};

export const AdminPaymentsScreen: React.FC<{ navigation: any; route?: any }> = ({ navigation, route }) => {
  const { user } = useAuth();
  const isOwnerUser = user?.role === 'OWNER';
  const [trips, setTrips] = useState<Trip[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(route?.params?.initialStatus || 'ALL');
  const [ownerFilter, setOwnerFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [pickerModalType, setPickerModalType] = useState<'owner' | 'vehicle' | null>(null);
  const [modalSearch, setModalSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [datePickerTarget, setDatePickerTarget] = useState<'from' | 'to' | 'payment' | null>(null);
  const [pdfLoading, setPdfLoading] = useState<string | null>(null);
  const [viewTrip, setViewTrip] = useState<Trip | null>(null);

  // Payment Recording Modal
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  const [receivedAmount, setReceivedAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Payment History Modal
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [paymentsList, setPaymentsList] = useState<TripPayment[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);

  const availableVehicles = useMemo(() => {
    if (!ownerFilter) return vehicles;
    return vehicles.filter((v) => String(v.owner_id) === String(ownerFilter));
  }, [vehicles, ownerFilter]);

  const loadLookups = useCallback(async () => {
    try {
      const [oRes, vRes] = await Promise.all([
        adminOwnerService.getOwners({ limit: 200 }),
        adminVehicleService.getVehicles({ limit: 500 }),
      ]);
      setOwners(oRes.data.items || []);
      setVehicles(vRes.data.items || []);
    } catch {
      // lookups are optional
    }
  }, []);

  const loadTrips = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await adminTripService.getTrips({
        limit: statusFilter === 'PENDING' ? 200 : 100,
        status: statusFilter === 'ALL' || statusFilter === 'PENDING' ? undefined : statusFilter,
        owner_id: ownerFilter || undefined,
        vehicle_id: vehicleFilter || undefined,
        from_date: fromDate.trim() || undefined,
        to_date: toDate.trim() || undefined,
      });
      setTrips(res.data.items || []);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not fetch party payments.');
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, ownerFilter, vehicleFilter, fromDate, toDate]);

  useEffect(() => {
    if (route?.params?.initialStatus) {
      setStatusFilter(route.params.initialStatus);
    }
  }, [route?.params?.initialStatus]);

  useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const filteredTrips = trips.filter((t) => {
    if (statusFilter === 'PENDING' && t.status !== 'PAYMENT_PENDING' && t.status !== 'PARTIALLY_PAID') {
      return false;
    }
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      t.lorry_number?.toLowerCase().includes(q) ||
      t.party_name?.toLowerCase().includes(q) ||
      t.driver_name?.toLowerCase().includes(q)
    );
  });

  const hasActiveFilters = Boolean(search || statusFilter !== 'ALL' || ownerFilter || vehicleFilter || fromDate || toDate);

  const handlePrintTrip = async (t: Trip) => {
    try {
      setPdfLoading(`print_${t.id}`);
      await printTripPdf(t, { hideAdvance: true });
    } catch (err: any) {
      Alert.alert('Print Error', err.message || 'Could not print trip PDF.');
    } finally {
      setPdfLoading(null);
    }
  };

  const handleShareTrip = async (t: Trip) => {
    try {
      setPdfLoading(`share_${t.id}`);
      await shareTripPdf(t, { hideAdvance: true });
    } catch (err: any) {
      Alert.alert('Share Error', err.message || 'Could not share trip PDF.');
    } finally {
      setPdfLoading(null);
    }
  };

  const handleDownloadTrip = async (t: Trip) => {
    try {
      setPdfLoading(`download_${t.id}`);
      const result = await downloadTripPdf(t, { hideAdvance: true });
      if (result.savedDirectly) {
        Alert.alert('Download Successful', `Trip PDF saved as:\n${result.filename}`);
      }
    } catch (err: any) {
      Alert.alert('Download Error', err.message || 'Could not download trip PDF.');
    } finally {
      setPdfLoading(null);
    }
  };

  const openPaymentModal = (trip: Trip) => {
    setSelectedTrip(trip);
    setReceivedAmount(String(trip.balance_due ?? trip.total_freight));
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setNotes('');
    setFormError('');
    setIsPaymentModalOpen(true);
  };

  const calculatePreviewBalance = () => {
    if (!selectedTrip) return 0;
    const currentBalance = parseFloat(String(selectedTrip.balance_due ?? selectedTrip.total_freight)) || 0;
    const paid = parseFloat(receivedAmount) || 0;
    return Math.max(0, currentBalance - paid);
  };

  const handlePaymentSubmit = async () => {
    if (!selectedTrip) return;

    const amount = parseFloat(receivedAmount);
    if (isNaN(amount) || amount <= 0) {
      setFormError('Please enter a valid received payment amount > 0.');
      return;
    }

    const currentBalance = parseFloat(String(selectedTrip.balance_due ?? selectedTrip.total_freight)) || 0;
    if (amount > currentBalance + 0.01) {
      setFormError(`Payment amount cannot exceed balance due of ₹${currentBalance.toFixed(2)}.`);
      return;
    }

    try {
      setIsSubmitting(true);
      setFormError('');
      await adminPaymentService.addPayment(selectedTrip.id, {
        received_amount: amount,
        payment_date: paymentDate,
        notes: notes.trim() || undefined,
      });

      setIsPaymentModalOpen(false);
      setSelectedTrip(null);
      loadTrips();
    } catch (err: any) {
      setFormError(err.message || 'Failed to record payment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openHistoryModal = async (trip: Trip) => {
    setSelectedTrip(trip);
    setIsHistoryModalOpen(true);
    setIsHistoryLoading(true);
    try {
      const res = await adminPaymentService.getTripPayments(trip.id);
      setPaymentsList(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to load payment history.');
      setPaymentsList([]);
    } finally {
      setIsHistoryLoading(false);
    }
  };

  const handleDeletePayment = (paymentId: number) => {
    Alert.alert(
      'Delete Payment',
      'Are you sure you want to delete this payment receipt?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await adminPaymentService.deletePayment(paymentId);
              if (selectedTrip) {
                const res = await adminPaymentService.getTripPayments(selectedTrip.id);
                setPaymentsList(Array.isArray(res.data) ? res.data : []);
              }
              loadTrips();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Failed to delete payment receipt.');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerSection}>
        <View style={styles.searchBar}>
          <Search size={14} color={COLORS.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search party, truck, driver..."
            placeholderTextColor={COLORS.textMuted}
            value={search}
            onChangeText={setSearch}
          />
          {hasActiveFilters ? (
            <TouchableOpacity
              onPress={() => {
                setSearch('');
                setStatusFilter('ALL');
                setOwnerFilter('');
                setVehicleFilter('');
                setFromDate('');
                setToDate('');
              }}
            >
              <RotateCcw size={14} color="#dc2626" />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
          {(['ALL', 'PENDING', 'PAYMENT_PENDING', 'PARTIALLY_PAID', 'SETTLED'] as StatusFilter[]).map((s) => (
            <TouchableOpacity
              key={s}
              style={[styles.chip, statusFilter === s && styles.chipActive]}
              onPress={() => setStatusFilter(s)}
            >
              <Text style={[styles.chipText, statusFilter === s && styles.chipTextActive]}>
                {s === 'ALL' ? 'All' : s === 'PENDING' ? 'Pending' : s.replace('_', ' ')}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.filterRow}>
          <TouchableOpacity style={styles.dropdownBtn} onPress={() => setPickerModalType('owner')}>
            <Building2 size={14} color="#7c3aed" />
            <Text style={styles.dropdownText} numberOfLines={1}>
              {owners.find((o) => String(o.id) === ownerFilter)?.name || 'My Owners'}
            </Text>
            <ChevronDown size={14} color={COLORS.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.dropdownBtn} onPress={() => setPickerModalType('vehicle')}>
            <Truck size={14} color={COLORS.primary} />
            <Text style={styles.dropdownText} numberOfLines={1}>
              {vehicles.find((v) => String(v.id) === vehicleFilter)?.lorry_number || 'My Trucks'}
            </Text>
            <ChevronDown size={14} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>

        <View style={styles.dateRangeRow}>
          <Calendar size={12} color={COLORS.textMuted} />
          <TouchableOpacity onPress={() => setDatePickerTarget('from')}>
            <Text style={styles.datePickerBtnText}>{fromDate ? toDisplayDate(fromDate) : 'From'}</Text>
          </TouchableOpacity>
          <Text style={styles.datePickerBtnText}>–</Text>
          <TouchableOpacity onPress={() => setDatePickerTarget('to')}>
            <Text style={styles.datePickerBtnText}>{toDate ? toDisplayDate(toDate) : 'To'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.accent} />
        </View>
      ) : filteredTrips.length === 0 ? (
        <View style={styles.centerBox}>
          <CreditCard size={40} color={COLORS.textLight} />
          <Text style={styles.centerText}>No party payments found</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.listContainer}>
          {filteredTrips.map((t) => (
            <View key={t.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.lorryText}>{t.lorry_number}</Text>
                <Text style={styles.statusText}>{t.status}</Text>
              </View>
              <Text style={styles.partyText}>{t.party_name}</Text>
              <Text style={styles.metaText}>
                {formatDateDMY(t.trip_date)} • {t.driver_name || 'No driver'}
              </Text>
              <View style={styles.metricsGrid}>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Freight</Text>
                  <Text style={styles.metricVal}>{formatCurrency(t.total_freight)}</Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Received</Text>
                  <Text style={[styles.metricVal, { color: '#10b981' }]}>{formatCurrency(t.total_received || 0)}</Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Balance</Text>
                  <Text style={[styles.metricVal, { color: '#ef4444' }]}>{formatCurrency(t.balance_due || 0)}</Text>
                </View>
              </View>
              <View style={styles.cardActions}>
                <ViewChip compact onPress={() => setViewTrip(t)} />
                {(t.balance_due ?? t.total_freight) > 0 && t.status !== 'CANCELLED' ? (
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.collectBtn]}
                    onPress={() => openPaymentModal(t)}
                  >
                    <CreditCard size={13} color={COLORS.white} />
                    <Text style={[styles.actionBtnText, { color: COLORS.white }]}>Collect</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={[styles.actionBtn, styles.historyBtn]}
                  onPress={() => handlePrintTrip(t)}
                  disabled={!!pdfLoading}
                >
                  {pdfLoading === `print_${t.id}` ? (
                    <ActivityIndicator size="small" color={COLORS.text} />
                  ) : (
                    <Printer size={13} color={COLORS.text} />
                  )}
                  <Text style={[styles.actionBtnText, { color: COLORS.text }]}>Print</Text>
                </TouchableOpacity>
              </View>
              <PdfExportButtons
                compact
                loading={pdfLoading?.includes(String(t.id)) ? pdfLoading : null}
                disabled={!!pdfLoading}
                onShare={() => handleShareTrip(t)}
                onDownload={() => handleDownloadTrip(t)}
              />
            </View>
          ))}
        </ScrollView>
      )}

      <Modal visible={pickerModalType !== null} animationType="slide" transparent onRequestClose={() => setPickerModalType(null)}>
        <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={() => setPickerModalType(null)}>
          <View style={styles.modalContent} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{pickerModalType === 'owner' ? 'Select Owner' : 'Select Truck'}</Text>
              <TouchableOpacity onPress={() => setPickerModalType(null)}>
                <X size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            {((pickerModalType === 'owner' && owners.length > 4) || (pickerModalType === 'vehicle' && availableVehicles.length > 4)) && (
              <View style={styles.searchBar}>
                <Search size={14} color={COLORS.textMuted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search..."
                  value={modalSearch}
                  onChangeText={setModalSearch}
                />
              </View>
            )}
            <FlatList
              data={
                pickerModalType === 'owner'
                  ? [
                      ...(isOwnerUser ? [] : [{ id: '', name: 'All Owners' }]),
                      ...owners.filter((o) => o.name.toLowerCase().includes(modalSearch.toLowerCase())),
                    ]
                  : [
                      { id: '', lorry_number: isOwnerUser ? 'My Trucks' : 'All Trucks' },
                      ...availableVehicles.filter((v) => v.lorry_number.toLowerCase().includes(modalSearch.toLowerCase())),
                    ]
              }
              keyExtractor={(item: any) => String(item.id)}
              renderItem={({ item }: { item: any }) => (
                <TouchableOpacity
                  style={styles.modalItem}
                  onPress={() => {
                    if (pickerModalType === 'owner') {
                      setOwnerFilter(String(item.id || ''));
                      setVehicleFilter('');
                    } else {
                      setVehicleFilter(String(item.id || ''));
                    }
                    setPickerModalType(null);
                    setModalSearch('');
                  }}
                >
                  <Text style={styles.modalItemText}>{item.name || item.lorry_number}</Text>
                  <Check size={16} color={COLORS.primary} />
                </TouchableOpacity>
              )}
            />
          </View>
        </TouchableOpacity>
      </Modal>
      <DetailsSheet
        visible={!!viewTrip}
        title={viewTrip ? `Payment — Trip #${viewTrip.id}` : 'Payment details'}
        rows={viewTrip ? [
          { label: 'Lorry', value: viewTrip.lorry_number },
          { label: 'Party', value: viewTrip.party_name },
          { label: 'Owner', value: viewTrip.owner_name || '—' },
          { label: 'Driver', value: viewTrip.driver_name || '—' },
          { label: 'Date', value: viewTrip.trip_date ? formatDateDMY(viewTrip.trip_date) : '—' },
          { label: 'Freight', value: formatCurrency(viewTrip.total_freight) },
          { label: 'Received', value: formatCurrency(viewTrip.total_received || 0) },
          { label: 'Balance due', value: formatCurrency(viewTrip.balance_due || 0) },
          { label: 'Status', value: viewTrip.status },
        ] : []}
        onClose={() => setViewTrip(null)}
      />

      {/* Record Party Payment Modal */}
      <Modal
        visible={isPaymentModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setIsPaymentModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setIsPaymentModalOpen(false)}
        >
          <View style={styles.formModalContent} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Record Payment{selectedTrip ? ` · Trip #${selectedTrip.id}` : ''}
              </Text>
              <TouchableOpacity onPress={() => setIsPaymentModalOpen(false)}>
                <X size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            {selectedTrip && (
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {formError ? (
                  <View style={styles.errorBanner}>
                    <Text style={styles.errorBannerText}>{formError}</Text>
                  </View>
                ) : null}

                <View style={styles.contextCard}>
                  <View style={styles.contextRow}>
                    <Text style={styles.contextLabel}>Party</Text>
                    <Text style={styles.contextValue}>{selectedTrip.party_name}</Text>
                  </View>
                  <View style={styles.contextRow}>
                    <Text style={styles.contextLabel}>Unit / Destination</Text>
                    <Text style={styles.contextValue}>{selectedTrip.to_location || selectedTrip.from_location || '—'}</Text>
                  </View>
                  <View style={styles.contextRow}>
                    <Text style={styles.contextLabel}>Assigned Truck</Text>
                    <Text style={styles.contextValue}>{selectedTrip.lorry_number || '—'}</Text>
                  </View>
                  {selectedTrip.owner_name ? (
                    <View style={styles.contextRow}>
                      <Text style={styles.contextLabel}>Truck Owner</Text>
                      <Text style={[styles.contextValue, { color: '#6b21a8' }]}>{selectedTrip.owner_name}</Text>
                    </View>
                  ) : null}
                  <View style={styles.contextRow}>
                    <Text style={styles.contextLabel}>Total Freight</Text>
                    <Text style={styles.contextValue}>{formatCurrency(selectedTrip.total_freight)}</Text>
                  </View>
                  <View style={styles.contextRow}>
                    <Text style={styles.contextLabel}>Already Received</Text>
                    <Text style={[styles.contextValue, { color: '#047857' }]}>
                      {formatCurrency(selectedTrip.total_received || 0)}
                    </Text>
                  </View>
                  <View style={[styles.contextRow, styles.contextDivider]}>
                    <Text style={[styles.contextLabel, { fontWeight: '800', color: COLORS.text }]}>Current Balance Due</Text>
                    <Text style={[styles.contextValue, { color: '#dc2626', fontSize: 14 }]}>
                      {formatCurrency(selectedTrip.balance_due ?? selectedTrip.total_freight)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.inputLabel}>Payment Date *</Text>
                <TouchableOpacity
                  style={styles.dateInputBtn}
                  onPress={() => setDatePickerTarget('payment')}
                >
                  <Calendar size={15} color={COLORS.primary} />
                  <Text style={styles.dateInputText}>
                    {paymentDate ? toDisplayDate(paymentDate) : 'Select date'}
                  </Text>
                </TouchableOpacity>

                <Text style={styles.inputLabel}>Received Amount (₹) *</Text>
                <TextInput
                  style={styles.textInput}
                  keyboardType="decimal-pad"
                  placeholder="Enter received payment"
                  placeholderTextColor={COLORS.textMuted}
                  value={receivedAmount}
                  onChangeText={setReceivedAmount}
                />

                <Text style={styles.inputLabel}>Payment Notes / Reference No.</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. Bank NEFT #123456 or Cash receipt"
                  placeholderTextColor={COLORS.textMuted}
                  value={notes}
                  onChangeText={setNotes}
                />

                <View style={styles.previewBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.previewLabel}>Remaining Balance After Payment</Text>
                    <Text style={styles.previewSub}>
                      {calculatePreviewBalance() === 0
                        ? 'Full Payment — Status will be SETTLED'
                        : 'Partial Payment'}
                    </Text>
                  </View>
                  <Text style={styles.previewAmount}>{formatCurrency(calculatePreviewBalance())}</Text>
                </View>

                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={[styles.footerBtn, styles.cancelBtn]}
                    onPress={() => setIsPaymentModalOpen(false)}
                    disabled={isSubmitting}
                  >
                    <Text style={styles.cancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.footerBtn, styles.confirmBtn, isSubmitting && { opacity: 0.7 }]}
                    onPress={handlePaymentSubmit}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator size="small" color={COLORS.white} />
                    ) : (
                      <Text style={styles.confirmBtnText}>Confirm Payment</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </ScrollView>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Payment History Modal */}
      <Modal
        visible={isHistoryModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setIsHistoryModalOpen(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setIsHistoryModalOpen(false)}
        >
          <View style={styles.formModalContent} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Payment History{selectedTrip ? ` · Trip #${selectedTrip.id}` : ''}
              </Text>
              <TouchableOpacity onPress={() => setIsHistoryModalOpen(false)}>
                <X size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            {selectedTrip && (
              <View style={styles.historyHeaderCard}>
                <Text style={styles.historyHeaderText}>
                  <Text style={{ color: COLORS.textMuted }}>Party: </Text>
                  {selectedTrip.party_name}
                </Text>
                <Text style={styles.historyHeaderText}>
                  <Text style={{ color: COLORS.textMuted }}>Truck: </Text>
                  {selectedTrip.lorry_number || '—'}
                </Text>
              </View>
            )}

            {isHistoryLoading ? (
              <View style={{ padding: 32, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={COLORS.accent} />
              </View>
            ) : paymentsList.length === 0 ? (
              <View style={{ padding: 28, alignItems: 'center' }}>
                <Text style={{ fontSize: 13, color: COLORS.textMuted, fontWeight: '600' }}>
                  No payments recorded yet for this trip.
                </Text>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                {paymentsList.map((p) => (
                  <View key={p.id} style={styles.historyItem}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={styles.historyAmount}>{formatCurrency(p.received_amount)}</Text>
                        <Text style={styles.historyDate}>{formatDateDMY(p.payment_date)}</Text>
                      </View>
                      <Text style={styles.historyMeta}>
                        Remaining: {formatCurrency(p.balance_due)} · By: {p.created_by_name || 'Admin'}
                      </Text>
                      {p.notes ? <Text style={styles.historyNotes}>{p.notes}</Text> : null}
                    </View>
                    {(user?.role === 'ADMIN' || user?.role === 'OWNER') ? (
                      <TouchableOpacity
                        style={styles.deleteIconBtn}
                        onPress={() => handleDeletePayment(p.id)}
                      >
                        <Trash2 size={15} color="#dc2626" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      <DatePickerModal
        visible={datePickerTarget !== null}
        value={
          datePickerTarget === 'from'
            ? fromDate
            : datePickerTarget === 'to'
            ? toDate
            : paymentDate
        }
        title={
          datePickerTarget === 'from'
            ? 'From Date'
            : datePickerTarget === 'to'
            ? 'To Date'
            : 'Payment Date'
        }
        onConfirm={(isoDate) => {
          if (datePickerTarget === 'from') setFromDate(isoDate);
          else if (datePickerTarget === 'to') setToDate(isoDate);
          else if (datePickerTarget === 'payment') setPaymentDate(isoDate);
          setDatePickerTarget(null);
        }}
        onClose={() => setDatePickerTarget(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  headerSection: { backgroundColor: COLORS.white, padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.border, gap: 8 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, paddingHorizontal: 10, paddingVertical: 7 },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.text },
  chipRow: { flexDirection: 'row' },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADIUS.full, backgroundColor: '#f1f5f9', marginRight: 6 },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted },
  chipTextActive: { color: COLORS.white },
  filterRow: { flexDirection: 'row', gap: 8 },
  dropdownBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, paddingHorizontal: 8, paddingVertical: 8, backgroundColor: '#fff' },
  dropdownText: { flex: 1, fontSize: 12, fontWeight: '700', color: COLORS.text },
  dateRangeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  datePickerBtnText: { fontSize: 12, color: COLORS.primary, fontWeight: '700' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  centerText: { marginTop: 10, fontSize: 13, color: COLORS.textMuted },
  listContainer: { padding: SPACING.md, gap: 8, paddingBottom: 28 },
  card: { backgroundColor: COLORS.white, borderRadius: RADIUS.lg, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border, ...SHADOWS.sm },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  lorryText: { fontSize: 15, fontWeight: '900', color: COLORS.text },
  statusText: { fontSize: 11, fontWeight: '800', color: '#b45309' },
  partyText: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  metaText: { fontSize: 12, color: COLORS.textMuted, marginBottom: 8 },
  metricsGrid: { flexDirection: 'row', backgroundColor: '#f8fafc', borderRadius: RADIUS.md, padding: 8, marginBottom: 8 },
  metricItem: { flex: 1, alignItems: 'center' },
  metricLabel: { fontSize: 10, color: COLORS.textMuted, fontWeight: '700' },
  metricVal: { fontSize: 12, fontWeight: '800', color: COLORS.text, marginTop: 2 },
  payBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#1d4ed8', paddingVertical: 8, borderRadius: RADIUS.md },
  payBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  collectBtn: { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
  historyBtn: { backgroundColor: '#f8fafc', borderColor: COLORS.border },
  actionBtnText: { fontSize: 12, fontWeight: '800' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: COLORS.white, borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl, padding: SPACING.md, maxHeight: '75%' },
  formModalContent: { backgroundColor: COLORS.white, borderTopLeftRadius: RADIUS.xl, borderTopRightRadius: RADIUS.xl, padding: SPACING.md, maxHeight: '88%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  modalItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  modalItemText: { fontSize: 14, fontWeight: '600', color: COLORS.text },
  errorBanner: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', borderRadius: RADIUS.md, padding: 10, marginBottom: 12 },
  errorBannerText: { color: '#b91c1c', fontSize: 12, fontWeight: '700' },
  contextCard: { backgroundColor: '#f8fafc', borderRadius: RADIUS.md, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: COLORS.border, gap: 6 },
  contextRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  contextDivider: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 6, marginTop: 2 },
  contextLabel: { fontSize: 12, color: COLORS.textMuted, fontWeight: '600' },
  contextValue: { fontSize: 12, color: COLORS.text, fontWeight: '800' },
  inputLabel: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginBottom: 5, marginTop: 8 },
  dateInputBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#f8fafc' },
  dateInputText: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  textInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.md, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13, color: COLORS.text, backgroundColor: COLORS.white },
  previewBox: { backgroundColor: '#0f172a', borderRadius: RADIUS.md, padding: 12, marginTop: 14, marginBottom: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  previewLabel: { fontSize: 10, fontWeight: '700', color: '#94a3b8', textTransform: 'uppercase' },
  previewSub: { fontSize: 11, color: '#cbd5e1', marginTop: 2 },
  previewAmount: { fontSize: 18, fontWeight: '900', color: '#10b981' },
  modalFooter: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  footerBtn: { flex: 1, paddingVertical: 11, borderRadius: RADIUS.md, alignItems: 'center', justifyContent: 'center' },
  cancelBtn: { backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: COLORS.border },
  cancelBtnText: { color: COLORS.text, fontWeight: '800', fontSize: 13 },
  confirmBtn: { backgroundColor: '#1d4ed8' },
  confirmBtnText: { color: COLORS.white, fontWeight: '800', fontSize: 13 },
  historyHeaderCard: { backgroundColor: '#f8fafc', borderRadius: RADIUS.md, padding: 10, borderWidth: 1, borderColor: COLORS.border, marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  historyHeaderText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  historyItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  historyAmount: { fontSize: 14, fontWeight: '900', color: '#047857' },
  historyDate: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted },
  historyMeta: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  historyNotes: { fontSize: 11, color: COLORS.text, marginTop: 2, fontStyle: 'italic' },
  deleteIconBtn: { padding: 8, borderRadius: RADIUS.md, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca' },
});
