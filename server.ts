import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const app = express();
const PORT = 3000;

app.use(express.json());

// Initialize Gemini Client lazily or safely
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY environment variable is missing.');
  }
  return new GoogleGenAI({ apiKey });
}

// Health Check API
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// AI Auto-Column Mapping API
app.post('/api/ai/auto-map', async (req, res) => {
  try {
    const { sheetMetadata } = req.body;
    if (!sheetMetadata || !Array.isArray(sheetMetadata)) {
      return res.status(400).json({ error: 'sheetMetadata array is required' });
    }

    const ai = getGeminiClient();

    const prompt = `You are an expert accounts payable AI assistant for a hardware company. 
I will provide you with worksheet titles and header rows from a Google Sheet.
Your job is to identify:
1. Which sheet title best represents Purchase Orders (PO)
2. Which sheet title best represents Goods Received Notes (GRN / Warehouse Receipts)
3. Which sheet title best represents Vendor Invoices (Invoice / AP)
4. For each of the 3 sheets, map the EXACT header string from the sheet to standard fields:
   - poNumber (e.g. "PO Number", "PO Ref", "PO Reference", "PO #")
   - grnNumber (e.g. "GRN Number", "GRN No", "GRN #", "Receipt #")
   - invoiceNumber (e.g. "Invoice No", "Invoice Number", "Invoice #", "Inv No", "Bill No")
   - vendor (e.g. "Supplier Name", "Supplier", "Vendor Name", "Vendor")
   - itemCode (e.g. "Item SKU", "Item Code", or if no SKU column exists use the "Item Description" column)
   - itemDescription (e.g. "Item Description", "Description", "Product")
   - quantity (e.g. "Qty Ordered", "Qty Received", "Qty Billed", "Qty", "Quantity")
   - unitPrice (e.g. "Unit Price ($)", "Unit Price", "Price")
   - totalAmount (e.g. "Total Amount ($)", "Total Amount", "Total Billed", "Total")
   - date (e.g. "PO Date", "GRN Date", "Invoice Date", "Date")

Here is the sheet metadata:
${JSON.stringify(sheetMetadata, null, 2)}

Important: Return ONLY header strings that EXACTLY match one of the items in the 'headers' array of that sheet. If a field is not present in that sheet, set it to "".

Return strictly valid JSON in this exact structure without markdown backticks:
{
  "poSheetName": "string",
  "grnSheetName": "string",
  "invoiceSheetName": "string",
  "poMapping": { "poNumber": "string", "vendor": "string", "itemCode": "string", "itemDescription": "string", "quantity": "string", "unitPrice": "string", "totalAmount": "string", "date": "string" },
  "grnMapping": { "poNumber": "string", "grnNumber": "string", "itemCode": "string", "itemDescription": "string", "quantity": "string", "date": "string" },
  "invoiceMapping": { "poNumber": "string", "invoiceNumber": "string", "vendor": "string", "itemCode": "string", "itemDescription": "string", "quantity": "string", "unitPrice": "string", "totalAmount": "string", "date": "string" }
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
      },
    });

    const responseText = response.text || '{}';
    const jsonResult = JSON.parse(responseText);
    return res.json(jsonResult);
  } catch (error: any) {
    console.error('Gemini Auto-map Error:', error);
    return res.status(500).json({ error: error.message || 'AI Auto-mapping failed.' });
  }
});

// AI Dispute Email Generation Endpoint
app.post('/api/ai/draft-dispute', async (req, res) => {
  try {
    const { item, debtorName, supplierName } = req.body;
    if (!item) {
      return res.status(400).json({ error: 'Item detail is required' });
    }

    const debtor = (debtorName || '').trim() || 'Accounts Payable Team';
    const supplier = (supplierName || item.vendor || '').trim() || 'Vendor / Supplier';

    const ai = getGeminiClient();

    const prompt = `You are an Accounts Payable Specialist representing "${debtor}".
Draft a professional, courteous, and clear email to the supplier/vendor "${supplier}" regarding an AP 3-Way Matching discrepancy.

Discrepancy Details:
- Debtor / Customer: ${debtor}
- Supplier / Vendor: ${supplier}
- Invoice Number: ${item.invoiceNumber}
- Purchase Order #: ${item.poNumber}
- Goods Received Note #: ${item.grnNumber}
- Item / Product: ${item.itemCode} - ${item.itemDescription}
- PO Agreed Unit Price: $${item.pricePO}
- Invoiced Unit Price: $${item.priceInvoice}
- Quantity Ordered: ${item.qtyOrdered}
- Quantity Received at Store: ${item.qtyReceived}
- Quantity Billed on Invoice: ${item.qtyBilled}
- Discrepancy Cause: ${item.discrepancyDetails?.join('; ')}

Instructions:
1. Include a clear, professional Subject line incorporating Supplier "${supplier}" and PO/Invoice numbers.
2. Address the email politely to ${supplier} AP / Billing Department.
3. State clearly that the email is sent from ${debtor} Accounts Payable.
4. Provide a precise, factual summary of PO, GRN, and Invoice numbers, highlighting the exact monetary and/or quantity variance.
5. Request a credit memo, revised invoice, or clarification for the variance.
6. Sign off professionally as "${debtor} Accounts Payable Team".`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.6-flash',
      contents: prompt,
    });

    return res.json({ draft: response.text });
  } catch (error: any) {
    console.error('Gemini Dispute Draft Error:', error);
    return res.status(500).json({ error: error.message || 'Failed to generate dispute email.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Apex Hardware AP Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
