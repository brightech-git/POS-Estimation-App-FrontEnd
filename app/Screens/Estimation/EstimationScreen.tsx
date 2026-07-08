import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CameraView, useCameraPermissions } from 'expo-camera';

import Header                            from '../../components/common/Header';
import { useToast }                      from '../../components/common/Toast';
import { Colors, Typography, Spacing, Radius, Shadow } from '../../components/common/theme';
import { GstCalculator }                 from '../../utils/GstCalculator';
import { useFetchControls, useTagLookup, useSaveEstimate } from '../../api/hooks/useEstimation';
import { useEstimationPrint }            from '../../api/hooks/useEstimationPrint';
import { useRePrint }                    from '../../api/hooks/useRePrint';
import {
  ImageBitmapProcessor,
  type ImageBitmapProcessorHandle,
}                                        from '../../utils/ImageBitmapProcessor';
import { useEmployeeService }            from '../../api/hooks/useEmployee';
import { AsyncStorageHelper }            from '../../utils/AsyncStorageHelper';
import type { EstimationItem }           from '../../types/estimation';
import type { CustomerInfo }             from '../../types/customer';
import type { RootStackParamList }       from '../../Navigations/AppNavigator';
import CustomerModal                     from '../../components/Estimation/CustomerModal';
import { fetchDiscountByProduct, resolveDiscount } from '../../api/services/discountService';

type Props = NativeStackScreenProps<RootStackParamList, 'Estimation'>;

// ─── helpers ─────────────────────────────────────────────────────────────────
const fmt = GstCalculator.fmt;

// ─── Component ────────────────────────────────────────────────────────────────
const EstimationScreen: React.FC<Props> = ({ navigation }) => {
  const toast = useToast();
  const tagRef      = useRef<TextInput>(null);
  const qtyRef      = useRef<TextInput>(null);
  const discRef     = useRef<TextInput>(null);
  const salesmanRef = useRef<TextInput>(null);

  const { taxType, fetchControls } = useFetchControls();
  const { product, searching, error: lookupError, lookup, clearProduct } = useTagLookup(taxType);
  const { saving, saveError, savedEstNo, save, clearSaveError } = useSaveEstimate();
  const processorRef = useRef<ImageBitmapProcessorHandle>(null);
  const { executePrint, printing, activePrinter, refreshPrinter } = useEstimationPrint(processorRef);
  const { lastEstNo, fetching: dupFetching, loadLastEst, fetchParams: fetchDupParams } = useRePrint();
  const employeeService = useEmployeeService();
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [tagInput,         setTagInput]         = useState('');
  const [showScanner,      setShowScanner]      = useState(false);
  const [scanned,          setScanned]          = useState(false);
  const [qty,              setQty]              = useState('1');
  const [discPer,          setDiscPer]          = useState('');
  const [salesman,         setSalesman]         = useState('');
  const [salesmanName,     setSalesmanName]     = useState('');
  const [lookingUpSalesman,setLookingUpSalesman]= useState(false);
  const [items,            setItems]            = useState<EstimationItem[]>([]);
  const [operCode,         setOperCode]         = useState('');
  const [showCustomerModal,setShowCustomerModal]= useState(false);
  const [dupInput,         setDupInput]         = useState('');

  // ── Print params snapshot (captured before form is reset) ─────────
  const printParamsRef = useRef<{
    estNo: string;
    billDate: string;
    billTime: string;
    items: EstimationItem[];
    customerInfo: CustomerInfo | null;
    salesman: string;
  } | null>(null);

  // Load operator code + controls on mount
  useEffect(() => {
    fetchControls();
    AsyncStorageHelper.getOperator().then(op => {
      if (op?.OPER_CODE) setOperCode(String(op.OPER_CODE));
    });
  }, []);

  // Refresh printer + last est no when screen comes into focus
  useEffect(() => {
    const unsubscribe = navigation.addListener('focus', () => {
      refreshPrinter();
      loadLastEst();
    });
    return unsubscribe;
  }, [navigation, refreshPrinter, loadLastEst]);

  // When tag lookup returns product — set qty, fetch discount, focus appropriately
  useEffect(() => {
    if (!product) return;

    // Reset both fields immediately so stale values never show
    setQty(product.weight && product.weight > 0 ? String(product.weight) : '1');
    setDiscPer('');

    const productCode = product.productCode;
    if (productCode) {
      fetchDiscountByProduct(productCode)
        .then(res => {
          const discounts = res?.discounts ?? (res as any)?.data?.discounts ?? [];
          const discPct = resolveDiscount(discounts);
          if (discPct > 0) {
            setDiscPer(String(discPct));
            toast.show({ message: `Discount ${discPct}% applied`, type: 'info' });
          }
          setTimeout(() => qtyRef.current?.focus(), 150);
        })
        .catch(() => setTimeout(() => qtyRef.current?.focus(), 100));
    } else {
      setTimeout(() => qtyRef.current?.focus(), 100);
    }
  }, [product]);

  // lookup error toast
  useEffect(() => {
    if (lookupError) {
      toast.show({ message: lookupError, type: 'error' });
      setTagInput('');
      setTimeout(() => tagRef.current?.focus(), 100);
    }
  }, [lookupError]);

  // save error toast
  useEffect(() => {
    if (saveError) { toast.show({ message: saveError, type: 'error' }); clearSaveError(); }
  }, [saveError]);

  // Save success → TCP print + refresh last est no
  useEffect(() => {
    if (savedEstNo && printParamsRef.current) {
      const params = { ...printParamsRef.current, estNo: savedEstNo };
      printParamsRef.current = null;
      executePrint(params);
      loadLastEst();   // update "D XXXX" button to the just-saved bill
    }
  }, [savedEstNo]);

  // ── Tag search — manual only (button / Enter). Camera scan auto-fetches. ──
  const handleTagSubmit = useCallback(() => {
    if (!tagInput.trim()) return;
    lookup(tagInput.trim());
  }, [tagInput, lookup]);

  // ── Open barcode scanner ──────────────────────────────────────────
  const handleOpenScanner = async () => {
    if (!cameraPermission?.granted) {
      const result = await requestCameraPermission();
      if (!result.granted) {
        Alert.alert('Camera Permission', 'Camera access is required to scan barcodes.');
        return;
      }
    }
    setScanned(false);
    setShowScanner(true);
  };

  const handleBarcodeScan = useCallback(({ data }: { data: string }) => {
    if (scanned) return;   // ignore duplicate fires
    setScanned(true);
    setShowScanner(false);
    setTagInput(data);
    setTimeout(() => lookup(data), 100);  // give state time to settle
  }, [scanned, lookup]);

  // ── QTY change — enforce max available pieces ─────────────────────
  const availablePieces = product
    ? (product.pieces ?? product.stockPieces ?? product.availablePieces ?? 0)
    : 0;

  const handleQtyChange = useCallback((text: string) => {
    if (text === '' || text === '.') { setQty(text); return; }
    const num = Number(text);
    if (isNaN(num)) return;
    if (availablePieces > 0 && num > availablePieces) {
      toast.show({ message: `Only ${availablePieces} pcs available`, type: 'warning', duration: 2000 });
      setQty(String(availablePieces));
      return;
    }
    setQty(text);
  }, [availablePieces]);

  // ── Add item ──────────────────────────────────────────────────────
  const handleAdd = useCallback(() => {
    if (!product) { toast.show({ message: 'Scan or enter a tag / barcode first', type: 'warning' }); return; }
    const q = Number(qty);
    if (!q || q <= 0) { toast.show({ message: 'Enter a valid quantity', type: 'warning' }); return; }

    const avail = product.pieces ?? product.stockPieces ?? product.availablePieces ?? 0;
    if (avail > 0 && q > avail) {
      toast.show({ message: `Max allowed: ${avail} pcs`, type: 'warning' });
      setQty(String(avail));
      return;
    }

    if (!salesman.trim()) { toast.show({ message: 'Enter salesman code', type: 'warning' }); return; }

    const tagKey = product.tagNo || product.orionBarcode || '';
    if (tagKey && items.some(i => i.tagNo === tagKey || i.ORIONBARCODE === tagKey)) {
      toast.show({ message: `Tag ${tagKey} already added`, type: 'warning' }); return;
    }

    const rate    = product.sellingRate || product.mrp || 0;
    const weight  = product.weight || 0;
    const gstPer  = (product.aboveCgstTaxPer || 0) + (product.aboveSgstTaxPer || 0);
    const disc    = parseFloat(discPer) || 0;
    const calc    = GstCalculator.calculate(taxType, q, rate, disc, gstPer, weight);

    const newItem: EstimationItem = {
      sno:            items.length + 1,
      tagNo:          product.tagNo || product.orionBarcode || '',
      productName:    product.productName || '',
      subProductName: product.subProductName || '',
      qty:            q,
      uom:            product.unitName || (weight > 0 ? 'KGS' : 'PCS'),
      rate,
      weight,
      discPer:        disc,
      discount:       calc.DISCOUNTAMOUNT,
      amount:         calc.AMOUNT,
      gst:            calc.TAXAMOUNT,
      total:          calc.TOTAL,
      TAXPER:         gstPer,
      CGSTPER:        gstPer / 2,
      CGSTAMOUNT:     calc.CGSTAMOUNT,
      SGSTPER:        gstPer / 2,
      SGSTAMOUNT:     calc.SGSTAMOUNT,
      IGSTPER:        0,
      IGSTAMOUNT:     0,
      PRODUCTCODE:    product.productCode || 0,
      SUBPRODUCTCODE: product.subProductCode || 0,
      ORIONBARCODE:   product.orionBarcode || product.tagNo || '',
      MRP:            product.mrp || rate,
      HSNCODE:        product.hsnCode || '',
      HSNTAXCODE:     product.hsnTaxCode || 0,
      SALEMANCODE:    salesman.trim(),
      UNIQUEKEY:      product.sourceTable || 'TRN001',
      CGSTTAXCODE:    product.cgstTaxCode || 0,
      SGSTTAXCODE:    product.sgstTaxCode || 0,
      IGSTTAXCODE:    product.igstTaxCode || 0,
      BRANDCODE:      product.brandCode || 0,
      SIZECODE:       product.sizeCode || 0,
    };

    setItems(prev => [...prev, newItem].map((it, i) => ({ ...it, sno: i + 1 })));
    toast.show({ message: 'Item added', type: 'success', duration: 1500 });

    setTagInput('');
    setQty('1');
    setDiscPer('');
    clearProduct();
    setTimeout(() => tagRef.current?.focus(), 100);
  }, [product, qty, discPer, salesman, items, taxType, clearProduct]);

  // ── Delete item ───────────────────────────────────────────────────
  const handleDelete = (index: number) => {
    setItems(prev => prev.filter((_, i) => i !== index).map((it, i) => ({ ...it, sno: i + 1 })));
  };

  // ── Clear all ─────────────────────────────────────────────────────
  const handleClear = () => {
    Alert.alert('Clear All', 'Remove all items?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear', style: 'destructive', onPress: () => {
          setItems([]);
          setTagInput('');
          setQty('1');
          setDiscPer('');
          setSalesman('');
          clearProduct();
          setTimeout(() => tagRef.current?.focus(), 100);
        },
      },
    ]);
  };

  // ── Save flow ─────────────────────────────────────────────────────
  const handleSave = () => {
    if (!items.length) { toast.show({ message: 'Add at least one item', type: 'warning' }); return; }
    setShowCustomerModal(true);
  };

  // ── Salesman code → name (immediate debounced lookup) ───────────────
  useEffect(() => {
    const code = salesman.trim();
    if (!code) { setSalesmanName(''); return; }
    const timer = setTimeout(async () => {
      setLookingUpSalesman(true);
      try {
        const emp = await employeeService.findEmployeeByCode(code);
        if (emp) {
          setSalesmanName([emp.EMPNAME, emp.EMPSURNAME].filter(Boolean).join(' '));
        } else {
          setSalesmanName('');
          toast.show({ message: `No employee found for code "${code}"`, type: 'warning' });
        }
      } catch {
        setSalesmanName('');
      } finally {
        setLookingUpSalesman(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [salesman]);

  // Snapshot print params before clearing form
  const snapshotPrint = (customerInfo: CustomerInfo | null) => {
    const now = new Date();
    printParamsRef.current = {
      estNo:        '',   // filled in when savedEstNo arrives
      billDate:     now.toLocaleDateString('en-IN'),
      billTime:     `${String(now.getHours() % 12 || 12).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} ${now.getHours() >= 12 ? 'PM' : 'AM'}`,
      items:        [...items],
      customerInfo,
      salesman: salesmanName || salesman,   // prefer full name, fallback to code
    };
  };

  const resetForm = () => {
    setItems([]);
    setTagInput('');
    setQty('1');
    setDiscPer('');
    setSalesman('');
    setSalesmanName('');
    clearProduct();
    setTimeout(() => tagRef.current?.focus(), 100);
  };

  const handleCustomerConfirm = async (customerInfo: CustomerInfo) => {
    setShowCustomerModal(false);
    snapshotPrint(customerInfo);
    const estNo = await save(items, taxType, operCode, customerInfo);
    if (estNo) resetForm();
  };

  const handleCustomerSkip = async () => {
    setShowCustomerModal(false);
    snapshotPrint(null);
    const estNo = await save(items, taxType, operCode, null);
    if (estNo) resetForm();
  };

  // ── Duplicate / re-print ──────────────────────────────────────────
  const handleDupPrint = useCallback(async (forceEstNo?: number) => {
    const no = forceEstNo ?? parseInt(dupInput, 10);
    const params = await fetchDupParams(no);
    if (params) await executePrint(params as any);
  }, [dupInput, fetchDupParams, executePrint]);

  // ── Totals ────────────────────────────────────────────────────────
  const totals = GstCalculator.calculateTotals(items);

  // ── Render ────────────────────────────────────────────────────────
  return (
    <View style={styles.root}>
      <Header
        title="Estimation"
        showMenu
        onMenu={() => (navigation as any).openDrawer()}
        actions={[
          {
            icon: <Text style={styles.headerIcon}>🖨</Text>,
            onPress: () => navigation.navigate('PrinterSettings'),
            label: 'Printer settings',
          },
          {
            icon: <Text style={styles.headerIcon}>🗑</Text>,
            onPress: handleClear,
            label: 'Clear all',
          },
        ]}
      />

      {/* Printer status bar */}
      {activePrinter && (
        <View style={styles.printerBar}>
          <View style={styles.printerDot} />
          <Text style={styles.printerBarText}>{activePrinter.name} · Port 9100</Text>
          {printing && <ActivityIndicator size="small" color={Colors.white} style={{ marginLeft: 8 }} />}
        </View>
      )}

      {/* Duplicate print bar */}
      <View style={styles.dupBar}>
        {lastEstNo != null && (
          <TouchableOpacity
            style={[styles.dupLastBtn, (dupFetching || printing) && { opacity: 0.6 }]}
            onPress={() => handleDupPrint(lastEstNo)}
            disabled={dupFetching || printing}
          >
            {dupFetching
              ? <ActivityIndicator size="small" color={Colors.white} />
              : <Text style={styles.dupLastBtnText}>D  {lastEstNo}</Text>
            }
          </TouchableOpacity>
        )}
        <TextInput
          style={styles.dupInput}
          placeholder="Est No"
          placeholderTextColor={Colors.textDisabled}
          value={dupInput}
          onChangeText={setDupInput}
          keyboardType="number-pad"
          returnKeyType="done"
          onSubmitEditing={() => handleDupPrint()}
        />
        <TouchableOpacity
          style={[styles.dupPrintBtn, (dupFetching || printing) && { opacity: 0.6 }]}
          onPress={() => handleDupPrint()}
          disabled={dupFetching || printing}
        >
          {dupFetching
            ? <ActivityIndicator size="small" color={Colors.white} />
            : <Text style={styles.dupPrintBtnText}>🖨 Dup Print</Text>
          }
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* ── Entry form ── */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>ADD ITEM</Text>

          {/* Tag No */}
          <View style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>Tag / Barcode <Text style={styles.req}>*</Text></Text>
            <View style={styles.tagRow}>
              {/* Camera scan button */}
              <TouchableOpacity
                style={styles.cameraBtn}
                onPress={handleOpenScanner}
                activeOpacity={0.8}
              >
                <Text style={styles.cameraBtnIcon}>📷</Text>
              </TouchableOpacity>

              <TextInput
                ref={tagRef}
                style={[styles.input, styles.tagInput]}
                placeholder="Type tag no…"
                placeholderTextColor={Colors.textDisabled}
                value={tagInput}
                onChangeText={v => { setTagInput(v); }}
                onSubmitEditing={handleTagSubmit}
                returnKeyType="search"
                autoCapitalize="characters"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.lookupBtn}
                onPress={handleTagSubmit}
                disabled={searching}
              >
                {searching
                  ? <ActivityIndicator size="small" color={Colors.white} />
                  : <Text style={styles.lookupBtnText}>Search</Text>
                }
              </TouchableOpacity>
            </View>
          </View>

          {/* Product details (readonly after lookup) */}
          {product && (
            <View style={styles.productBox}>
              <Text style={styles.productName}>
                {product.productName}{product.subProductName ? ` — ${product.subProductName}` : ''}
              </Text>
              <View style={styles.productMeta}>
                <MetaChip label="Rate"   value={`₹${fmt(product.sellingRate || 0)}`} />
                <MetaChip label="UOM"    value={product.unitName || (product.weight ? 'KGS' : 'PCS')} />
                {(product.weight || 0) > 0 && <MetaChip label="Weight" value={`${product.weight} kg`} />}
                <MetaChip label="Stock"  value={String(product.pieces ?? product.stockPieces ?? '—')} />
              </View>
            </View>
          )}

          {/* QTY / Disc / Salesman */}
          <View style={styles.row3}>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>
                Qty <Text style={styles.req}>*</Text>
                {availablePieces > 0 && (
                  <Text style={styles.maxHint}> (max {availablePieces})</Text>
                )}
              </Text>
              <TextInput
                ref={qtyRef}
                style={[styles.input, availablePieces > 0 && Number(qty) > availablePieces && styles.inputError]}
                value={qty}
                onChangeText={handleQtyChange}
                keyboardType="decimal-pad"
                returnKeyType="next"
                onSubmitEditing={() => (discPer && parseFloat(discPer) > 0 ? salesmanRef : discRef).current?.focus()}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Disc %</Text>
              <TextInput
                ref={discRef}
                style={[styles.input, !!discPer && parseFloat(discPer) > 0 && styles.inputDisabled]}
                value={discPer}
                onChangeText={setDiscPer}
                placeholder="0"
                placeholderTextColor="#aaa"
                keyboardType="decimal-pad"
                returnKeyType="next"
                selectTextOnFocus
                editable={!(!!discPer && parseFloat(discPer) > 0)}
                onSubmitEditing={() => salesmanRef.current?.focus()}
              />
            </View>
            <View style={styles.col}>
              <Text style={styles.fieldLabel}>Salesman <Text style={styles.req}>*</Text></Text>
              <TextInput
                ref={salesmanRef}
                style={styles.input}
                value={salesman}
                onChangeText={setSalesman}
                placeholder="Code"
                placeholderTextColor={Colors.textDisabled}
                autoCapitalize="characters"
                returnKeyType="done"
                onSubmitEditing={handleAdd}
              />
              {lookingUpSalesman && (
                <ActivityIndicator size="small" color={Colors.primary} style={{ marginTop: 2 }} />
              )}
              {!!salesmanName && !lookingUpSalesman && (
                <Text style={styles.salesmanNameHint}>{salesmanName}</Text>
              )}
            </View>
          </View>

          <TouchableOpacity style={styles.addBtn} onPress={handleAdd} activeOpacity={0.85}>
            <Text style={styles.addBtnText}>+ Add to Bill</Text>
          </TouchableOpacity>
        </View>

        {/* ── Items table ── */}
        {items.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>ITEMS ({items.length})</Text>

            <ScrollView horizontal showsHorizontalScrollIndicator persistentScrollbar>
              <View>
                {/* Header row */}
                <View style={[styles.tableRow, styles.tableHeader]}>
                  {['Del','#','Product','Tag','Rate','Qty','UOM','Gross','Disc%','Disc₹','Taxable','GST','Total']
                    .map(h => <Text key={h} style={[styles.th, colStyle(h)]}>{h}</Text>)}
                </View>

                {/* Data rows */}
                {items.map((item, idx) => {
                  const gross = item.weight > 0 ? item.weight * item.rate : item.qty * item.rate;
                  return (
                    <View key={idx} style={[styles.tableRow, idx % 2 === 0 ? styles.rowEven : styles.rowOdd]}>
                      <TouchableOpacity style={[styles.td, colStyle('Del')]} onPress={() => handleDelete(idx)}>
                        <Text style={styles.deleteBtn}>✕</Text>
                      </TouchableOpacity>
                      <Text style={[styles.td, colStyle('#')]}>{item.sno}</Text>
                      <Text style={[styles.td, colStyle('Product')]} numberOfLines={1}>
                        {item.productName.split(' - ')[0]}
                      </Text>
                      <Text style={[styles.td, colStyle('Tag')]} numberOfLines={1}>{item.tagNo}</Text>
                      <Text style={[styles.td, colStyle('Rate')]}>{fmt(item.rate)}</Text>
                      <Text style={[styles.td, colStyle('Qty')]}>{item.qty}</Text>
                      <Text style={[styles.td, colStyle('UOM')]}>{item.uom}</Text>
                      <Text style={[styles.td, colStyle('Gross')]}>{fmt(gross)}</Text>
                      <Text style={[styles.td, colStyle('Disc%')]}>{item.discPer}</Text>
                      <Text style={[styles.td, colStyle('Disc₹')]}>{fmt(item.discount)}</Text>
                      <Text style={[styles.td, colStyle('Taxable')]}>{fmt(item.amount)}</Text>
                      <Text style={[styles.td, colStyle('GST'), { color: Colors.info }]}>{fmt(item.gst)}</Text>
                      <Text style={[styles.td, colStyle('Total'), { color: Colors.success, fontWeight: '700' }]}>{fmt(item.total)}</Text>
                      
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        )}

        {/* ── Summary ── */}
        {items.length > 0 && (
          <View style={styles.summaryCard}>
            <SummaryRow label="Items"    value={String(items.length)} />
            <SummaryRow label="Gross"    value={`₹${fmt(totals.amount + totals.discount)}`} />
            <SummaryRow label="Discount" value={`₹${fmt(totals.discount)}`} color={Colors.warning} />
            <SummaryRow label="Taxable"  value={`₹${fmt(totals.amount)}`} />
            <SummaryRow label="GST"      value={`₹${fmt(totals.gst)}`} color={Colors.info} />
            <SummaryRow label="NET TOTAL" value={`₹${fmt(totals.net)}`} color={Colors.success} bold />
          </View>
        )}

        {/* ── Save button ── */}
        {items.length > 0 && (
          <TouchableOpacity
            style={[styles.saveBtn, (saving || printing) && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={saving || printing}
            activeOpacity={0.85}
          >
            {saving
              ? <ActivityIndicator color={Colors.white} />
              : printing
                ? <><ActivityIndicator color={Colors.white} /><Text style={[styles.saveBtnText, { marginLeft: 8 }]}>Printing…</Text></>
                : <Text style={styles.saveBtnText}>💾  Save Estimate</Text>
            }
          </TouchableOpacity>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ── Customer Modal ── */}
      <CustomerModal
        visible={showCustomerModal}
        operCode={operCode}
        onConfirm={handleCustomerConfirm}
        onSkip={handleCustomerSkip}
        onClose={() => setShowCustomerModal(false)}
      />

      {/* ── Hidden image processor (WebView canvas → ESC/POS raster) ── */}
      <ImageBitmapProcessor ref={processorRef} />

      {/* ── Barcode Scanner Modal ── */}
      <Modal
        visible={showScanner}
        animationType="slide"
        onRequestClose={() => setShowScanner(false)}
        statusBarTranslucent
      >
        <View style={styles.scannerRoot}>
          <CameraView
            style={styles.scannerCamera}
            facing="back"
            barcodeScannerSettings={{
              barcodeTypes: ['qr', 'code128', 'code39', 'ean13', 'ean8', 'upc_a', 'upc_e', 'datamatrix', 'pdf417'],
            }}
            onBarcodeScanned={handleBarcodeScan}
          />

          {/* Overlay frame */}
          <View style={styles.scannerOverlay} pointerEvents="none">
            <View style={styles.scannerFrame}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
            </View>
            <Text style={styles.scannerHint}>Point camera at barcode or QR code</Text>
          </View>

          {/* Close button */}
          <TouchableOpacity
            style={styles.scannerClose}
            onPress={() => setShowScanner(false)}
            activeOpacity={0.85}
          >
            <Text style={styles.scannerCloseTxt}>✕  Cancel</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
};

// ─── Sub-components ───────────────────────────────────────────────────────────
const MetaChip: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.chip}>
    <Text style={styles.chipLabel}>{label}</Text>
    <Text style={styles.chipValue}>{value}</Text>
  </View>
);

const SummaryRow: React.FC<{ label: string; value: string; color?: string; bold?: boolean }> = (
  { label, value, color, bold }
) => (
  <View style={styles.summaryRow}>
    <Text style={[styles.summaryLabel, bold && { fontWeight: '700' }]}>{label}</Text>
    <Text style={[styles.summaryValue, { color: color ?? Colors.textPrimary }, bold && { fontWeight: '700', fontSize: Typography.fontSizeLG }]}>
      {value}
    </Text>
  </View>
);

// ─── Column width helper ──────────────────────────────────────────────────────
const COL_WIDTHS: Record<string, number> = {
  '#': 28, Product: 100, Tag: 90, Rate: 70, Qty: 44, UOM: 40,
  Gross: 80, 'Disc%': 48, 'Disc₹': 68, Taxable: 80, GST: 64, Total: 80, Del: 36,
};

const colStyle = (col: string) => ({ width: COL_WIDTHS[col] ?? 70 });

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root:   { flex: 1, backgroundColor: Colors.background },
  scroll: { flex: 1 },
  scrollContent: { padding: Spacing.lg },
  headerIcon: { color: Colors.white, fontSize: 18 },

  // Printer status bar
  printerBar: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: Colors.success, paddingHorizontal: Spacing.md,
    paddingVertical: 5,
  },
  printerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.white, marginRight: 6 },
  printerBarText: { fontSize: Typography.fontSizeXS, color: Colors.white, flex: 1 },

  // Duplicate print bar
  dupBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    gap: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  dupLastBtn: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    minWidth: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dupLastBtnText: {
    color: Colors.white,
    fontWeight: Typography.fontWeightBold,
    fontSize: Typography.fontSizeSM,
  },
  dupInput: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    fontSize: Typography.fontSizeSM,
    color: Colors.textPrimary,
    backgroundColor: Colors.white,
    minHeight: 38,
  },
  dupPrintBtn: {
    backgroundColor: Colors.info,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    minWidth: 90,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dupPrintBtnText: {
    color: Colors.white,
    fontWeight: Typography.fontWeightBold,
    fontSize: Typography.fontSizeSM,
  },

  card: {
    backgroundColor: Colors.white,
    borderRadius:    Radius.lg,
    padding:         Spacing.lg,
    marginBottom:    Spacing.lg,
    ...Shadow.sm,
  },
  sectionLabel: {
    fontSize:      Typography.fontSizeXS,
    fontWeight:    Typography.fontWeightBold,
    color:         Colors.textSecondary,
    letterSpacing: 0.8,
    marginBottom:  Spacing.md,
  },

  fieldRow:   { marginBottom: Spacing.md },
  fieldLabel: { fontSize: Typography.fontSizeSM, fontWeight: Typography.fontWeightSemiBold, color: Colors.textPrimary, marginBottom: 4 },
  req:        { color: Colors.error },
  salesmanNameHint: {
    fontSize: Typography.fontSizeXS, color: Colors.primary,
    fontWeight: Typography.fontWeightSemiBold, marginTop: 2,
  },
  maxHint:    { color: Colors.textSecondary, fontWeight: Typography.fontWeightNormal, fontSize: Typography.fontSizeXS },
  inputError: { borderColor: Colors.error },
  inputDisabled: { backgroundColor: Colors.tableRowEven, color: Colors.textSecondary },
  tagRow:     { flexDirection: 'row', gap: Spacing.sm },
  tagInput:   { flex: 1 },
  input: {
    borderWidth:       1.5,
    borderColor:       Colors.border,
    borderRadius:      Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical:   Spacing.sm,
    fontSize:          Typography.fontSizeMD,
    color:             Colors.textPrimary,
    backgroundColor:   Colors.white,
    minHeight:         44,
  },
  lookupBtn: {
    backgroundColor:  Colors.primary,
    borderRadius:     Radius.md,
    paddingHorizontal: Spacing.lg,
    alignItems:       'center',
    justifyContent:   'center',
    minWidth:         80,
    minHeight:        44,
  },
  lookupBtnText: { color: Colors.white, fontWeight: Typography.fontWeightBold, fontSize: Typography.fontSizeSM },

  // Camera scan button
  cameraBtn: {
    width: 44, height: 44,
    backgroundColor: Colors.primaryBg,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBtnIcon: { fontSize: 22 },

  // Scanner modal
  scannerRoot:   { flex: 1, backgroundColor: '#000' },
  scannerCamera: { flex: 1 },
  scannerOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannerFrame: {
    width: 260, height: 260,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: 36, height: 36,
    borderColor: Colors.primary,
    borderWidth: 3,
  },
  cornerTL: { top: 0, left: 0,   borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 6 },
  cornerTR: { top: 0, right: 0,  borderLeftWidth: 0,  borderBottomWidth: 0, borderTopRightRadius: 6 },
  cornerBL: { bottom: 0, left: 0,  borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 6 },
  cornerBR: { bottom: 0, right: 0, borderLeftWidth: 0,  borderTopWidth: 0, borderBottomRightRadius: 6 },
  scannerHint: {
    marginTop: 24,
    color: '#fff',
    fontSize: Typography.fontSizeSM,
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  scannerClose: {
    position: 'absolute',
    bottom: 50,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  scannerCloseTxt: { color: '#fff', fontSize: Typography.fontSizeMD, fontWeight: Typography.fontWeightBold },

  productBox: {
    backgroundColor: Colors.primaryBg,
    borderRadius:    Radius.md,
    padding:         Spacing.md,
    marginBottom:    Spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: Colors.primary,
  },
  productName: { fontSize: Typography.fontSizeMD, fontWeight: Typography.fontWeightBold, color: Colors.primaryDark, marginBottom: Spacing.xs },
  productMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    backgroundColor: Colors.white,
    borderRadius:    Radius.sm,
    paddingVertical: 3,
    paddingHorizontal: Spacing.sm,
    borderWidth:     1,
    borderColor:     Colors.border,
  },
  chipLabel: { fontSize: Typography.fontSizeXS, color: Colors.textSecondary },
  chipValue: { fontSize: Typography.fontSizeSM, fontWeight: Typography.fontWeightBold, color: Colors.textPrimary },

  row3: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  col:  { flex: 1 },

  addBtn: {
    backgroundColor: Colors.primary,
    borderRadius:    Radius.md,
    paddingVertical: Spacing.md,
    alignItems:      'center',
    ...Shadow.sm,
  },
  addBtnText: { color: Colors.white, fontWeight: Typography.fontWeightBold, fontSize: Typography.fontSizeMD },

  tableRow:   { flexDirection: 'row', alignItems: 'center' },
  tableHeader: { backgroundColor: Colors.tableHeader, paddingVertical: Spacing.sm, borderRadius: Radius.sm, marginBottom: 2 },
  rowEven:    { backgroundColor: Colors.tableRowEven, paddingVertical: Spacing.xs },
  rowOdd:     { backgroundColor: Colors.tableRowOdd,  paddingVertical: Spacing.xs },
  th: {
    fontSize:   Typography.fontSizeXS,
    fontWeight: Typography.fontWeightBold,
    color:      Colors.white,
    textAlign:  'center',
    paddingHorizontal: 2,
  },
  td: {
    fontSize:  Typography.fontSizeXS,
    color:     Colors.textPrimary,
    textAlign: 'center',
    paddingHorizontal: 2,
  },
  deleteBtn: { color: Colors.error, fontWeight: Typography.fontWeightBold, fontSize: 14 },

  summaryCard: {
    backgroundColor: Colors.white,
    borderRadius:    Radius.lg,
    padding:         Spacing.lg,
    marginBottom:    Spacing.lg,
    ...Shadow.sm,
  },
  summaryRow:   { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: Spacing.xs, borderBottomWidth: 1, borderBottomColor: Colors.divider },
  summaryLabel: { fontSize: Typography.fontSizeMD, color: Colors.textSecondary },
  summaryValue: { fontSize: Typography.fontSizeMD, color: Colors.textPrimary },

  saveBtn: {
    backgroundColor: Colors.success,
    borderRadius:    Radius.lg,
    paddingVertical: Spacing.lg,
    alignItems:      'center',
    flexDirection:   'row',
    justifyContent:  'center',
    marginBottom:    Spacing.lg,
    ...Shadow.md,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: Colors.white, fontSize: Typography.fontSizeLG, fontWeight: Typography.fontWeightBold },
});

export default EstimationScreen;
