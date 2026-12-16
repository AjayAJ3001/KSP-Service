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
} from 'react-native';
import {
  Sliders,
  Plus,
  Trash2,
  Edit2,
  X,
  MapPin,
  Sparkles,
  Layers,
  Scale,
  DollarSign,
  UserCheck,
  Building,
  RefreshCw,
  HandCoins,
  Calendar,
  Printer,
  Download,
  Banknote,
  Wallet,
  Truck,
  PlusCircle,
  ChevronRight,
  ChevronDown,
} from 'lucide-react-native';
import { shareMastersPdf, downloadMastersPdf, MastersPdfData } from '../../utils/pdfGenerator';
import { PdfExportButtons } from '../../components/PdfExportButtons';
import {
  adminUnitService,
  adminRouteService,
  adminCleaningExpenseRateService,
  adminUnloadingRateService,
  adminDriverBataRateService,
  adminOtherExpenseLimitService,
  adminOwnerService,
  adminPartyService,
  adminOwnerAdvanceService,
  adminUserService,
  adminTruckAdvanceService,
  adminDriverAdvanceService,
  adminDriverService,
  adminVehicleService,
} from '../../services/adminService';
import {
  Unit,
  Route,
  CleaningExpenseRate,
  UnloadingRate,
  DriverBataRate,
  OtherExpenseLimit,
  Owner,
  Party,
  OwnerAdvance,
  User,
  TruckAdvance,
  DriverAdvance,
  Driver,
  Vehicle,
} from '../../types';
import { COLORS, SPACING, RADIUS, SHADOWS } from '../../constants/theme';
import { formatDateDMY } from '../../utils/dateUtils';
import { DetailsSheet } from '../../components/DetailsSheet';
import { ViewChip } from '../../components/ViewChip';

type MasterTab =
  | 'UNITS'
  | 'ROUTES'
  | 'CLEANING'
  | 'UNLOADING'
  | 'BATA'
  | 'LIMITS'
  | 'OWNERS'
  | 'ADVANCES'
  | 'TRUCK_ADVANCES'
  | 'DRIVER_ADVANCES';

export const AdminMastersScreen: React.FC<{ navigation: any; route: any }> = ({ navigation, route }) => {
  const initial = route.params?.initialTab as MasterTab | undefined;
  const [activeTab, setActiveTab] = useState<MasterTab>(initial || 'UNITS');
  const [isLoading, setIsLoading] = useState(false);
  const [viewDetails, setViewDetails] = useState<{ title: string; rows: { label: string; value?: string | number | null }[] } | null>(null);
  const [pdfLoading, setPdfLoading] = useState<'share' | 'download' | null>(null);

  // Data states
  const [units, setUnits] = useState<Unit[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [cleaningRates, setCleaningRates] = useState<CleaningExpenseRate[]>([]);
  const [unloadingRates, setUnloadingRates] = useState<UnloadingRate[]>([]);
  const [bataRates, setBataRates] = useState<DriverBataRate[]>([]);
  const [limits, setLimits] = useState<OtherExpenseLimit[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [partiesList, setPartiesList] = useState<Party[]>([]);
  const [truckAdvances, setTruckAdvances] = useState<TruckAdvance[]>([]);
  const [driverAdvances, setDriverAdvances] = useState<DriverAdvance[]>([]);

  // Editing items
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [editingRoute, setEditingRoute] = useState<Route | null>(null);
  const [editingCleaning, setEditingCleaning] = useState<CleaningExpenseRate | null>(null);
  const [editingUnloading, setEditingUnloading] = useState<UnloadingRate | null>(null);
  const [editingBata, setEditingBata] = useState<DriverBataRate | null>(null);
  const [editingLimit, setEditingLimit] = useState<OtherExpenseLimit | null>(null);
  const [editingOwner, setEditingOwner] = useState<Owner | null>(null);

  // Form states - UNIT
  const [isUnitModalOpen, setIsUnitModalOpen] = useState(false);
  const [unitName, setUnitName] = useState('');
  const [unitAbbr, setUnitAbbr] = useState('');

  // Form states - ROUTE
  const [isRouteModalOpen, setIsRouteModalOpen] = useState(false);
  const [routeFrom, setRouteFrom] = useState('');
  const [routeTo, setRouteTo] = useState('');
  const [routeRate, setRouteRate] = useState('');
  const [routePartyId, setRoutePartyId] = useState<number | null>(null);

  // Form states - CLEANING
  const [isCleaningModalOpen, setIsCleaningModalOpen] = useState(false);
  const [cleaningUnitName, setCleaningUnitName] = useState('');
  const [cleaningCharge, setCleaningCharge] = useState('');
  const [cleaningPartyId, setCleaningPartyId] = useState<number | null>(null);
  const [cleaningPartyUnits, setCleaningPartyUnits] = useState<string[]>([]);
  const [cleaningUnitsLoading, setCleaningUnitsLoading] = useState(false);
  const [cleaningOpenSelect, setCleaningOpenSelect] = useState<'party' | 'unit' | null>(null);

  // Form states - UNLOADING
  const [isUnloadingModalOpen, setIsUnloadingModalOpen] = useState(false);
  const [unloadingPartyId, setUnloadingPartyId] = useState<number | null>(null);
  const [unloadingUnitName, setUnloadingUnitName] = useState('');
  const [unloadingUnitNumber, setUnloadingUnitNumber] = useState('');
  const [unloadingRatePerTon, setUnloadingRatePerTon] = useState('');
  const [unloadingDesc, setUnloadingDesc] = useState('');
  const [unloadingRouteId, setUnloadingRouteId] = useState<number | null>(null);
  const [unloadingPartyUnits, setUnloadingPartyUnits] = useState<Route[]>([]);
  const [unloadingUnitsLoading, setUnloadingUnitsLoading] = useState(false);
  const [unloadingOpenSelect, setUnloadingOpenSelect] = useState<'party' | 'unit' | null>(null);

  // Form states - BATA
  const [isBataModalOpen, setIsBataModalOpen] = useState(false);
  const [bataPercentage, setBataPercentage] = useState('');
  const [bataMultiplier, setBataMultiplier] = useState('');
  const [bataDesc, setBataDesc] = useState('');

  // Form states - LIMIT
  const [isLimitModalOpen, setIsLimitModalOpen] = useState(false);
  const [maxAmount, setMaxAmount] = useState('');
  const [limitDesc, setLimitDesc] = useState('');

  // Form states - OWNER
  const [isOwnerModalOpen, setIsOwnerModalOpen] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [ownerMobile, setOwnerMobile] = useState('');

  // Advances State
  const [advances, setAdvances] = useState<OwnerAdvance[]>([]);
  const [managersList, setManagersList] = useState<User[]>([]);
  const [driversList, setDriversList] = useState<Driver[]>([]);
  const [vehiclesList, setVehiclesList] = useState<Vehicle[]>([]);
  const [editingAdvance, setEditingAdvance] = useState<OwnerAdvance | null>(null);

  // Form states - ADVANCE
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [advOwnerId, setAdvOwnerId] = useState<number | null>(null);
  const [advRecipientType, setAdvRecipientType] = useState<'MANAGER' | 'DRIVER'>('MANAGER');
  const [advManagerId, setAdvManagerId] = useState<number | null>(null);
  const [advDriverId, setAdvDriverId] = useState<number | null>(null);
  const [advVehicleId, setAdvVehicleId] = useState<number | null>(null);
  const [advAmount, setAdvAmount] = useState('');
  const [advDate, setAdvDate] = useState('');
  const [advMode, setAdvMode] = useState<'CASH' | 'UPI' | 'BANK_TRANSFER' | 'ATM'>('CASH');
  const [advNotes, setAdvNotes] = useState('');

  useEffect(() => {
    if (route.params?.initialTab) {
      setActiveTab(route.params.initialTab);
    }
  }, [route.params?.initialTab]);

  // Load parties, owners, managers, drivers, and vehicles list for dropdowns
  useEffect(() => {
    adminPartyService.getParties({ limit: 100 })
      .then(res => setPartiesList(res.data.items || []))
      .catch(() => {});
    adminOwnerService.getOwners({ limit: 100 })
      .then(res => setOwners(res.data.items || []))
      .catch(() => {});
    adminUserService.getUsers({ limit: 200, status: 'ACTIVE', for_advance: true })
      .then(res => setManagersList((res.data.items || []).filter(u => u.role === 'MANAGER' || u.role === 'ADMIN')))
      .catch(() => {});
    adminDriverService.getDrivers({ limit: 100, status: 'ACTIVE' })
      .then(res => setDriversList(res.data.items || []))
      .catch(() => {});
    adminVehicleService.getVehicles({ limit: 100 })
      .then(res => setVehiclesList(res.data.items || []))
      .catch(() => {});
  }, []);

  const loadActiveTabData = useCallback(async () => {
    try {
      setIsLoading(true);
      if (activeTab === 'UNITS') {
        const res = await adminUnitService.getUnits();
        setUnits(res.data || []);
      } else if (activeTab === 'ROUTES') {
        const res = await adminRouteService.getRoutes({ limit: 100 });
        setRoutes(res.data.items || []);
      } else if (activeTab === 'CLEANING') {
        const res = await adminCleaningExpenseRateService.getCleaningExpenseRates();
        setCleaningRates(res.data || []);
      } else if (activeTab === 'UNLOADING') {
        const res = await adminUnloadingRateService.getUnloadingRates();
        setUnloadingRates(res.data || []);
      } else if (activeTab === 'BATA') {
        const res = await adminDriverBataRateService.getDriverBataRates();
        setBataRates(res.data || []);
      } else if (activeTab === 'LIMITS') {
        const res = await adminOtherExpenseLimitService.getOtherExpenseLimits();
        setLimits(res.data || []);
      } else if (activeTab === 'OWNERS') {
        const res = await adminOwnerService.getOwners({ limit: 100 });
        setOwners(res.data.items || []);
      } else if (activeTab === 'ADVANCES') {
        const res = await adminOwnerAdvanceService.getOwnerAdvances({ limit: 100 });
        setAdvances(res.data.items || []);
      } else if (activeTab === 'TRUCK_ADVANCES') {
        const res = await adminTruckAdvanceService.getTruckAdvances({ limit: 100 });
        setTruckAdvances(res.data.items || []);
      } else if (activeTab === 'DRIVER_ADVANCES') {
        const res = await adminDriverAdvanceService.getDriverAdvances({ limit: 100 });
        setDriverAdvances(res.data.items || []);
      }
    } catch (err: any) {
      console.error('Failed to load tab data', err);
      Alert.alert('Error', err.message || 'Failed to fetch master data.');
    } finally {
      setIsLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadActiveTabData();
  }, [loadActiveTabData]);

  // ================= UNIT ACTIONS =================
  const openAddUnit = () => {
    setEditingUnit(null);
    setUnitName('');
    setUnitAbbr('');
    setIsUnitModalOpen(true);
  };

  const openEditUnit = (u: Unit) => {
    setEditingUnit(u);
    setUnitName(u.name);
    setUnitAbbr(u.abbreviation || '');
    setIsUnitModalOpen(true);
  };

  const handleSaveUnit = async () => {
    if (!unitName.trim()) return Alert.alert('Required', 'Unit name is required');
    try {
      if (editingUnit) {
        await adminUnitService.updateUnit(editingUnit.id, {
          name: unitName.trim(),
          abbreviation: unitAbbr.trim() || undefined,
        });
        Alert.alert('Updated', 'Unit updated successfully');
      } else {
        await adminUnitService.createUnit({
          name: unitName.trim(),
          abbreviation: unitAbbr.trim() || undefined,
        });
        Alert.alert('Created', 'Unit created successfully');
      }
      setIsUnitModalOpen(false);
      loadActiveTabData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteUnit = (u: Unit) => {
    Alert.alert('Delete Unit', `Are you sure you want to delete unit "${u.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminUnitService.deleteUnit(u.id);
            Alert.alert('Deleted', 'Unit removed successfully');
            loadActiveTabData();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  // ================= ROUTE ACTIONS =================
  const openAddRoute = () => {
    setEditingRoute(null);
    setRouteFrom('');
    setRouteTo('');
    setRouteRate('');
    setRoutePartyId(null);
    setIsRouteModalOpen(true);
  };

  const openEditRoute = (r: Route) => {
    setEditingRoute(r);
    setRouteFrom(r.from_location);
    setRouteTo(r.to_location);
    setRouteRate(r.rate_per_unit ? String(r.rate_per_unit) : '');
    setRoutePartyId(r.party_id ?? null);
    setIsRouteModalOpen(true);
  };

  const handleSaveRoute = async () => {
    if (!routeFrom.trim() || !routeTo.trim()) return Alert.alert('Required', 'From and To locations are required');
    try {
      const payload = {
        from_location: routeFrom.trim(),
        to_location: routeTo.trim(),
        rate_per_unit: routeRate ? parseFloat(routeRate) : undefined,
        party_id: routePartyId ?? undefined,
      };
      if (editingRoute) {
        await adminRouteService.updateRoute(editingRoute.id, payload);
        Alert.alert('Updated', 'Route updated successfully');
      } else {
        await adminRouteService.createRoute(payload);
        Alert.alert('Created', 'Route created successfully');
      }
      setIsRouteModalOpen(false);
      loadActiveTabData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteRoute = (r: Route) => {
    Alert.alert('Delete Route', `Delete route "${r.from_location} → ${r.to_location}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminRouteService.deleteRoute(r.id);
            Alert.alert('Deleted', 'Route deleted successfully');
            loadActiveTabData();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  // ================= CLEANING ACTIONS =================
  // Units of the chosen party = its active routes (what New Trip shows as "Unit").
  const loadCleaningPartyUnits = async (partyId: number | null) => {
    setCleaningPartyUnits([]);
    if (!partyId) return;
    try {
      setCleaningUnitsLoading(true);
      const res = await adminRouteService.getRoutes({ party_id: partyId, status: 'ACTIVE', limit: 100 });
      const names = Array.from(new Set((res.data.items || []).map((r) => r.to_location).filter(Boolean)));
      setCleaningPartyUnits(names);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Could not load units for this party.');
    } finally {
      setCleaningUnitsLoading(false);
    }
  };

  const selectCleaningParty = (partyId: number) => {
    setCleaningPartyId(partyId);
    setCleaningUnitName('');
    setCleaningOpenSelect(null);
    loadCleaningPartyUnits(partyId);
  };

  const openAddCleaning = () => {
    setEditingCleaning(null);
    setCleaningUnitName('');
    setCleaningCharge('');
    setCleaningPartyId(null);
    setCleaningPartyUnits([]);
    setCleaningOpenSelect('party');
    setIsCleaningModalOpen(true);
    // Pick up parties added since this screen opened.
    adminPartyService.getParties({ limit: 100 }).then((res) => setPartiesList(res.data.items || [])).catch(() => {});
  };

  const openEditCleaning = (c: CleaningExpenseRate) => {
    setEditingCleaning(c);
    setCleaningUnitName(c.unit_name);
    setCleaningCharge(String(c.cleaning_charge));
    setCleaningPartyId(c.party_id ?? null);
    setCleaningOpenSelect(null);
    loadCleaningPartyUnits(c.party_id ?? null);
    setIsCleaningModalOpen(true);
  };

  const handleSaveCleaning = async () => {
    if (!cleaningPartyId) return Alert.alert('Required', 'Select the party.');
    if (!cleaningUnitName.trim()) return Alert.alert('Required', 'Select the unit.');
    if (!cleaningCharge || !(parseFloat(cleaningCharge) >= 0)) return Alert.alert('Required', 'Enter the cleaning charge.');
    try {
      const payload = {
        unit_name: cleaningUnitName.trim(),
        cleaning_charge: parseFloat(cleaningCharge) || 0,
        party_id: cleaningPartyId,
      };
      if (editingCleaning) {
        await adminCleaningExpenseRateService.updateCleaningExpenseRate(editingCleaning.id, payload);
        Alert.alert('Updated', 'Cleaning charge updated successfully');
      } else {
        await adminCleaningExpenseRateService.createCleaningExpenseRate(payload);
        Alert.alert('Created', 'Cleaning charge created successfully');
      }
      setIsCleaningModalOpen(false);
      loadActiveTabData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteCleaning = (c: CleaningExpenseRate) => {
    Alert.alert('Delete Cleaning Rate', `Delete rate for "${c.unit_name}" (₹${c.cleaning_charge})?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminCleaningExpenseRateService.deleteCleaningExpenseRate(c.id);
            Alert.alert('Deleted', 'Cleaning rate removed');
            loadActiveTabData();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  // ================= UNLOADING ACTIONS =================
  // Units of the chosen party = its active routes (what New Trip shows as "Unit").
  const loadUnloadingPartyUnits = async (partyId: number | null) => {
    setUnloadingPartyUnits([]);
    if (!partyId) return;
    try {
      setUnloadingUnitsLoading(true);
      const res = await adminRouteService.getRoutes({ party_id: partyId, status: 'ACTIVE', limit: 100 });
      setUnloadingPartyUnits(res.data.items || []);
    } catch (e: any) {
      Alert.alert('Error', e.message || 'Could not load units for this party.');
    } finally {
      setUnloadingUnitsLoading(false);
    }
  };

  const selectUnloadingParty = (partyId: number) => {
    setUnloadingPartyId(partyId);
    setUnloadingUnitName('');
    setUnloadingRouteId(null);
    setUnloadingOpenSelect(null);
    loadUnloadingPartyUnits(partyId);
  };

  const openAddUnloading = () => {
    setEditingUnloading(null);
    setUnloadingPartyId(null);
    setUnloadingRouteId(null);
    setUnloadingPartyUnits([]);
    setUnloadingOpenSelect('party');
    // Pick up parties added since this screen opened.
    adminPartyService.getParties({ limit: 100 }).then((res) => setPartiesList(res.data.items || [])).catch(() => {});
    setUnloadingUnitName('');
    setUnloadingUnitNumber('');
    setUnloadingRatePerTon('');
    setUnloadingDesc('');
    setIsUnloadingModalOpen(true);
  };

  const openEditUnloading = (ul: UnloadingRate) => {
    setEditingUnloading(ul);
    setUnloadingPartyId(ul.party_id);
    setUnloadingUnitName(ul.unit_name);
    setUnloadingRouteId(ul.route_id ?? null);
    setUnloadingOpenSelect(null);
    loadUnloadingPartyUnits(ul.party_id);
    setUnloadingUnitNumber(ul.unit_number !== undefined && ul.unit_number !== null ? String(ul.unit_number) : '');
    setUnloadingRatePerTon(String(ul.rate_per_ton));
    setUnloadingDesc(ul.description || '');
    setIsUnloadingModalOpen(true);
  };

  const handleSaveUnloading = async () => {
    if (!unloadingPartyId) return Alert.alert('Required', 'Please select a party');
    if (!unloadingUnitName.trim()) return Alert.alert('Required', 'Select the unit');
    if (!unloadingRatePerTon) return Alert.alert('Required', 'Rate per ton is required');

    try {
      const payload: any = {
        party_id: unloadingPartyId,
        unit_name: unloadingUnitName.trim(),
        // Linked to the unit itself, so trips to this unit pick this rate exactly.
        route_id: unloadingRouteId,
        unit_number: unloadingUnitNumber ? parseInt(unloadingUnitNumber) : undefined,
        rate_per_ton: parseFloat(unloadingRatePerTon) || 0,
        description: unloadingDesc.trim() || undefined,
      };

      if (editingUnloading) {
        await adminUnloadingRateService.updateUnloadingRate(editingUnloading.id, payload);
        Alert.alert('Updated', 'Unloading rate updated successfully');
      } else {
        await adminUnloadingRateService.createUnloadingRate(payload);
        Alert.alert('Created', 'Unloading rate created successfully');
      }
      setIsUnloadingModalOpen(false);
      loadActiveTabData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteUnloading = (ul: UnloadingRate) => {
    Alert.alert('Delete Unloading Rate', `Delete unloading rate for "${ul.unit_name}" (₹${ul.rate_per_ton}/ton)?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminUnloadingRateService.deleteUnloadingRate(ul.id);
            Alert.alert('Deleted', 'Unloading rate removed');
            loadActiveTabData();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  // ================= BATA ACTIONS =================
  const openAddBata = () => {
    setEditingBata(null);
    setBataPercentage('');
    setBataMultiplier('');
    setBataDesc('');
    setIsBataModalOpen(true);
  };

  const openEditBata = (b: DriverBataRate) => {
    setEditingBata(b);
    setBataPercentage(String(b.rate_percentage));
    setBataMultiplier(String(b.rate_multiplier));
    setBataDesc(b.description || '');
    setIsBataModalOpen(true);
  };

  const handleSaveBata = async () => {
    if (!bataPercentage || !bataMultiplier) return Alert.alert('Required', 'Percentage and multiplier required');
    try {
      const payload = {
        rate_percentage: parseFloat(bataPercentage) || 0,
        rate_multiplier: parseFloat(bataMultiplier) || 0,
        description: bataDesc.trim() || undefined,
      };
      if (editingBata) {
        await adminDriverBataRateService.updateDriverBataRate(editingBata.id, payload);
        Alert.alert('Updated', 'Driver bata rate updated');
      } else {
        await adminDriverBataRateService.createDriverBataRate(payload);
        Alert.alert('Created', 'Driver bata rate created');
      }
      setIsBataModalOpen(false);
      loadActiveTabData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteBata = (b: DriverBataRate) => {
    Alert.alert('Delete Bata Rate', `Delete Driver Bata rate (${b.rate_percentage}%)?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminDriverBataRateService.deleteDriverBataRate(b.id);
            Alert.alert('Deleted', 'Driver bata rate removed');
            loadActiveTabData();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  // ================= LIMIT ACTIONS =================
  const openAddLimit = () => {
    setEditingLimit(null);
    setMaxAmount('');
    setLimitDesc('');
    setIsLimitModalOpen(true);
  };

  const openEditLimit = (l: OtherExpenseLimit) => {
    setEditingLimit(l);
    setMaxAmount(String(l.max_amount));
    setLimitDesc(l.description || '');
    setIsLimitModalOpen(true);
  };

  const handleSaveLimit = async () => {
    if (!maxAmount) return Alert.alert('Required', 'Max Amount required');
    try {
      const payload = {
        max_amount: parseFloat(maxAmount) || 0,
        description: limitDesc.trim() || undefined,
      };
      if (editingLimit) {
        await adminOtherExpenseLimitService.updateOtherExpenseLimit(editingLimit.id, payload);
        Alert.alert('Updated', 'Expense limit updated');
      } else {
        await adminOtherExpenseLimitService.createOtherExpenseLimit(payload);
        Alert.alert('Created', 'Expense limit created');
      }
      setIsLimitModalOpen(false);
      loadActiveTabData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteLimit = (l: OtherExpenseLimit) => {
    Alert.alert('Delete Expense Limit', `Delete expense limit of ₹${l.max_amount}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminOtherExpenseLimitService.deleteOtherExpenseLimit(l.id);
            Alert.alert('Deleted', 'Expense limit removed');
            loadActiveTabData();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  // ================= OWNER ACTIONS =================
  const openAddOwner = () => {
    setEditingOwner(null);
    setOwnerName('');
    setOwnerMobile('');
    setIsOwnerModalOpen(true);
  };

  const openEditOwner = (o: Owner) => {
    setEditingOwner(o);
    setOwnerName(o.name);
    setOwnerMobile(o.mobile_number || '');
    setIsOwnerModalOpen(true);
  };

  const handleSaveOwner = async () => {
    if (!ownerName.trim()) return Alert.alert('Required', 'Owner name required');
    try {
      const payload = {
        name: ownerName.trim(),
        mobile_number: ownerMobile.trim() || undefined,
      };
      if (editingOwner) {
        await adminOwnerService.updateOwner(editingOwner.id, payload);
        Alert.alert('Updated', 'Owner updated successfully');
      } else {
        await adminOwnerService.createOwner(payload);
        Alert.alert('Created', 'Owner created successfully');
      }
      setIsOwnerModalOpen(false);
      loadActiveTabData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteOwner = (o: Owner) => {
    Alert.alert('Delete Owner', `Delete vehicle owner "${o.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminOwnerService.deleteOwner(o.id);
            Alert.alert('Deleted', 'Owner removed successfully');
            loadActiveTabData();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  // ================= OWNER ADVANCE ACTIONS =================
  const openAddAdvance = () => {
    setEditingAdvance(null);
    setAdvOwnerId(owners.length > 0 ? owners[0].id : null);
    setAdvRecipientType('MANAGER');
    setAdvManagerId(managersList.length > 0 ? managersList[0].id : null);
    setAdvDriverId(driversList.length > 0 ? driversList[0].id : null);
    setAdvVehicleId(null);
    setAdvAmount('');
    setAdvDate(new Date().toISOString().split('T')[0]);
    setAdvMode('CASH');
    setAdvNotes('');
    setIsAdvanceModalOpen(true);
  };

  const openEditAdvance = (adv: OwnerAdvance) => {
    setEditingAdvance(adv);
    setAdvOwnerId(adv.owner_id);
    const isDriverAdv = adv.recipient_type === 'DRIVER' || Boolean(!adv.manager_id && adv.driver_id);
    setAdvRecipientType(isDriverAdv ? 'DRIVER' : 'MANAGER');
    setAdvManagerId(adv.manager_id || null);
    setAdvDriverId(adv.driver_id || null);
    setAdvVehicleId(adv.vehicle_id || null);
    setAdvAmount(String(adv.amount));
    setAdvDate(adv.advance_date ? adv.advance_date.split('T')[0] : new Date().toISOString().split('T')[0]);
    setAdvMode((() => {
      const u = String(adv.payment_mode || 'CASH').toUpperCase();
      if (u === 'CHEQUE' || u === 'ATM') return 'ATM';
      if (u === 'UPI') return 'UPI';
      if (u === 'BANK_TRANSFER') return 'BANK_TRANSFER';
      return 'CASH';
    })());
    setAdvNotes(adv.notes || '');
    setIsAdvanceModalOpen(true);
  };

  const handleSaveAdvance = async () => {
    if (!advOwnerId) return Alert.alert('Required', 'Please select a vehicle owner');
    if (advRecipientType === 'MANAGER' && !advManagerId) {
      return Alert.alert('Required', 'Please select a manager');
    }
    if (advRecipientType === 'DRIVER' && !advDriverId) {
      return Alert.alert('Required', 'Please select a driver');
    }
    const amt = parseFloat(advAmount);
    if (!advAmount || isNaN(amt) || amt <= 0) return Alert.alert('Required', 'Valid advance amount required');

    const getFullAdvanceIsoTimestamp = (dateInput?: string) => {
      const now = new Date();
      if (!dateInput || !dateInput.trim()) return now.toISOString();
      const clean = dateInput.trim();
      const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const todayUTC = now.toISOString().split('T')[0];
      if (clean === todayYMD || clean === todayUTC) {
        return now.toISOString();
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        const [y, m, d] = clean.split('-').map(Number);
        const combined = new Date(y, m - 1, d, now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
        return combined.toISOString();
      }
      return clean;
    };

    try {
      const payload: any = {
        owner_id: advOwnerId,
        recipient_type: advRecipientType,
        manager_id: advRecipientType === 'MANAGER' ? advManagerId : null,
        driver_id: advRecipientType === 'DRIVER' ? advDriverId : null,
        vehicle_id: advVehicleId || null,
        amount: amt,
        advance_date: getFullAdvanceIsoTimestamp(advDate),
        payment_mode: advMode,
        notes: advNotes.trim() || undefined,
      };

      if (editingAdvance) {
        await adminOwnerAdvanceService.updateOwnerAdvance(editingAdvance.id, payload);
        Alert.alert('Updated', `Advance to ${advRecipientType === 'DRIVER' ? 'driver' : 'manager'} updated`);
      } else {
        await adminOwnerAdvanceService.createOwnerAdvance(payload);
        Alert.alert('Created', `Advance to ${advRecipientType === 'DRIVER' ? 'driver' : 'manager'} recorded`);
      }
      setIsAdvanceModalOpen(false);
      loadActiveTabData();
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const handleDeleteAdvance = (adv: OwnerAdvance) => {
    Alert.alert('Delete Advance', `Delete advance entry #${adv.id} of ₹${adv.amount}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await adminOwnerAdvanceService.deleteOwnerAdvance(adv.id);
            Alert.alert('Deleted', 'Advance record removed');
            loadActiveTabData();
          } catch (e: any) {
            Alert.alert('Delete Failed', e.message);
          }
        },
      },
    ]);
  };

  const getActiveTabPdfData = (): MastersPdfData => {
    switch (activeTab) {
      case 'UNITS':
        return { tab: 'UNITS', tabLabel: 'Other Master', units };
      case 'ROUTES':
        return { tab: 'ROUTES', tabLabel: 'Routes & Freight Rates', routes };
      case 'CLEANING':
        return { tab: 'CLEANING', tabLabel: 'Cleaning Expense Rates', cleaningRates };
      case 'UNLOADING':
        return { tab: 'UNLOADING', tabLabel: 'Unloading Rates', unloadingRates };
      case 'BATA':
        return { tab: 'BATA', tabLabel: 'Driver Bata Rates', bataRates };
      case 'LIMITS':
        return { tab: 'LIMITS', tabLabel: 'Other Expense Limits', limits };
      case 'OWNERS':
        return { tab: 'OWNERS', tabLabel: 'Vehicle Owners Master', owners };
      case 'ADVANCES':
        return { tab: 'ADVANCES', tabLabel: 'Owner Advances Ledger', advances };
      case 'TRUCK_ADVANCES':
        return { tab: 'TRUCK_ADVANCES', tabLabel: 'Truck Advances Master', truckAdvances };
      case 'DRIVER_ADVANCES':
        return { tab: 'DRIVER_ADVANCES', tabLabel: 'Driver Advances Master', driverAdvances };
      default:
        return { tab: 'UNITS', tabLabel: 'Master Report' };
    }
  };

  const resolvePdfData = async (): Promise<MastersPdfData> => {
    const data = getActiveTabPdfData();
    if (data.tab !== 'DRIVER_ADVANCES') return data;
    const [advRes, sumRes] = await Promise.all([
      adminDriverAdvanceService.getDriverAdvances({ limit: 5000 }),
      adminDriverAdvanceService.getDriverSummary({}),
    ]);
    return {
      ...data,
      tabLabel: 'Driver Advance Summary',
      driverAdvances: advRes.data.items || data.driverAdvances || [],
      driverSummaries: sumRes.data?.drivers || [],
    };
  };

  const handleSharePdf = async () => {
    try {
      setPdfLoading('share');
      const data = await resolvePdfData();
      await shareMastersPdf(data);
    } catch (err: any) {
      Alert.alert('Share Error', err.message || 'Failed to share master report.');
    } finally {
      setPdfLoading(null);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      setPdfLoading('download');
      const data = await resolvePdfData();
      const result = await downloadMastersPdf(data);
      if (result.success && result.savedDirectly) {
        Alert.alert('PDF Saved', `Master report saved to device:\n${result.filename}`);
      }
    } catch (err: any) {
      console.error('Download master PDF failed', err);
      Alert.alert('Download Error', err.message || 'Failed to generate / download PDF.');
    } finally {
      setPdfLoading(null);
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Tab Bar */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll}>
        {[
          { id: 'UNITS', label: 'Other Master', icon: Scale },
          { id: 'CLEANING', label: 'Cleaning Charges', icon: Sparkles },
          { id: 'UNLOADING', label: 'Unloading Rates', icon: Layers },
          { id: 'BATA', label: 'Driver Bata %', icon: DollarSign },
          { id: 'LIMITS', label: 'Expense Limits', icon: Sliders },
          { id: 'OWNERS', label: 'Owners Master', icon: UserCheck },
          { id: 'ADVANCES', label: 'Owner Advances', icon: HandCoins },
          { id: 'TRUCK_ADVANCES', label: 'Truck Advances', icon: Banknote },
          { id: 'DRIVER_ADVANCES', label: 'Driver Advances', icon: Wallet },
        ].map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              style={[styles.tabBtn, isActive && styles.tabBtnActive]}
              onPress={() => setActiveTab(t.id as MasterTab)}
            >
              <Icon size={14} color={isActive ? COLORS.primaryDark : COLORS.textMuted} />
              <Text style={[styles.tabText, isActive && styles.tabTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Content Action Header */}
      <View style={styles.contentHeader}>
        <Text style={styles.sectionTitle}>
          {activeTab === 'UNITS' && `Other Master (${units.length})`}
          {activeTab === 'ROUTES' && `Routes & Rates (${routes.length})`}
          {activeTab === 'CLEANING' && `Cleaning Charges (${cleaningRates.length})`}
          {activeTab === 'UNLOADING' && `Unloading Rates (${unloadingRates.length})`}
          {activeTab === 'BATA' && `Driver Bata Rates (${bataRates.length})`}
          {activeTab === 'LIMITS' && `Expense Limits (${limits.length})`}
          {activeTab === 'OWNERS' && `Owners Master (${owners.length})`}
          {activeTab === 'ADVANCES' && `Owner Advances (${advances.length})`}
          {activeTab === 'TRUCK_ADVANCES' && `Truck Advances (${truckAdvances.length})`}
          {activeTab === 'DRIVER_ADVANCES' && `Driver Advances (${driverAdvances.length})`}
        </Text>

        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <TouchableOpacity style={styles.refreshIconBtn} onPress={loadActiveTabData}>
            <RefreshCw size={15} color={COLORS.textMuted} />
          </TouchableOpacity>

          <PdfExportButtons
            compact
            loading={pdfLoading}
            disabled={isLoading}
            onShare={handleSharePdf}
            onDownload={handleDownloadPdf}
          />

          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => {
              if (activeTab === 'UNITS') openAddUnit();
              else if (activeTab === 'ROUTES') openAddRoute();
              else if (activeTab === 'CLEANING') openAddCleaning();
              else if (activeTab === 'UNLOADING') openAddUnloading();
              else if (activeTab === 'BATA') openAddBata();
              else if (activeTab === 'LIMITS') openAddLimit();
              else if (activeTab === 'OWNERS') openAddOwner();
              else if (activeTab === 'ADVANCES') openAddAdvance();
              else if (activeTab === 'TRUCK_ADVANCES') navigation.navigate('AdminTruckAdvances');
              else if (activeTab === 'DRIVER_ADVANCES') navigation.navigate('AdminDriverBalanceMaster');
            }}
          >
            <Plus size={15} color={COLORS.white} />
            <Text style={styles.addBtnText}>{activeTab === 'ADVANCES' ? 'Give Advance' : activeTab === 'OWNERS' ? 'Add Owner' : 'Add New'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Content Records */}
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.centerText}>Loading Master Records...</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.listContainer}>
          {/* UNITS */}
          {activeTab === 'UNITS' &&
            (units.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No units defined</Text></View>
            ) : (
              units.map((u) => (
                <View key={u.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{u.name}</Text>
                    {u.abbreviation ? (
                      <Text style={styles.itemSub}>Abbreviation: <Text style={{ fontWeight: '700', color: COLORS.primary }}>{u.abbreviation}</Text></Text>
                    ) : null}
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: `Unit — ${u.name}`, rows: [{ label: 'Name', value: u.name }, { label: 'Abbreviation', value: u.abbreviation || '—' }, { label: 'Status', value: u.status }] })} />
                    <TouchableOpacity style={styles.actionIconBtn} onPress={() => openEditUnit(u)}>
                      <Edit2 size={16} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteUnit(u)}>
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}

          {/* ROUTES */}
          {activeTab === 'ROUTES' &&
            (routes.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No routes defined</Text></View>
            ) : (
              routes.map((r) => (
                <View key={r.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{r.from_location} → {r.to_location}</Text>
                    {r.party_name ? <Text style={styles.itemSub}>Party: {r.party_name}</Text> : null}
                    {r.rate_per_unit ? (
                      <Text style={[styles.itemSub, { color: '#047857', fontWeight: '800' }]}>
                        Standard Rate: ₹{parseFloat(String(r.rate_per_unit)).toLocaleString('en-IN')}/unit
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: `${r.from_location} → ${r.to_location}`, rows: [{ label: 'From', value: r.from_location }, { label: 'To', value: r.to_location }, { label: 'Party', value: r.party_name || 'All parties' }, { label: 'Rate', value: r.rate_per_unit ? `₹${Number(r.rate_per_unit).toLocaleString('en-IN')}` : '—' }] })} />
                    <TouchableOpacity style={styles.actionIconBtn} onPress={() => openEditRoute(r)}>
                      <Edit2 size={16} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteRoute(r)}>
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}

          {/* CLEANING */}
          {activeTab === 'CLEANING' &&
            (cleaningRates.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No cleaning rates defined</Text></View>
            ) : (
              cleaningRates.map((c) => (
                <View key={c.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{c.unit_name}</Text>
                    <Text style={styles.itemSub}>
                      {c.party_name || 'All parties'} · {c.lorry_number || 'All trucks'}
                    </Text>
                    <Text style={[styles.itemSub, { color: '#047857', fontWeight: '800' }]}>
                      Fixed Cleaning Charge: ₹{parseFloat(String(c.cleaning_charge)).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: `Cleaning — ${c.unit_name}`, rows: [{ label: 'Unit', value: c.unit_name }, { label: 'Party', value: c.party_name || 'All parties' }, { label: 'Truck', value: c.lorry_number || 'All trucks' }, { label: 'Charge', value: `₹${Number(c.cleaning_charge || 0).toLocaleString('en-IN')}` }] })} />
                    <TouchableOpacity style={styles.actionIconBtn} onPress={() => openEditCleaning(c)}>
                      <Edit2 size={16} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteCleaning(c)}>
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}

          {/* UNLOADING */}
          {activeTab === 'UNLOADING' &&
            (unloadingRates.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No unloading rates defined</Text></View>
            ) : (
              unloadingRates.map((ul) => (
                <View key={ul.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{ul.party_name || `Party #${ul.party_id}`}</Text>
                    <Text style={styles.itemSub}>
                      Unit: {ul.unit_name} {ul.unit_number ? `(#${ul.unit_number})` : ''}
                    </Text>
                    <Text style={[styles.itemSub, { color: '#047857', fontWeight: '800' }]}>
                      Rate: ₹{parseFloat(String(ul.rate_per_ton)).toLocaleString('en-IN')} / ton
                    </Text>
                    {ul.description ? <Text style={styles.itemSub}>{ul.description}</Text> : null}
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: `Unloading — ${ul.unit_name}`, rows: [{ label: 'Party', value: ul.party_name || `Party #${ul.party_id}` }, { label: 'Unit', value: ul.unit_name }, { label: 'Rate / ton', value: `₹${Number(ul.rate_per_ton || 0).toLocaleString('en-IN')}` }, { label: 'Note', value: ul.description || '—' }] })} />
                    <TouchableOpacity style={styles.actionIconBtn} onPress={() => openEditUnloading(ul)}>
                      <Edit2 size={16} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteUnloading(ul)}>
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}

          {/* BATA */}
          {activeTab === 'BATA' &&
            (bataRates.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No driver bata rates defined</Text></View>
            ) : (
              bataRates.map((b) => (
                <View key={b.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>
                      {b.rate_percentage}% (Multiplier: {b.rate_multiplier})
                    </Text>
                    <Text style={styles.itemSub}>
                      {b.party_name ? `Party: ${b.party_name}` : 'Default Standard Bata Rate'}
                    </Text>
                    {b.description ? <Text style={styles.itemSub}>{b.description}</Text> : null}
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: 'Driver bata', rows: [{ label: 'Percentage', value: `${b.rate_percentage}%` }, { label: 'Multiplier', value: String(b.rate_multiplier) }, { label: 'Party', value: b.party_name || 'Default' }, { label: 'Note', value: b.description || '—' }] })} />
                    <TouchableOpacity style={styles.actionIconBtn} onPress={() => openEditBata(b)}>
                      <Edit2 size={16} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteBata(b)}>
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}

          {/* LIMITS */}
          {activeTab === 'LIMITS' &&
            (limits.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No expense limits defined</Text></View>
            ) : (
              limits.map((l) => (
                <View key={l.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>Max Allowed: ₹{parseFloat(String(l.max_amount)).toLocaleString('en-IN')}</Text>
                    {l.description ? <Text style={styles.itemSub}>{l.description}</Text> : null}
                    {l.party_name ? <Text style={styles.itemSub}>Party: {l.party_name}</Text> : null}
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: 'Expense limit', rows: [{ label: 'Max amount', value: `₹${Number(l.max_amount || 0).toLocaleString('en-IN')}` }, { label: 'Party', value: l.party_name || 'Default' }, { label: 'Note', value: l.description || '—' }] })} />
                    <TouchableOpacity style={styles.actionIconBtn} onPress={() => openEditLimit(l)}>
                      <Edit2 size={16} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteLimit(l)}>
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}

          {/* OWNERS */}
          {activeTab === 'OWNERS' && (
            <>
              <TouchableOpacity
                style={styles.givenAdvanceCard}
                onPress={() => navigation.navigate('AdminOwnerAdvances')}
                activeOpacity={0.85}
              >
                <View style={styles.givenAdvanceHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.givenAdvanceTitle}>Given Owner Advances</Text>
                    <Text style={styles.givenAdvanceSub}>Tap to view given advance details</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.giveAdvanceDashBtn}
                    onPress={() => navigation.navigate('AdminOwnerAdvances', { openGive: true })}
                    activeOpacity={0.85}
                  >
                    <PlusCircle size={16} color={COLORS.white} />
                    <Text style={styles.giveAdvanceDashBtnText}>Give Advance</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.viewAllAdvances}>
                  <Text style={styles.viewAllAdvancesText}>Open given advances</Text>
                  <ChevronRight size={16} color="#c2410c" />
                </View>
              </TouchableOpacity>
              {owners.length === 0 ? (
                <View style={styles.centerBox}><Text style={styles.centerText}>No owners registered</Text></View>
              ) : (
                owners.map((o) => (
                  <View key={o.id} style={styles.itemCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle}>{o.name}</Text>
                      {o.mobile_number ? (
                        <Text style={styles.itemSub}>Phone: {o.mobile_number}</Text>
                      ) : null}
                    </View>
                    <View style={styles.cardActionsRow}>
                      <ViewChip compact onPress={() => setViewDetails({ title: `Owner — ${o.name}`, rows: [{ label: 'Name', value: o.name }, { label: 'Mobile', value: o.mobile_number || '—' }] })} />
                      <TouchableOpacity style={styles.actionIconBtn} onPress={() => openEditOwner(o)}>
                        <Edit2 size={16} color="#2563eb" />
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteOwner(o)}>
                        <Trash2 size={16} color="#ef4444" />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </>
          )}

          {/* ADVANCES */}
          {activeTab === 'ADVANCES' &&
            (advances.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No advance records found</Text></View>
            ) : (
              advances.map((adv) => {
                const isDriver = adv.recipient_type === 'DRIVER' || Boolean(!adv.manager_id && adv.driver_id);
                return (
                <View key={adv.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{adv.owner_name || `Owner #${adv.owner_id}`}</Text>
                    <Text style={[styles.itemSub, { color: '#047857', fontWeight: '800' }]}>
                      Amount: ₹{parseFloat(String(adv.amount)).toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.itemSub}>
                      Given by: <Text style={{ fontWeight: '700', color: COLORS.text }}>{adv.owner_name || `Owner #${adv.owner_id}`}</Text>
                    </Text>
                    <Text style={styles.itemSub}>
                      {isDriver ? (
                        <>Received by driver: <Text style={{ fontWeight: '700', color: '#7c3aed' }}>{adv.driver_name || `Driver #${adv.driver_id}`}</Text>{adv.lorry_number ? ` (${adv.lorry_number})` : ''}</>
                      ) : (
                        <>Received by manager: <Text style={{ fontWeight: '700', color: '#0284c7' }}>{adv.manager_name || `Manager #${adv.manager_id}`}</Text></>
                      )}
                    </Text>
                    <Text style={styles.itemSub}>
                      Date: {formatDateDMY(adv.advance_date)} · Mode: {String(adv.payment_mode || 'CASH').toUpperCase() === 'CHEQUE' ? 'ATM' : (adv.payment_mode === 'BANK_TRANSFER' ? 'Bank' : (adv.payment_mode || 'CASH'))}
                      {adv.created_by_name ? ` · Recorded by: ${adv.created_by_name}` : ''}
                    </Text>
                    {adv.notes ? <Text style={styles.itemSub}>Notes: {adv.notes}</Text> : null}
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: `Owner advance #${adv.id}`, rows: [{ label: 'Owner', value: adv.owner_name }, { label: 'Amount', value: `₹${Number(adv.amount || 0).toLocaleString('en-IN')}` }, { label: 'Given to', value: isDriver ? (adv.driver_name || 'Driver') : (adv.manager_name || 'Manager') }, { label: 'Date', value: formatDateDMY(adv.advance_date) }, { label: 'Mode', value: String(adv.payment_mode || 'CASH').toUpperCase() === 'CHEQUE' ? 'ATM' : (adv.payment_mode === 'BANK_TRANSFER' ? 'Bank' : (adv.payment_mode || 'CASH')) }, { label: 'Notes', value: adv.notes || '—' }] })} />
                    <TouchableOpacity style={styles.actionIconBtn} onPress={() => openEditAdvance(adv)}>
                      <Edit2 size={16} color="#2563eb" />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]} onPress={() => handleDeleteAdvance(adv)}>
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
            ))}

          {/* TRUCK ADVANCES */}
          {activeTab === 'TRUCK_ADVANCES' &&
            (truckAdvances.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No truck advance records found</Text></View>
            ) : (
              truckAdvances.map((t) => (
                <View key={t.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{t.lorry_number || `Vehicle #${t.vehicle_id}`}</Text>
                    <Text style={[styles.itemSub, { color: '#d97706', fontWeight: '800' }]}>
                      Amount: ₹{parseFloat(String(t.amount)).toLocaleString('en-IN')}
                    </Text>
                    <Text style={styles.itemSub}>
                      {t.driver_name ? `Driver: ${t.driver_name} • ` : ''}To: {t.manager_name || `Manager #${t.manager_id}`} • {formatDateDMY(t.advance_date)}
                    </Text>
                    {t.notes ? <Text style={styles.itemSub}>Note: {t.notes}</Text> : null}
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: `Trip advance — ${t.lorry_number}`, rows: [{ label: 'Lorry', value: t.lorry_number }, { label: 'Amount', value: `₹${Number(t.amount || 0).toLocaleString('en-IN')}` }, { label: 'Driver', value: t.driver_name || '—' }, { label: 'Manager', value: t.manager_name || '—' }, { label: 'Date', value: formatDateDMY(t.advance_date) }, { label: 'Notes', value: t.notes || '—' }] })} />
                    <TouchableOpacity
                      style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]}
                      onPress={() => {
                        Alert.alert('Delete Truck Advance', `Delete advance of ₹${t.amount} for ${t.lorry_number}?`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                await adminTruckAdvanceService.deleteTruckAdvance(t.id);
                                loadActiveTabData();
                              } catch (e: any) { Alert.alert('Delete Failed', e.message); }
                            },
                          },
                        ]);
                      }}
                    >
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}

          {/* DRIVER ADVANCES */}
          {activeTab === 'DRIVER_ADVANCES' &&
            (driverAdvances.length === 0 ? (
              <View style={styles.centerBox}><Text style={styles.centerText}>No driver advance records found</Text></View>
            ) : (
              driverAdvances.map((d) => (
                <View key={d.id} style={styles.itemCard}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                      {d.source_type === 'TRIP_TRUCK_ADVANCE' ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#e0f2fe', borderWidth: 1, borderColor: '#bae6fd', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                          <Truck size={10} color="#0369a1" />
                          <Text style={{ fontSize: 9, fontWeight: '800', color: '#0369a1' }}>VIA TRUCK ADVANCE</Text>
                        </View>
                      ) : (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#ecfdf5', borderWidth: 1, borderColor: '#a7f3d0', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                          <UserCheck size={10} color="#047857" />
                          <Text style={{ fontSize: 9, fontWeight: '800', color: '#047857' }}>DIRECT DRIVER ADVANCE</Text>
                        </View>
                      )}
                      {d.driver_balance_in_hand !== undefined && (
                        <View style={{ backgroundColor: Number(d.driver_balance_in_hand) < 0 ? '#fef2f2' : '#ecfdf5', borderWidth: 1, borderColor: Number(d.driver_balance_in_hand) < 0 ? '#fca5a5' : '#a7f3d0', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                          <Text style={{ fontSize: 9, fontWeight: '700', color: Number(d.driver_balance_in_hand) < 0 ? '#dc2626' : '#047857' }}>
                            {Number(d.driver_balance_in_hand) < 0 ? 'Need to Pay' : 'In Hand'}: ₹{Math.abs(Math.round(parseFloat(String(d.driver_balance_in_hand)) || 0)).toLocaleString('en-IN')}
                          </Text>
                        </View>
                      )}
                    </View>

                    <Text style={styles.itemTitle}>{d.driver_name || `Driver #${d.driver_id}`}</Text>
                    <Text style={[styles.itemSub, { color: '#059669', fontWeight: '800' }]}>
                      Amount: ₹{parseFloat(String(d.amount)).toLocaleString('en-IN')} ({d.payment_mode || 'CASH'})
                    </Text>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: d.is_without_trip || !d.trip_id ? '#c2410c' : '#1d4ed8', marginTop: 2 }}>
                      {d.is_without_trip || !d.trip_id ? 'Without trip' : 'With trip'}
                    </Text>
                    {Number(d.settlement_paid_amount || 0) > 0.5 && String(d.settlement_status || '').toUpperCase() === 'SETTLED' ? (
                      <Text style={{ fontSize: 10, fontWeight: '800', color: '#047857', marginTop: 2 }}>
                        Settlement paid ₹{Math.round(Number(d.settlement_paid_amount)).toLocaleString('en-IN')}
                      </Text>
                    ) : null}
                    <Text style={styles.itemSub}>
                      {d.lorry_number ? `Truck: ${d.lorry_number} • ` : ''}To: {d.manager_name || `Manager #${d.manager_id}`} • {formatDateDMY(d.advance_date)}
                    </Text>

                    {(d.trip_id || d.party_name || d.from_location || d.source_type === 'TRIP_TRUCK_ADVANCE') ? (
                      <View style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 6, padding: 6, marginTop: 4, gap: 2 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: COLORS.primary }}>
                            {d.trip_id ? `TRIP #${d.trip_id}` : 'TRIP DETAILS'}
                          </Text>
                          {d.trip_status ? (
                            <View style={{ backgroundColor: '#eff6ff', paddingHorizontal: 5, paddingVertical: 1, borderRadius: 3, borderWidth: 1, borderColor: '#bfdbfe' }}>
                              <Text style={{ fontSize: 9, fontWeight: '700', color: '#1d4ed8' }}>{d.trip_status}</Text>
                            </View>
                          ) : null}
                        </View>
                        {d.party_name ? (
                          <Text style={{ fontSize: 10, color: COLORS.text, fontWeight: '600' }} numberOfLines={1}>
                            🏢 Party: {d.party_name}
                          </Text>
                        ) : null}
                        {(d.from_location || d.to_location) ? (
                          <Text style={{ fontSize: 10, color: COLORS.textMuted }} numberOfLines={1}>
                            📍 Route: {d.from_location || '—'} → {d.to_location || '—'}
                          </Text>
                        ) : null}
                        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                          {d.goods_weight ? (
                            <Text style={{ fontSize: 9, color: COLORS.textMuted, fontWeight: '600' }}>
                              Weight: <Text style={{ color: COLORS.text, fontWeight: '800' }}>{d.goods_weight} {d.unit_abbreviation || 'MT'}</Text>
                            </Text>
                          ) : null}
                          {d.total_freight ? (
                            <Text style={{ fontSize: 9, color: COLORS.textMuted, fontWeight: '600' }}>
                              Freight: <Text style={{ color: COLORS.primary, fontWeight: '800' }}>₹{parseFloat(String(d.total_freight)).toLocaleString('en-IN')}</Text>
                            </Text>
                          ) : null}
                          {d.trip_advance_paid ? (
                            <Text style={{ fontSize: 9, color: COLORS.textMuted, fontWeight: '600' }}>
                              Trip Adv: <Text style={{ color: '#d97706', fontWeight: '800' }}>₹{parseFloat(String(d.trip_advance_paid)).toLocaleString('en-IN')}</Text>
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    ) : null}

                    {d.notes ? <Text style={styles.itemSub}>Note: {d.notes}</Text> : null}
                  </View>
                  <View style={styles.cardActionsRow}>
                    <ViewChip compact onPress={() => setViewDetails({ title: `Driver advance — ${d.driver_name}`, rows: [{ label: 'Driver', value: d.driver_name }, { label: 'Amount', value: `₹${Number(d.amount || 0).toLocaleString('en-IN')}` }, { label: 'Lorry', value: d.lorry_number || '—' }, { label: 'Date', value: formatDateDMY(d.advance_date) }, { label: 'Notes', value: d.notes || '—' }] })} />
                    <TouchableOpacity
                      style={[styles.actionIconBtn, { backgroundColor: '#fef2f2' }]}
                      onPress={() => {
                        Alert.alert('Delete Driver Advance', `Delete advance of ₹${d.amount} for ${d.driver_name}?`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                await adminDriverAdvanceService.deleteDriverAdvance(d.id);
                                loadActiveTabData();
                              } catch (e: any) { Alert.alert('Delete Failed', e.message); }
                            },
                          },
                        ]);
                      }}
                    >
                      <Trash2 size={16} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            ))}
        </ScrollView>
      )}

      {/* ── Add / Edit Unit Modal ── */}
      <Modal visible={isUnitModalOpen} transparent animationType="slide" onRequestClose={() => setIsUnitModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingUnit ? `Edit Unit #${editingUnit.id}` : 'Add Unit Master'}</Text>
              <TouchableOpacity onPress={() => setIsUnitModalOpen(false)}><X size={20} color={COLORS.text} /></TouchableOpacity>
            </View>
            <Text style={styles.label}>Unit Name (e.g. Metric Ton) *</Text>
            <TextInput style={styles.input} value={unitName} onChangeText={setUnitName} placeholder="Metric Ton" />
            <Text style={styles.label}>Abbreviation (e.g. MT)</Text>
            <TextInput style={styles.input} value={unitAbbr} onChangeText={setUnitAbbr} placeholder="MT" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsUnitModalOpen(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSaveUnit}><Text style={styles.submitText}>{editingUnit ? 'Save Changes' : 'Save Unit'}</Text></TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ── Add / Edit Route Modal ── */}
      <Modal visible={isRouteModalOpen} transparent animationType="slide" onRequestClose={() => setIsRouteModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingRoute ? `Edit Route #${editingRoute.id}` : 'Add Route'}</Text>
              <TouchableOpacity onPress={() => setIsRouteModalOpen(false)}><X size={20} color={COLORS.text} /></TouchableOpacity>
            </View>
            <Text style={styles.label}>From Location *</Text>
            <TextInput style={styles.input} value={routeFrom} onChangeText={setRouteFrom} placeholder="e.g. Salem" />
            <Text style={styles.label}>To Location *</Text>
            <TextInput style={styles.input} value={routeTo} onChangeText={setRouteTo} placeholder="e.g. Chennai" />
            <Text style={styles.label}>Party (this route becomes a unit of the party in New Trip)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginBottom: 8 }}>
              {!editingRoute?.party_id ? (
                <TouchableOpacity
                  style={[styles.partySelectChip, routePartyId === null && styles.partySelectChipActive]}
                  onPress={() => setRoutePartyId(null)}
                >
                  <Text style={[styles.partySelectText, routePartyId === null && styles.partySelectTextActive]}>All parties</Text>
                </TouchableOpacity>
              ) : null}
              {partiesList.map((p) => (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.partySelectChip, routePartyId === p.id && styles.partySelectChipActive]}
                  onPress={() => setRoutePartyId(p.id)}
                >
                  <Text style={[styles.partySelectText, routePartyId === p.id && styles.partySelectTextActive]}>{p.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Text style={styles.label}>Standard Rate Per Unit (₹)</Text>
            <TextInput style={styles.input} value={routeRate} onChangeText={setRouteRate} placeholder="0.00" keyboardType="numeric" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsRouteModalOpen(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSaveRoute}><Text style={styles.submitText}>{editingRoute ? 'Save Changes' : 'Save Route'}</Text></TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ── Add / Edit Cleaning Modal ── */}
      <Modal visible={isCleaningModalOpen} transparent animationType="slide" onRequestClose={() => setIsCleaningModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingCleaning ? `Edit Cleaning Rate` : 'Add Cleaning Rate'}</Text>
              <TouchableOpacity onPress={() => setIsCleaningModalOpen(false)}><X size={20} color={COLORS.text} /></TouchableOpacity>
            </View>
            <Text style={styles.label}>Party *</Text>
            <TouchableOpacity style={styles.selectBox} onPress={() => setCleaningOpenSelect(cleaningOpenSelect === 'party' ? null : 'party')}>
              <Text style={[styles.selectText, !cleaningPartyId && styles.selectPlaceholder]} numberOfLines={1}>
                {partiesList.find((p) => p.id === cleaningPartyId)?.name || 'Select party'}
              </Text>
              <ChevronDown size={16} color={COLORS.textMuted} />
            </TouchableOpacity>
            {cleaningOpenSelect === 'party' ? (
              <ScrollView style={styles.selectList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {partiesList.filter((p) => p.status === 'ACTIVE' || p.id === cleaningPartyId).length === 0 ? (
                  <Text style={styles.selectEmpty}>No parties. Add a party first.</Text>
                ) : (
                  partiesList
                    .filter((p) => p.status === 'ACTIVE' || p.id === cleaningPartyId)
                    .map((p) => (
                      <TouchableOpacity key={p.id} style={[styles.selectOption, cleaningPartyId === p.id && styles.selectOptionActive]} onPress={() => selectCleaningParty(p.id)}>
                        <Text style={[styles.selectOptionText, cleaningPartyId === p.id && styles.selectOptionTextActive]}>{p.name}</Text>
                      </TouchableOpacity>
                    ))
                )}
              </ScrollView>
            ) : null}

            <Text style={styles.label}>Unit *</Text>
            <TouchableOpacity
              style={[styles.selectBox, !cleaningPartyId && { opacity: 0.5 }]}
              disabled={!cleaningPartyId}
              onPress={() => setCleaningOpenSelect(cleaningOpenSelect === 'unit' ? null : 'unit')}
            >
              <Text style={[styles.selectText, !cleaningUnitName && styles.selectPlaceholder]} numberOfLines={1}>
                {cleaningUnitName || (cleaningPartyId ? 'Select unit' : 'Select party first')}
              </Text>
              {cleaningUnitsLoading ? <ActivityIndicator size="small" color={COLORS.accent} /> : <ChevronDown size={16} color={COLORS.textMuted} />}
            </TouchableOpacity>
            {cleaningOpenSelect === 'unit' && cleaningPartyId ? (
              <ScrollView style={styles.selectList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {(() => {
                  const options = cleaningUnitName && !cleaningPartyUnits.includes(cleaningUnitName)
                    ? [cleaningUnitName, ...cleaningPartyUnits]
                    : cleaningPartyUnits;
                  return options.length === 0 ? (
                    <Text style={styles.selectEmpty}>This party has no units. Add units in Parties → Add → Unit.</Text>
                  ) : (
                    options.map((u) => (
                      <TouchableOpacity
                        key={u}
                        style={[styles.selectOption, cleaningUnitName === u && styles.selectOptionActive]}
                        onPress={() => {
                          setCleaningUnitName(u);
                          setCleaningOpenSelect(null);
                        }}
                      >
                        <Text style={[styles.selectOptionText, cleaningUnitName === u && styles.selectOptionTextActive]}>{u}</Text>
                      </TouchableOpacity>
                    ))
                  );
                })()}
              </ScrollView>
            ) : null}
            <Text style={styles.label}>Cleaning Charge (₹) *</Text>
            <TextInput style={styles.input} value={cleaningCharge} onChangeText={setCleaningCharge} placeholder="250" keyboardType="numeric" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsCleaningModalOpen(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSaveCleaning}><Text style={styles.submitText}>{editingCleaning ? 'Save Changes' : 'Save Rate'}</Text></TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ── Add / Edit Unloading Modal ── */}
      <Modal visible={isUnloadingModalOpen} transparent animationType="slide" onRequestClose={() => setIsUnloadingModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingUnloading ? 'Edit Unloading Rate' : 'Add Unloading Rate'}</Text>
              <TouchableOpacity onPress={() => setIsUnloadingModalOpen(false)}><X size={20} color={COLORS.text} /></TouchableOpacity>
            </View>
            
            <Text style={styles.label}>Party *</Text>
            <TouchableOpacity style={styles.selectBox} onPress={() => setUnloadingOpenSelect(unloadingOpenSelect === 'party' ? null : 'party')}>
              <Text style={[styles.selectText, !unloadingPartyId && styles.selectPlaceholder]} numberOfLines={1}>
                {partiesList.find((p) => p.id === unloadingPartyId)?.name || 'Select party'}
              </Text>
              <ChevronDown size={16} color={COLORS.textMuted} />
            </TouchableOpacity>
            {unloadingOpenSelect === 'party' ? (
              <ScrollView style={styles.selectList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {partiesList.filter((p) => p.status === 'ACTIVE' || p.id === unloadingPartyId).length === 0 ? (
                  <Text style={styles.selectEmpty}>No parties. Add a party first.</Text>
                ) : (
                  partiesList
                    .filter((p) => p.status === 'ACTIVE' || p.id === unloadingPartyId)
                    .map((p) => (
                      <TouchableOpacity key={p.id} style={[styles.selectOption, unloadingPartyId === p.id && styles.selectOptionActive]} onPress={() => selectUnloadingParty(p.id)}>
                        <Text style={[styles.selectOptionText, unloadingPartyId === p.id && styles.selectOptionTextActive]}>{p.name}</Text>
                      </TouchableOpacity>
                    ))
                )}
              </ScrollView>
            ) : null}

            <Text style={styles.label}>Unit *</Text>
            <TouchableOpacity
              style={[styles.selectBox, !unloadingPartyId && { opacity: 0.5 }]}
              disabled={!unloadingPartyId}
              onPress={() => setUnloadingOpenSelect(unloadingOpenSelect === 'unit' ? null : 'unit')}
            >
              <Text style={[styles.selectText, !unloadingUnitName && styles.selectPlaceholder]} numberOfLines={1}>
                {unloadingUnitName || (unloadingPartyId ? 'Select unit' : 'Select party first')}
              </Text>
              {unloadingUnitsLoading ? <ActivityIndicator size="small" color={COLORS.accent} /> : <ChevronDown size={16} color={COLORS.textMuted} />}
            </TouchableOpacity>
            {unloadingOpenSelect === 'unit' && unloadingPartyId ? (
              <ScrollView style={styles.selectList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {unloadingPartyUnits.length === 0 ? (
                  <Text style={styles.selectEmpty}>This party has no units. Add units in Parties → Add → Unit.</Text>
                ) : (
                  unloadingPartyUnits.map((r) => {
                    const picked = unloadingRouteId ? unloadingRouteId === r.id : unloadingUnitName === r.to_location;
                    return (
                      <TouchableOpacity
                        key={r.id}
                        style={[styles.selectOption, picked && styles.selectOptionActive]}
                        onPress={() => {
                          setUnloadingRouteId(r.id);
                          setUnloadingUnitName(r.to_location);
                          setUnloadingOpenSelect(null);
                        }}
                      >
                        <Text style={[styles.selectOptionText, picked && styles.selectOptionTextActive]}>{r.to_location}</Text>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            ) : null}

            <Text style={styles.label}>Unit Number (Optional)</Text>
            <TextInput style={styles.input} value={unloadingUnitNumber} onChangeText={setUnloadingUnitNumber} placeholder="e.g. 1" keyboardType="numeric" />

            <Text style={styles.label}>Rate Per Ton (₹) *</Text>
            <TextInput style={styles.input} value={unloadingRatePerTon} onChangeText={setUnloadingRatePerTon} placeholder="45.00" keyboardType="numeric" />

            <Text style={styles.label}>Description / Notes (Optional)</Text>
            <TextInput style={styles.input} value={unloadingDesc} onChangeText={setUnloadingDesc} placeholder="Unloading notes..." />

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsUnloadingModalOpen(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSaveUnloading}><Text style={styles.submitText}>{editingUnloading ? 'Save Changes' : 'Save Rate'}</Text></TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ── Add / Edit Bata Modal ── */}
      <Modal visible={isBataModalOpen} transparent animationType="slide" onRequestClose={() => setIsBataModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingBata ? 'Edit Driver Bata Rate' : 'Add Driver Bata Rate'}</Text>
              <TouchableOpacity onPress={() => setIsBataModalOpen(false)}><X size={20} color={COLORS.text} /></TouchableOpacity>
            </View>
            <Text style={styles.label}>Rate Percentage (%) *</Text>
            <TextInput style={styles.input} value={bataPercentage} onChangeText={setBataPercentage} placeholder="e.g. 5" keyboardType="numeric" />
            <Text style={styles.label}>Rate Multiplier (e.g. 0.05) *</Text>
            <TextInput style={styles.input} value={bataMultiplier} onChangeText={setBataMultiplier} placeholder="e.g. 0.05" keyboardType="numeric" />
            <Text style={styles.label}>Description (Optional)</Text>
            <TextInput style={styles.input} value={bataDesc} onChangeText={setBataDesc} placeholder="Notes..." />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsBataModalOpen(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSaveBata}><Text style={styles.submitText}>{editingBata ? 'Save Changes' : 'Save Bata'}</Text></TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ── Add / Edit Limit Modal ── */}
      <Modal visible={isLimitModalOpen} transparent animationType="slide" onRequestClose={() => setIsLimitModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingLimit ? 'Edit Expense Limit' : 'Add Expense Limit'}</Text>
              <TouchableOpacity onPress={() => setIsLimitModalOpen(false)}><X size={20} color={COLORS.text} /></TouchableOpacity>
            </View>
            <Text style={styles.label}>Max Allowed Amount (₹) *</Text>
            <TextInput style={styles.input} value={maxAmount} onChangeText={setMaxAmount} placeholder="e.g. 500" keyboardType="numeric" />
            <Text style={styles.label}>Description</Text>
            <TextInput style={styles.input} value={limitDesc} onChangeText={setLimitDesc} placeholder="e.g. Loading Tea / Toll max" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsLimitModalOpen(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSaveLimit}><Text style={styles.submitText}>{editingLimit ? 'Save Changes' : 'Save Limit'}</Text></TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ── Add / Edit Owner Modal ── */}
      <Modal visible={isOwnerModalOpen} transparent animationType="slide" onRequestClose={() => setIsOwnerModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingOwner ? `Edit Owner #${editingOwner.id}` : 'Add Vehicle Owner'}</Text>
              <TouchableOpacity onPress={() => setIsOwnerModalOpen(false)}><X size={20} color={COLORS.text} /></TouchableOpacity>
            </View>
            <Text style={styles.label}>Owner Full Name *</Text>
            <TextInput style={styles.input} value={ownerName} onChangeText={setOwnerName} placeholder="e.g. K. Periasamy" />
            <Text style={styles.label}>Mobile Phone Number</Text>
            <TextInput style={styles.input} value={ownerMobile} onChangeText={setOwnerMobile} placeholder="9876543210" keyboardType="phone-pad" />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsOwnerModalOpen(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSaveOwner}><Text style={styles.submitText}>{editingOwner ? 'Save Changes' : 'Save Owner'}</Text></TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ── Add / Edit Owner Advance Modal ── */}
      <Modal visible={isAdvanceModalOpen} transparent animationType="slide" onRequestClose={() => setIsAdvanceModalOpen(false)}>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{editingAdvance ? `Edit Advance #${editingAdvance.id}` : 'Give Owner Advance'}</Text>
              <TouchableOpacity onPress={() => setIsAdvanceModalOpen(false)}><X size={20} color={COLORS.text} /></TouchableOpacity>
            </View>

            <Text style={styles.label}>Select Vehicle Owner *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginBottom: 8 }}>
              {owners.map((o) => (
                <TouchableOpacity
                  key={o.id}
                  style={[styles.partySelectChip, advOwnerId === o.id && styles.partySelectChipActive]}
                  onPress={() => setAdvOwnerId(o.id)}
                >
                  <Text style={[styles.partySelectText, advOwnerId === o.id && styles.partySelectTextActive]}>{o.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Recipient Segmented Selector */}
            <Text style={styles.label}>Advance Recipient *</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
              <TouchableOpacity
                style={[
                  styles.partySelectChip,
                  advRecipientType === 'MANAGER' && styles.partySelectChipActive,
                  { flex: 1, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 8 }
                ]}
                onPress={() => setAdvRecipientType('MANAGER')}
              >
                <UserCheck size={14} color={advRecipientType === 'MANAGER' ? COLORS.white : COLORS.textMuted} />
                <Text style={[styles.partySelectText, advRecipientType === 'MANAGER' && styles.partySelectTextActive]}>
                  To Manager
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.partySelectChip,
                  advRecipientType === 'DRIVER' && { backgroundColor: '#7c3aed', borderColor: '#7c3aed' },
                  { flex: 1, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: 8 }
                ]}
                onPress={() => setAdvRecipientType('DRIVER')}
              >
                <Truck size={14} color={advRecipientType === 'DRIVER' ? COLORS.white : COLORS.textMuted} />
                <Text style={[styles.partySelectText, advRecipientType === 'DRIVER' && styles.partySelectTextActive]}>
                  Directly to Driver
                </Text>
              </TouchableOpacity>
            </View>

            {advRecipientType === 'MANAGER' ? (
              <>
                <Text style={styles.label}>Select Receiving Manager *</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginBottom: 8 }}>
                  {managersList.map((m) => (
                    <TouchableOpacity
                      key={m.id}
                      style={[styles.partySelectChip, advManagerId === m.id && styles.partySelectChipActive]}
                      onPress={() => setAdvManagerId(m.id)}
                    >
                      <Text style={[styles.partySelectText, advManagerId === m.id && styles.partySelectTextActive]}>{m.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            ) : (
              <>
                <Text style={styles.label}>Select Receiving Driver *</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginBottom: 8 }}>
                  {driversList.map((d) => (
                    <TouchableOpacity
                      key={d.id}
                      style={[styles.partySelectChip, advDriverId === d.id && { backgroundColor: '#7c3aed', borderColor: '#7c3aed' }]}
                      onPress={() => setAdvDriverId(d.id)}
                    >
                      <Text style={[styles.partySelectText, advDriverId === d.id && styles.partySelectTextActive]}>{d.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>

                <Text style={styles.label}>Associated Vehicle / Truck (Optional)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginBottom: 8 }}>
                  <TouchableOpacity
                    style={[styles.partySelectChip, advVehicleId === null && styles.partySelectChipActive]}
                    onPress={() => setAdvVehicleId(null)}
                  >
                    <Text style={[styles.partySelectText, advVehicleId === null && styles.partySelectTextActive]}>None</Text>
                  </TouchableOpacity>
                  {vehiclesList.map((v) => (
                    <TouchableOpacity
                      key={v.id}
                      style={[styles.partySelectChip, advVehicleId === v.id && styles.partySelectChipActive]}
                      onPress={() => setAdvVehicleId(v.id)}
                    >
                      <Text style={[styles.partySelectText, advVehicleId === v.id && styles.partySelectTextActive]}>{v.lorry_number}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}

            <Text style={styles.label}>Advance Amount (₹) *</Text>
            <TextInput style={styles.input} value={advAmount} onChangeText={setAdvAmount} placeholder="e.g. 25000" keyboardType="numeric" />

            <Text style={styles.label}>Advance Date (YYYY-MM-DD) *</Text>
            <TextInput style={styles.input} value={advDate} onChangeText={setAdvDate} placeholder="YYYY-MM-DD" />

            <Text style={styles.label}>Payment Mode</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
              {(['CASH', 'UPI', 'BANK_TRANSFER', 'ATM'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.partySelectChip, advMode === m && styles.partySelectChipActive, { flex: 1, alignItems: 'center' }]}
                  onPress={() => setAdvMode(m)}
                >
                  <Text style={[styles.partySelectText, advMode === m && styles.partySelectTextActive]}>
                    {m === 'BANK_TRANSFER' ? 'Bank' : m === 'CASH' ? 'Cash' : m}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Notes (Optional)</Text>
            <TextInput style={styles.input} value={advNotes} onChangeText={setAdvNotes} placeholder="Remarks..." />

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setIsAdvanceModalOpen(false)}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={styles.submitBtn} onPress={handleSaveAdvance}><Text style={styles.submitText}>{editingAdvance ? 'Save Changes' : 'Record Advance'}</Text></TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
      <DetailsSheet
        visible={!!viewDetails}
        title={viewDetails?.title || 'Details'}
        rows={viewDetails?.rows}
        onClose={() => setViewDetails(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  tabScroll: {
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    maxHeight: 50,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: COLORS.accent,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  tabTextActive: {
    color: COLORS.primaryDark,
    fontWeight: '800',
  },
  // Title on its own line, buttons on the next one: on a phone the Add button no longer gets cut off.
  contentHeader: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
    padding: SPACING.md,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
  },
  refreshIconBtn: {
    padding: 7,
    borderRadius: RADIUS.md,
    backgroundColor: '#f1f5f9',
  },
  givenAdvanceCard: {
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fdba74',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  givenAdvanceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  givenAdvanceTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#9a3412',
  },
  givenAdvanceSub: {
    fontSize: 11.5,
    color: '#c2410c',
    marginTop: 2,
  },
  giveAdvanceDashBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#d97706',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
  },
  giveAdvanceDashBtnText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '800',
  },
  viewAllAdvances: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
    paddingTop: 2,
  },
  viewAllAdvancesText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#c2410c',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
  },
  addBtnText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: '800',
  },
  listContainer: {
    padding: SPACING.md,
    gap: 8,
    paddingBottom: 40,
  },
  itemCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    flexDirection: 'column',
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...SHADOWS.sm,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.text,
  },
  itemSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    flexShrink: 0,
  },
  actionIconBtn: {
    padding: 7,
    borderRadius: RADIUS.sm,
    backgroundColor: '#eff6ff',
  },
  viewChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#93c5fd',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  viewChipText: { fontSize: 11, fontWeight: '800', color: '#1d4ed8' },
  selectBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  selectText: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.text },
  selectPlaceholder: { color: COLORS.textLight, fontWeight: '500' },
  selectList: {
    maxHeight: 200,
    marginTop: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.white,
  },
  selectOption: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  selectOptionActive: { backgroundColor: '#eff6ff' },
  selectOptionText: { fontSize: 13, color: COLORS.text },
  selectOptionTextActive: { fontWeight: '800', color: COLORS.primary },
  selectEmpty: { padding: 12, fontSize: 12, color: COLORS.textMuted },
  partySelectChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.md,
    backgroundColor: '#f1f5f9',
    marginRight: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  partySelectChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  partySelectText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  partySelectTextActive: {
    color: COLORS.white,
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: SPACING.md,
  },
  modalScroll: {
    flexGrow: 0,
    maxHeight: '100%',
  },
  modalContent: {
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    ...SHADOWS.lg,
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
    marginTop: 16,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    backgroundColor: '#f1f5f9',
  },
  cancelText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
  },
  submitBtn: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.primary,
  },
  submitText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.white,
  },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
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
