const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const TEMPLATES = {
  classic: {
    id: 'classic',
    name: 'Classic Navy',
    description: 'Traditional B2B letterhead with deep navy table header.',
    accent: '#1e3a8a',
    lightBg: '#f1f5f9',
  },
  modern: {
    id: 'modern',
    name: 'Modern Emerald',
    description: 'Full-width emerald header banner with clean shaded summary.',
    accent: '#0f766e',
    lightBg: '#f0fdfa',
  },
  minimal: {
    id: 'minimal',
    name: 'Minimal Monochrome',
    description: 'High-contrast executive layout with crisp hairline rules.',
    accent: '#18181b',
    lightBg: '#f4f4f5',
  },
  amber: {
    id: 'amber',
    name: 'Industrial Amber',
    description: 'Bold left accent stripe & warm hardware counter styling.',
    accent: '#b45309',
    lightBg: '#fffbeb',
  },
  crimson: {
    id: 'crimson',
    name: 'Corporate Crimson',
    description: 'Structured boxed header with crimson highlights.',
    accent: '#9f1239',
    lightBg: '#fff1f2',
  },
};

function numberToIndianWords(num) {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return 'Zero Rupees Only';

  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigits(v) {
    if (v < 20) return ones[v];
    return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
  }

  function threeDigits(v) {
    let str = '';
    if (v >= 100) {
      str += ones[Math.floor(v / 100)] + ' Hundred';
      v %= 100;
      if (v > 0) str += ' ';
    }
    if (v > 0) str += twoDigits(v);
    return str;
  }

  let rem = n;
  const parts = [];
  if (rem >= 10000000) {
    parts.push(threeDigits(Math.floor(rem / 10000000)) + ' Crore');
    rem %= 10000000;
  }
  if (rem >= 100000) {
    parts.push(twoDigits(Math.floor(rem / 100000)) + ' Lakh');
    rem %= 100000;
  }
  if (rem >= 1000) {
    parts.push(twoDigits(Math.floor(rem / 1000)) + ' Thousand');
    rem %= 1000;
  }
  if (rem > 0) parts.push(threeDigits(rem));
  return 'Rupees ' + parts.join(' ') + ' Only';
}


const LOGO_ICON_PATH = path.join(__dirname, '..', 'public', 'logo-icon.png');
function drawLogoBox(doc, x, y, size) {
  if (fs.existsSync(LOGO_ICON_PATH)) {
    try {
      doc.image(LOGO_ICON_PATH, x, y, { fit: [size, size], align: 'center', valign: 'center' });
      return true;
    } catch {}
  }
  return false;
}

function fmtMoney(v) {
  return Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function generateQuotePdf({
  quoteNumber,
  seller,
  customer,
  calculation,
  outputDir,
  templateId = 'classic',
  validityDays = 15,
  createdAt = new Date(),
  buyerStateName = '',
  buyerStateCode = '',
  buyerGstin = '',
}) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(outputDir, { recursive: true });
    const filename = `${quoteNumber}.pdf`;
    const filePath = path.join(outputDir, filename);
    const tpl = TEMPLATES[templateId] || TEMPLATES.classic;

    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    const pageWidth = doc.page.width - 80;
    const today = new Date(createdAt);
    const validUntil = new Date(today.getTime() + Number(validityDays || 15) * 86400000);
    const fmtDate = (d) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const fmtTime = (d) => d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

    let yCursor = 40;

    if (tpl.id === 'modern') {
      doc.rect(0, 0, doc.page.width, 118).fill(tpl.accent);
      doc.roundedRect(40, 28, 48, 48, 8).fill('#ffffff');
      if (!drawLogoBox(doc, 44, 32, 40)) { doc.fontSize(15).fillColor(tpl.accent).font('Helvetica-Bold').text('FQ', 40, 44, { width: 48, align: 'center' }); }

      doc.fontSize(18).fillColor('#ffffff').font('Helvetica-Bold').text(seller.name, 100, 28);
      doc.fontSize(8.5).fillColor('#ccfbf1').font('Helvetica')
        .text(seller.address, 100, 50, { width: 300 })
        .text(`GSTIN: ${seller.gstin}  |  Ph: ${seller.phone}`, 100, 64);

      doc.fontSize(16).fillColor('#ffffff').font('Helvetica-Bold')
        .text('QUOTATION', 40, 28, { width: pageWidth, align: 'right' });
      doc.fontSize(8.5).fillColor('#ccfbf1').font('Helvetica')
        .text(`No: ${quoteNumber}`, 40, 50, { width: pageWidth, align: 'right' })
        .text(`Issued: ${fmtDate(today)}, ${fmtTime(today)}`, 40, 62, { width: pageWidth, align: 'right' })
        .text(`Valid Until: ${fmtDate(validUntil)}`, 40, 74, { width: pageWidth, align: 'right' });
      yCursor = 134;
    } else if (tpl.id === 'minimal') {
      doc.fontSize(20).fillColor('#18181b').font('Helvetica-Bold').text(seller.name, 40, 40);
      doc.fontSize(8.5).fillColor('#52525b').font('Helvetica')
        .text(seller.address, 40, 64, { width: 320 })
        .text(`GSTIN ${seller.gstin}  •  ${seller.phone}`, 40, 77);

      doc.fontSize(11).fillColor('#71717a').font('Helvetica-Bold')
        .text('QUOTATION', 40, 42, { width: pageWidth, align: 'right' });
      doc.fontSize(9).fillColor('#18181b').font('Helvetica-Bold')
        .text(quoteNumber, 40, 56, { width: pageWidth, align: 'right' });
      doc.fontSize(8.5).fillColor('#52525b').font('Helvetica')
        .text(`${fmtDate(today)} • ${fmtTime(today)}`, 40, 69, { width: pageWidth, align: 'right' })
        .text(`Valid until ${fmtDate(validUntil)}`, 40, 81, { width: pageWidth, align: 'right' });

      doc.moveTo(40, 102).lineTo(40 + pageWidth, 102).strokeColor('#18181b').lineWidth(1.5).stroke();
      yCursor = 116;
    } else if (tpl.id === 'amber') {
      // Industrial Amber: thick left vertical bar + warm tint header
      doc.rect(0, 0, 12, doc.page.height).fill(tpl.accent);
      doc.rect(40, 36, pageWidth, 70).fill(tpl.lightBg);
      doc.fontSize(18).fillColor('#18181b').font('Helvetica-Bold').text(seller.name, 52, 46);
      doc.fontSize(8.5).fillColor('#52525b').font('Helvetica')
        .text(seller.address, 52, 68, { width: 310 })
        .text(`GSTIN: ${seller.gstin}  |  Ph: ${seller.phone}`, 52, 82);

      doc.fontSize(15).fillColor(tpl.accent).font('Helvetica-Bold')
        .text('QUOTATION', 40, 46, { width: pageWidth - 12, align: 'right' });
      doc.fontSize(8.5).fillColor('#52525b').font('Helvetica')
        .text(quoteNumber, 40, 64, { width: pageWidth - 12, align: 'right' })
        .text(`${fmtDate(today)}, ${fmtTime(today)}`, 40, 76, { width: pageWidth - 12, align: 'right' })
        .text(`Valid: ${fmtDate(validUntil)}`, 40, 88, { width: pageWidth - 12, align: 'right' });
      yCursor = 122;
    } else if (tpl.id === 'crimson') {
      // Corporate Crimson: top crimson bar + structured boxed meta
      doc.rect(0, 0, doc.page.width, 10).fill(tpl.accent);
      doc.fontSize(18).fillColor(tpl.accent).font('Helvetica-Bold').text(seller.name, 40, 34);
      doc.fontSize(8.5).fillColor('#334155').font('Helvetica')
        .text(seller.address, 40, 56, { width: 310 })
        .text(`GSTIN: ${seller.gstin}  |  Ph: ${seller.phone}`, 40, 70);

      doc.rect(385, 32, pageWidth - 345, 62).lineWidth(1).stroke(tpl.accent);
      doc.fontSize(12).fillColor(tpl.accent).font('Helvetica-Bold')
        .text('QUOTATION', 393, 38);
      doc.fontSize(8).fillColor('#334155').font('Helvetica')
        .text(`No: ${quoteNumber}`, 393, 55)
        .text(`Date: ${fmtDate(today)}`, 393, 67)
        .text(`Valid: ${fmtDate(validUntil)}`, 393, 79);

      doc.moveTo(40, 104).lineTo(40 + pageWidth, 104).strokeColor('#e2e8f0').lineWidth(1).stroke();
      yCursor = 116;
    } else {
      // Classic Navy
      if (!drawLogoBox(doc, 40, 40, 52)) { doc.rect(40, 40, 52, 52).lineWidth(1.5).stroke(tpl.accent); doc.fontSize(14).fillColor(tpl.accent).font('Helvetica-Bold').text('FQ', 40, 58, { width: 52, align: 'center' }); }

      doc.fontSize(18).fillColor('#0f172a').font('Helvetica-Bold').text(seller.name, 104, 40);
      doc.fontSize(9).fillColor('#334155').font('Helvetica')
        .text(seller.address, 104, 62, { width: 320 })
        .text(`GSTIN: ${seller.gstin}  |  Ph: ${seller.phone}`, 104, 76);

      doc.fontSize(16).fillColor(tpl.accent).font('Helvetica-Bold')
        .text('QUOTATION', 40, 42, { width: pageWidth, align: 'right' });
      doc.fontSize(8.5).fillColor('#475569').font('Helvetica')
        .text(`Quote No: ${quoteNumber}`, 40, 62, { width: pageWidth, align: 'right' })
        .text(`Date: ${fmtDate(today)}, ${fmtTime(today)}`, 40, 74, { width: pageWidth, align: 'right' })
        .text(`Valid Until: ${fmtDate(validUntil)}`, 40, 86, { width: pageWidth, align: 'right' });

      doc.moveTo(40, 105).lineTo(40 + pageWidth, 105).strokeColor('#cbd5e1').lineWidth(1).stroke();
      yCursor = 118;
    }

    // --- BUYER DETAILS ---
    doc.fontSize(8.5).fillColor('#64748b').font('Helvetica-Bold').text('QUOTATION FOR:', 40, yCursor);
    doc.fontSize(12.5).fillColor('#0f172a').font('Helvetica-Bold').text(customer || 'Walk-in Customer', 40, yCursor + 13);
    let buyerMetaY = yCursor + 30;
    if (buyerGstin) {
      doc.fontSize(8.5).fillColor('#0f172a').font('Helvetica-Bold').text(`Buyer GSTIN: ${buyerGstin}`, 40, buyerMetaY);
      buyerMetaY += 13;
    }
    const taxLabel =
      calculation.gstMode === 'igst'
        ? `Tax Type: Inter-State (IGST)${buyerStateName ? ` • Place of Supply: ${buyerStateName} (${buyerStateCode})` : ''}`
        : calculation.gstMode === 'without_gst'
          ? 'Tax Type: Without GST'
          : `Tax Type: Intra-State (CGST + SGST) • Place of Supply: ${buyerStateName || seller.stateName} (${buyerStateCode || seller.stateCode})`;
    doc.fontSize(8.5).fillColor('#475569').font('Helvetica').text(taxLabel, 40, buyerMetaY);

    // --- ITEM TABLE ---
    const tableTop = buyerMetaY + 22;
    const cols = [
      { label: '#', x: 40, w: 24, align: 'left' },
      { label: 'Description', x: 64, w: 166, align: 'left' },
      { label: 'HSN', x: 230, w: 42, align: 'left' },
      { label: 'Qty', x: 272, w: 38, align: 'right' },
      { label: 'Unit', x: 312, w: 36, align: 'left' },
      { label: 'Rate', x: 348, w: 56, align: 'right' },
      { label: 'Disc%', x: 404, w: 36, align: 'right' },
      { label: 'Taxable', x: 440, w: 68, align: 'right' },
      { label: 'GST%', x: 508, w: 47, align: 'right' },
    ];

    if (tpl.id === 'minimal') {
      doc.moveTo(40, tableTop).lineTo(40 + pageWidth, tableTop).strokeColor('#e4e4e7').lineWidth(1).stroke();
      doc.moveTo(40, tableTop + 22).lineTo(40 + pageWidth, tableTop + 22).strokeColor('#18181b').lineWidth(1).stroke();
      doc.fillColor('#18181b').font('Helvetica-Bold').fontSize(8.5);
    } else {
      doc.rect(40, tableTop, pageWidth, 22).fill(tpl.accent);
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
    }

    for (const c of cols) {
      doc.text(c.label, c.x + 2, tableTop + 7, { width: c.w - 4, align: c.align });
    }

    let y = tableTop + 28;
    doc.font('Helvetica').fontSize(8.5).fillColor('#0f172a');
    for (const item of calculation.items) {
      if (y > 670) {
        doc.addPage();
        y = 50;
      }
      const rowHeight = Math.max(20, doc.heightOfString(item.name, { width: 162 }) + 6);
      doc.text(String(item.sno), cols[0].x + 2, y, { width: cols[0].w - 4 });
      doc.text(item.name, cols[1].x + 2, y, { width: cols[1].w - 4 });
      doc.text(String(item.hsn || '-'), cols[2].x + 2, y, { width: cols[2].w - 4 });
      doc.text(String(item.qty), cols[3].x + 2, y, { width: cols[3].w - 4, align: 'right' });
      doc.text(String(item.unit || ''), cols[4].x + 2, y, { width: cols[4].w - 4 });
      doc.text(fmtMoney(item.rate), cols[5].x + 2, y, { width: cols[5].w - 4, align: 'right' });
      doc.text(`${item.discount}%`, cols[6].x + 2, y, { width: cols[6].w - 4, align: 'right' });
      doc.text(fmtMoney(item.taxable), cols[7].x + 2, y, { width: cols[7].w - 4, align: 'right' });
      doc.text(`${item.gst_rate}%`, cols[8].x + 2, y, { width: cols[8].w - 4, align: 'right' });

      y += rowHeight;
      doc.moveTo(40, y - 2).lineTo(40 + pageWidth, y - 2).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
    }

    // --- TOTALS ---
    y += 14;
    const s = calculation.summary;
    const summaryX = 335;
    const summaryW = pageWidth - (summaryX - 40);

    const rows = [['Taxable Value', `Rs. ${fmtMoney(s.totalTaxable)}`]];
    if (calculation.gstMode === 'igst') {
      rows.push(['IGST', `Rs. ${fmtMoney(s.totalIgst)}`]);
    } else if (calculation.gstMode === 'intra') {
      rows.push(['CGST', `Rs. ${fmtMoney(s.totalCgst)}`]);
      rows.push(['SGST', `Rs. ${fmtMoney(s.totalSgst)}`]);
    }
    rows.push(['Round Off', `Rs. ${fmtMoney(s.roundOff)}`]);

    doc.fontSize(9).font('Helvetica').fillColor('#334155');
    for (const [label, val] of rows) {
      doc.text(label, summaryX, y, { width: 110, align: 'left' });
      doc.text(val, summaryX + 110, y, { width: summaryW - 110, align: 'right' });
      y += 16;
    }

    doc.rect(summaryX - 6, y, summaryW + 6, 26).fill(tpl.lightBg);
    doc.fontSize(11).font('Helvetica-Bold').fillColor(tpl.accent)
      .text('Grand Total', summaryX, y + 7, { width: 110, align: 'left' })
      .text(`Rs. ${Number(s.grandTotal).toLocaleString('en-IN')}.00`, summaryX + 110, y + 7, {
        width: summaryW - 110,
        align: 'right',
      });

    y += 38;
    doc.fontSize(9).font('Helvetica-Bold').fillColor('#1e293b')
      .text(`Amount in Words: ${numberToIndianWords(s.grandTotal)}`, 40, y, { width: pageWidth });

    y += 28;
    doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#334155').text('Bank Details:', 40, y);
    doc.font('Helvetica').fillColor('#475569')
      .text(`${seller.bank.bankName} | A/C: ${seller.bank.accountNo} | IFSC: ${seller.bank.ifsc} | ${seller.bank.branch}`, 40, y + 12);

    y += 34;
    doc.font('Helvetica-Bold').fillColor('#334155').text('Terms & Conditions:', 40, y);
    doc.font('Helvetica').fillColor('#475569')
      .text(`1. Prices are valid for ${validityDays} days from quotation date (until ${fmtDate(validUntil)}).`, 40, y + 12)
      .text('2. Goods once sold will not be taken back or exchanged without prior approval.', 40, y + 24)
      .text('3. Generated via FlowQuote Voice-First Quotation Engine.', 40, y + 36);

    doc.font('Helvetica-Bold').fillColor('#0f172a')
      .text(`For ${seller.name}`, 40, y + 60, { width: pageWidth, align: 'right' })
      .font('Helvetica').fillColor('#64748b')
      .text('Authorized Signatory', 40, y + 92, { width: pageWidth, align: 'right' });

    doc.end();
    stream.on('finish', () => resolve({
      filename,
      filePath,
      pdfUrl: `/generated/${filename}`,
      createdAt: today.toISOString(),
      validUntil: validUntil.toISOString(),
      templateId: tpl.id,
      templateName: tpl.name,
    }));
    stream.on('error', reject);
  });
}

module.exports = { generateQuotePdf, numberToIndianWords, TEMPLATES };
