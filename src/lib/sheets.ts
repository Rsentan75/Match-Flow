import { SpreadsheetMetadata, POLineItem, GRNLineItem, InvoiceLineItem, ColumnMapping, MatchResultItem, SheetSelection } from '../types';

/**
 * Extracts a Google Spreadsheet ID from a URL or raw ID string.
 */
export function extractSpreadsheetId(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  
  // Match standard Google Sheets URL pattern: /spreadsheets/d/([a-zA-Z0-9-_]+)
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  // If it's already a clean spreadsheet ID (typically ~44 chars)
  if (/^[a-zA-Z0-9-_]{20,60}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

/**
 * Fetches spreadsheet title and list of worksheets (tabs).
 */
export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title,gridProperties)`;
  
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    const errorBody = await response.text();
    if (response.status === 404) {
      throw new Error('Google Sheet not found. Please check the URL or spreadsheet ID and ensure you have permission to view it.');
    }
    if (response.status === 403) {
      throw new Error('Access denied. Please ensure your Google account has access to this spreadsheet.');
    }
    throw new Error(`Failed to load Google Sheet: ${response.statusText} (${errorBody})`);
  }

  const data = await response.json();

  return {
    id: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    sheets: (data.sheets || []).map((s: any) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      rowCount: s.properties.gridProperties?.rowCount || 0,
      columnCount: s.properties.gridProperties?.columnCount || 0,
    })),
  };
}

/**
 * Fetches raw values array from a specific worksheet.
 */
export async function fetchWorksheetRows(
  spreadsheetId: string,
  sheetName: string,
  accessToken: string
): Promise<string[][]> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(sheetName)}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to fetch sheet "${sheetName}": ${response.statusText}`);
  }

  const data = await response.json();
  return data.values || [];
}

/**
 * Helper to parse tabular raw rows into clean structured records using header mappings
 */
export function parseRowsWithMapping(
  rows: any[][],
  mapping: ColumnMapping
): {
  pos: POLineItem[];
  grns: GRNLineItem[];
  invoices: InvoiceLineItem[];
} {
  if (!rows || rows.length < 2) {
    return { pos: [], grns: [], invoices: [] };
  }

  const headers = rows[0].map((h: any) => String(h || '').trim());
  const dataRows = rows.slice(1);

  const getColIndex = (colName: string, fallbackKeywords: string[] = []) => {
    if (colName) {
      const exactIdx = headers.findIndex((h) => h.toLowerCase().trim() === colName.toLowerCase().trim());
      if (exactIdx >= 0) return exactIdx;

      const partialIdx = headers.findIndex((h) => 
        h.toLowerCase().includes(colName.toLowerCase()) || colName.toLowerCase().includes(h.toLowerCase())
      );
      if (partialIdx >= 0) return partialIdx;
    }

    for (const kw of fallbackKeywords) {
      const idx = headers.findIndex((h) => 
        h.toLowerCase().trim() === kw.toLowerCase().trim() || 
        h.toLowerCase().includes(kw.toLowerCase()) || 
        kw.toLowerCase().includes(h.toLowerCase())
      );
      if (idx >= 0) return idx;
    }

    return -1;
  };

  const poIdx = getColIndex(mapping.poNumber, ['po number', 'po ref', 'po reference', 'po #', 'po no', 'purchase order', 'order #', 'order no', 'po']);
  const grnIdx = getColIndex(mapping.grnNumber, ['grn number', 'grn #', 'grn no', 'receipt #', 'receipt no', 'receipt', 'grn', 'delivery note', 'do number', 'do #']);
  const invIdx = getColIndex(mapping.invoiceNumber, ['invoice no', 'invoice number', 'invoice #', 'inv no', 'inv #', 'bill no', 'bill #', 'invoice ref', 'invoice']);
  const vendorIdx = getColIndex(mapping.vendor, ['supplier name', 'supplier', 'vendor name', 'vendor', 'payee', 'biller', 'company']);
  const itemIdx = getColIndex(mapping.itemCode, ['item sku', 'item code', 'sku', 'part #', 'part no', 'code']);
  const descIdx = getColIndex(mapping.itemDescription, ['item description', 'description', 'item desc', 'product', 'item name', 'particulars']);
  const qtyIdx = getColIndex(mapping.quantity, ['qty ordered', 'qty received', 'qty billed', 'qty', 'quantity', 'billed qty', 'received qty', 'ordered qty']);
  const priceIdx = getColIndex(mapping.unitPrice, ['unit price ($)', 'unit price', 'price ($)', 'price', 'rate', 'unit cost', 'cost']);
  const totalIdx = getColIndex(mapping.totalAmount, ['total amount ($)', 'total amount', 'total billed', 'total ($)', 'total', 'line total', 'amount', 'net amount']);
  const dateIdx = getColIndex(mapping.date, ['po date', 'invoice date', 'grn date', 'date received', 'bill date', 'due date', 'date']);

  const parseNum = (val: any): number => {
    if (val === undefined || val === null || val === '') return 0;
    if (typeof val === 'number') return val;
    const cleaned = String(val).replace(/[^0-9.-]+/g, '');
    const parsed = parseFloat(cleaned);
    return isNaN(parsed) ? 0 : parsed;
  };

  const pos: POLineItem[] = [];
  const grns: GRNLineItem[] = [];
  const invoices: InvoiceLineItem[] = [];

  dataRows.forEach((row, idx) => {
    // Construct key-value dictionary for ALL columns in this sheet row
    const rawRowDict: Record<string, any> = {};
    headers.forEach((h, colIdx) => {
      if (h) {
        const val = row[colIdx];
        rawRowDict[h] = val !== undefined && val !== null ? val : '';
      }
    });

    const poNum = poIdx >= 0 ? String(row[poIdx] || '').trim() : '';
    const rawItem = itemIdx >= 0 ? String(row[itemIdx] || '').trim() : '';
    const rawDesc = descIdx >= 0 ? String(row[descIdx] || '').trim() : '';

    const itemDesc = rawDesc || rawItem || 'Hardware Item';
    const itemCode = rawItem || rawDesc || 'ITEM-GENERIC';

    const vendor = vendorIdx >= 0 ? String(row[vendorIdx] || '').trim() : 'Hardware Vendor';
    const qty = qtyIdx >= 0 ? parseNum(row[qtyIdx]) : 0;
    const price = priceIdx >= 0 ? parseNum(row[priceIdx]) : 0;
    const total = totalIdx >= 0 && row[totalIdx] !== undefined ? parseNum(row[totalIdx]) : qty * price;
    const date = dateIdx >= 0 ? String(row[dateIdx] || '') : '';

    const hasAnyContent = row.some((cell) => cell !== undefined && cell !== null && String(cell).trim() !== '');

    if (poNum || hasAnyContent) {
      pos.push({
        id: `po-row-${idx}`,
        poNumber: poNum || 'N/A',
        vendor,
        itemCode,
        itemDescription: itemDesc,
        qtyOrdered: qty,
        unitPrice: price,
        totalAmount: total,
        date,
        rawRow: rawRowDict,
      });
    }

    if ((grnIdx >= 0 && row[grnIdx]) || (grnIdx >= 0 && hasAnyContent)) {
      const rawGrn = grnIdx >= 0 ? String(row[grnIdx] || '').trim() : '';
      if (rawGrn || hasAnyContent) {
        grns.push({
          id: `grn-row-${idx}`,
          grnNumber: rawGrn || 'N/A',
          poNumber: poNum || 'N/A',
          vendor,
          itemCode,
          itemDescription: itemDesc,
          qtyReceived: qty,
          date,
          rawRow: rawRowDict,
        });
      }
    }

    if ((invIdx >= 0 && row[invIdx]) || (invIdx >= 0 && hasAnyContent)) {
      const rawInv = invIdx >= 0 ? String(row[invIdx] || '').trim() : '';
      if (rawInv || hasAnyContent) {
        invoices.push({
          id: `inv-row-${idx}`,
          invoiceNumber: rawInv || 'N/A',
          poNumber: poNum || 'N/A',
          vendor,
          itemCode,
          itemDescription: itemDesc,
          qtyBilled: qty,
          unitPrice: price,
          totalAmount: total,
          date,
          rawRow: rawRowDict,
        });
      }
    }
  });

  return { pos, grns, invoices };
}

/**
 * Helper to determine if a sheet tab is a Purchase Order, Goods Received Note, or Invoice sheet.
 */
function isPoGrnOrInvoiceSheet(
  tabTitle: string,
  selectionInfo?: SheetSelection | null
): boolean {
  const normTitle = tabTitle.trim().toLowerCase();

  // If explicit selectionInfo exists, check against selected sheet names first
  if (selectionInfo) {
    const poName = (selectionInfo.poSheetName || '').trim().toLowerCase();
    const grnName = (selectionInfo.grnSheetName || '').trim().toLowerCase();
    const invName = (selectionInfo.invoiceSheetName || '').trim().toLowerCase();

    if (poName && normTitle === poName) return true;
    if (grnName && normTitle === grnName) return true;
    if (invName && normTitle === invName) return true;
  }

  // Keyword check for PO, GRN, and Invoice sheets
  const isPo =
    normTitle.includes('po') ||
    normTitle.includes('purchase order') ||
    normTitle.includes('p.o');

  const isGrn =
    normTitle.includes('grn') ||
    normTitle.includes('goods received') ||
    normTitle.includes('goods receipt') ||
    normTitle.includes('receiving') ||
    normTitle.includes('delivery');

  const isInvoice =
    normTitle.includes('invoice') ||
    normTitle.includes('inv') ||
    normTitle.includes('bill');

  return isPo || isGrn || isInvoice;
}

/**
 * Updates any empty, N/A, or null Match Status cells in the original PO, GRN, and Invoice sheets to Passed or Failed.
 */
export async function updateOriginalSheetMatchStatuses(
  spreadsheetId: string,
  allMatchResults: MatchResultItem[],
  exportTabName: string,
  accessToken: string,
  selectionInfo?: SheetSelection | null
): Promise<void> {
  try {
    const meta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);

    for (const sheet of meta.sheets) {
      const tabTitle = sheet.title;
      // Skip the exported results sheet tab itself
      if (tabTitle.trim().toLowerCase() === exportTabName.trim().toLowerCase()) {
        continue;
      }

      // ONLY update Match Status for PO, GRN, and Invoice sheets
      if (!isPoGrnOrInvoiceSheet(tabTitle, selectionInfo)) {
        continue;
      }

      const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
        tabTitle
      )}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!res.ok) continue;

      const data = await res.json();
      const rows: any[][] = data.values || [];
      if (rows.length === 0) continue;

      const header = rows[0] || [];
      let statusColIndex = header.findIndex((h: any) => {
        const lower = String(h || '').trim().toLowerCase();
        return lower === 'match status' || lower === '3-way match status' || lower === 'status';
      });

      let headerUpdated = false;
      if (statusColIndex === -1) {
        statusColIndex = header.length;
        header.push('Match Status');
        headerUpdated = true;
      }

      let modifiedRows = false;

      for (let rIdx = 1; rIdx < rows.length; rIdx++) {
        const row = rows[rIdx] || [];
        const currentStatusVal = String(row[statusColIndex] || '').trim().toUpperCase();

        const isUnset =
          !currentStatusVal ||
          currentStatusVal === 'N/A' ||
          currentStatusVal === 'NULL' ||
          currentStatusVal === 'NONE' ||
          currentStatusVal === 'EMPTY' ||
          currentStatusVal === '-' ||
          currentStatusVal === '--';

        if (isUnset) {
          const rowStr = row.map((cell) => String(cell || '').toUpperCase()).join(' ');

          const matchedItem = allMatchResults.find((m) => {
            const invNorm = (m.invoiceNumber || '').trim().toUpperCase();
            const poNorm = (m.poNumber || '').trim().toUpperCase();
            const grnNorm = (m.grnNumber || '').trim().toUpperCase();

            if (invNorm && invNorm !== 'N/A' && rowStr.includes(invNorm)) return true;
            if (poNorm && poNorm !== 'N/A' && rowStr.includes(poNorm)) return true;
            if (grnNorm && grnNorm !== 'N/A' && rowStr.includes(grnNorm)) return true;
            return false;
          });

          if (matchedItem) {
            let newStatus = 'Failed';
            if (matchedItem.isApproved) {
              newStatus = matchedItem.status === 'PASSED' ? 'Passed' : 'Passed (Overridden)';
            } else {
              newStatus = matchedItem.status === 'PASSED' ? 'Passed (Pending Approval)' : 'Failed';
            }

            while (row.length <= statusColIndex) {
              row.push('');
            }
            row[statusColIndex] = newStatus;
            rows[rIdx] = row;
            modifiedRows = true;
          }
        }
      }

      if (headerUpdated || modifiedRows) {
        rows[0] = header;
        const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
          tabTitle
        )}!A1?valueInputOption=USER_ENTERED`;

        await fetch(updateUrl, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            range: `${tabTitle}!A1`,
            majorDimension: 'ROWS',
            values: rows,
          }),
        });
      }
    }
  } catch (err) {
    console.warn('Could not update match status in original sheets:', err);
  }
}

/**
 * Export passed matching records back to the same Google Sheet.
 * Looks for target worksheet tab, clears items (except headers) if found or creates a new tab,
 * writes the specific 13 columns, and updates Match Status in original PO, GRN, and Invoice tabs.
 */
export async function exportPassedResultsToSheet(
  spreadsheetId: string,
  passedResults: MatchResultItem[],
  allMatchResults: MatchResultItem[],
  accessToken: string,
  customTabName: string = '3-Way Match Results',
  selectionInfo?: SheetSelection | null
): Promise<{ sheetTitle: string; rowsAdded: number }> {
  // 1. Fetch metadata to check if target tab exists
  const meta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);
  const existingSheet = meta.sheets.find((s) => s.title.trim().toLowerCase() === customTabName.trim().toLowerCase());

  if (existingSheet) {
    // Clear all existing items in target sheet before writing new data
    const clearUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      existingSheet.title
    )}:clear`;
    await fetch(clearUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } else {
    // Add new tab via batchUpdate
    const addSheetUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`;
    const addSheetRes = await fetch(addSheetUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: customTabName,
                gridProperties: {
                  rowCount: Math.max(passedResults.length + 10, 100),
                  columnCount: 15,
                },
              },
            },
          },
        ],
      }),
    });

    if (!addSheetRes.ok) {
      const errText = await addSheetRes.text();
      console.warn('BatchUpdate addSheet error, attempting direct write:', errText);
    }
  }

  // 2. Exact 13 columns for exported approved records
  const headers = [
    'Supplier Name',
    'Invoice Number',
    'PO Reference',
    'GRN Reference',
    'Item Description',
    'Approved Quantity',
    'Approved Unit Price ($)',
    'Tax Amount ($)',
    'Total Amount ($)',
    'Bank Name',
    'Account Number',
    'Invoice Date',
    'Due Date',
  ];

  const extractRawVal = (r: MatchResultItem, keywords: string[]): string => {
    const dicts = [r.allColumns, r.invoiceRawRow, r.poRawRow, r.grnRawRow];
    for (const dict of dicts) {
      if (!dict) continue;
      for (const [k, v] of Object.entries(dict)) {
        const lowerKey = k.toLowerCase();
        if (keywords.some((kw) => lowerKey.includes(kw))) {
          if (v !== undefined && v !== null && String(v).trim() !== '') {
            return String(v).trim();
          }
        }
      }
    }
    return 'N/A';
  };

  const dataRows = passedResults.map((r) => [
    r.vendor || 'N/A',
    r.invoiceNumber || 'N/A',
    r.poNumber || 'N/A',
    r.grnNumber || 'N/A',
    r.itemDescription || 'N/A',
    r.qtyBilled ?? r.qtyReceived ?? r.qtyOrdered ?? 0,
    r.priceInvoice ?? r.pricePO ?? 0,
    extractRawVal(r, ['tax', 'vat', 'gst']),
    r.totalInvoice ?? r.totalPO ?? 0,
    extractRawVal(r, ['bank name', 'bank', 'institution']),
    extractRawVal(r, ['account number', 'account no', 'account', 'acc no', 'iban']),
    extractRawVal(r, ['invoice date', 'inv date', 'bill date', 'date']),
    extractRawVal(r, ['due date', 'payment due', 'due']),
  ]);

  const allValues = [headers, ...dataRows];

  // 3. Write data to worksheet
  const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
    customTabName
  )}!A1?valueInputOption=USER_ENTERED`;

  const writeRes = await fetch(updateUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      range: `${customTabName}!A1`,
      majorDimension: 'ROWS',
      values: allValues,
    }),
  });

  if (!writeRes.ok) {
    const errorText = await writeRes.text();
    throw new Error(`Failed to write passed records to sheet "${customTabName}": ${errorText}`);
  }

  // 4. Update Match Status (Passed/Failed) strictly in original PO, GRN, and Invoice sheets
  await updateOriginalSheetMatchStatuses(spreadsheetId, allMatchResults, customTabName, accessToken, selectionInfo);

  return {
    sheetTitle: customTabName,
    rowsAdded: passedResults.length,
  };
}

/**
 * Creates a brand new sample Hardware AP Google Sheet in the user's Google Drive
 * with 3 separate worksheets pre-populated!
 */
export async function createSampleHardwareSheet(
  accessToken: string
): Promise<{ spreadsheetId: string; url: string }> {
  const url = 'https://sheets.googleapis.com/v4/spreadsheets';

  const body = {
    properties: {
      title: 'Apex Hardware AP - Sample 3-Way Match Dataset',
    },
    sheets: [
      {
        properties: { title: 'Purchase Orders' },
        data: [
          {
            rowData: [
              { values: [{ userEnteredValue: { stringValue: 'PO Number' } }, { userEnteredValue: { stringValue: 'Vendor' } }, { userEnteredValue: { stringValue: 'Item SKU' } }, { userEnteredValue: { stringValue: 'Description' } }, { userEnteredValue: { stringValue: 'Qty Ordered' } }, { userEnteredValue: { stringValue: 'Unit Price' } }, { userEnteredValue: { stringValue: 'Total Amount' } }, { userEnteredValue: { stringValue: 'PO Date' } }] },
              { values: [{ userEnteredValue: { stringValue: 'PO-2026-8001' } }, { userEnteredValue: { stringValue: 'Apex Hardware Supplies Wholesale' } }, { userEnteredValue: { stringValue: 'TOOL-DRL-18V' } }, { userEnteredValue: { stringValue: 'DeWalt 20V Max Cordless Drill Kit' } }, { userEnteredValue: { numberValue: 25 } }, { userEnteredValue: { numberValue: 95 } }, { userEnteredValue: { numberValue: 2375 } }, { userEnteredValue: { stringValue: '2026-07-10' } }] },
              { values: [{ userEnteredValue: { stringValue: 'PO-2026-8002' } }, { userEnteredValue: { stringValue: 'Titan Fasteners & Bolts Inc.' } }, { userEnteredValue: { stringValue: 'FAST-SCR-3IN' } }, { userEnteredValue: { stringValue: '3-inch Heavy Duty Galvanized Wood Screws' } }, { userEnteredValue: { numberValue: 100 } }, { userEnteredValue: { numberValue: 18.50 } }, { userEnteredValue: { numberValue: 1850 } }, { userEnteredValue: { stringValue: '2026-07-12' } }] },
              { values: [{ userEnteredValue: { stringValue: 'PO-2026-8003' } }, { userEnteredValue: { stringValue: 'Midwest Plumbing Distributors' } }, { userEnteredValue: { stringValue: 'PLMB-COP-12' } }, { userEnteredValue: { stringValue: '1/2-inch Copper Pipe Tube (10ft)' } }, { userEnteredValue: { numberValue: 80 } }, { userEnteredValue: { numberValue: 32.00 } }, { userEnteredValue: { numberValue: 2560 } }, { userEnteredValue: { stringValue: '2026-07-15' } }] },
              { values: [{ userEnteredValue: { stringValue: 'PO-2026-8004' } }, { userEnteredValue: { stringValue: 'ElectroTech Wire & Circuit Co.' } }, { userEnteredValue: { stringValue: 'ELEC-BRK-20A' } }, { userEnteredValue: { stringValue: '20-Amp Circuit Breaker Single-Pole' } }, { userEnteredValue: { numberValue: 150 } }, { userEnteredValue: { numberValue: 8.25 } }, { userEnteredValue: { numberValue: 1237.50 } }, { userEnteredValue: { stringValue: '2026-07-18' } }] },
            ],
          },
        ],
      },
      {
        properties: { title: 'Goods Received Notes' },
        data: [
          {
            rowData: [
              { values: [{ userEnteredValue: { stringValue: 'GRN Number' } }, { userEnteredValue: { stringValue: 'PO Number' } }, { userEnteredValue: { stringValue: 'Item SKU' } }, { userEnteredValue: { stringValue: 'Description' } }, { userEnteredValue: { stringValue: 'Qty Received' } }, { userEnteredValue: { stringValue: 'Date Received' } }] },
              { values: [{ userEnteredValue: { stringValue: 'GRN-9001' } }, { userEnteredValue: { stringValue: 'PO-2026-8001' } }, { userEnteredValue: { stringValue: 'TOOL-DRL-18V' } }, { userEnteredValue: { stringValue: 'DeWalt 20V Max Cordless Drill Kit' } }, { userEnteredValue: { numberValue: 25 } }, { userEnteredValue: { stringValue: '2026-07-14' } }] },
              { values: [{ userEnteredValue: { stringValue: 'GRN-9002' } }, { userEnteredValue: { stringValue: 'PO-2026-8002' } }, { userEnteredValue: { stringValue: 'FAST-SCR-3IN' } }, { userEnteredValue: { stringValue: '3-inch Heavy Duty Galvanized Wood Screws' } }, { userEnteredValue: { numberValue: 70 } }, { userEnteredValue: { stringValue: '2026-07-16' } }] },
              { values: [{ userEnteredValue: { stringValue: 'GRN-9003' } }, { userEnteredValue: { stringValue: 'PO-2026-8003' } }, { userEnteredValue: { stringValue: 'PLMB-COP-12' } }, { userEnteredValue: { stringValue: '1/2-inch Copper Pipe Tube (10ft)' } }, { userEnteredValue: { numberValue: 80 } }, { userEnteredValue: { stringValue: '2026-07-19' } }] },
              { values: [{ userEnteredValue: { stringValue: 'GRN-9004' } }, { userEnteredValue: { stringValue: 'PO-2026-8004' } }, { userEnteredValue: { stringValue: 'ELEC-BRK-20A' } }, { userEnteredValue: { stringValue: '20-Amp Circuit Breaker Single-Pole' } }, { userEnteredValue: { numberValue: 150 } }, { userEnteredValue: { stringValue: '2026-07-21' } }] },
            ],
          },
        ],
      },
      {
        properties: { title: 'Invoices' },
        data: [
          {
            rowData: [
              { values: [{ userEnteredValue: { stringValue: 'Invoice Number' } }, { userEnteredValue: { stringValue: 'PO Number' } }, { userEnteredValue: { stringValue: 'Vendor' } }, { userEnteredValue: { stringValue: 'Item SKU' } }, { userEnteredValue: { stringValue: 'Qty Billed' } }, { userEnteredValue: { stringValue: 'Unit Price' } }, { userEnteredValue: { stringValue: 'Total Billed' } }, { userEnteredValue: { stringValue: 'Invoice Date' } }] },
              { values: [{ userEnteredValue: { stringValue: 'INV-4001' } }, { userEnteredValue: { stringValue: 'PO-2026-8001' } }, { userEnteredValue: { stringValue: 'Apex Hardware Supplies Wholesale' } }, { userEnteredValue: { stringValue: 'TOOL-DRL-18V' } }, { userEnteredValue: { numberValue: 25 } }, { userEnteredValue: { numberValue: 95.00 } }, { userEnteredValue: { numberValue: 2375.00 } }, { userEnteredValue: { stringValue: '2026-07-15' } }] },
              { values: [{ userEnteredValue: { stringValue: 'INV-4002' } }, { userEnteredValue: { stringValue: 'PO-2026-8002' } }, { userEnteredValue: { stringValue: 'Titan Fasteners & Bolts Inc.' } }, { userEnteredValue: { stringValue: 'FAST-SCR-3IN' } }, { userEnteredValue: { numberValue: 100 } }, { userEnteredValue: { numberValue: 18.50 } }, { userEnteredValue: { numberValue: 1850.00 } }, { userEnteredValue: { stringValue: '2026-07-18' } }] },
              { values: [{ userEnteredValue: { stringValue: 'INV-4003' } }, { userEnteredValue: { stringValue: 'PO-2026-8003' } }, { userEnteredValue: { stringValue: 'Midwest Plumbing Distributors' } }, { userEnteredValue: { stringValue: 'PLMB-COP-12' } }, { userEnteredValue: { numberValue: 80 } }, { userEnteredValue: { numberValue: 38.00 } }, { userEnteredValue: { numberValue: 3040.00 } }, { userEnteredValue: { stringValue: '2026-07-20' } }] },
              { values: [{ userEnteredValue: { stringValue: 'INV-4004' } }, { userEnteredValue: { stringValue: 'PO-2026-8004' } }, { userEnteredValue: { stringValue: 'ElectroTech Wire & Circuit Co.' } }, { userEnteredValue: { stringValue: 'ELEC-BRK-20A' } }, { userEnteredValue: { numberValue: 150 } }, { userEnteredValue: { numberValue: 8.25 } }, { userEnteredValue: { numberValue: 1237.50 } }, { userEnteredValue: { stringValue: '2026-07-22' } }] },
            ],
          },
        ],
      },
    ],
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to create sample sheet in Drive: ${errText}`);
  }

  const data = await res.json();
  const spreadsheetId = data.spreadsheetId;
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  return { spreadsheetId, url: sheetUrl };
}
