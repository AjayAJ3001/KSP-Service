import React, { useState, useEffect, useCallback } from 'react';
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
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  Building2,
  Plus,
  Search,
  CheckCircle,
  XCircle,
  X,
  Phone,
  MapPin,
  User,
  Edit2,
  Trash2,
  RefreshCw,
  Printer,
  Download,
  Navigation,
} from 'lucide-react-native';
import { shareMastersPdf, downloadMastersPdf } from '../../utils/pdfGenerator';
import { PdfExportButtons } from '../../components/PdfExportButtons';
import { adminPartyService, adminRouteService } from '../../services/adminService';
import { Party } from '../../types';
import { PartyUnitsManager } from '../../components/PartyUnitsManager';
import { COLORS, SPACING, RADIUS, SHADOWS } from '../../constants/theme';
import { DetailsSheet } from '../../components/DetailsSheet';
import { ViewChip } from '../../components/ViewChip';

export const AdminPartiesScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [parties, setParties] = useState<Party[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState<'share' | 'download' | null>(null);

  // Add / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [viewParty, setViewParty] = useState<Party | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form Fields
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [address, setAddress] = useState('');

  // Active unit names per party, shown on each party card.
  const [unitsByParty, setUnitsByParty] = useState<Record<number, string[]>>({});

  const loadUnitNames = useCallback(async () => {
    try {
      const res = await adminRouteService.getRoutes({ limit: 1000, status: 'ACTIVE' });
      const map: Record<number, string[]> = {};
      (res.data.items || []).forEach((r) => {
        if (!r.party_id) return;
        (map[r.party_id] = map[r.party_id] || []).push(r.to_location);
      });
      setUnitsByParty(map);
    } catch {
      // Card unit names are only a summary; the edit form loads the full list.
    }
  }, []);

  // "Add" asks what to add; "Unit" opens a party picker + unit form.
  const [isChooserOpen, setIsChooserOpen] = useState(false);
  const [isAddUnitOpen, setIsAddUnitOpen] = useState(false);
  const [unitPartyId, setUnitPartyId] = useState<number | null>(null);

  const openAddUnit = (partyId: number | null = null) => {
    setIsChooserOpen(false);
    if (parties.length === 0) return Alert.alert('No parties', 'Add a party first, then add its units.');
    setUnitPartyId(partyId);
    setIsAddUnitOpen(true);
  };

  const loadParties = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await adminPartyService.getParties({ limit: 100 });
      setParties(res.data.items || []);
    } catch (err: any) {
      console.error('Failed to load parties', err);
      Alert.alert('Error', err.message || 'Could not fetch parties.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadParties();
    loadUnitNames();
  }, [loadParties, loadUnitNames]);

  const filteredParties = parties.filter((p) => {
    if (search) {
      const q = search.toLowerCase();
      const matchName = p.name.toLowerCase().includes(q);
      const matchContact = p.contact_person && p.contact_person.toLowerCase().includes(q);
      const matchPhone = p.mobile_number && p.mobile_number.includes(q);
      if (!matchName && !matchContact && !matchPhone) return false;
    }
    if (statusFilter && p.status !== statusFilter) return false;
    return true;
  });

  const openAddModal = () => {
    setEditingParty(null);
    setName('');
    setContactPerson('');
    setMobileNumber('');
    setAddress('');
    setIsModalOpen(true);
  };

  const openEditModal = (p: Party) => {
    setEditingParty(p);
    setName(p.name);
    setContactPerson(p.contact_person || '');
    setMobileNumber(p.mobile_number || '');
    setAddress(p.address || '');
    setIsModalOpen(true);
  };

  const handleSaveParty = async () => {
    if (!name.trim()) {
      Alert.alert('Required', 'Party Name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      const payload: Partial<Party> = {
        name: name.trim(),
        contact_person: contactPerson.trim() || undefined,
        mobile_number: mobileNumber.trim() || undefined,
        address: address.trim() || undefined,
      };

      if (editingParty) {
        await adminPartyService.updateParty(editingParty.id, payload);
        Alert.alert('Updated', 'Party details updated.');
      } else {
        await adminPartyService.createParty(payload);
        Alert.alert('Created', `Party ${name} created. Use Add → Unit to add its units.`);
      }

      setIsModalOpen(false);
      loadParties();
      loadUnitNames();
    } catch (e: any) {
      Alert.alert('Save Failed', e.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = (p: Party) => {
    const nextStatus = p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    Alert.alert('Status Change', `Mark party ${p.name} as ${nextStatus}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Confirm',
        onPress: async () => {
          try {
            await adminPartyService.updateStatus(p.id, nextStatus);
            loadParties();
          } catch (e: any) {
            Alert.alert('Error', e.message);
          }
        },
      },
    ]);
  };

  const handleDeleteParty = (p: Party) => {
    Alert.alert('Delete Party', `Are you sure you want to delete party "${p.name}"? This action cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminPartyService.deleteParty(p.id);
            Alert.alert('Deleted', `Party ${p.name} deleted.`);
            loadParties();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  const handleSharePdf = async () => {
    try {
      setPdfLoading('share');
      await shareMastersPdf({
        tab: 'PARTIES',
        tabLabel: 'Parties Directory',
        parties: filteredParties,
      });
    } catch (err: any) {
      Alert.alert('Share Error', err.message || 'Failed to share parties directory.');
    } finally {
      setPdfLoading(null);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      setPdfLoading('download');
      const result = await downloadMastersPdf({
        tab: 'PARTIES',
        tabLabel: 'Parties Directory',
        parties: filteredParties,
      });
      if (result.success && result.savedDirectly) {
        Alert.alert('PDF Saved', `Parties directory saved:\n${result.filename}`);
      }
    } catch (err: any) {
      console.error('Download parties PDF failed', err);
      Alert.alert('Download Error', err.message || 'Failed to download PDF.');
    } finally {
      setPdfLoading(null);
    }
  };

  return (
    <View style={styles.container}>
      {/* Search Header */}
      <View style={styles.headerSection}>
        <View style={styles.searchRow}>
          <View style={styles.searchBar}>
            <Search size={16} color={COLORS.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search party by name, contact, phone..."
              value={search}
              onChangeText={setSearch}
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')}>
                <X size={16} color={COLORS.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <PdfExportButtons
            compact
            loading={pdfLoading}
            disabled={isLoading}
            onShare={handleSharePdf}
            onDownload={handleDownloadPdf}
          />

          <TouchableOpacity style={styles.addBtn} onPress={() => setIsChooserOpen(true)}>
            <Plus size={16} color={COLORS.white} />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        </View>

        {/* Status Filters */}
        <View style={styles.filterRow}>
          {['', 'ACTIVE', 'INACTIVE'].map((s) => (
            <TouchableOpacity
              key={s}
              style={[styles.pill, statusFilter === s && styles.pillActive]}
              onPress={() => setStatusFilter(s)}
            >
              <Text style={[styles.pillText, statusFilter === s && styles.pillTextActive]}>
                {s === '' ? 'All Parties' : s}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* List */}
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.centerText}>Loading Parties...</Text>
        </View>
      ) : filteredParties.length === 0 ? (
        <View style={styles.centerBox}>
          <Building2 size={40} color={COLORS.textLight} />
          <Text style={styles.centerText}>No parties found</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.listContainer}>
          {filteredParties.map((p) => {
            const isActive = p.status === 'ACTIVE';
            return (
              <View key={p.id} style={styles.partyCard}>
                <View style={styles.cardHeader}>
                  <View style={styles.partyTag}>
                    <Building2 size={16} color={COLORS.primary} />
                    <Text style={styles.partyName}>{p.name}</Text>
                  </View>
                  <View style={styles.headerRight}>
                    <View style={[styles.statusBadge, isActive ? styles.statusActive : styles.statusInactive]}>
                      <Text style={[styles.statusText, isActive ? styles.statusActiveText : styles.statusInactiveText]}>
                        {p.status}
                      </Text>
                    </View>
                    <TouchableOpacity style={styles.editBtn} onPress={() => openEditModal(p)}>
                      <Edit2 size={14} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.editBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteParty(p)}>
                      <Trash2 size={14} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Details */}
                <View style={styles.infoRow}>
                  {p.contact_person ? (
                    <View style={styles.infoItem}>
                      <User size={12} color={COLORS.textMuted} />
                      <Text style={styles.infoText}>{p.contact_person}</Text>
                    </View>
                  ) : null}
                  {p.mobile_number ? (
                    <View style={styles.infoItem}>
                      <Phone size={12} color={COLORS.textMuted} />
                      <Text style={styles.infoText}>{p.mobile_number}</Text>
                    </View>
                  ) : null}
                </View>

                {p.address ? (
                  <View style={styles.addressRow}>
                    <MapPin size={12} color={COLORS.textLight} />
                    <Text style={styles.addressText} numberOfLines={2}>{p.address}</Text>
                  </View>
                ) : null}

                <View style={styles.unitsLine}>
                  <Navigation size={12} color="#1d4ed8" />
                  <Text style={styles.unitsLineText} numberOfLines={2}>
                    {unitsByParty[p.id]?.length ? `Units: ${unitsByParty[p.id].join(', ')}` : 'No units yet'}
                  </Text>
                </View>

                {/* Actions */}
                <View style={styles.cardActions}>
                  <ViewChip compact onPress={() => setViewParty(p)} />
                  <TouchableOpacity style={[styles.toggleBtn, styles.unitsBtn]} onPress={() => openAddUnit(p.id)}>
                    <Navigation size={12} color="#1d4ed8" />
                    <Text style={[styles.toggleBtnText, { color: '#1d4ed8' }]}>Edit Units</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.toggleBtn, { backgroundColor: isActive ? '#fef2f2' : '#ecfdf5' }]}
                    onPress={() => handleToggleStatus(p)}
                  >
                    <Text style={[styles.toggleBtnText, { color: isActive ? '#dc2626' : '#16a34a' }]}>
                      {isActive ? 'Mark Inactive' : 'Mark Active'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* Add / Edit Modal */}
      <Modal
        visible={isModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsModalOpen(false)}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingParty ? `Edit ${editingParty.name}` : 'Register New Party'}
              </Text>
              <TouchableOpacity onPress={() => setIsModalOpen(false)}>
                <X size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Party / Company Name *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="e.g. ABC Cement Agencies"
            />

            <Text style={styles.label}>Contact Person Name</Text>
            <TextInput
              style={styles.input}
              value={contactPerson}
              onChangeText={setContactPerson}
              placeholder="e.g. Suresh Kumar"
            />

            <Text style={styles.label}>Mobile Phone Number</Text>
            <TextInput
              style={styles.input}
              value={mobileNumber}
              onChangeText={setMobileNumber}
              placeholder="9876543210"
              keyboardType="phone-pad"
            />

            <Text style={styles.label}>Office / Delivery Address</Text>
            <TextInput
              style={[styles.input, { height: 70, textAlignVertical: 'top' }]}
              value={address}
              onChangeText={setAddress}
              placeholder="Full address..."
              multiline
            />

            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsModalOpen(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveParty} disabled={isSubmitting}>
                {isSubmitting ? (
                  <ActivityIndicator size="small" color={COLORS.white} />
                ) : (
                  <Text style={styles.saveBtnText}>Save Party</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      {/* Add: choose Party or Unit */}
      <Modal visible={isChooserOpen} transparent animationType="fade" onRequestClose={() => setIsChooserOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>What do you want to add?</Text>
              <TouchableOpacity onPress={() => setIsChooserOpen(false)}>
                <X size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={styles.choiceBtn}
              onPress={() => {
                setIsChooserOpen(false);
                openAddModal();
              }}
            >
              <Building2 size={20} color={COLORS.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.choiceTitle}>Party</Text>
                <Text style={styles.choiceSub}>Register a new party / company</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.choiceBtn} onPress={() => openAddUnit()}>
              <Navigation size={20} color="#1d4ed8" />
              <View style={{ flex: 1 }}>
                <Text style={styles.choiceTitle}>Unit</Text>
                <Text style={styles.choiceSub}>Pick a party and add its unit</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Add Unit: pick party, then add units for it */}
      <Modal visible={isAddUnitOpen} transparent animationType="slide" onRequestClose={() => setIsAddUnitOpen(false)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Units</Text>
              <TouchableOpacity onPress={() => setIsAddUnitOpen(false)}>
                <X size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyContent} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Select Party *</Text>
              <View style={styles.partyChipWrap}>
                {parties
                  .filter((p) => p.status === 'ACTIVE' || p.id === unitPartyId)
                  .map((p) => (
                    <TouchableOpacity
                      key={p.id}
                      style={[styles.partyChip, unitPartyId === p.id && styles.partyChipActive]}
                      onPress={() => setUnitPartyId(p.id)}
                    >
                      <Text style={[styles.partyChipText, unitPartyId === p.id && styles.partyChipTextActive]}>{p.name}</Text>
                    </TouchableOpacity>
                  ))}
              </View>
              {(() => {
                const party = parties.find((p) => p.id === unitPartyId);
                return party ? (
                  <PartyUnitsManager key={party.id} party={party} onChanged={loadUnitNames} />
                ) : (
                  <Text style={styles.unitHint}>Select the party first. Its units will show here and you can add new ones.</Text>
                );
              })()}
            </ScrollView>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsAddUnitOpen(false)}>
                <Text style={styles.cancelBtnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <DetailsSheet
        visible={!!viewParty}
        title={viewParty ? viewParty.name : 'Party details'}
        rows={viewParty ? [
          { label: 'Name', value: viewParty.name },
          { label: 'Contact', value: viewParty.contact_person || '—' },
          { label: 'Mobile', value: viewParty.mobile_number || '—' },
          { label: 'Address', value: viewParty.address || '—' },
          { label: 'Status', value: viewParty.status },
        ] : []}
        onClose={() => setViewParty(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  headerSection: {
    backgroundColor: COLORS.white,
    padding: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  searchRow: { flexWrap: 'wrap', justifyContent: 'flex-end', rowGap: 8,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  searchBar: { minWidth: '100%',
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
  },
  addBtnText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '800',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
    backgroundColor: '#f1f5f9',
  },
  pillActive: {
    backgroundColor: COLORS.primary,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  pillTextActive: {
    color: COLORS.white,
  },
  listContainer: {
    padding: SPACING.md,
    gap: 8,
    paddingBottom: 28,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  centerText: {
    marginTop: 10,
    fontSize: 13,
    color: COLORS.textMuted,
  },
  partyCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  partyTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  partyName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  statusActive: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  statusInactive: {
    backgroundColor: '#fef2f2',
    borderColor: '#fca5a5',
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  statusActiveText: {
    color: '#047857',
  },
  statusInactiveText: {
    color: '#b91c1c',
  },
  editBtn: {
    padding: 6,
    backgroundColor: '#eff6ff',
    borderRadius: RADIUS.sm,
  },
  infoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginVertical: 4,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  infoText: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    marginTop: 4,
  },
  addressText: {
    fontSize: 11,
    color: COLORS.textLight,
    flex: 1,
  },
  cardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 6,
  },
  toggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
  },
  toggleBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  choiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginTop: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    backgroundColor: '#f8fafc',
  },
  choiceTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  choiceSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  partyChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  partyChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  partyChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  partyChipText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  partyChipTextActive: { color: COLORS.white },
  unitsLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    marginTop: 6,
  },
  unitsLineText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#1d4ed8',
  },
  unitsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  unitsSectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  pendingName: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  pendingSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  addUnitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1d4ed8',
    paddingHorizontal: 12,
    borderRadius: RADIUS.md,
  },
  addUnitBtnText: { fontSize: 12, fontWeight: '800', color: COLORS.white },
  unitsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#eff6ff',
  },
  unitHint: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginBottom: 8,
  },
  unitEmpty: {
    fontSize: 12,
    color: COLORS.textLight,
    paddingVertical: 10,
    textAlign: 'center',
  },
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  unitName: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
  },
  unitSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    width: '100%',
    maxHeight: '90%',
    ...SHADOWS.lg,
  },
  modalBody: {
    flexGrow: 0,
    flexShrink: 1,
  },
  modalBodyContent: {
    paddingBottom: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 4,
    marginTop: 8,
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
    color: COLORS.text,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    backgroundColor: '#f1f5f9',
  },
  cancelBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  saveBtn: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  saveBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.white,
  },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: RADIUS.md,
  },
  printBtn: {
    backgroundColor: '#0284c7',
  },
  downloadBtn: {
    backgroundColor: '#059669',
  },
  pdfBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.white,
  },
});
