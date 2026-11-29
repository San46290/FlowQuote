function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

function calculateQuote(items = [], options = {}) {
  const sellerState = String(options.sellerStateCode || '33');
  const buyerState = String(options.buyerStateCode || sellerState);
  let gstMode = options.gstMode || (sellerState === buyerState ? 'intra' : 'igst');

  if (gstMode !== 'without_gst' && gstMode !== 'igst' && gstMode !== 'intra') {
    gstMode = sellerState === buyerState ? 'intra' : 'igst';
  }

  let totalAmount = 0;
  let totalDiscount = 0;
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;

  const computedItems = items.map((item, idx) => {
    const qty = round2(Number(item.qty) || 0);
    const rate = round2(Number(item.rate) || 0);
    const discountPct = Math.max(0, Math.min(100, Number(item.discount) || 0));
    const gstRate = gstMode === 'without_gst' ? 0 : (Number(item.gst_rate) || 0);

    const amount = round2(qty * rate);
    const discountAmt = round2(amount * (discountPct / 100));
    const taxable = round2(amount - discountAmt);

    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (gstMode === 'igst') {
      igst = round2(taxable * (gstRate / 100));
    } else if (gstMode === 'intra') {
      cgst = round2(taxable * (gstRate / 100) / 2);
      sgst = round2(taxable * (gstRate / 100) / 2);
    }

    const lineTotal = round2(taxable + cgst + sgst + igst);

    totalAmount = round2(totalAmount + amount);
    totalDiscount = round2(totalDiscount + discountAmt);
    totalTaxable = round2(totalTaxable + taxable);
    totalCgst = round2(totalCgst + cgst);
    totalSgst = round2(totalSgst + sgst);
    totalIgst = round2(totalIgst + igst);

    return {
      ...item,
      sno: idx + 1,
      qty,
      rate,
      discount: discountPct,
      gst_rate: gstRate,
      amount,
      discountAmt,
      taxable,
      cgst,
      sgst,
      igst,
      lineTotal,
    };
  });

  const totalTax = round2(totalCgst + totalSgst + totalIgst);
  const rawGrandTotal = round2(totalTaxable + totalTax);
  const grandTotal = Math.round(rawGrandTotal);
  const roundOff = round2(grandTotal - rawGrandTotal);

  return {
    gstMode,
    items: computedItems,
    summary: {
      totalAmount,
      totalDiscount,
      totalTaxable,
      totalCgst,
      totalSgst,
      totalIgst,
      totalTax,
      rawGrandTotal,
      roundOff,
      grandTotal,
    },
  };
}

module.exports = { calculateQuote, round2 };
