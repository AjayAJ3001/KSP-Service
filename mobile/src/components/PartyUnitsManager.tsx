import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Alert } from 'react-native';
import { Edit2 } from 'lucide-react-native';
import { adminRouteService } from '../services/adminService';
import { Party, Route } from '../types';
import { COLORS, RADIUS } from '../constants/theme';

/**
 * Units (delivery destinations) of one party.
 *
 * Stored on the server as a route linked to the party (that is what New Trip lists
 * under "Unit (Destination)"), but the admin only sees and types the unit name and rate.
 * The loading place is filled with the base, same default as the web admin.
 */
export const DEFAULT_UNIT_FROM = 'Erode';

export const PartyUnitsManager: React.FC<{ party: Party; onChanged?: () => void }> = ({ party, onChanged }) => {
  const [units, setUnits] = useState<Route[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Route | null>(null);
  const [unitName, setUnitName] = useState('');
  const [unitRate, setUnitRate] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminRouteService.getRoutes({ party_id: party.id, limit: 100 });
      setUnits(res.data.items || []);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Could not load units for this party.');
    } finally {
      setLoading(false);
    }
  }, [party.id]);

  const resetForm = () => {
    setEditing(null);
    setUnitName('');
    setUnitRate('');
  };

  useEffect(() => {
    resetForm();
    setUnits([]);
    load();
  }, [load]);

  const startEdit = (r: Route) => {
    setEditing(r);
    setUnitName(r.to_location || '');
    setUnitRate(r.rate_per_unit !== undefined && r.rate_per_unit !== null ? String(r.rate_per_unit) : '');
  };

  const handleSave = async () => {
    const name = unitName.trim();
    if (!name) return Alert.alert('Required', 'Unit name is required.');
    const rate = unitRate.trim() ? parseFloat(unitRate) : NaN;
    if (unitRate.trim() && (!Number.isFinite(rate) || rate < 0)) {
      return Alert.alert('Invalid rate', 'Enter a valid freight rate.');
    }
    const duplicate = units.find(
      (r) => r.id !== editing?.id && r.to_location.trim().toLowerCase() === name.toLowerCase()
    );
    if (duplicate) return Alert.alert('Already added', `${party.name} already has the unit "${duplicate.to_location}".`);
    try {
      setSaving(true);
      const payload = {
        from_location: editing?.from_location || DEFAULT_UNIT_FROM,
        to_location: name,
        party_id: party.id,
        rate_per_unit: Number.isFinite(rate) ? rate : undefined,
      };
      if (editing) await adminRouteService.updateRoute(editing.id, payload);
      else await adminRouteService.createRoute(payload);
      resetForm();
      await load();
      onChanged?.();
    } catch (e: any) {
      Alert.alert('Save Failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  // Turn off/on instead of delete: deleting on the server also deletes the unit's trips.
  const handleToggle = (r: Route) => {
    const next = r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    Alert.alert(
      next === 'INACTIVE' ? 'Turn off unit' : 'Turn on unit',
      next === 'INACTIVE'
        ? `Hide "${r.to_location}" from New Trip for ${party.name}? Old trips are kept.`
        : `Show "${r.to_location}" again in New Trip for ${party.name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await adminRouteService.updateRoute(r.id, { status: next });
              await load();
              onChanged?.();
            } catch (e: any) {
              Alert.alert('Error', e.message);
            }
          },
        },
      ]
    );
  };

  return (
    <View>
      {/* Add / edit form first, so it is always reachable */}
      <View style={styles.formBox}>
        <Text style={styles.formTitle}>{editing ? `Edit unit: ${editing.to_location}` : `Add unit for ${party.name}`}</Text>
        <Text style={styles.label}>Unit Name *</Text>
        <TextInput style={styles.input} value={unitName} onChangeText={setUnitName} placeholder="e.g. Unit 2 - Namakkal" />
        <Text style={styles.label}>Freight Rate per Ton (₹)</Text>
        <TextInput style={styles.input} value={unitRate} onChangeText={setUnitRate} placeholder="0.00" keyboardType="numeric" />
        <View style={styles.formActions}>
          {editing ? (
            <TouchableOpacity style={styles.cancelBtn} onPress={resetForm}>
              <Text style={styles.cancelBtnText}>Cancel edit</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.saveBtn} onPress={handleSave} disabled={saving}>
            {saving ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Text style={styles.saveBtnText}>{editing ? 'Save Unit' : 'Add Unit'}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <Text style={styles.listTitle}>Units of {party.name} ({units.length})</Text>
      {loading ? (
        <ActivityIndicator size="small" color={COLORS.accent} style={{ marginVertical: 12 }} />
      ) : units.length === 0 ? (
        <Text style={styles.empty}>No units added for this party yet.</Text>
      ) : (
        units.map((r) => {
          const on = r.status === 'ACTIVE';
          return (
            <View key={r.id} style={[styles.row, !on && { opacity: 0.55 }]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.unitName}>{r.to_location}{on ? '' : '  (off)'}</Text>
                <Text style={styles.unitSub}>
                  {r.rate_per_unit ? `₹${Number(r.rate_per_unit).toLocaleString('en-IN')}/ton` : 'No rate set'}
                </Text>
              </View>
              <TouchableOpacity style={styles.editBtn} onPress={() => startEdit(r)}>
                <Edit2 size={14} color="#2563eb" />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.toggleBtn, { backgroundColor: on ? '#fef2f2' : '#ecfdf5' }]}
                onPress={() => handleToggle(r)}
              >
                <Text style={[styles.toggleText, { color: on ? '#dc2626' : '#16a34a' }]}>{on ? 'Turn off' : 'Turn on'}</Text>
              </TouchableOpacity>
            </View>
          );
        })
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  formBox: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: 12,
    marginBottom: 12,
  },
  formTitle: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  label: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted, marginBottom: 4, marginTop: 8 },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    color: COLORS.text,
  },
  formActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12 },
  cancelBtn: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: RADIUS.md, backgroundColor: '#f1f5f9' },
  cancelBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  saveBtn: { paddingVertical: 8, paddingHorizontal: 18, borderRadius: RADIUS.md, backgroundColor: COLORS.primary, minWidth: 90, alignItems: 'center' },
  saveBtnText: { fontSize: 12, fontWeight: '800', color: COLORS.white },
  listTitle: { fontSize: 12, fontWeight: '800', color: COLORS.textMuted, marginBottom: 4 },
  empty: { fontSize: 12, color: COLORS.textLight, paddingVertical: 10, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  unitName: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  unitSub: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  editBtn: { padding: 6, backgroundColor: '#eff6ff', borderRadius: RADIUS.sm },
  toggleBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADIUS.sm },
  toggleText: { fontSize: 11, fontWeight: '700' },
});
