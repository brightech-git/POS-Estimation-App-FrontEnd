/**
 * ImageBitmapProcessor
 *
 * Hidden WebView that renders a full HTML receipt (exact match to the web
 * EstimationPrint component), captures it with html2canvas, converts the
 * canvas to 1-bit monochrome, and posts the packed bytes back to React Native.
 *
 * Flow:
 *   processorRef.current.process(params, 576)
 *     → WebView loads HTML receipt page
 *     → html2canvas renders the receipt div to a canvas
 *     → 1-bit threshold pass (gray < 175 → black dot)
 *     → base64 postMessage → RN decodes to Uint8Array
 *     → caller builds ESC/POS GS v 0 raster command and sends via TCP
 *
 * Font: Cinzel (Google Fonts) — closest freely-available Trajan Pro alternative.
 *       Loads over WiFi (same network used to reach the printer).
 *
 * Logo: embedded as base64 data URI (see app/utils/receiptLogo.ts).
 *       Generated once from the web frontend's /public/logo3.png at 540×135 px.
 */

import React, {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';
import WebView from 'react-native-webview';
import { LOGO_BASE64 } from './receiptLogo';
import type { EstimationItem } from '../types/estimation';
import type { CustomerInfo }   from '../types/customer';

// ─── Public types ─────────────────────────────────────────────────────────────

export interface ReceiptPrintParams {
  estNo:        string;
  billDate:     string;
  billTime:     string;
  items:        EstimationItem[];
  customerInfo: CustomerInfo | null;
  salesman:     string;
}

export interface ImageBitmapResult {
  data:        Uint8Array;  // 1-bit packed pixels, MSB = left-most dot
  widthBytes:  number;
  heightLines: number;
}

export interface ImageBitmapProcessorHandle {
  process(params: ReceiptPrintParams, printerWidthPx?: number): Promise<ImageBitmapResult>;
}

// ─── Font scale ───────────────────────────────────────────────────────────────
// Change ONE number here to resize every piece of text on the receipt.
// All CSS font-size values below are multiples of this base (in px).
const FONT_BASE = 25;   // ← change this to scale the whole receipt up or down

// ─── HTML receipt builder ─────────────────────────────────────────────────────

function buildHtml(params: ReceiptPrintParams, W: number): string {
  const F = FONT_BASE;

  const p = JSON.stringify({
    estNo:    params.estNo,
    billDate: params.billDate,
    billTime: params.billTime,
    items: params.items.map(i => ({
      sno:            i.sno,
      tagNo:          i.tagNo       || '',
      productName:    i.productName || '',
      subProductName: i.subProductName || '',
      qty:            i.qty,
      weight:         i.weight  ?? 0,
      rate:           i.rate    ?? 0,
      discPer:        i.discPer ?? 0,
      discount:       i.discount ?? 0,
    })),
    customerInfo: params.customerInfo
      ? { PNAME: params.customerInfo.PNAME || '', MOBILE: params.customerInfo.MOBILE || '' }
      : null,
    salesman: params.salesman || '',
  }).replace(/<\//g, '<\\/');   // prevent </script> injection

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- html2canvas: renders DOM → canvas without a headless browser -->
<script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
<style>
*  { margin:0; padding:0; box-sizing:border-box; }
body {
  width:${W}px;
  background:#fff;
  font-family: Arial, Helvetica, sans-serif;
  font-size: ${F}px;
  color: #000;
  -webkit-print-color-adjust: exact;
}

/* ── Bold headings (same Arial family, just bold) ── */
.trajan {
  font-family: Arial, Helvetica, sans-serif;
  font-weight: 700;
  letter-spacing: 0.5px;
}

/* ── Receipt wrapper ── */
#receipt {
  width: ${W}px;
  padding: 6px 8px 12px 8px;
  background: #fff;
}

/* ── Logo banner ── */
.logo-wrap {
  text-align: center;
  margin-bottom: 6px;
}
.logo-wrap img {
  width: ${W - 16}px;
  height: auto;
  object-fit: contain;
}

/* ── Separators ── */
.sep {
  border: none;
  border-top: 1px dashed #000;
  margin: ${Math.round(F * 0.3)}px 0;
}
.sep-double {
  border: none;
  border-top: 3px double #000;
  margin: ${Math.round(F * 0.3)}px 0;
}

/* ── Section title ── */
.title {
  text-align: center;
  font-size: ${Math.round(F * 1.18)}px;
  font-weight: 700;
  letter-spacing: 3px;
  padding: ${Math.round(F * 0.24)}px 0;
}

/* ── Meta row (Est No / Date / Time) ── */
.meta-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  font-size: ${Math.round(F * 0.94)}px;
  padding: ${Math.round(F * 0.24)}px 0;
  line-height: 1.7;
}
.meta-row .left  { text-align: left; }
.meta-row .right { text-align: right; }
.meta-row b { font-weight: 700; }

/* ── Customer block ── */
.customer {
  font-size: ${Math.round(F * 0.94)}px;
  line-height: 1.8;
  padding: ${Math.round(F * 0.18)}px 0;
}
.customer b { font-weight: 700; }

/* ── Items table ── */
.items-table {
  width: 100%;
  border-collapse: collapse;
  font-size: ${Math.round(F * 0.88)}px;
}
.items-table th {
  font-weight: 700;
  text-align: left;
  border-bottom: 1px solid #000;
  padding: ${Math.round(F * 0.18)}px 2px;
  white-space: nowrap;
}
.items-table th.r,
.items-table td.r { text-align: right; }
.items-table td {
  padding: ${Math.round(F * 0.18)}px 2px;
  vertical-align: top;
  word-break: break-word;
}
.tag-no {
  font-size: ${Math.round(F * 0.76)}px;
  color: #333;
}
.disc-hint {
  font-size: ${Math.round(F * 0.71)}px;
  color: #555;
  white-space: nowrap;
}

/* ── Totals ── */
.totals-row {
  display: flex;
  justify-content: space-between;
  font-size: ${Math.round(F * 0.94)}px;
  padding: ${Math.round(F * 0.12)}px 0;
  line-height: 1.7;
}
.totals-row b { font-weight: 700; }

/* ── NET TOTAL ── */
.net-total {
  display: flex;
  justify-content: space-between;
  font-size: ${Math.round(F * 1.18)}px;
  font-weight: 700;
  padding: ${Math.round(F * 0.24)}px 0;
}

/* ── Count row ── */
.count-row {
  font-size: ${Math.round(F * 0.94)}px;
  padding: ${Math.round(F * 0.18)}px 0;
  display: flex;
  gap: ${Math.round(F * 0.94)}px;
}
.count-row b { font-weight: 700; }

/* ── QR code ── */
.qr-wrap {
  margin: ${Math.round(F * 0.6)}px 0 ${Math.round(F * 0.35)}px 0;
}
.qr-wrap img { width: ${Math.round(F * 4.7)}px; height: ${Math.round(F * 4.7)}px; }

/* ── Salesman ── */
.salesman {
  font-size: ${Math.round(F * 0.94)}px;
  padding: ${Math.round(F * 0.24)}px 0;
  line-height: 1.7;
}
.salesman b { font-weight: 700; }

/* ── Footer ── */
.footer {
  text-align: center;
  font-size: ${Math.round(F * 0.88)}px;
  font-weight: 700;
  padding: ${Math.round(F * 0.18)}px 0;
  line-height: 1.9;
}
</style>
</head>
<body>
<div id="receipt">

  <!-- LOGO -->
  <div class="logo-wrap">
    <img src="${LOGO_BASE64}" alt="RANGAS">
  </div>

  <hr class="sep">

  <!-- ESTIMATION title -->
  <div class="title trajan">ESTIMATION</div>

  <hr class="sep">

  <!-- Est No / Date / Time -->
  <div class="meta-row" id="meta"></div>

  <!-- Customer (inserted by JS if present) -->
  <div id="customer-wrap"></div>

  <hr class="sep">

  <!-- Items table -->
  <table class="items-table">
    <thead>
      <tr>
        <th style="width:${Math.round(F*2.2)}px">S.No</th>
        <th>Product</th>
        <th class="r" style="width:${Math.round(F*4.4)}px">Qty/Wt</th>
        <th class="r" style="width:${Math.round(F*4.4)}px">Rate</th>
        <th class="r" style="width:${Math.round(F*4.8)}px">Amount</th>
      </tr>
    </thead>
    <tbody id="items-body"></tbody>
  </table>

  <hr class="sep">

  <!-- Totals -->
  <div id="totals"></div>

  <hr class="sep">

  <!-- NET TOTAL -->
  <div class="net-total trajan">
    <span>NET TOTAL</span>
    <span id="net-val"></span>
  </div>

  <hr class="sep">

  <!-- Item / Qty count -->
  <div class="count-row" id="count-row"></div>

  <!-- QR code -->
  <div class="qr-wrap" id="qr-wrap"></div>

  <!-- Salesman -->
  <div id="salesman-wrap"></div>

  <hr class="sep-double">

  <!-- Footer -->
  <div class="footer">
    ⭐ Join our Exciting Chit Schemes — Ask us for details!
  </div>
  <div class="footer trajan">***THANK YOU VISIT AGAIN***</div>

</div><!-- /#receipt -->

<script>
(function(){
try {

var P = ${p};
var W = ${W};

function fmt(n){ return Number(n||0).toFixed(2); }
function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

/* ── Meta row ─────────────────────────────────────────────────── */
document.getElementById('meta').innerHTML =
  '<div class="left"><b>Est No :</b> ' + esc(P.estNo) + '</div>' +
  '<div class="right"><b>Date :</b> ' + esc(P.billDate) + '<br>' +
    '<b>Time :</b> ' + esc(P.billTime) + '</div>';

/* ── Customer ─────────────────────────────────────────────────── */
if (P.customerInfo && (P.customerInfo.PNAME || P.customerInfo.MOBILE)) {
  var ch = '<hr class="sep"><div class="customer">';
  if (P.customerInfo.PNAME)   ch += '<div><b>Name &nbsp;&nbsp;:</b> ' + esc(P.customerInfo.PNAME)   + '</div>';
  if (P.customerInfo.MOBILE)  ch += '<div><b>Mobile :</b> ' + esc(P.customerInfo.MOBILE) + '</div>';
  ch += '</div>';
  document.getElementById('customer-wrap').innerHTML = ch;
}

/* ── Items ─────────────────────────────────────────────────────── */
var grossTotal = 0, totalDiscount = 0, totalQty = 0;
var discPcts = P.items.map(function(i){ return i.discPer || 0; });
var allSameDisc = discPcts.length > 0 && discPcts.every(function(d){ return d === discPcts[0]; });
var commonDiscPer = allSameDisc ? discPcts[0] : null;

var rows = '';
P.items.forEach(function(item){
  var hasW  = (item.weight || 0) > 0;
  var qdisp = hasW ? fmt(item.weight) + ' Kg' : String(item.qty);
  var rawAmt= hasW ? item.weight * item.rate : item.qty * item.rate;
  grossTotal    += rawAmt;
  totalDiscount += item.discount || 0;
  totalQty      += item.qty;

  var pname = item.subProductName || item.productName || '';
  var tagHtml = item.tagNo
    ? '<div class="tag-no">' + esc(item.tagNo) + '</div>'
    : '';

  var discHtml = '';
  if (!allSameDisc && (item.discPer || 0) > 0) {
    discHtml = '<div class="disc-hint">(Disc: ' + item.discPer + '%&nbsp;' + fmt(item.discount) + ')</div>';
  }

  rows +=
    '<tr>' +
      '<td>' + item.sno + '</td>' +
      '<td>' + esc(pname) + tagHtml + '</td>' +
      '<td class="r">' + esc(qdisp) + discHtml + '</td>' +
      '<td class="r">' + fmt(item.rate) + '</td>' +
      '<td class="r">' + fmt(rawAmt)    + '</td>' +
    '</tr>';
});
document.getElementById('items-body').innerHTML = rows;

/* ── Totals ─────────────────────────────────────────────────────── */
var finalAmt   = grossTotal - totalDiscount;
var roundedAmt = Math.round(finalAmt);
var roundOff   = roundedAmt - finalAmt;
var hasRoundOff= Math.abs(roundOff) >= 0.01;
var netTotal   = hasRoundOff ? roundedAmt : finalAmt;

var totHtml =
  '<div class="totals-row"><span>Total Amount</span><span><b>' + fmt(grossTotal) + '</b></span></div>';

if (totalDiscount > 0) {
  var discLabel = (commonDiscPer && commonDiscPer > 0)
    ? 'Discount : ' + commonDiscPer + '%'
    : 'Discount';
  totHtml += '<div class="totals-row"><span>' + discLabel + '</span><span><b>' + fmt(totalDiscount) + '</b></span></div>';
}
if (hasRoundOff) {
  totHtml += '<div class="totals-row"><span>Round Off</span><span><b>' + fmt(roundOff) + '</b></span></div>';
}
document.getElementById('totals').innerHTML = totHtml;

/* ── NET TOTAL ──────────────────────────────────────────────────── */
document.getElementById('net-val').textContent = '₹ ' + fmt(netTotal);

/* ── Counts ─────────────────────────────────────────────────────── */
document.getElementById('count-row').innerHTML =
  '<span><b>Items :</b> ' + P.items.length + '</span>' +
  '<span><b>Total Qty :</b> ' + totalQty + '</span>';

/* ── QR Code (native ESC/POS command handles actual QR on printer;   ── */
/* ── here we render a small visual QR using Google Charts API)       ── */
var qrSize = ${Math.round(F * 4.7)};
var qrUrl = 'https://chart.googleapis.com/chart?cht=qr&chs=' + qrSize + 'x' + qrSize + '&chl=' + encodeURIComponent(P.estNo) + '&choe=UTF-8';
var qrImg = new Image();
qrImg.crossOrigin = 'anonymous';
qrImg.width  = qrSize;
qrImg.height = qrSize;
document.getElementById('qr-wrap').innerHTML = '';
document.getElementById('qr-wrap').appendChild(qrImg);

/* ── Salesman ─────────────────────────────────────────────────────── */
if (P.salesman) {
  document.getElementById('salesman-wrap').innerHTML =
    '<div class="salesman"><b>Salesman :</b> ' + esc(P.salesman) + '</div>';
}

/* ══ Capture receipt to 1-bit via html2canvas ════════════════════════ */
/* Wait for QR image + fonts before capturing */
function doCapture() {
  var receipt = document.getElementById('receipt');
  html2canvas(receipt, {
    scale:           1,
    width:           W,
    backgroundColor: '#ffffff',
    logging:         false,
    useCORS:         true,
    allowTaint:      true,
    imageTimeout:    8000,
  }).then(function(canvas) {

    var w    = canvas.width;
    var h    = canvas.height;
    var pix  = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    var bpr  = Math.ceil(w / 8);
    var res  = new Uint8Array(bpr * h);

    for (var row = 0; row < h; row++) {
      for (var bx = 0; bx < bpr; bx++) {
        var byte = 0;
        for (var bit = 0; bit < 8; bit++) {
          var x = bx * 8 + bit;
          if (x < w) {
            var idx  = (row * w + x) * 4;
            var gray = 0.299 * pix[idx] + 0.587 * pix[idx+1] + 0.114 * pix[idx+2];
            if (gray < 220) byte |= (0x80 >> bit);
          }
        }
        res[row * bpr + bx] = byte;
      }
    }

    /* Base64-encode in chunks to avoid call-stack overflow */
    var CHUNK = 8192, parts = [];
    for (var p2 = 0; p2 < res.length; p2 += CHUNK) {
      parts.push(String.fromCharCode.apply(null, Array.from(res.subarray(p2, p2 + CHUNK))));
    }

    window.ReactNativeWebView.postMessage(JSON.stringify({
      ok:          true,
      base64:      btoa(parts.join('')),
      widthBytes:  bpr,
      heightLines: h,
    }));

  }).catch(function(e){
    window.ReactNativeWebView.postMessage(JSON.stringify({
      ok: false, error: 'html2canvas: ' + (e && e.message ? e.message : String(e))
    }));
  });
} // doCapture

document.fonts.ready.then(function() {
  // Set QR src AFTER fonts ready — then wait for QR image to load before capture
  qrImg.onload  = function() { doCapture(); };
  qrImg.onerror = function() { doCapture(); }; // still capture even if QR fails
  qrImg.src = qrUrl;
});

} catch(e) {
  window.ReactNativeWebView.postMessage(JSON.stringify({
    ok: false, error: (e && e.message) ? e.message : String(e)
  }));
}
})();
</script>
</body>
</html>`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export const ImageBitmapProcessor = forwardRef<ImageBitmapProcessorHandle, {}>(
  (_, ref) => {
    const webviewRef = useRef<WebView>(null);

    const pendingRef = useRef<{
      resolve:   (r: ImageBitmapResult) => void;
      reject:    (e: Error) => void;
      timeoutId: ReturnType<typeof setTimeout>;
    } | null>(null);

    const [source, setSource] = useState({ html: '<html><body></body></html>' });

    useImperativeHandle(ref, () => ({
      process(params: ReceiptPrintParams, printerWidthPx = 576): Promise<ImageBitmapResult> {
        return new Promise((resolve, reject) => {
          if (pendingRef.current) {
            clearTimeout(pendingRef.current.timeoutId);
            pendingRef.current.reject(new Error('Superseded by new print job'));
            pendingRef.current = null;
          }

          // 45s timeout (html2canvas + CDN font/script load)
          const timeoutId = setTimeout(() => {
            if (pendingRef.current) {
              pendingRef.current = null;
              reject(new Error('Receipt image processing timed out (45 s). Check Wi-Fi connection.'));
            }
          }, 45_000);

          pendingRef.current = { resolve, reject, timeoutId };
          setSource({ html: buildHtml(params, printerWidthPx) });
        });
      },
    }));

    const handleMessage = useCallback((event: { nativeEvent: { data: string } }) => {
      const pending = pendingRef.current;
      if (!pending) return;
      clearTimeout(pending.timeoutId);
      pendingRef.current = null;

      try {
        const msg = JSON.parse(event.nativeEvent.data) as {
          ok: boolean; base64?: string; widthBytes?: number;
          heightLines?: number; error?: string;
        };

        if (!msg.ok) {
          pending.reject(new Error(msg.error || 'WebView processing failed'));
          return;
        }

        const binary = atob(msg.base64!);
        const bytes  = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

        pending.resolve({
          data:        bytes,
          widthBytes:  msg.widthBytes!,
          heightLines: msg.heightLines!,
        });
      } catch (e: any) {
        pending.reject(e instanceof Error ? e : new Error(String(e)));
      }
    }, []);

    return (
      <View pointerEvents="none" style={styles.hidden}>
        <WebView
          ref={webviewRef}
          source={source}
          onMessage={handleMessage}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={['*']}
          mixedContentMode="always"
          allowFileAccess
          style={styles.webview}
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  hidden: {
    position: 'absolute',
    left:     -9999,
    top:      -9999,
    width:    1,
    height:   1,
    overflow: 'hidden',
    opacity:  0,
  },
  webview: {
    width:   1,
    height:  1,
    opacity: 0,
  },
});
