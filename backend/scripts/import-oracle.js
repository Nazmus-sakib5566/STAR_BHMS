// Brings the data of the Oracle version into an empty MongoDB database, with the same numbers.
//   npm run import-oracle -- oracle-data.txt           checks the file, changes nothing
//   npm run import-oracle -- oracle-data.txt --save    checks the file and saves everything, or nothing at all
// The file comes from scripts/oracle-export.sql.
import fs from 'node:fs';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { Buyer, Product, Supplier, Factory } from '../src/models/masters.js';
import { Requirement, TechPack, Quotation, Sample, PurchaseOrder } from '../src/models/orders.js';

const [file, save] = process.argv.slice(2);
const tables = {};
const rows = (table) => tables[table] ?? [];
const blank = (v) => v == null || (typeof v === 'string' && !v.trim());

function readFile() {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const [, table, json] = /^([A-Z_]+)\t(\{.*\})\s*$/.exec(line) ?? [];
    if (table) (tables[table] ??= []).push(JSON.parse(json));
    else if (line.trim()) throw new Error(`Cannot read this line of the file: ${line.slice(0, 100)}`);
  }
  if (!rows('BUYER_INFORMATION').length) throw new Error('The file has no buyers. Is it the right file?');
}

// map: { field: 'COLUMN' or a function of the row }
function take(row, map) {
  const entries = Object.entries(map).map(([field, from]) => [field, typeof from === 'function' ? from(row) : row[from]]);
  return Object.fromEntries(entries.filter(([, v]) => !blank(v)));
}
const date = (column) => (r) => (r[column] ? new Date(`${r[column].slice(0, 10)}T00:00:00Z`) : null);
const lines = (table, parent, id, key, map) => rows(table)
  .filter((r) => r[parent] === id)
  .sort((a, b) => a[key] - b[key])
  .map((r) => take(r, map));

function build() {
  const contact = { email: 'EMAIL', address: 'ADDRESS' };
  const factoryNumber = (r) => {
    const factory = rows('FACTORY').find((f) => f.FACTORY_NAME.toUpperCase() === r.FACTORY_NAME.trim().toUpperCase());
    if (!factory) throw new Error(`Inquiry ${r.INQURY_ID}: factory "${r.FACTORY_NAME}" is not in the factory list.`);
    return factory.FACTORY_ID;
  };
  const make = (Model, table, map) => rows(table).map((r) => new Model(take(r, map)));

  return [
    [Buyer, make(Buyer, 'BUYER_INFORMATION', { _id: 'BUYER_ID', name: 'BUYER_NAME', company: 'COMPANY_NAME', country: 'COUNTRY', phone: 'PHONE', ...contact })],
    [Product, make(Product, 'PRODUCTS', { _id: 'PRODUCT_ID', name: 'PRODUCT_NAME', category: 'CATEGORY', description: 'DESCRIPTION' })],
    [Supplier, make(Supplier, 'SUPPLIER', { _id: 'SUPPLIER_ID', name: 'SUPPLIER_NAME', type: 'SUPPLIER_TYPE', phone: 'CONTACT_NUMBER', ...contact })],
    [Factory, make(Factory, 'FACTORY', {
      _id: 'FACTORY_ID', name: 'FACTORY_NAME', contactPerson: 'CONTACT_PERSON', phone: 'PHONE', ...contact,
      compliance: 'COMPLIANCE', monthlyCapacity: 'MONTHLY_CAPACITY', status: 'STATUS',
    })],
    [Requirement, make(Requirement, 'REQUIREMENT_MASTER', {
      _id: 'REQUIREMENT_MASTER_ID', buyer: 'BUYER_ID', requirementDate: date('REQUIREMENT_DATE'), shipmentDate: date('SHIPMENT_DATE'), seasonYear: 'SESSIONS',
      lines: (r) => lines('REQUIREMENT_DETAILS', 'REQUIREMENT_MASTER_ID', r.REQUIREMENT_MASTER_ID, 'REQUIREMENT_DETAILS_ID', {
        product: 'PRODUCT_ID', styleNo: 'STYLE_NO', quantity: 'QUANTITY', targetPrice: 'TARGET_PRICE', sizeRatio: 'SIZE_RATIO', colours: 'COLOUR_DETAILS',
      }),
    })],
    [TechPack, make(TechPack, 'TECH_PACK', {
      _id: 'TECH_PACK_ID', requirement: 'REQUIREMENT_MASTER_ID', styleCode: 'STYLE_CODE', description: 'GARMENTS_DESCRIPTION', createdDate: date('CREATED_DATE'),
      version: 'VERSION_NO', status: 'TP_STATUS', season: 'SEASON', fit: 'FIT', baseSize: 'BASE_SIZE', sizeRange: 'SIZE_RANGE', colorways: 'COLORWAYS',
      printWash: 'PRINT_WASH', labelPacking: 'LABEL_PACKING', remarks: 'REMARKS', sentDate: date('SENT_DATE'), approvedDate: date('APPROVED_DATE'),
      approvedBy: 'APPROVED_BY', lastChangedBy: 'LAST_CHANGED_BY',
      measurements: (r) => lines('TECH_PACK_SPEC', 'TECH_PACK_ID', r.TECH_PACK_ID, 'SPEC_ID', {
        code: 'POM_CODE', point: 'POM_DESC', unit: 'UOM', tolerance: 'TOLERANCE',
        xs: 'SIZE_XS', s: 'SIZE_S', m: 'SIZE_M', l: 'SIZE_L', xl: 'SIZE_XL', xxl: 'SIZE_XXL',
      }),
      fabrics: (r) => lines('FEBRIC_DETAILS', 'TECH_PACK_ID', r.TECH_PACK_ID, 'FEBRIC_DETAILS_ID', {
        supplier: 'SUPPLIER_ID', fabricType: 'FEBRIC_TYPE', gsm: 'GSM', colour: 'COLOR', consumption: 'CONSUMPTION', unitPrice: 'UNIT_PRIZE',
      }),
      accessories: (r) => lines('ACCESSORIES_DETAILS', 'TECH_PACK_ID', r.TECH_PACK_ID, 'ACCESSORIES_ID', {
        supplier: 'SUPPLIER_ID', itemName: 'ITEM_NAME', specification: 'SPECIFICATION', quantityPerPiece: 'QNTY_PER_GARMENTS', unitPrice: 'UNIT_PRICE',
      }),
      inquiries: (r) => lines('INQURIES', 'TECH_PACK_ID', r.TECH_PACK_ID, 'INQURY_ID', {
        factory: factoryNumber, inquiryDate: date('INQUERY_DATE'), deadline: date('SUBMISSION_DEAD_LINE'),
      }),
      revisions: (r) => lines('TECH_PACK_REVISION', 'TECH_PACK_ID', r.TECH_PACK_ID, 'REV_ID', {
        version: 'VERSION_NO', status: 'TP_STATUS', date: (v) => new Date(v.CHANGE_DATE), changedBy: 'CHANGED_BY', note: 'CHANGE_NOTE',
      }),
    })],
    [Quotation, make(Quotation, 'QUOTATION_MASTER', {
      _id: 'QUOTATION_MASTER_ID', requirement: 'REQUIREMENT_MASTER_ID', quotationDate: date('QUOTATION_DATE'), validityDate: date('VALIDITY_DATE'),
      cmPrice: 'CM_PRICE', commissionPct: 'COMMISSION_PERCENTAGE', currency: 'CURRENCY_CODE', fobPrice: 'FOB_PRICE',
      lines: (r) => lines('QUOTATION_DETAILS', 'QUOTATION_MASTER_ID', r.QUOTATION_MASTER_ID, 'QUOTATION_DETAILS_ID', {
        costHead: 'COST_HEAD', unitCost: 'UNIT_COST', totalCost: 'TOTAL_COST',
      }),
    })],
    [Sample, make(Sample, 'SAMPLE_MASTER', {
      _id: 'SAMPLE_MASTER_ID', quotation: 'QUOTATION_MASTER_ID', sampleType: 'SAMPLE_TYPE', submissionDate: date('SUBMISSION_DATE'),
      approvalStatus: 'APPROVAL_STATUS', feedback: 'FEEDBACK',
      lines: (r) => lines('SAMPLE_DETAILS', 'SAMPLE_MASTER_ID', r.SAMPLE_MASTER_ID, 'SAMPLE_DETAILS_ID', {
        sizes: 'SIZES', colour: 'COLOR', quantity: 'QNTY', note: 'MEASUREMENT_NOTE',
      }),
    })],
    [PurchaseOrder, rows('PURCHASE_ORDER').map(buildOrder)],
  ];
}

function buildOrder(r) {
  const id = r.PURCHASE_ORDER_ID;
  const own = (table) => rows(table).filter((x) => x.PURCHASE_ORDER_ID === id);
  const shipments = new Map(own('SHIPMENT').map((s) => [s.SHIPMENT_ID, new mongoose.Types.ObjectId()]));
  return new PurchaseOrder({
    ...take(r, {
      _id: 'PURCHASE_ORDER_ID', sample: 'SAMPLE_MASTER_ID', factory: 'FACTORY_ID', orderNumber: 'ORDER_NUMBER', orderDate: date('ORDER_DATE'),
      deliveryDate: date('DELIVERY_DATE'), paymentTerms: 'PAYMENT_TERMS', currency: 'CURRENCY_CODE', commissionPct: 'COMMISSION_PERCENTAGE',
      commissionAmount: 'COMMISSION_AMOUNT', totalAmount: 'TOTAL_AMOUNT',
    }),
    lines: lines('PURCHASE_ORDER_DETAILS', 'PURCHASE_ORDER_ID', id, 'PURCHASE_ORDER_DETAILS_ID', {
      styleNumber: 'STYLE_NUMBER', colour: 'COLOR', size: 'GARMENT_SIZE', quantity: 'ORDER_QUANTITY', unitPrice: 'UNIT_PRICE', subtotal: 'SUBTOTAL',
    }),
    tna: lines('PO_TNA', 'PURCHASE_ORDER_ID', id, 'TASK_SEQ', {
      seq: 'TASK_SEQ', task: 'TASK_NAME', responsible: 'RESPONSIBLE', plannedDate: date('PLANNED_DATE'), actualDate: date('ACTUAL_DATE'), remarks: 'REMARKS',
    }),
    inspections: lines('QC_INSPECTION', 'PURCHASE_ORDER_ID', id, 'INSPECTION_ID', {
      type: 'INSPECTION_TYPE', inspectionDate: date('INSPECTION_DATE'), inspectedQty: 'INSPECTED_QTY', defectQty: 'DEFECT_QTY', aqlLevel: 'AQL_LEVEL',
      result: 'RESULT', inspector: 'INSPECTOR', remarks: 'REMARKS',
    }),
    shipments: lines('SHIPMENT', 'PURCHASE_ORDER_ID', id, 'SHIPMENT_ID', {
      _id: (s) => shipments.get(s.SHIPMENT_ID), shipmentDate: date('SHIPMENT_DATE'), mode: 'SHIPMENT_MODE', vesselFlightNo: 'VESSEL_FLIGHT_NO',
      blAwbNo: 'BL_AWB_NO', portOfLoading: 'PORT_OF_LOADING', portOfDischarge: 'PORT_OF_DISCHARGE', quantity: 'SHIPPED_QUANTITY',
      status: 'SHIPMENT_STATUS', remarks: 'REMARKS',
    }),
    payments: lines('PAYMENT_MASTER', 'PURCHASE_ORDER_ID', id, 'PAYMENT_MASTER_ID', {
      type: 'PAYMENT_TYPE', paymentDate: date('PAYMENT_DATE'), method: 'PAYMENT_METHOD', reference: 'LC_TT_REF_NO', status: 'PAYMENT_STATUS',
      shipment: (p) => (p.SHIPMENT_ID == null ? null : String(shipments.get(p.SHIPMENT_ID))), remarks: 'REMARKS', total: 'TOTAL_PAID_AMOUNT',
      lines: (p) => lines('PAYMENT_DETAILS', 'PAYMENT_MASTER_ID', p.PAYMENT_MASTER_ID, 'PAYMENT_DETAILS_ID', {
        costHead: 'COST_HEAD', amount: 'PAID_AMOUNT', bank: 'BANK_NAME', transactionRef: 'TRANSACTION_REF', note: 'PAYMENT_NOTE',
      }),
    }),
  });
}

// An old order may be without a factory: it is brought over like that and the web asks for the factory later.
async function check(all) {
  const problems = [];
  const notes = [];
  const numbers = new Map(all.map(([Model, docs]) => [Model.modelName, new Set(docs.map((d) => d._id))]));
  for (const [Model, docs] of all) {
    for (const doc of docs) {
      const name = `${Model.collection.name} ${doc._id}`;
      const error = await doc.validate().then(() => null, (e) => e);
      for (const [path, e] of Object.entries(error?.errors ?? {})) {
        if (Model === PurchaseOrder && path === 'factory' && e.kind === 'required') notes.push(`${name} (${doc.orderNumber}) has no factory. Choose it on the Order tab.`);
        else problems.push(`${name}: ${path}: ${e.message}`);
      }
      Model.schema.eachPath((path, type) => {
        const target = type.options.ref;
        if (target && doc.get(path) != null && !numbers.get(target).has(doc.get(path))) problems.push(`${name}: ${path} ${doc.get(path)} does not exist`);
      });
      if (Model === PurchaseOrder) {
        for (const p of doc.payments) {
          const total = p.lines.reduce((n, l) => n + l.amount, 0);
          if (Math.abs(total - (p.total ?? 0)) > 0.005) notes.push(`${name}: payment of ${p.total} has lines of ${total}. The web will use the lines.`);
        }
      }
    }
  }
  return { problems, notes };
}

try {
  if (!file) throw new Error('Give the name of the file, for example: npm run import-oracle -- oracle-data.txt');
  readFile();
  const all = build();
  const { problems, notes } = await check(all);
  for (const [Model, docs] of all) console.log(`${Model.collection.name.padEnd(20)} ${docs.length}`);
  notes.forEach((n) => console.log(`Note: ${n}`));
  if (problems.length) throw new Error(`The data does not fit:\n  ${problems.join('\n  ')}`);

  await connectDb();
  for (const [Model] of all) {
    if (await Model.exists({})) throw new Error(`${Model.collection.name} already has data. This script only fills an empty database.`);
  }
  if (save === '--save') {
    await mongoose.connection.transaction(async (session) => {
      for (const [Model, docs] of all) {
        // checked above; an old order without a factory is the only thing let through
        for (const doc of docs) await doc.save({ session, validateBeforeSave: false });
      }
    });
    console.log('Everything was saved.');
  } else {
    console.log('The data is fine. Nothing was saved yet; add --save to save it.');
  }
} catch (err) {
  console.error(`\nNothing was saved: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
