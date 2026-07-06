import TcpSocket from 'react-native-tcp-socket';
import type { Printer } from '../api/hooks/usePrinter';
import type { EstimationItem } from '../types/estimation';
import type { CustomerInfo } from '../types/customer';
import { Buffer } from "buffer";
import { FONTS, PRINTER_COMMANDS, buildQRCode } from './printerCommands';


// ─── Layout constants (42-char / 80mm paper) ─────────────────────────────────
const W = 46;// total char width
const SEP  = '-'.repeat(W) + '\n';                // single dash separator (D)
const SEP2 = '='.repeat(W) + '\n'; 
              // double separator (DD)

const center = (text: string, width = W): string =>
  text.length >= width ? text : ' '.repeat(Math.floor((width - text.length) / 2)) + text;

const rpad = (s: string, n: number) => s.substring(0, n).padEnd(n);
const lpad = (s: string, n: number) => s.substring(0, n).padStart(n);

const fmt = (n: number) => Number(n || 0).toFixed(2);

// ─── Check printer connectivity via TCP ──────────────────────────────────────
export const checkPrinterConnection = (
  printer: Printer,
): Promise<{ connected: boolean; error?: string }> =>
  new Promise(resolve => {
    let resolved = false;
    const done = (result: { connected: boolean; error?: string }) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(guard);
      resolve(result);
    };

    const client = TcpSocket.createConnection(
      { host: printer.ipAddress, port: printer.port, reuseAddress: true },
      () => { try { client.destroy(); } catch (_) {} done({ connected: true }); },
    );
    client.setTimeout(5000);
    client.on('error',   err => { try { client.destroy(); } catch (_) {} done({ connected: false, error: err.message }); });
    client.on('timeout', ()  => { try { client.destroy(); } catch (_) {} done({ connected: false, error: 'Timed out — check printer IP and network' }); });

    // Hard fallback (in case socket emits neither error nor timeout)
    const guard = setTimeout(() => {
      try { client.destroy(); } catch (_) {}
      done({ connected: false, error: 'No response — printer may be offline or IP has changed' });
    }, 7000);
  });

// ─── Build ESC/POS receipt — mirrors the Next.js EstimationPrint layout ───────
const DEFAULT_COMPANY = {
  name: "RANGAS PAATHIRA KADAL",
  address1: "NO 12, BIG BAZAAR STREET",
  address2: "THERADI BAZAAR, (OPP.) MALAI VASAL",
  address3: "TRICHY - 620002",
  mobile: "4312711916",
  gst: "33ABAFR6426L1Z3",
};

export const buildReceiptContent = (params: {
  estNo: string;
  billDate: string;
  billTime: string;
  items: EstimationItem[];
  customerInfo?: CustomerInfo | null;
  salesman?: string;
  footer?: string;
}): string => {
  const {
    estNo, billDate, billTime, items,
    customerInfo, salesman,
    footer = '***THANK YOU VISIT AGAIN***',
  } = params;

  // ── Calculations ───────────────────────────────────────────────
  const grossTotal = items.reduce(
    (s, i) => s + ((i.weight ?? 0) > 0 ? i.weight * i.rate : i.qty * i.rate),
    0,
  );
  const discount    = items.reduce((s, i) => s + (i.discount || 0), 0);
  const finalAmount = grossTotal - discount;
  const roundedAmt  = Math.round(finalAmount);
  const hasRoundOff = Math.abs(roundedAmt - finalAmount) >= 0.01;
  const netTotal    = hasRoundOff ? roundedAmt : finalAmount;
  const totalQty    = items.reduce((s, i) => s + i.qty, 0);

  const customerName   = customerInfo?.PNAME?.trim() || '';
  const customerMobile = customerInfo?.MOBILE || '';

let c = '';
c += PRINTER_COMMANDS.INIT;
c += PRINTER_COMMANDS.LEFT_MARGIN;

  // ── Company Text Header (Replacing Logo Block) ───────────────────
  c += FONTS.ALIGN_CENTER;
  
  // Large & Bold for the Main Title
  c += FONTS.BIG;
  c += FONTS.BOLD_ON;
  c += `${DEFAULT_COMPANY.name}\n`;
  // Address & Details lines (Normal Font, Centered)
  c += FONTS.NORMAL;
  c += `${DEFAULT_COMPANY.address1}\n`;
  c += `${DEFAULT_COMPANY.address2}\n`;
  c += `${DEFAULT_COMPANY.address3}\n`;
  c += `Mob: ${DEFAULT_COMPANY.mobile}\n`;
  c += `GSTIN: ${DEFAULT_COMPANY.gst}\n`;
  c += FONTS.BOLD_OFF;

  // ── ESTIMATION title ─────────────────────────────────────────────
  c += FONTS.ALIGN_LEFT; 
  c += SEP;
  c += FONTS.ALIGN_CENTER;
  c += FONTS.BOLD_HEIGHT;
  c += 'ESTIMATION\n';
  c += FONTS.NORMAL;
  c += FONTS.ALIGN_LEFT;
  c += SEP;

  // ── Est No | Date | Time ─────────────────────────────────────────
  const estLabel  = `Est No : ${estNo}`;
  const dateLabel = `Date : ${billDate}`;
  const timeLabel = `Time : ${billTime}`;
  
  const gap1 = Math.max(1, W - estLabel.length - dateLabel.length);
  c += estLabel + ' '.repeat(gap1) + dateLabel + '\n';
  
  const timeCol = estLabel.length + gap1 + dateLabel.length;
  const gap2 = Math.max(1, timeCol - timeLabel.length);
  c += ' '.repeat(gap2) + timeLabel + '\n';

  // ── Customer ─────────────────────────────────────────────────────
  if (customerName || customerMobile) {
    c += SEP;
    c += FONTS.BOLD_ON;
    if (customerName)   c += `Name : ${customerName}\n`;
    if (customerMobile) c += `Mobile : ${customerMobile}\n`;
    c += FONTS.BOLD_OFF;
  }

  c += SEP;

  // ── Items table header ────────────────────────────────────────────
const COL = {
  sno: 5,
  prod: 16,
  qty: 7,
  rate: 8,
  amt: 10,
};
  
  c += FONTS.BOLD_ON;
  c += 'S.No'.padEnd(COL.sno)
     + 'Product'.padEnd(COL.prod)
     + 'Qty/Wt'.padStart(COL.qty)
     + 'Rate'.padStart(COL.rate)
     + 'Amount'.padStart(COL.amt) + '\n';
  c += FONTS.BOLD_OFF;
  c += SEP;

  // ── Items ─────────────────────────────────────────────────────────
  items.forEach(item => {
    const hasWeight  = (item.weight ?? 0) > 0;
    const qtyDisplay = hasWeight ? `${item.weight}Kg` : String(item.qty);
    const rawAmt     = hasWeight ? item.weight * item.rate : item.qty * item.rate;
    const prodName   = (item.subProductName || item.productName);

    c += String(item.sno).padEnd(COL.sno)
       + rpad(prodName, COL.prod)
       + lpad(qtyDisplay, COL.qty)
       + lpad(fmt(item.rate), COL.rate)
       + lpad(fmt(rawAmt), COL.amt) + '\n';

    if (item.tagNo) {
      c += ' '.repeat(COL.sno) + item.tagNo + '\n';
    }
  });

  c += SEP;

  // ── Totals ────────────────────────────────────────────────────────
  const totRow = (label: string, value: string) => {
    const gap = Math.max(1, W - label.length - value.length);
    return label + ' '.repeat(gap) + value + '\n';
  };

c += totRow('Total Amount', fmt(grossTotal));

if (discount > 0) {
  c += totRow('Discount', `- ${fmt(discount)}`);
}

if (hasRoundOff) {
  c += totRow('Round Off', fmt(roundedAmt - finalAmount));
}

c += SEP;

  // ── NET TOTAL (Large with Safe Currency Character) ───────────────
  c += FONTS.BOLD_HEIGHT;
  const netLabel = 'NET TOTAL';
  const netVal   = `Rs. ${fmt(netTotal)}`; 
  const netGap   = Math.max(1, W - netLabel.length - netVal.length);
  c += netLabel + ' '.repeat(netGap) + netVal + '\n';
  c += FONTS.NORMAL;

  c += SEP;

  c += `Items : ${items.length}   Total Qty : ${totalQty}\n`;

  if (estNo) {
    c += '\n';
    c += FONTS.ALIGN_LEFT;
    c += buildQRCode(estNo);
    c += '\n\n';
  }

  if (salesman) {
    c += FONTS.ALIGN_LEFT;
    c += FONTS.BOLD_ON;
    c += `Salesman : ${salesman}\n`;
    c += FONTS.BOLD_OFF;
  }

  c += SEP2;

  c += FONTS.ALIGN_CENTER;
  c += FONTS.BOLD_ON;
  c += 'Join our Exciting Chit Schemes Ask us for detail\n';
  c += footer + '\n';
  c += FONTS.NORMAL;

  c += PRINTER_COMMANDS.FEED_LINES(4);
  c += PRINTER_COMMANDS.CUT;

  return c;
};

// ─── Build full ESC/POS Buffer for raster image printing ─────────────────────
//
// Layout sent to printer:
//   ESC @                              – initialise
//   GS L 0 0                           – left margin = 0
//   GS v 0 0 xL xH yL yH <imageData>  – raster bit image (QR already inside)
//   ESC d 4 / GS V 0                   – feed + cut
//
// NOTE: QR is rendered inside the raster image by html2canvas.
//       No separate ESC/POS QR command is appended — that would place it last.
//
export const buildFullPrintCommand = (
  imageData:   Uint8Array,
  widthBytes:  number,
  heightLines: number,
  _estNo:      string,   // kept for API compatibility, no longer used here
): Buffer => {
  const init       = Buffer.from([0x1B, 0x40]);                       // ESC @
  const leftMargin = Buffer.from([0x1D, 0x4C, 0x00, 0x00]);          // GS L 0 0

  const xL = widthBytes  & 0xFF;
  const xH = (widthBytes  >> 8) & 0xFF;
  const yL = heightLines & 0xFF;
  const yH = (heightLines >> 8) & 0xFF;
  const rasterHeader = Buffer.from([0x1D, 0x76, 0x30, 0x00, xL, xH, yL, yH]);
  const imageBuffer  = Buffer.from(imageData);

  const feedCut = Buffer.from([0x1B, 0x64, 0x04, 0x1D, 0x56, 0x00]); // feed 4 + full cut

  return Buffer.concat([init, leftMargin, rasterHeader, imageBuffer, feedCut]);
};

// Internal: ESC/POS QR-code command sequence as binary-safe Buffer
const _buildQRCodeBuffer = (data: string): Buffer => {
  const str = String(data);
  const len = str.length + 3;
  const pL  = len & 0xFF;
  const pH  = (len >> 8) & 0xFF;
  return Buffer.concat([
    Buffer.from([0x1D, 0x28, 0x6B, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00]), // model
    Buffer.from([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x43, 0x05]),        // size 5
    Buffer.from([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x45, 0x49]),        // error correction
    Buffer.from([0x1D, 0x28, 0x6B, pL,   pH,   0x31, 0x50, 0x30]),        // store header
    Buffer.from(str, 'utf8'),                                               // QR data
    Buffer.from([0x1D, 0x28, 0x6B, 0x03, 0x00, 0x31, 0x51, 0x30]),        // print
  ]);
};

// ─── Send a raw Buffer to the thermal printer via TCP ────────────────────────
// Used for raster/image printing where bytes must NOT be re-encoded.
export const printEscPosBuffer = (printer: Printer, data: Buffer): Promise<void> =>
  new Promise((resolve, reject) => {
    let settled = false;
    const ok  = () => { if (!settled) { settled = true; clearTimeout(guard); resolve(); } };
    const err = (e: Error) => { if (!settled) { settled = true; clearTimeout(guard); reject(e); } };

    const client = TcpSocket.createConnection(
      { host: printer.ipAddress, port: printer.port, reuseAddress: true },
      () => {
        client.write(data, undefined, writeErr => {
          if (writeErr) { try { client.destroy(); } catch (_) {} err(writeErr); return; }
          setTimeout(() => { try { client.destroy(); } catch (_) {} ok(); }, 1200);
        });
      },
    );
    client.setTimeout(10000);
    client.on('error',   e  => { try { client.destroy(); } catch (_) {} err(e); });
    client.on('timeout', () => { try { client.destroy(); } catch (_) {} err(new Error('Print connection timed out')); });

    const guard = setTimeout(() => {
      try { client.destroy(); } catch (_) {}
      err(new Error('Print timed out — check printer power and network'));
    }, 15000);
  });

// ─── Send to thermal printer via TCP ─────────────────────────────────────────
export const printEstimation = (printer: Printer, content: string): Promise<void> =>
  new Promise((resolve, reject) => {
    let settled = false;
    const ok  = () => { if (!settled) { settled = true; clearTimeout(guard); resolve(); } };
    const err = (e: Error) => { if (!settled) { settled = true; clearTimeout(guard); reject(e); } };

    const client = TcpSocket.createConnection(
      { host: printer.ipAddress, port: printer.port, reuseAddress: true },
      () => {
        client.write(Buffer.from(content, 'utf8'), undefined, writeErr => {
          if (writeErr) { try { client.destroy(); } catch (_) {} err(writeErr); return; }
          // Give printer 1s to process then close
          setTimeout(() => { try { client.destroy(); } catch (_) {} ok(); }, 1200);
        });
      },
    );
    client.setTimeout(10000);
    client.on('error',   e   => { try { client.destroy(); } catch (_) {} err(e); });
    client.on('timeout', ()  => { try { client.destroy(); } catch (_) {} err(new Error('Print connection timed out')); });

    const guard = setTimeout(() => {
      try { client.destroy(); } catch (_) {}
      err(new Error('Print timed out — check printer power and network'));
    }, 15000);
  });
