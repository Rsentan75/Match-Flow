import { 
  POLineItem, 
  GRNLineItem, 
  InvoiceLineItem, 
  MatchResultItem, 
  MatchSummary, 
  DiscrepancyType 
} from '../types';

export function perform3WayMatch(
  pos: POLineItem[],
  grns: GRNLineItem[],
  invoices: InvoiceLineItem[]
): { results: MatchResultItem[]; summary: MatchSummary } {
  const results: MatchResultItem[] = [];
  const processedInvoiceIds = new Set<string>();
  const processedGRNIds = new Set<string>();
  const processedPOIds = new Set<string>();

  // Helper to normalize strings for comparison
  const normalize = (str?: string) => (str || '').trim().toUpperCase();

  const INVALID_REFS = new Set([
    'N/A', 'NA', 'NONE', 'NOT APPLICABLE', '-', '--', 'NULL', 'UNDEFINED', '0', 'N / A', 'N.A.', 'N/A.', 'NOT AVAILABLE', 'UNKNOWN', 'NO PO', 'NO GRN'
  ]);

  const isValidRef = (ref?: string): boolean => {
    if (!ref) return false;
    const norm = normalize(ref);
    if (!norm || norm.length < 2) return false;
    return !INVALID_REFS.has(norm);
  };

  // Helper to check if two items are compatible based on item code/description
  const areItemsCompatible = (
    target: { itemCode?: string; itemDescription?: string },
    candidate: { itemCode?: string; itemDescription?: string }
  ): boolean => {
    const tCode = normalize(target.itemCode);
    const tDesc = normalize(target.itemDescription);
    const cCode = normalize(candidate.itemCode);
    const cDesc = normalize(candidate.itemDescription);

    const tHasInfo = Boolean(tCode || tDesc);
    const cHasInfo = Boolean(cCode || cDesc);

    // If one or both sides have no item code or description specified, allow matching by PO reference alone
    if (!tHasInfo || !cHasInfo) return true;

    // 1. Check item code match if present on both
    if (tCode && cCode) {
      if (tCode === cCode || tCode.includes(cCode) || cCode.includes(tCode)) return true;
    }

    // 2. Check item description match if present on both
    if (tDesc && cDesc) {
      if (tDesc === cDesc || tDesc.includes(cDesc) || cDesc.includes(tDesc)) return true;

      // Token overlap check for slight wording differences
      const tTokens = tDesc.split(/[\s,.\-_/]+/).filter((w) => w.length > 2);
      const cTokens = cDesc.split(/[\s,.\-_/]+/).filter((w) => w.length > 2);
      if (tTokens.length > 0 && cTokens.length > 0) {
        const matchCount = tTokens.filter((t) => cTokens.some((c) => c.includes(t) || t.includes(c))).length;
        if (matchCount > 0) return true;
      }
    }

    // 3. Cross-match code vs description
    if (tCode && cDesc && (cDesc.includes(tCode) || tCode.includes(cDesc))) return true;
    if (tDesc && cCode && (tDesc.includes(cCode) || cCode.includes(tDesc))) return true;

    // Incompatible items (e.g. "Drill bits" vs "Safety Gloves")
    return false;
  };

  // Helper to score similarity between a target item and a candidate item across all available columns
  const scoreLineMatch = (
    target: { itemCode?: string; itemDescription?: string; vendor?: string; price?: number; qty?: number; rawRow?: Record<string, any> },
    candidate: { itemCode?: string; itemDescription?: string; vendor?: string; unitPrice?: number; qtyOrdered?: number; qtyReceived?: number; qtyBilled?: number; rawRow?: Record<string, any> }
  ): number => {
    let score = 0;

    const tCode = normalize(target.itemCode);
    const cCode = normalize(candidate.itemCode);
    if (tCode && cCode) {
      if (tCode === cCode) score += 50;
      else if (tCode.includes(cCode) || cCode.includes(tCode)) score += 30;
    }

    const tDesc = normalize(target.itemDescription);
    const cDesc = normalize(candidate.itemDescription);
    if (tDesc && cDesc) {
      if (tDesc === cDesc) score += 40;
      else if (tDesc.includes(cDesc) || cDesc.includes(tDesc)) score += 20;
    }

    if (target.vendor && candidate.vendor) {
      const tVen = normalize(target.vendor);
      const cVen = normalize(candidate.vendor);
      if (tVen && cVen && tVen === cVen) score += 10;
    }

    const cPrice = candidate.unitPrice || 0;
    if (target.price !== undefined && target.price > 0 && cPrice > 0) {
      if (Math.abs(target.price - cPrice) < 0.01) score += 30;
    }

    const cQty = candidate.qtyOrdered || candidate.qtyReceived || candidate.qtyBilled || 0;
    if (target.qty !== undefined && target.qty > 0 && cQty > 0) {
      if (target.qty === cQty) score += 20;
    }

    if (target.rawRow && candidate.rawRow) {
      Object.keys(target.rawRow).forEach((key) => {
        if (candidate.rawRow?.[key] !== undefined) {
          const tVal = normalize(String(target.rawRow[key]));
          const cVal = normalize(String(candidate.rawRow[key]));
          if (tVal && cVal && tVal === cVal) score += 10;
        }
      });
    }

    return score;
  };

  // Helper to match PO line item for an invoice or GRN line
  const findMatchingPO = (
    poNum: string,
    targetItem: { itemCode?: string; itemDescription?: string; vendor?: string; price?: number; qty?: number; rawRow?: Record<string, any> },
    unprocessedOnly: boolean
  ): POLineItem | undefined => {
    if (!isValidRef(poNum)) return undefined;
    const normPo = normalize(poNum);

    const candidates = pos.filter((po) => {
      if (unprocessedOnly && processedPOIds.has(po.id)) return false;
      if (!isValidRef(po.poNumber) || normalize(po.poNumber) !== normPo) return false;
      return areItemsCompatible(targetItem, { itemCode: po.itemCode, itemDescription: po.itemDescription });
    });

    if (candidates.length === 0 && unprocessedOnly) {
      candidates.push(...pos.filter((po) => {
        if (!isValidRef(po.poNumber) || normalize(po.poNumber) !== normPo) return false;
        return areItemsCompatible(targetItem, { itemCode: po.itemCode, itemDescription: po.itemDescription });
      }));
    }

    if (candidates.length === 0) return undefined;
    if (candidates.length === 1) return candidates[0];

    let bestCandidate: POLineItem = candidates[0];
    let highestScore = -1;

    candidates.forEach((cand) => {
      const score = scoreLineMatch(targetItem, {
        itemCode: cand.itemCode,
        itemDescription: cand.itemDescription,
        vendor: cand.vendor,
        unitPrice: cand.unitPrice,
        qtyOrdered: cand.qtyOrdered,
        rawRow: cand.rawRow,
      });
      if (score > highestScore) {
        highestScore = score;
        bestCandidate = cand;
      }
    });

    return bestCandidate;
  };

  // Helper to match GRN line item for an invoice or PO line
  const findMatchingGRN = (
    poNum: string,
    targetItem: { itemCode?: string; itemDescription?: string; vendor?: string; price?: number; qty?: number; rawRow?: Record<string, any> },
    unprocessedOnly: boolean
  ): GRNLineItem | undefined => {
    if (!isValidRef(poNum)) return undefined;
    const normPo = normalize(poNum);

    const candidates = grns.filter((grn) => {
      if (unprocessedOnly && processedGRNIds.has(grn.id)) return false;
      const grnPo = isValidRef(grn.poNumber) ? grn.poNumber : grn.grnNumber;
      if (!isValidRef(grnPo) || normalize(grnPo) !== normPo) return false;
      return areItemsCompatible(targetItem, { itemCode: grn.itemCode, itemDescription: grn.itemDescription });
    });

    if (candidates.length === 0 && unprocessedOnly) {
      candidates.push(...grns.filter((grn) => {
        const grnPo = isValidRef(grn.poNumber) ? grn.poNumber : grn.grnNumber;
        if (!isValidRef(grnPo) || normalize(grnPo) !== normPo) return false;
        return areItemsCompatible(targetItem, { itemCode: grn.itemCode, itemDescription: grn.itemDescription });
      }));
    }

    if (candidates.length === 0) return undefined;
    if (candidates.length === 1) return candidates[0];

    let bestCandidate: GRNLineItem = candidates[0];
    let highestScore = -1;

    candidates.forEach((cand) => {
      const score = scoreLineMatch(targetItem, {
        itemCode: cand.itemCode,
        itemDescription: cand.itemDescription,
        vendor: cand.vendor,
        qtyReceived: cand.qtyReceived,
        rawRow: cand.rawRow,
      });
      if (score > highestScore) {
        highestScore = score;
        bestCandidate = cand;
      }
    });

    return bestCandidate;
  };

  // Helper to match Invoice line item for a GRN or PO line
  const findMatchingInv = (
    poNum: string,
    targetItem: { itemCode?: string; itemDescription?: string; vendor?: string; price?: number; qty?: number; rawRow?: Record<string, any> },
    unprocessedOnly: boolean
  ): InvoiceLineItem | undefined => {
    if (!isValidRef(poNum)) return undefined;
    const normPo = normalize(poNum);

    const candidates = invoices.filter((inv) => {
      if (unprocessedOnly && processedInvoiceIds.has(inv.id)) return false;
      if (!isValidRef(inv.poNumber) || normalize(inv.poNumber) !== normPo) return false;
      return areItemsCompatible(targetItem, { itemCode: inv.itemCode, itemDescription: inv.itemDescription });
    });

    if (candidates.length === 0 && unprocessedOnly) {
      candidates.push(...invoices.filter((inv) => {
        if (!isValidRef(inv.poNumber) || normalize(inv.poNumber) !== normPo) return false;
        return areItemsCompatible(targetItem, { itemCode: inv.itemCode, itemDescription: inv.itemDescription });
      }));
    }

    if (candidates.length === 0) return undefined;
    if (candidates.length === 1) return candidates[0];

    let bestCandidate: InvoiceLineItem = candidates[0];
    let highestScore = -1;

    candidates.forEach((cand) => {
      const score = scoreLineMatch(targetItem, {
        itemCode: cand.itemCode,
        itemDescription: cand.itemDescription,
        vendor: cand.vendor,
        unitPrice: cand.unitPrice,
        qtyBilled: cand.qtyBilled,
        rawRow: cand.rawRow,
      });
      if (score > highestScore) {
        highestScore = score;
        bestCandidate = cand;
      }
    });

    return bestCandidate;
  };

  // Audit cross-reference across ALL columns for PO, GRN, and Invoice
  const auditAllColumnsCrossReference = (
    po?: POLineItem,
    grn?: GRNLineItem,
    inv?: InvoiceLineItem
  ): string[] => {
    const columnDetails: string[] = [];

    // 1. Vendor Cross-Reference
    if (inv?.vendor && po?.vendor) {
      const normInvVen = normalize(inv.vendor);
      const normPoVen = normalize(po.vendor);
      if (normInvVen && normPoVen && normInvVen !== normPoVen) {
        columnDetails.push(`Vendor Mismatch: Invoiced by vendor "${inv.vendor}" vs PO issued to "${po.vendor}".`);
      }
    }

    // 2. Item Description / Code Cross-Reference
    if (inv && po) {
      const invItemStr = `${inv.itemCode || ''} ${inv.itemDescription || ''}`.trim();
      const poItemStr = `${po.itemCode || ''} ${po.itemDescription || ''}`.trim();
      const normInvItem = normalize(invItemStr);
      const normPoItem = normalize(poItemStr);
      if (normInvItem && normPoItem && !normInvItem.includes(normPoItem) && !normPoItem.includes(normInvItem)) {
        columnDetails.push(`Item Mismatch: Invoice item "${inv.itemDescription || inv.itemCode}" differs from PO item "${po.itemDescription || po.itemCode}".`);
      }
    }

    // 3. Extra Custom Sheet Columns Cross-Reference
    const isStandardColumnKey = (key: string): boolean => {
      const normKey = normalize(key).replace(/[^A-Z0-9]/g, '');
      if (!normKey) return true;

      // Exact standard column names (normalized uppercase)
      const exactStandardKeys = new Set([
        'PO', 'PONUMBER', 'PO_NUMBER', 'PONUM', 'POREF', 'PURCHASEORDER', 'ORDERNUMBER', 'ORDERNUM',
        'GRN', 'GRNNUMBER', 'GRN_NUMBER', 'GRNNUM', 'GRNREF', 'GOODSRECEIVED', 'GOODSRECEIVEDNOTE', 'DELIVERYNOTE', 'RECEIPTNUMBER',
        'INVOICE', 'INVOICENUMBER', 'INVOICE_NUMBER', 'INVOICENUM', 'INVNUM', 'INVOICEREF', 'BILLNUMBER', 'VENDORINVOICE',
        'QTY', 'QUANTITY', 'QTYORDERED', 'QTYRECEIVED', 'QTYBILLED', 'UNITS', 'ORDEREDQTY', 'RECEIVEDQTY', 'BILLEDQTY', 'QUANTITYORDERED', 'QUANTITYRECEIVED', 'QUANTITYBILLED',
        'PRICE', 'UNITPRICE', 'UNIT_PRICE', 'COST', 'UNITCOST', 'RATE', 'POPRICE', 'INVOICEPRICE', 'PRICEUSD', 'UNITPRICEUSD', 'AGREEDPRICE', 'BILLEDPRICE',
        'TOTAL', 'TOTALAMOUNT', 'TOTAL_AMOUNT', 'AMOUNT', 'LINETOTAL', 'TOTALUSD', 'TOTALAMOUNTUSD', 'SUBTOTAL', 'GRANDTOTAL', 'INVOICETOTAL', 'POTOTAL', 'EXTENDEDPRICE', 'EXTENDEDAMOUNT', 'TOTALPRICE', 'EXTENDEDTOTAL',
        'VENDOR', 'VENDORNAME', 'SUPPLIER', 'SUPPLIERNAME', 'SELLER', 'COMPANY',
        'ITEM', 'ITEMCODE', 'ITEM_CODE', 'DESCRIPTION', 'ITEMDESCRIPTION', 'SKU', 'PARTNUMBER', 'PARTNO', 'PRODUCT', 'PRODUCTCODE', 'PRODUCTDESCRIPTION',
        'DATE', 'PODATE', 'INVOICEDATE', 'GRNDATE', 'DUEDATE', 'DELIVERYDATE', 'ORDERDATE',
        'TAX', 'TAXAMOUNT', 'VAT', 'STATUS', 'MATCHSTATUS', 'MATCH_STATUS', 'REMARKS', 'NOTES', 'CONDITION', 'ID', 'INDEX',
        'BANK', 'BANKNAME', 'ACCOUNT', 'ACCOUNTNUMBER'
      ]);

      if (exactStandardKeys.has(normKey)) return true;

      // Check pattern combinations for common standard column variations (e.g. "Total Amount ($)", "Unit Price ($)")
      const corePatterns = [
        'TOTAL', 'AMOUNT', 'PRICE', 'QTY', 'QUANTITY', 'VENDOR', 'SUPPLIER',
        'INVOICE', 'PURCHASEORDER', 'GOODSRECEIVED', 'ITEM', 'DESCRIPTION',
        'SKU', 'TAX', 'SUBTOTAL', 'GRANDTOTAL'
      ];

      return corePatterns.some((p) => normKey.includes(p));
    };

    const poKeys = Object.keys(po?.rawRow || {});
    const grnKeys = Object.keys(grn?.rawRow || {});
    const invKeys = Object.keys(inv?.rawRow || {});
    const allCustomKeys = Array.from(new Set([...poKeys, ...grnKeys, ...invKeys]));

    allCustomKeys.forEach((key) => {
      if (isStandardColumnKey(key)) return;

      const poVal = po?.rawRow?.[key] !== undefined ? String(po.rawRow[key]).trim() : '';
      const grnVal = grn?.rawRow?.[key] !== undefined ? String(grn.rawRow[key]).trim() : '';
      const invVal = inv?.rawRow?.[key] !== undefined ? String(inv.rawRow[key]).trim() : '';

      const normPoVal = normalize(poVal);
      const normGrnVal = normalize(grnVal);
      const normInvVal = normalize(invVal);

      if (normPoVal && normInvVal && normPoVal !== normInvVal) {
        columnDetails.push(`Column Mismatch (${key}): PO specifies "${poVal}" vs Invoice specifies "${invVal}".`);
      }
      if (normPoVal && normGrnVal && normPoVal !== normGrnVal) {
        columnDetails.push(`Column Mismatch (${key}): PO specifies "${poVal}" vs GRN specifies "${grnVal}".`);
      }
      if (normInvVal && normGrnVal && normInvVal !== normGrnVal) {
        columnDetails.push(`Column Mismatch (${key}): Invoice specifies "${invVal}" vs GRN specifies "${grnVal}".`);
      }
    });

    return Array.from(new Set(columnDetails));
  };

  // Maps to track which document line item IDs are linked to which match results
  const poUsageMap = new Map<string, MatchResultItem[]>();
  const grnUsageMap = new Map<string, MatchResultItem[]>();
  const invUsageMap = new Map<string, MatchResultItem[]>();

  // Pre-check: count sheet occurrences of line items by document & item code/description
  const poSheetItemCount = new Map<string, number>();
  pos.forEach((po) => {
    if (isValidRef(po.poNumber)) {
      const key = `${normalize(po.poNumber)}|${normalize(po.itemCode || po.itemDescription)}`;
      poSheetItemCount.set(key, (poSheetItemCount.get(key) || 0) + 1);
    }
  });

  const grnSheetItemCount = new Map<string, number>();
  grns.forEach((grn) => {
    const docNum = isValidRef(grn.grnNumber) ? grn.grnNumber : grn.poNumber;
    if (isValidRef(docNum)) {
      const key = `${normalize(docNum)}|${normalize(grn.itemCode || grn.itemDescription)}`;
      grnSheetItemCount.set(key, (grnSheetItemCount.get(key) || 0) + 1);
    }
  });

  const invSheetItemCount = new Map<string, number>();
  invoices.forEach((inv) => {
    if (isValidRef(inv.invoiceNumber)) {
      const key = `${normalize(inv.invoiceNumber)}|${normalize(inv.itemCode || inv.itemDescription)}`;
      invSheetItemCount.set(key, (invSheetItemCount.get(key) || 0) + 1);
    }
  });

  // 1. Process all Invoices
  invoices.forEach((inv) => {
    processedInvoiceIds.add(inv.id);
    const hasValidPo = isValidRef(inv.poNumber);

    const targetItem = {
      itemCode: inv.itemCode,
      itemDescription: inv.itemDescription,
      vendor: inv.vendor,
      price: inv.unitPrice,
      qty: inv.qtyBilled,
      rawRow: inv.rawRow,
    };

    const discrepancies: DiscrepancyType[] = [];
    const details: string[] = [];

    // Find PO line item (prefer unprocessed, fallback to processed)
    let matchedPO = hasValidPo ? findMatchingPO(inv.poNumber, targetItem, true) : undefined;
    if (!matchedPO && hasValidPo) {
      matchedPO = findMatchingPO(inv.poNumber, targetItem, false);
    }
    if (matchedPO) {
      processedPOIds.add(matchedPO.id);
    }

    // Find GRN line item (prefer unprocessed, fallback to processed)
    let matchedGRN = hasValidPo ? findMatchingGRN(inv.poNumber, targetItem, true) : undefined;
    if (!matchedGRN && hasValidPo) {
      matchedGRN = findMatchingGRN(inv.poNumber, targetItem, false);
    }
    if (matchedGRN) {
      processedGRNIds.add(matchedGRN.id);
    }

    // Merge all raw columns from available documents
    const allColsCombined: Record<string, any> = {
      ...(inv.rawRow || {}),
      ...(matchedGRN?.rawRow || {}),
      ...(matchedPO?.rawRow || {}),
    };

    // Audit cross-reference across all shared and custom columns
    const colMismatches = auditAllColumnsCrossReference(matchedPO, matchedGRN, inv);
    details.push(...colMismatches);

    // Case A: Missing or Unlinked PO
    if (!matchedPO) {
      discrepancies.push('MISSING_PO');
      if (hasValidPo) {
        details.push(`No Purchase Order found in system for PO number: "${inv.poNumber}".`);
      } else {
        details.push(`Invoice lacks a valid Purchase Order reference (marked as N/A or missing).`);
      }

      if (!matchedGRN) {
        discrepancies.push('MISSING_GRN');
        details.push(`No Goods Received Note (GRN) found in warehouse for this invoice.`);
      }

      const resultItem: MatchResultItem = {
        id: `match-inv-${inv.id}`,
        poNumber: 'N/A',
        grnNumber: matchedGRN?.grnNumber || 'N/A',
        invoiceNumber: inv.invoiceNumber || 'N/A',
        vendor: inv.vendor || 'Unknown Vendor',
        itemCode: inv.itemCode || 'N/A',
        itemDescription: inv.itemDescription || 'Unrecognized Item',
        qtyOrdered: 0,
        qtyReceived: matchedGRN ? matchedGRN.qtyReceived : 0,
        qtyBilled: inv.qtyBilled || 0,
        pricePO: 0,
        priceInvoice: inv.unitPrice || 0,
        totalPO: 0,
        totalInvoice: inv.totalAmount || 0,
        totalReceivedValue: matchedGRN ? matchedGRN.qtyReceived * (inv.unitPrice || 0) : 0,
        status: 'DISCREPANCY',
        discrepancyTypes: discrepancies,
        discrepancyDetails: details,
        priceVariance: inv.unitPrice || 0,
        qtyVariance: (inv.qtyBilled || 0) - (matchedGRN ? matchedGRN.qtyReceived : 0),
        amountVariance: inv.totalAmount || 0,
        poRawRow: undefined,
        grnRawRow: matchedGRN?.rawRow,
        invoiceRawRow: inv.rawRow,
        allColumns: allColsCombined,
        exportSelected: false,
      };

      results.push(resultItem);

      if (!invUsageMap.has(inv.id)) invUsageMap.set(inv.id, []);
      invUsageMap.get(inv.id)!.push(resultItem);

      if (matchedGRN) {
        if (!grnUsageMap.has(matchedGRN.id)) grnUsageMap.set(matchedGRN.id, []);
        grnUsageMap.get(matchedGRN.id)!.push(resultItem);
      }
      return;
    }

    // Case B: PO exists, evaluate GRN, Prices, and Extra Sheet Column Remarks
    const poPrice = matchedPO.unitPrice || 0;
    const invPrice = inv.unitPrice || 0;
    const qtyOrdered = matchedPO.qtyOrdered || 0;
    const qtyReceived = matchedGRN ? matchedGRN.qtyReceived : 0;
    const qtyBilled = inv.qtyBilled || 0;

    const poTotal = matchedPO.totalAmount || (qtyOrdered * poPrice);
    const invTotal = inv.totalAmount || (qtyBilled * invPrice);
    const totalReceivedVal = qtyReceived * poPrice;

    // Check Price Variance
    const priceDiff = invPrice - poPrice;
    if (Math.abs(priceDiff) > 0.01) {
      discrepancies.push('PRICE_VARIANCE');
      if (priceDiff > 0) {
        details.push(`Unit Price Overcharge: Invoiced at $${invPrice.toFixed(2)} vs PO agreed price of $${poPrice.toFixed(2)} (+$${priceDiff.toFixed(2)}/unit).`);
      } else {
        details.push(`Unit Price Discount: Invoiced at $${invPrice.toFixed(2)} vs PO price of $${poPrice.toFixed(2)}.`);
      }
    }

    // Check Missing GRN
    if (!matchedGRN || qtyReceived === 0) {
      discrepancies.push('MISSING_GRN');
      details.push(`Goods Received Note missing or 0 items received in warehouse for PO "${inv.poNumber}". Billed ${qtyBilled} units.`);
    } else {
      // Check Qty Mismatch
      if (qtyBilled !== qtyReceived) {
        discrepancies.push('QTY_MISMATCH');
        if (qtyBilled > qtyReceived) {
          details.push(`Billed Quantity Exceeds Received: Invoiced for ${qtyBilled} units, but warehouse logged only ${qtyReceived} units received (Overbilled by ${qtyBilled - qtyReceived} units).`);
        } else {
          details.push(`Billed Quantity less than Received: Invoiced for ${qtyBilled} units, while warehouse received ${qtyReceived} units.`);
        }
      }

      // Audit raw GRN columns for condition remarks (e.g. damaged, defective, reject)
      if (matchedGRN.rawRow) {
        const conditionVal = String(matchedGRN.rawRow['Condition'] || matchedGRN.rawRow['Remarks'] || matchedGRN.rawRow['Notes'] || matchedGRN.rawRow['Status'] || '').toLowerCase();
        if (conditionVal.includes('damage') || conditionVal.includes('reject') || conditionVal.includes('defect') || conditionVal.includes('broken')) {
          if (!discrepancies.includes('DAMAGED_GOODS')) {
            discrepancies.push('DAMAGED_GOODS');
          }
          details.push(`Damaged Goods Warning: "${matchedGRN.rawRow['Condition'] || matchedGRN.rawRow['Remarks'] || matchedGRN.rawRow['Notes'] || matchedGRN.rawRow['Status']}" logged during warehouse receiving.`);
        }
      }
    }

    // Check Total Amount Variance
    const totalDiff = invTotal - poTotal;
    if (Math.abs(totalDiff) > 0.50 && !discrepancies.includes('TOTAL_VARIANCE')) {
      discrepancies.push('TOTAL_VARIANCE');
      details.push(`Total Amount Mismatch: Invoice total is $${invTotal.toFixed(2)}, expected PO total $${poTotal.toFixed(2)}.`);
    }

    const isPassed = discrepancies.length === 0;

    const resultItem: MatchResultItem = {
      id: `match-po-${matchedPO.id}-inv-${inv.id}`,
      poNumber: matchedPO.poNumber,
      grnNumber: matchedGRN?.grnNumber || 'N/A',
      invoiceNumber: isValidRef(inv.invoiceNumber) ? inv.invoiceNumber : 'N/A',
      vendor: inv.vendor || matchedPO.vendor || 'Hardware Vendor',
      itemCode: inv.itemCode || matchedPO.itemCode,
      itemDescription: inv.itemDescription || matchedPO.itemDescription,
      qtyOrdered,
      qtyReceived,
      qtyBilled,
      pricePO: poPrice,
      priceInvoice: invPrice,
      totalPO: poTotal,
      totalInvoice: invTotal,
      totalReceivedValue: totalReceivedVal,
      status: isPassed ? 'PASSED' : 'DISCREPANCY',
      discrepancyTypes: discrepancies,
      discrepancyDetails: details,
      priceVariance: priceDiff,
      qtyVariance: qtyBilled - qtyReceived,
      amountVariance: invTotal - poTotal,
      poRawRow: matchedPO.rawRow,
      grnRawRow: matchedGRN?.rawRow,
      invoiceRawRow: inv.rawRow,
      allColumns: allColsCombined,
      exportSelected: isPassed,
    };

    results.push(resultItem);

    if (!poUsageMap.has(matchedPO.id)) poUsageMap.set(matchedPO.id, []);
    poUsageMap.get(matchedPO.id)!.push(resultItem);

    if (matchedGRN) {
      if (!grnUsageMap.has(matchedGRN.id)) grnUsageMap.set(matchedGRN.id, []);
      grnUsageMap.get(matchedGRN.id)!.push(resultItem);
    }

    if (!invUsageMap.has(inv.id)) invUsageMap.set(inv.id, []);
    invUsageMap.get(inv.id)!.push(resultItem);
  });

  // 2. Identify remaining Goods Received Notes (GRN received)
  grns.forEach((grn) => {
    if (processedGRNIds.has(grn.id)) return;
    processedGRNIds.add(grn.id);

    const hasValidPo = isValidRef(grn.poNumber);
    const targetItem = {
      itemCode: grn.itemCode,
      itemDescription: grn.itemDescription,
      vendor: grn.vendor,
      qty: grn.qtyReceived,
      rawRow: grn.rawRow,
    };

    // Search for matching PO (prefer unprocessed, fallback to any matching PO)
    let matchedPO = hasValidPo ? findMatchingPO(grn.poNumber, targetItem, true) : undefined;
    if (!matchedPO && hasValidPo) {
      matchedPO = findMatchingPO(grn.poNumber, targetItem, false);
    }
    if (matchedPO) {
      processedPOIds.add(matchedPO.id);
    }

    // Search for matching Invoice (prefer unprocessed, fallback to any matching Invoice)
    let matchedInv = hasValidPo ? findMatchingInv(grn.poNumber, targetItem, true) : undefined;
    if (!matchedInv && hasValidPo) {
      matchedInv = findMatchingInv(grn.poNumber, targetItem, false);
    }
    if (matchedInv) {
      processedInvoiceIds.add(matchedInv.id);
    }

    const discrepancies: DiscrepancyType[] = [];
    const details: string[] = [];

    // Audit cross-reference across all shared and custom columns
    const colMismatches = auditAllColumnsCrossReference(matchedPO, grn, matchedInv);
    details.push(...colMismatches);

    if (!matchedInv) {
      discrepancies.push('UNBILLED_GRN');
      details.push(`Goods received (${grn.qtyReceived} units on ${grn.date || 'GRN'}) but no vendor invoice has been received in the system.`);
    }

    const poPrice = matchedPO?.unitPrice || 0;
    const invPrice = matchedInv?.unitPrice || 0;
    const qtyOrdered = matchedPO?.qtyOrdered || 0;
    const qtyReceived = grn.qtyReceived;
    const qtyBilled = matchedInv?.qtyBilled || 0;

    const poTotal = matchedPO?.totalAmount || (qtyOrdered * poPrice);
    const invTotal = matchedInv?.totalAmount || (qtyBilled * invPrice);

    if (matchedInv && Math.abs(invPrice - poPrice) > 0.01 && poPrice > 0) {
      discrepancies.push('PRICE_VARIANCE');
      details.push(`Unit Price Mismatch: Invoiced at $${invPrice.toFixed(2)} vs PO price $${poPrice.toFixed(2)}.`);
    }

    if (matchedInv && qtyBilled !== qtyReceived) {
      discrepancies.push('QTY_MISMATCH');
      details.push(`Billed Quantity Exceeds Received: Invoiced ${qtyBilled} vs ${qtyReceived} received.`);
    }

    const allColsCombined: Record<string, any> = {
      ...(grn.rawRow || {}),
      ...(matchedPO?.rawRow || {}),
      ...(matchedInv?.rawRow || {}),
    };

    const resultItem: MatchResultItem = {
      id: `match-grn-${grn.id}`,
      poNumber: matchedPO ? matchedPO.poNumber : 'N/A',
      grnNumber: grn.grnNumber || 'N/A',
      invoiceNumber: matchedInv?.invoiceNumber || 'N/A',
      vendor: grn.vendor || matchedPO?.vendor || matchedInv?.vendor || 'Hardware Vendor',
      itemCode: grn.itemCode || matchedPO?.itemCode || matchedInv?.itemCode || 'N/A',
      itemDescription: grn.itemDescription || matchedPO?.itemDescription || matchedInv?.itemDescription || '',
      qtyOrdered,
      qtyReceived,
      qtyBilled,
      pricePO: poPrice,
      priceInvoice: invPrice,
      totalPO: poTotal,
      totalInvoice: invTotal,
      totalReceivedValue: qtyReceived * poPrice,
      status: discrepancies.length === 0 ? 'PASSED' : 'DISCREPANCY',
      discrepancyTypes: discrepancies,
      discrepancyDetails: details,
      priceVariance: invPrice - poPrice,
      qtyVariance: qtyBilled - qtyReceived,
      amountVariance: invTotal - poTotal,
      poRawRow: matchedPO?.rawRow,
      grnRawRow: grn.rawRow,
      invoiceRawRow: matchedInv?.rawRow,
      allColumns: allColsCombined,
      exportSelected: discrepancies.length === 0,
    };

    results.push(resultItem);

    if (!grnUsageMap.has(grn.id)) grnUsageMap.set(grn.id, []);
    grnUsageMap.get(grn.id)!.push(resultItem);

    if (matchedPO) {
      if (!poUsageMap.has(matchedPO.id)) poUsageMap.set(matchedPO.id, []);
      poUsageMap.get(matchedPO.id)!.push(resultItem);
    }

    if (matchedInv) {
      if (!invUsageMap.has(matchedInv.id)) invUsageMap.set(matchedInv.id, []);
      invUsageMap.get(matchedInv.id)!.push(resultItem);
    }
  });

  // 3. Process all remaining Purchase Orders
  pos.forEach((po) => {
    if (processedPOIds.has(po.id)) return;
    processedPOIds.add(po.id);

    const hasValidPo = isValidRef(po.poNumber);
    const targetItem = {
      itemCode: po.itemCode,
      itemDescription: po.itemDescription,
      vendor: po.vendor,
      price: po.unitPrice,
      qty: po.qtyOrdered,
      rawRow: po.rawRow,
    };

    // Search for matching GRN (prefer unprocessed, fallback to any matching GRN)
    let matchedGRN = hasValidPo ? findMatchingGRN(po.poNumber, targetItem, true) : undefined;
    if (!matchedGRN && hasValidPo) {
      matchedGRN = findMatchingGRN(po.poNumber, targetItem, false);
    }

    if (matchedGRN) {
      processedGRNIds.add(matchedGRN.id);
    }

    // Search for matching Invoice (prefer unprocessed, fallback to any matching Invoice)
    let matchedInv = hasValidPo ? findMatchingInv(po.poNumber, targetItem, true) : undefined;
    if (!matchedInv && hasValidPo) {
      matchedInv = findMatchingInv(po.poNumber, targetItem, false);
    }

    if (matchedInv) {
      processedInvoiceIds.add(matchedInv.id);
    }

    const discrepancies: DiscrepancyType[] = [];
    const details: string[] = [];

    // Audit cross-reference across all shared and custom columns
    const colMismatches = auditAllColumnsCrossReference(po, matchedGRN, matchedInv);
    details.push(...colMismatches);

    if (!matchedGRN) {
      discrepancies.push('MISSING_GRN');
      details.push(`No Goods Received Note (GRN) found in warehouse for PO "${po.poNumber || 'N/A'}".`);
    }

    if (!matchedInv) {
      discrepancies.push('UNBILLED_GRN');
      details.push(`No Vendor Invoice has been received for PO "${po.poNumber || 'N/A'}".`);
    }

    const allColsCombined: Record<string, any> = {
      ...(po.rawRow || {}),
      ...(matchedGRN?.rawRow || {}),
      ...(matchedInv?.rawRow || {}),
    };

    const resultItem: MatchResultItem = {
      id: `match-unbilled-po-${po.id}`,
      poNumber: isValidRef(po.poNumber) ? po.poNumber : 'N/A',
      grnNumber: matchedGRN?.grnNumber || 'N/A',
      invoiceNumber: matchedInv?.invoiceNumber || 'N/A',
      vendor: po.vendor || matchedInv?.vendor || 'Hardware Vendor',
      itemCode: po.itemCode || 'N/A',
      itemDescription: po.itemDescription || 'Hardware Item',
      qtyOrdered: po.qtyOrdered || 0,
      qtyReceived: matchedGRN ? matchedGRN.qtyReceived : 0,
      qtyBilled: matchedInv ? matchedInv.qtyBilled : 0,
      pricePO: po.unitPrice || 0,
      priceInvoice: matchedInv ? matchedInv.unitPrice : 0,
      totalPO: po.totalAmount || 0,
      totalInvoice: matchedInv ? matchedInv.totalAmount : 0,
      totalReceivedValue: matchedGRN ? matchedGRN.qtyReceived * (po.unitPrice || 0) : 0,
      status: discrepancies.length === 0 ? 'PASSED' : 'DISCREPANCY',
      discrepancyTypes: discrepancies,
      discrepancyDetails: details,
      priceVariance: matchedInv ? matchedInv.unitPrice - po.unitPrice : 0,
      qtyVariance: matchedInv ? matchedInv.qtyBilled - (matchedGRN ? matchedGRN.qtyReceived : 0) : 0,
      amountVariance: matchedInv ? matchedInv.totalAmount - po.totalAmount : 0,
      poRawRow: po.rawRow,
      grnRawRow: matchedGRN?.rawRow,
      invoiceRawRow: matchedInv?.rawRow,
      allColumns: allColsCombined,
      exportSelected: false,
    };

    results.push(resultItem);

    if (!poUsageMap.has(po.id)) poUsageMap.set(po.id, []);
    poUsageMap.get(po.id)!.push(resultItem);

    if (matchedGRN) {
      if (!grnUsageMap.has(matchedGRN.id)) grnUsageMap.set(matchedGRN.id, []);
      grnUsageMap.get(matchedGRN.id)!.push(resultItem);
    }

    if (matchedInv) {
      if (!invUsageMap.has(matchedInv.id)) invUsageMap.set(matchedInv.id, []);
      invUsageMap.get(matchedInv.id)!.push(resultItem);
    }
  });

  // Post-pass duplicate check: Flag ONLY if a specific document line item (ID) is being used in > 1 match results
  poUsageMap.forEach((matchedResults) => {
    if (matchedResults.length > 1) {
      matchedResults.forEach((r) => {
        r.discrepancyTypes.push('DUPLICATE_PO');
        r.discrepancyDetails.push(
          `Duplicate PO Line Usage: Purchase Order line item "${r.poNumber}" (${r.itemDescription || r.itemCode}) is used in ${matchedResults.length} separate match entries.`
        );
      });
    }
  });

  grnUsageMap.forEach((matchedResults) => {
    if (matchedResults.length > 1) {
      matchedResults.forEach((r) => {
        r.discrepancyTypes.push('DUPLICATE_GRN');
        r.discrepancyDetails.push(
          `Duplicate GRN Line Usage: Goods Received Note line item "${r.grnNumber}" (${r.itemDescription || r.itemCode}) is used in ${matchedResults.length} separate match entries.`
        );
      });
    }
  });

  invUsageMap.forEach((matchedResults) => {
    if (matchedResults.length > 1) {
      matchedResults.forEach((r) => {
        r.discrepancyTypes.push('DUPLICATE_INVOICE');
        r.discrepancyDetails.push(
          `Duplicate Invoice Line Usage: Vendor Invoice line item "${r.invoiceNumber}" (${r.itemDescription || r.itemCode}) is used in ${matchedResults.length} separate match entries.`
        );
      });
    }
  });

  // Post-pass sheet-level duplicate check
  results.forEach((r) => {
    if (isValidRef(r.invoiceNumber)) {
      const invKey = `${normalize(r.invoiceNumber)}|${normalize(r.itemCode || r.itemDescription)}`;
      const invSheetCount = invSheetItemCount.get(invKey) || 0;
      if (invSheetCount > 1) {
        r.discrepancyTypes.push('DUPLICATE_INVOICE');
        r.discrepancyDetails.push(
          `Duplicate Invoice Line Entry: Vendor Invoice line item "${r.invoiceNumber}" (${r.itemDescription || r.itemCode}) appears ${invSheetCount} times in the Vendor Invoices sheet.`
        );
      }
    }

    if (isValidRef(r.poNumber)) {
      const poKey = `${normalize(r.poNumber)}|${normalize(r.itemCode || r.itemDescription)}`;
      const poSheetCount = poSheetItemCount.get(poKey) || 0;
      if (poSheetCount > 1) {
        r.discrepancyTypes.push('DUPLICATE_PO');
        r.discrepancyDetails.push(
          `Duplicate PO Line Entry: Purchase Order line item "${r.poNumber}" (${r.itemDescription || r.itemCode}) appears ${poSheetCount} times in the Purchase Orders sheet.`
        );
      }
    }

    if (isValidRef(r.grnNumber)) {
      const docNum = isValidRef(r.grnNumber) ? r.grnNumber : r.poNumber;
      const grnKey = `${normalize(docNum)}|${normalize(r.itemCode || r.itemDescription)}`;
      const grnSheetCount = grnSheetItemCount.get(grnKey) || 0;
      if (grnSheetCount > 1) {
        r.discrepancyTypes.push('DUPLICATE_GRN');
        r.discrepancyDetails.push(
          `Duplicate GRN Line Entry: Goods Received Note line item "${r.grnNumber}" (${r.itemDescription || r.itemCode}) appears ${grnSheetCount} times in the Goods Received Notes sheet.`
        );
      }
    }
  });

  // 4. Final Cleanup: Deduplicate types and details, update status, export selection, and initial approval
  results.forEach((r) => {
    r.discrepancyTypes = Array.from(new Set(r.discrepancyTypes));
    r.discrepancyDetails = Array.from(new Set(r.discrepancyDetails));

    const hasDuplicate = r.discrepancyTypes.some((t) => t.startsWith('DUPLICATE_'));
    if (hasDuplicate) {
      r.status = 'DISCREPANCY';
      r.exportSelected = false;
    }

    r.isApproved = false;
    r.approvalType = undefined;
  });

  const summary = calculateSummaryFromResults(results);
  return { results, summary };
}

/**
 * Calculates summary metrics from match result items
 */
export function calculateSummaryFromResults(results: MatchResultItem[]): MatchSummary {
  const totalCount = results.length;
  const passedItems = results.filter((r) => r.status === 'PASSED');
  const discrepancyItems = results.filter((r) => r.status === 'DISCREPANCY');

  const totalBilledAmount = results.reduce((acc, r) => acc + (r.totalInvoice || 0), 0);
  const passedBilledAmount = passedItems.reduce((acc, r) => acc + (r.totalInvoice || 0), 0);
  const discrepancyAmount = discrepancyItems.reduce((acc, r) => acc + (r.totalInvoice || r.totalPO || 0), 0);

  let priceVarianceCount = 0;
  let qtyMismatchCount = 0;
  let totalVarianceCount = 0;
  let missingGRNCount = 0;
  let missingPOCount = 0;
  let unbilledGRNCount = 0;
  let duplicateInvoiceCount = 0;
  let duplicatePOCount = 0;
  let duplicateGRNCount = 0;
  let duplicateCount = 0;
  let damagedGoodsCount = 0;

  discrepancyItems.forEach((r) => {
    if (r.discrepancyTypes.includes('PRICE_VARIANCE')) priceVarianceCount++;
    if (r.discrepancyTypes.includes('QTY_MISMATCH')) qtyMismatchCount++;
    if (r.discrepancyTypes.includes('TOTAL_VARIANCE')) totalVarianceCount++;
    if (r.discrepancyTypes.includes('MISSING_GRN')) missingGRNCount++;
    if (r.discrepancyTypes.includes('MISSING_PO')) missingPOCount++;
    if (r.discrepancyTypes.includes('UNBILLED_GRN')) unbilledGRNCount++;
    if (r.discrepancyTypes.includes('DUPLICATE_INVOICE')) duplicateInvoiceCount++;
    if (r.discrepancyTypes.includes('DUPLICATE_PO')) duplicatePOCount++;
    if (r.discrepancyTypes.includes('DUPLICATE_GRN')) duplicateGRNCount++;
    if (r.discrepancyTypes.includes('DAMAGED_GOODS')) damagedGoodsCount++;
    if (
      r.discrepancyTypes.includes('DUPLICATE_INVOICE') ||
      r.discrepancyTypes.includes('DUPLICATE_PO') ||
      r.discrepancyTypes.includes('DUPLICATE_GRN')
    ) {
      duplicateCount++;
    }
  });

  const passRatePercentage = totalCount > 0 ? Math.round((passedItems.length / totalCount) * 100) : 0;

  return {
    totalCount,
    passedCount: passedItems.length,
    discrepancyCount: discrepancyItems.length,
    totalBilledAmount,
    passedBilledAmount,
    discrepancyAmount,
    priceVarianceCount,
    qtyMismatchCount,
    totalVarianceCount,
    missingGRNCount,
    missingPOCount,
    unbilledGRNCount,
    duplicateInvoiceCount,
    duplicatePOCount,
    duplicateGRNCount,
    duplicateCount,
    damagedGoodsCount,
    passRatePercentage,
  };
}
