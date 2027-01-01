// Order flow, from requirement to payment. Collections are named as the Oracle tables;
// detail tables (lines) are kept inside their master document.
import {
  model, ref, labelled, positive, notNegative, price, percent, choice, currency, day, round2,
} from './fields.js';

const required = { required: true };
const upper = { uppercase: true };

export const Requirement = model('Requirement', 'REQUIREMENT_MASTER', {
  buyer: ref('Buyer'),
  requirementDate: day('Requirement date'),
  shipmentDate: day('Shipment date'),
  seasonYear: {
    type: Number, label: 'Season year', min: [2000, 'Please enter the season year, for example 2027.'],
    max: [2100, 'Please enter the season year, for example 2027.'],
  },
  lines: [{
    product: ref('Product'),
    styleNo: labelled('Style no', 50, required),
    quantity: positive('Quantity', required),
    targetPrice: price('Target price'),
    sizeRatio: labelled('Size ratio', 50, required),
    colours: labelled('Colours', 50, required),
  }],
});

const size = (name) => positive(`Size ${name}`);

export const TechPack = model('TechPack', 'TECH_PACK', {
  requirement: ref('Requirement'),
  styleCode: labelled('Style code', 50, { ...required, ...upper, unique: true }),
  description: labelled('Garment description', 50, required),
  createdDate: day('Created date', required),
  version: { type: Number, default: 1, min: 1 },
  status: { type: String, enum: ['Draft', 'Sent to Factory', 'Comments', 'Approved'], default: 'Draft' },
  season: labelled('Season', 20, upper),
  fit: labelled('Fit', 30),
  baseSize: labelled('Base size', 10, upper),
  sizeRange: labelled('Size range', 50),
  colorways: labelled('Colorways', 200),
  printWash: labelled('Print / wash', 200),
  labelPacking: labelled('Labels / packing', 250),
  remarks: labelled('Remarks', 250),
  sentDate: Date,
  approvedDate: Date,
  approvedBy: String,
  lastChangedBy: String,
  measurements: [{
    code: labelled('Code', 10, { ...required, ...upper }),
    point: labelled('Point of measure', 100, required),
    unit: { type: String, label: 'Unit', enum: ['CM', 'INCH'], required: true },
    tolerance: positive('Tolerance', required),
    xs: size('XS'),
    s: size('S'),
    m: size('M'),
    l: size('L'),
    xl: size('XL'),
    xxl: size('XXL'),
  }],
  // consumption and quantity are text with the unit, e.g. "1.60 Yards/Pc" or "6 Pc" (see utils/cost.js)
  fabrics: [{
    supplier: ref('Supplier', false),
    fabricType: labelled('Fabric type', 50, required),
    gsm: positive('GSM', required),
    colour: labelled('Colour', 50, required),
    consumption: labelled('Consumption', 50, required),
    unitPrice: positive('Unit price', required),
  }],
  accessories: [{
    supplier: ref('Supplier', false),
    itemName: labelled('Item', 50, required),
    specification: labelled('Specification', 50, required),
    quantityPerPiece: labelled('Qty / pc', 50, required),
    unitPrice: positive('Unit price', required),
  }],
  inquiries: [{
    factory: ref('Factory'),
    inquiryDate: day('Inquiry date', required),
    deadline: day('Deadline', required),
  }],
  revisions: [{ version: Number, status: String, date: Date, changedBy: String, note: String }],
});

export const Quotation = model('Quotation', 'QUOTATION_MASTER', {
  requirement: ref('Requirement'),
  quotationDate: day('Quotation date'),
  validityDate: day('Validity date'),
  cmPrice: notNegative('CM price', { set: round2 }),
  commissionPct: percent('Commission %'),
  currency: currency(),
  fobPrice: Number, // calculated
  lines: [{
    costHead: labelled('Cost head', 100, required),
    unitCost: notNegative('Unit cost', { ...required, set: round2 }),
    totalCost: Number, // calculated
  }],
});

const APPROVAL = ['Pending', 'Approved', 'Approved with Comments', 'Rejected', 'Resubmit Required'];

export const Sample = model('Sample', 'SAMPLE_MASTER', {
  quotation: ref('Quotation'),
  sampleType: labelled('Sample type', 50, required),
  submissionDate: day('Submission date', required),
  approvalStatus: choice('Approval status', APPROVAL, { default: 'Pending' }),
  feedback: labelled('Feedback', 100),
  lines: [{
    sizes: labelled('Sizes', 50, required),
    colour: labelled('Colour', 50),
    quantity: {
      type: Number, label: 'Quantity', required: true,
      validate: { validator: (v) => Number.isInteger(v) && v > 0 && v < 1e9, message: 'Quantity must be a whole number more than 0.' },
    },
    note: labelled('Measurement note', 100),
  }],
});

// TNA, inspections, shipments and payments are kept inside the order: the order is saved as one piece,
// so the shipped quantity and the payments can never go past the order, also when two people save at once.
export const PurchaseOrder = model('PurchaseOrder', 'PURCHASE_ORDER', {
  sample: ref('Sample'),
  factory: ref('Factory'),
  orderNumber: labelled('Order number', 50, { ...required, ...upper, unique: true }),
  orderDate: day('Order date', required),
  deliveryDate: day('Delivery date', required),
  paymentTerms: labelled('Payment terms', 50),
  currency: currency(),
  commissionPct: percent('Commission %'),
  commissionAmount: Number, // calculated
  totalAmount: Number, // calculated
  lines: [{
    styleNumber: labelled('Style number', 50, required),
    colour: labelled('Colour', 50),
    size: labelled('Size', 20),
    quantity: positive('Order qty', required),
    unitPrice: price('Unit price'),
    subtotal: Number, // calculated
  }],
  tna: [{
    seq: positive('No'),
    task: labelled('Task', 100, required),
    responsible: labelled('Responsible', 50),
    plannedDate: day('Planned', required),
    actualDate: day('Actual'),
    remarks: labelled('Remarks', 200),
  }],
  inspections: [{
    type: choice('Type', ['Inline', 'Pre-Final', 'Final']),
    inspectionDate: day('Date', required),
    inspectedQty: positive('Checked', required),
    defectQty: notNegative('Defects', required),
    aqlLevel: labelled('AQL', 10),
    result: choice('Result', ['Pass', 'Fail', 'Pending']),
    inspector: labelled('Inspector', 100),
    remarks: labelled('Remarks', 200),
  }],
  shipments: [{
    shipmentDate: day('Date', required),
    mode: choice('Mode', ['Ship', 'Air']),
    vesselFlightNo: labelled('Vessel / flight', 100),
    blAwbNo: labelled('B/L or AWB no', 100),
    portOfLoading: labelled('Port of loading', 100),
    portOfDischarge: labelled('Port of discharge', 100),
    quantity: positive('Qty', required),
    status: choice('Status', ['Pending', 'Shipped', 'In Transit', 'Delivered']),
    remarks: labelled('Remarks', 250),
  }],
  payments: [{
    type: choice('Type', ['Buyer Payment', 'Factory Payment', 'Commission']),
    paymentDate: day('Date', required),
    shipment: { type: String, label: 'Shipment' }, // _id of a shipment of this order
    method: labelled('Method', 50),
    reference: labelled('L/C or T/T no', 100, upper),
    status: choice('Status', ['Pending', 'Partially Paid', 'Paid', 'Approved', 'Hold'], { default: 'Pending' }),
    remarks: labelled('Remarks', 250),
    total: Number, // calculated
    lines: [{
      costHead: labelled('Cost head', 100, required),
      amount: price('Amount'),
      bank: labelled('Bank', 100),
      transactionRef: labelled('Transaction ref', 100, upper),
      note: labelled('Note', 250),
    }],
  }],
  // raised when a part is saved, so people can work on different parts of one order at the same time
  versions: {
    details: { type: Number, default: 0 },
    tna: { type: Number, default: 0 },
    inspections: { type: Number, default: 0 },
    shipments: { type: Number, default: 0 },
    payments: { type: Number, default: 0 },
  },
});
