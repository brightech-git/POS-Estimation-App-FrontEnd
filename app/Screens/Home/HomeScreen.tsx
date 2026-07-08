import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  SafeAreaView,
  StatusBar,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { AsyncStorageHelper } from '../../utils/AsyncStorageHelper';
import { Colors, Typography, Spacing, Radius, Shadow } from '../../components/common/theme';
import { useDashboard } from '../../api/hooks/useDashboard';
import { sumByType, getPaymentSummary, getNodeBreakdown } from '../../types/Dashboard';
import type { RootStackParamList } from '../../Navigations/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

// ── Date helpers ──────────────────────────────────────────────────────────────
const todayISO = () => new Date().toISOString().split('T')[0];

const fmtDisplay = (iso: string) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};

const isoFromParts = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const daysInMonth = (y: number, m: number) => new Date(y, m, 0).getDate();
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const fmt = (n: number | null | undefined, dec = 2, apiError = false): string =>
  apiError || n === null ? 'N/A' : (n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec });

const W = Dimensions.get('window').width;

// ── Payment colour map ────────────────────────────────────────────────────────
const PAYMENT_COLORS: Record<string, string> = {
  'CASH':         '#2E7D32',
  'CREDIT CARD':  '#1565C0',
  'UPI':          '#6A1B9A',
  'NETBANKING':   '#0277BD',
  'GIFT VOUCHER': '#EF6C00',
  'PURCHASE':     '#4E342E',
};
const paymentColor = (type: string) => PAYMENT_COLORS[type] ?? '#546E7A';

// ── Screen ────────────────────────────────────────────────────────────────────
const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const slideAnim = useRef(new Animated.Value(W * 0.78)).current;

  const openSidebar = () => {
    setSidebarOpen(true);
    Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }).start();
  };
  const closeSidebar = () => {
    Animated.timing(slideAnim, { toValue: W * 0.78, duration: 240, useNativeDriver: true }).start(() => setSidebarOpen(false));
  };
  const [operName,  setOperName]            = useState('');
  const [fromDate,  setFromDate]            = useState(todayISO());
  const [toDate,    setToDate]              = useState(todayISO());
  const [datePickerField, setDatePickerField] = useState<'from' | 'to' | null>(null);
  const [dpValue,         setDpValue]         = useState('');

  const { data, loading, error, fetch } = useDashboard();

  useEffect(() => {
    AsyncStorageHelper.getOperName().then(n => { if (n) setOperName(n); });
  }, []);

  useEffect(() => {
    fetch(fromDate, toDate);
  }, []); // load on mount

  const handleRefresh = useCallback(() => fetch(fromDate, toDate), [fromDate, toDate, fetch]);
  const handleApply   = useCallback(() => fetch(fromDate, toDate), [fromDate, toDate, fetch]);

  const handleReset = useCallback(() => {
    const today = todayISO();
    setFromDate(today);
    setToDate(today);
    fetch(today, today);
  }, [fetch]);

  const openDatePicker = (field: 'from' | 'to') => {
    setDatePickerField(field);
    setDpValue(field === 'from' ? fromDate : toDate);
  };

  const confirmDate = () => {
    if (datePickerField === 'from') setFromDate(dpValue);
    else if (datePickerField === 'to') setToDate(dpValue);
    setDatePickerField(null);
  };

  const handleLogout = async () => {
    await AsyncStorageHelper.clearSession();
    navigation.replace('Login');
  };

  // Derived
  const apiError       = !!error && !data;
  const totalSales     = data ? sumByType(data.salesCollection, 'Sales Amount')        : null;
  const totalReturn    = data ? sumByType(data.salesCollection, 'Sales Return Amount') : null;
  const totalCancel    = data ? sumByType(data.salesCollection, 'Cancel Amount')       : null;
  const netSales       = (totalSales !== null && totalReturn !== null && totalCancel !== null)
    ? totalSales - totalReturn - totalCancel
    : null;
  const paymentSummary  = data ? getPaymentSummary(data.salesCollection)  : [];
  const nodeBreakdown   = data ? getNodeBreakdown(data.salesCollection)   : [];

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="light-content" backgroundColor={Colors.primary} />

      {/* ── Top Bar ── */}
      <View style={s.topBar}>
        <View>
          <Text style={s.appName}>RTM POS</Text>
          {operName ? <Text style={s.welcomeTxt}>Welcome, {operName} 👋</Text> : null}
        </View>
        <TouchableOpacity onPress={openSidebar} style={s.menuBtn} activeOpacity={0.8}>
          <Text style={s.menuTxt}>☰</Text>
        </TouchableOpacity>
      </View>

      {/* ── Content ── */}
      <View style={s.content}>
        <ScrollView
            contentContainerStyle={s.scroll}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={loading} onRefresh={handleRefresh} colors={[Colors.primary]} />}
          >
            {/* Date Range */}
            <View style={s.dateCard}>
              <Text style={s.dateSectionLabel}>Date Range</Text>
              <View style={s.dateRow}>
                <TouchableOpacity style={s.dateBtn} onPress={() => openDatePicker('from')} activeOpacity={0.8}>
                  <Text style={s.dateBtnLabel}>From</Text>
                  <Text style={s.dateBtnValue}>📅 {fmtDisplay(fromDate)}</Text>
                </TouchableOpacity>
                <View style={s.dateSep}><Text style={s.dateSepTxt}>→</Text></View>
                <TouchableOpacity style={s.dateBtn} onPress={() => openDatePicker('to')} activeOpacity={0.8}>
                  <Text style={s.dateBtnLabel}>To</Text>
                  <Text style={s.dateBtnValue}>📅 {fmtDisplay(toDate)}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.applyBtn} onPress={handleApply} activeOpacity={0.8}>
                  <Text style={s.applyBtnTxt}>Apply</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.resetBtn} onPress={handleReset} activeOpacity={0.8}>
                  <Text style={s.resetBtnTxt}>↺</Text>
                </TouchableOpacity>
              </View>
            </View>

            {!!error && (
              <View style={s.errorBox}>
                <Text style={s.errorTxt}>⚠  {error}</Text>
              </View>
            )}

            {loading && !data && (
              <View style={s.loaderWrap}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={s.loaderTxt}>Loading dashboard…</Text>
              </View>
            )}

            {!!data && (
              <>
                {/* Hero cards */}
                <View style={s.heroRow}>
                  <HeroCard icon="🧾" label="Total Bills"  value={data.billCount ?? 0}                               color={Colors.primary} />
                  <HeroCard icon="👥" label="Customers"    value={fmt(data.masterSummary.uniqueCustomers, 0)}            color="#6A1B9A" />
                  <HeroCard icon="🏷️" label="Tagged Pcs"  value={fmt(data.masterSummary.taggedPieces, 0)}              color="#2E7D32" />
                </View>

                {/* Sales Overview */}
                <SectionCard title="Sales Overview" icon="📊">
                  <StatRow label="Gross Sales"   value={totalSales  !== null ? `₹ ${fmt(totalSales)}`  : 'N/A'} valueColor={Colors.primary} bold />
                  <StatRow label="Sales Return"  value={totalReturn !== null ? `₹ ${fmt(totalReturn)}` : 'N/A'} valueColor={Colors.error} />
                  <StatRow label="Cancel Amount" value={totalCancel !== null ? `₹ ${fmt(totalCancel)}` : 'N/A'} valueColor={Colors.warning} />
                  <View style={s.divider} />
                  <StatRow label="Net Sales"     value={netSales    !== null ? `₹ ${fmt(netSales)}`    : 'N/A'} valueColor={Colors.success} bold />
                </SectionCard>


                {/* Payment Collection */}
                {paymentSummary.length > 0 && (
                  <SectionCard title="Payment Collection" icon="💳">
                    {paymentSummary.map(p => (
                      <View key={p.type} style={s.paymentRow}>
                        <View style={[s.paymentDot, { backgroundColor: paymentColor(p.type) }]} />
                        <Text style={s.paymentType}>{p.type}</Text>
                        <Text style={[s.paymentAmt, { color: paymentColor(p.type) }]}>₹ {fmt(p.amount)}</Text>
                      </View>
                    ))}
                  </SectionCard>
                )}

                {/* Estimates */}
                <SectionCard title="Estimates" icon="📋">
                  <StatRow label="Estimate Amount"  value={`₹ ${fmt(data.estimates.estimateAmount)}`}    valueColor={Colors.primary} bold />
                  <StatRow label="Purchase Amount"  value={`₹ ${fmt(data.estimates.purchaseAmount)}`}    valueColor={Colors.textPrimary} />
                  <StatRow label="Sales Return"     value={`₹ ${fmt(data.estimates.salesReturnAmount)}`} valueColor={Colors.error} />
                  <View style={s.divider} />
                  <StatRow label="Total Discount"   value={`₹ ${fmt(data.estimates.totalDiscount)}`}     valueColor={Colors.warning} />
                  <StatRow label="Total Tax"        value={`₹ ${fmt(data.estimates.totalTax)}`}          valueColor={Colors.textSecondary} />
                </SectionCard>

                

                {/* Node-wise Breakdown */}
                {nodeBreakdown.length > 0 && (
                  <SectionCard title="Node-wise Breakdown" icon="🏪">
                    {/* Header */}
                    <View style={s.nodeRow}>
                      <Text style={[s.nodeCell, s.nodeHead, { flex: 2 }]}>Counter</Text>
                      <Text style={[s.nodeCell, s.nodeHead]}>Sales</Text>
                      <Text style={[s.nodeCell, s.nodeHead]}>Returns</Text>
                      <Text style={[s.nodeCell, s.nodeHead]}>Cancels</Text>
                      <Text style={[s.nodeCell, s.nodeHead]}>Net</Text>
                    </View>
                    <View style={s.divider} />
                    {nodeBreakdown.map((row, i) => (
                      <View key={row.nodeName}>
                        <View style={s.nodeRow}>
                          <Text style={[s.nodeCell, s.nodeName, { flex: 2 }]} numberOfLines={2}>{row.nodeName}</Text>
                          <Text style={[s.nodeCell, { color: Colors.primary }]}>₹{fmt(row.sales, 0)}</Text>
                          <Text style={[s.nodeCell, { color: Colors.error }]}>₹{fmt(row.returns, 0)}</Text>
                          <Text style={[s.nodeCell, { color: Colors.warning }]}>₹{fmt(row.cancels, 0)}</Text>
                          <Text style={[s.nodeCell, { color: Colors.success, fontWeight: '700' }]}>₹{fmt(row.net, 0)}</Text>
                        </View>
                        {i < nodeBreakdown.length - 1 && <View style={s.nodeDivider} />}
                      </View>
                    ))}
                  </SectionCard>
                )}

                {/* Master Summary */}
                <SectionCard title="Master Summary" icon="🗂️">
                  <View style={s.masterGrid}>
                    <MasterChip icon="📦" label="Products"     value={data.masterSummary.activeProducts} />
                    <MasterChip icon="🗃️" label="Sub Products" value={data.masterSummary.activeSubProducts} />
                    <MasterChip icon="👷" label="Employees"    value={data.masterSummary.employees} />
                    <MasterChip icon="🏪" label="Operators"    value={data.masterSummary.operators} />
                    <MasterChip icon="🤝" label="Vendors"      value={data.masterSummary.vendors} />
                    <MasterChip icon="🏷️" label="Non-Tagged"  value={data.masterSummary.nonTaggedPieces} />
                  </View>
                  <View style={s.divider} />
                  <StatRow label="Tagged Stock Value" value={`₹ ${fmt(data.masterSummary.taggedValue)}`} valueColor={Colors.primary} bold />
                </SectionCard>
              </>
            )}

            <View style={{ height: Spacing.xxxl }} />
          </ScrollView>
      </View>

      {/* ── Sidebar Drawer ── */}
      <Modal visible={sidebarOpen} animationType="none" transparent onRequestClose={closeSidebar}>
        <Pressable style={s.sidebarBackdrop} onPress={closeSidebar}>
          <Animated.View style={[s.sidebar, { transform: [{ translateX: slideAnim }] }]}>
            <Pressable onPress={e => e.stopPropagation()}>
            <View style={s.sidebarHeader}>
              <Text style={s.sidebarTitle}>RTM POS</Text>
              {operName ? <Text style={s.sidebarSub}>{operName}</Text> : null}
            </View>

            <Text style={s.sidebarSection}>MODULES</Text>

            <TouchableOpacity style={s.sidebarItem} activeOpacity={0.8}
              onPress={() => { closeSidebar(); navigation.navigate('Estimation'); }}>
              <View style={[s.sidebarIconWrap, { backgroundColor: '#E3F2FD' }]}>
                <Text style={s.sidebarIcon}>📋</Text>
              </View>
              <View style={s.sidebarItemTxt}>
                <Text style={s.sidebarItemTitle}>Estimation</Text>
                <Text style={s.sidebarItemSub}>Create &amp; manage estimates</Text>
              </View>
              <Text style={s.sidebarArrow}>›</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.sidebarItem} activeOpacity={0.8}
              onPress={() => { closeSidebar(); navigation.navigate('RemainingStock'); }}>
              <View style={[s.sidebarIconWrap, { backgroundColor: '#E8F5E9' }]}>
                <Text style={s.sidebarIcon}>📦</Text>
              </View>
              <View style={s.sidebarItemTxt}>
                <Text style={s.sidebarItemTitle}>Remaining Stock</Text>
                <Text style={s.sidebarItemSub}>View &amp; filter stock balances</Text>
              </View>
              <Text style={s.sidebarArrow}>›</Text>
            </TouchableOpacity>

            <View style={s.sidebarDivider} />

            <TouchableOpacity style={s.sidebarLogout} activeOpacity={0.8} onPress={handleLogout}>
              <Text style={s.sidebarLogoutTxt}>⏻  Logout</Text>
            </TouchableOpacity>
            </Pressable>
          </Animated.View>
        </Pressable>
      </Modal>

      {/* ── Date Picker Modal ── */}
      <Modal
        visible={datePickerField !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setDatePickerField(null)}
      >
        <Pressable style={s.dpBackdrop} onPress={() => setDatePickerField(null)}>
          <Pressable onPress={e => e.stopPropagation()} style={s.dpCard}>
            <Text style={s.dpTitle}>{datePickerField === 'from' ? 'From Date' : 'To Date'}</Text>
            <DatePicker value={dpValue} onChange={setDpValue} />
            <View style={s.dpActions}>
              <TouchableOpacity style={s.dpCancel} onPress={() => setDatePickerField(null)}>
                <Text style={s.dpCancelTxt}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.dpConfirm} onPress={confirmDate}>
                <Text style={s.dpConfirmTxt}>Confirm</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

// ── Sub-components ────────────────────────────────────────────────────────────

const HeroCard = ({ icon, label, value, color }: { icon: string; label: string; value: string | number; color: string }) => (
  <View style={[s.heroCard, { borderTopColor: color }]}>
    <Text style={s.heroIcon}>{icon}</Text>
    <Text style={[s.heroValue, { color }]}>{value}</Text>
    <Text style={s.heroLabel}>{label}</Text>
  </View>
);

const SectionCard = ({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) => (
  <View style={s.sectionCard}>
    <View style={s.sectionHeader}>
      <Text style={s.sectionIcon}>{icon}</Text>
      <Text style={s.sectionTitle}>{title}</Text>
    </View>
    {children}
  </View>
);

const StatRow = ({ label, value, valueColor, bold }: { label: string; value: string; valueColor?: string; bold?: boolean }) => (
  <View style={s.statRow}>
    <Text style={s.statLabel}>{label}</Text>
    <Text style={[s.statValue, valueColor ? { color: valueColor } : null, bold ? { fontWeight: '700' } : null]}>
      {value}
    </Text>
  </View>
);

const MasterChip = ({ icon, label, value }: { icon: string; label: string; value: number | null | undefined }) => (
  <View style={s.masterChip}>
    <Text style={s.masterChipIcon}>{icon}</Text>
    <Text style={s.masterChipValue}>{value == null ? 'N/A' : value.toLocaleString('en-IN')}</Text>
    <Text style={s.masterChipLabel}>{label}</Text>
  </View>
);

// ── Spinner Date Picker ───────────────────────────────────────────────────────
const DatePicker = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => {
  const parts = value.split('-');
  const y = parseInt(parts[0]) || new Date().getFullYear();
  const m = parseInt(parts[1]) || new Date().getMonth() + 1;
  const d = parseInt(parts[2]) || new Date().getDate();

  const clamp = (val: number, min: number, max: number) => Math.min(max, Math.max(min, val));
  const update = (ny: number, nm: number, nd: number) => {
    const maxD = daysInMonth(ny, nm);
    onChange(isoFromParts(ny, nm, clamp(nd, 1, maxD)));
  };

  return (
    <View style={s.dpSpinner}>
      <SpinCol label="Day"   value={String(d).padStart(2, '0')}
        onUp={() => update(y, m, d < daysInMonth(y,m) ? d+1 : 1)}
        onDown={() => update(y, m, d > 1 ? d-1 : daysInMonth(y,m))} />
      <SpinCol label="Month" value={MONTHS[m-1]}
        onUp={() => update(y, m < 12 ? m+1 : 1, d)}
        onDown={() => update(y, m > 1 ? m-1 : 12, d)} />
      <SpinCol label="Year"  value={String(y)}
        onUp={() => update(y+1, m, d)}
        onDown={() => update(y-1, m, d)} />
    </View>
  );
};

const SpinCol = ({ label, value, onUp, onDown }: { label: string; value: string; onUp: () => void; onDown: () => void }) => (
  <View style={s.spinCol}>
    <Text style={s.spinLabel}>{label}</Text>
    <TouchableOpacity style={s.spinArrow} onPress={onUp} activeOpacity={0.7}>
      <Text style={s.spinArrowTxt}>▲</Text>
    </TouchableOpacity>
    <View style={s.spinValue}><Text style={s.spinValueTxt}>{value}</Text></View>
    <TouchableOpacity style={s.spinArrow} onPress={onDown} activeOpacity={0.7}>
      <Text style={s.spinArrowTxt}>▼</Text>
    </TouchableOpacity>
  </View>
);

// ── Styles ────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: Colors.primary },
  content: { flex: 1, backgroundColor: Colors.background },

  // Top bar
  topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl, paddingTop: Spacing.xxl, paddingBottom: Spacing.lg,
    backgroundColor: Colors.primary,
  },
  appName:    { fontSize: Typography.fontSizeXXL, fontWeight: '800', color: Colors.white },
  welcomeTxt: { fontSize: Typography.fontSizeSM, color: 'rgba(255,255,255,0.8)', marginTop: 2 },
  menuBtn:    { backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  menuTxt:    { fontSize: 22, color: Colors.white, fontWeight: '700' },

  scroll: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },

  // Sidebar
  sidebarBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', flexDirection: 'row-reverse' },
  sidebar: {
    width: W * 0.78, backgroundColor: Colors.white, paddingTop: Spacing.xxl,
    paddingBottom: Spacing.xxxl, ...Shadow.lg,
  },
  sidebarHeader: {
    paddingHorizontal: Spacing.xl, paddingBottom: Spacing.lg,
    borderBottomWidth: 1, borderBottomColor: Colors.border, marginBottom: Spacing.md,
  },
  sidebarTitle:   { fontSize: Typography.fontSizeXXL, fontWeight: '800', color: Colors.primary },
  sidebarSub:     { fontSize: Typography.fontSizeSM, color: Colors.textSecondary, marginTop: 2 },
  sidebarSection: {
    fontSize: 10, fontWeight: '700', color: Colors.textDisabled,
    letterSpacing: 1, paddingHorizontal: Spacing.xl, marginBottom: Spacing.sm,
  },
  sidebarItem: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md,
  },
  sidebarIconWrap: { width: 42, height: 42, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center', marginRight: Spacing.md },
  sidebarIcon:     { fontSize: 22 },
  sidebarItemTxt:  { flex: 1 },
  sidebarItemTitle:{ fontSize: Typography.fontSizeMD, fontWeight: Typography.fontWeightBold, color: Colors.textPrimary },
  sidebarItemSub:  { fontSize: Typography.fontSizeXS, color: Colors.textSecondary, marginTop: 2 },
  sidebarArrow:    { fontSize: 24, color: Colors.textDisabled },
  sidebarDivider:  { height: 1, backgroundColor: Colors.border, marginHorizontal: Spacing.xl, marginVertical: Spacing.lg },
  sidebarLogout: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md,
  },
  sidebarLogoutTxt:{ fontSize: Typography.fontSizeMD, color: Colors.error, fontWeight: Typography.fontWeightSemiBold },

  // Date range
  dateCard: {
    backgroundColor: Colors.white, borderRadius: Radius.lg, padding: Spacing.md,
    marginBottom: Spacing.lg, ...Shadow.sm,
  },
  dateSectionLabel: {
    fontSize: Typography.fontSizeXS, fontWeight: Typography.fontWeightBold,
    color: Colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.7,
    marginBottom: Spacing.sm,
  },
  dateRow:      { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  dateBtn:      { flex: 1, backgroundColor: Colors.background, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, padding: Spacing.sm },
  dateBtnLabel: { fontSize: 10, color: Colors.textSecondary, fontWeight: '600', textTransform: 'uppercase' },
  dateBtnValue: { fontSize: Typography.fontSizeSM, color: Colors.textPrimary, fontWeight: '600', marginTop: 2 },
  dateSep:      { alignItems: 'center' },
  dateSepTxt:   { fontSize: 16, color: Colors.textDisabled },
  applyBtn:     { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm + 2 },
  applyBtnTxt:  { fontSize: Typography.fontSizeSM, color: Colors.white, fontWeight: Typography.fontWeightBold },
  resetBtn:     { backgroundColor: Colors.background, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: Spacing.sm + 2, paddingVertical: Spacing.sm + 2 },
  resetBtnTxt:  { fontSize: 16, color: Colors.textSecondary, fontWeight: '700' },

  errorBox:  { backgroundColor: Colors.errorBg, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.md, borderLeftWidth: 3, borderLeftColor: Colors.error },
  errorTxt:  { color: Colors.error, fontSize: Typography.fontSizeSM },
  loaderWrap:{ alignItems: 'center', paddingVertical: Spacing.xxxl },
  loaderTxt: { marginTop: Spacing.md, color: Colors.textSecondary, fontSize: Typography.fontSizeSM },

  // Hero cards
  heroRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.lg },
  heroCard: { flex: 1, backgroundColor: Colors.white, borderRadius: Radius.lg, padding: Spacing.md, alignItems: 'center', borderTopWidth: 3, ...Shadow.sm },
  heroIcon:  { fontSize: 22, marginBottom: 4 },
  heroValue: { fontSize: Typography.fontSizeLG, fontWeight: '800', marginBottom: 2 },
  heroLabel: { fontSize: 10, color: Colors.textSecondary, fontWeight: '600', textTransform: 'uppercase', textAlign: 'center' },

  // Section cards
  sectionCard:   { backgroundColor: Colors.white, borderRadius: Radius.lg, padding: Spacing.lg, marginBottom: Spacing.lg, ...Shadow.sm },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border },
  sectionIcon:   { fontSize: 18 },
  sectionTitle:  { fontSize: Typography.fontSizeMD, fontWeight: Typography.fontWeightBold, color: Colors.textPrimary },

  statRow:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  statLabel: { fontSize: Typography.fontSizeSM, color: Colors.textSecondary, flex: 1 },
  statValue: { fontSize: Typography.fontSizeSM, color: Colors.textPrimary, textAlign: 'right' },
  divider:   { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.sm },

  // Payment rows
  paymentRow:  { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, gap: Spacing.sm },
  paymentDot:  { width: 10, height: 10, borderRadius: 5 },
  paymentType: { flex: 1, fontSize: Typography.fontSizeSM, color: Colors.textPrimary, fontWeight: '500' },
  paymentAmt:  { fontSize: Typography.fontSizeSM, fontWeight: Typography.fontWeightBold },

  // Node breakdown table
  nodeRow:     { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  nodeCell:    { flex: 1, fontSize: 11, color: Colors.textPrimary, textAlign: 'right' },
  nodeHead:    { color: Colors.textSecondary, fontWeight: '700', textTransform: 'uppercase', fontSize: 10 },
  nodeName:    { textAlign: 'left', fontWeight: '600', fontSize: 11, color: Colors.textPrimary },
  nodeDivider: { height: 1, backgroundColor: Colors.border, opacity: 0.5 },

  // Master grid
  masterGrid:      { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.sm },
  masterChip:      { width: (W - Spacing.lg * 2 - Spacing.lg * 2 - Spacing.sm * 2) / 3, backgroundColor: Colors.background, borderRadius: Radius.md, padding: Spacing.sm, alignItems: 'center' },
  masterChipIcon:  { fontSize: 20, marginBottom: 4 },
  masterChipValue: { fontSize: Typography.fontSizeMD, fontWeight: '800', color: Colors.textPrimary },
  masterChipLabel: { fontSize: 9, color: Colors.textSecondary, fontWeight: '600', textTransform: 'uppercase', textAlign: 'center', marginTop: 2 },



  // Date picker modal
  dpBackdrop:  { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: Spacing.xl },
  dpCard:      { backgroundColor: Colors.white, borderRadius: 20, padding: Spacing.xl, width: '100%', ...Shadow.lg },
  dpTitle:     { fontSize: Typography.fontSizeLG, fontWeight: Typography.fontWeightBold, color: Colors.textPrimary, textAlign: 'center', marginBottom: Spacing.lg },
  dpActions:   { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.xl },
  dpCancel:    { flex: 1, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingVertical: Spacing.md, alignItems: 'center' },
  dpCancelTxt: { color: Colors.textSecondary, fontWeight: Typography.fontWeightSemiBold },
  dpConfirm:   { flex: 2, backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.md, alignItems: 'center' },
  dpConfirmTxt:{ color: Colors.white, fontWeight: Typography.fontWeightBold, fontSize: Typography.fontSizeMD },

  dpSpinner:    { flexDirection: 'row', justifyContent: 'center', gap: Spacing.lg },
  spinCol:      { alignItems: 'center', minWidth: 72 },
  spinLabel:    { fontSize: Typography.fontSizeXS, color: Colors.textSecondary, marginBottom: Spacing.sm, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  spinArrow:    { width: 48, height: 40, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.background, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border },
  spinArrowTxt: { fontSize: 16, color: Colors.primary, fontWeight: '700' },
  spinValue:    { paddingVertical: Spacing.md, alignItems: 'center', minWidth: 72 },
  spinValueTxt: { fontSize: Typography.fontSizeLG, fontWeight: '700', color: Colors.textPrimary },
});

export default HomeScreen;
