// Purchase orders with their TNA, QC inspections, shipments and payments. Each part has its own role rights.
import { Router } from 'express';
import { requireLogin, requireAccess } from '../middleware/auth.js';
import { accessLevel, canOpen } from '../config/access.js';
import { HttpError, sameVersion, validateDoc, saveDoc } from '../utils/errors.js';
import { listPage, searchFilter } from '../utils/list.js';
import { fill, fillLines, findAll, findById, mustBeActive } from '../utils/documents.js';
import { samplesOfBuyer, toSample } from '../utils/chain.js';
import { today, addDays, shortDate } from '../utils/dates.js';
import { LEFT_FACTORY, PAYMENT_TYPES, ordered, shipped, paid, payable, finalResult, orderState } from '../utils/orders.js';
import { nextId, round2 } from '../models/fields.js';
import { Factory } from '../models/masters.js';
import { Sample, PurchaseOrder } from '../models/orders.js';

const FIELDS = [
  'sample', 'factory', 'orderNumber', 'orderDate', 'deliveryDate', 'paymentTerms', 'currency', 'commissionPct',
];
const LINE = ['styleNumber', 'colour', 'size', 'quantity', 'unitPrice'];
const DUPLICATES = { orderNumber: 'This order number already exists.' };
const PART_MODULES = { tna: 'TNA', inspections: 'QC_INSPECTIONS', shipments: 'SHIPMENTS', payments: 'PAYMENTS' };

const may = (level, module = 'PURCHASE_ORDERS') => [requireLogin, requireAccess(module, level)];

// Calculates all totals and the payment status; stops when more is paid than is due.
function calculate(order) {
  for (const line of order.lines) line.subtotal = round2(line.quantity * line.unitPrice);
  order.totalAmount = round2(order.lines.reduce((n, l) => n + l.subtotal, 0));
  order.commissionAmount = round2(order.totalAmount * ((order.commissionPct ?? 0) / 100));
  for (const type of PAYMENT_TYPES) {
    const due = payable(order, type);
    const done = paid(order, type);
    if (done > due) {
      throw new HttpError(409, `${type} total for this order (${done}) is more than what is due (${due}). Please correct the amount.`);
    }
    let status = 'Partially Paid';
    if (done === 0) status = 'Pending';
    else if (done >= due) status = 'Paid';
    for (const p of order.payments.filter((x) => x.type === type)) {
      p.total = round2(p.lines.reduce((n, l) => n + l.amount, 0));
      if (!['Approved', 'Hold'].includes(p.status)) p.status = status; // those two are set by hand and stay
    }
  }
}

// Things the user should know but that do not stop the saving.
function warnings(order) {
  const list = [];
  if (!order.lines.length) list.push('This order has no order lines yet, so there is nothing to ship or to pay. Add them on the Order tab.');
  const quotation = order.sample?.quotation;
  const requirement = quotation?.requirement;
  if (requirement?.shipmentDate && order.deliveryDate > requirement.shipmentDate) {
    list.push(`Delivery date is after the shipment date the buyer asked for (${shortDate(requirement.shipmentDate)}).`);
  }
  const asked = (requirement?.lines ?? []).reduce((n, l) => n + l.quantity, 0);
  const all = ordered(order);
  if (asked && all && Math.abs(all - asked) > asked * 0.1) {
    list.push(`Ordered quantity ${all} differs by more than 10% from the buyer requirement (${asked}).`);
  }
  if (quotation?.fobPrice && quotation.currency === order.currency && order.lines.some((l) => l.unitPrice < quotation.fobPrice)) {
    list.push(`A unit price is below the quoted FOB (${quotation.fobPrice}).`);
  }
  return list;
}

// The order for the screen: with names, and without the parts this role may not open.
async function show(doc, role) {
  await doc.populate([toSample, { path: 'factory', select: 'name' }]);
  const order = doc.toObject();
  const requirement = order.sample?.quotation?.requirement;
  const result = {
    ...order,
    sample: { _id: order.sample?._id, name: `${order.sample?._id} - ${requirement?.buyer?.name ?? ''} (${order.sample?.sampleType ?? ''})` },
    buyer: requirement?.buyer?.name,
    quantity: ordered(order),
    shippedQuantity: shipped(order),
    state: orderState(order, today()),
    finalResult: finalResult(order),
    money: PAYMENT_TYPES.map((type) => ({ type, due: payable(order, type), paid: paid(order, type) })),
  };
  if (canOpen(role, 'QUOTATIONS')) Object.assign(result, { fobPrice: order.sample?.quotation?.fobPrice, warnings: warnings(order) });
  for (const [part, module] of Object.entries(PART_MODULES)) if (!canOpen(role, module)) delete result[part];
  if (!canOpen(role, 'PAYMENTS')) delete result.money;
  if (!canOpen(role, 'QC_INSPECTIONS')) delete result.finalResult;
  return result;
}

// ---------- the order itself ----------
async function saveOrder(doc, req) {
  const before = { factory: doc.factory, currency: doc.currency };
  fill(doc, FIELDS, req.body);
  fillLines(doc, 'lines', LINE, req.body?.lines ?? [], accessLevel(req.user.role, 'PURCHASE_ORDERS'));
  await validateDoc(doc);
  if (!doc.lines.length) throw new HttpError(400, 'Please add at least one order line with its quantity and unit price.');
  if (doc.deliveryDate < doc.orderDate) {
    throw new HttpError(400, 'Delivery date cannot be before the order date.', ['deliveryDate']);
  }
  const sample = (await findAll(Sample, 'Sample', [[doc.sample, 'sample']], 'approvalStatus')).get(doc.sample);
  if (!sample.approvalStatus.startsWith('Approved')) {
    throw new HttpError(409, `Sample ${sample._id} is not approved yet (status: ${sample.approvalStatus}).`, ['sample']);
  }
  const factory = (await findAll(Factory, 'Factory', [[doc.factory, 'factory']], 'name status')).get(doc.factory);
  mustBeActive(factory, before.factory, 'factory');
  if (doc.payments.length && doc.currency !== before.currency) {
    throw new HttpError(409, 'This order already has payments, so its currency cannot be changed.', ['currency']);
  }
  if (shipped(doc) > ordered(doc)) {
    throw new HttpError(409, `Ordered quantity (${ordered(doc)}) cannot be less than what was already shipped (${shipped(doc)}).`);
  }
  calculate(doc);
  doc.versions.details += 1;
  if (doc.isNew) doc._id = await nextId(PurchaseOrder);
  await saveDoc(doc, DUPLICATES);
}

export const purchaseOrdersRouter = Router();

purchaseOrdersRouter.get('/', may('VIEW'), async (req, res) => {
  const filter = searchFilter(req.query.search, ['orderNumber', 'lines.styleNumber']);
  if (filter.$or) {
    const factories = await Factory.find(searchFilter(req.query.search, ['name'])).select('_id').lean();
    filter.$or.push({ factory: { $in: factories.map((f) => f._id) } }, { sample: { $in: await samplesOfBuyer(req.query.search) } });
  }
  const list = await listPage(PurchaseOrder, filter, { _id: -1 }, req.query.page, [toSample, { path: 'factory', select: 'name' }]);
  res.json({
    ...list,
    items: list.items.map((o) => ({
      _id: o._id,
      orderNumber: o.orderNumber,
      buyer: o.sample?.quotation?.requirement?.buyer?.name,
      factory: o.factory?.name,
      deliveryDate: o.deliveryDate,
      quantity: ordered(o),
      shipped: shipped(o),
      amount: `${o.currency} ${(o.totalAmount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      status: orderState(o, today()),
    })),
  });
});

purchaseOrdersRouter.get('/:id', may('VIEW'), async (req, res) => {
  res.json(await show(await findById(PurchaseOrder, req.params.id), req.user.role));
});

purchaseOrdersRouter.post('/', may('EDIT'), async (req, res) => {
  const doc = new PurchaseOrder({ _id: 0 }); // the real number is given while saving
  await saveOrder(doc, req);
  res.status(201).json(await show(doc, req.user.role));
});

purchaseOrdersRouter.put('/:id', may('EDIT'), async (req, res) => {
  const doc = await findById(PurchaseOrder, req.params.id);
  sameVersion(doc.versions.details, req.body?.version);
  await saveOrder(doc, req);
  res.json(await show(doc, req.user.role));
});

purchaseOrdersRouter.delete('/:id', may('FULL'), async (req, res) => {
  const doc = await findById(PurchaseOrder, req.params.id);
  const names = { shipments: 'shipment(s)', payments: 'payment(s)', tna: 'TNA task(s)', inspections: 'QC inspection(s)' };
  for (const [part, name] of Object.entries(names)) {
    if (doc[part].length) throw new HttpError(409, `This order has ${doc[part].length} ${name}. Delete those first.`);
  }
  await doc.deleteOne();
  res.json({ message: 'Deleted successfully.' });
});

// Old orders from Oracle can be without a factory; it is asked for before anything else is added to the order.
function needsFactory(doc) {
  if (doc.factory == null) throw new HttpError(409, 'This order has no factory yet. Please choose the factory on the Order tab and save it first.');
}

// Without lines the quantity and the amount of the order are 0.
function needsLines(doc) {
  if (!doc.lines.length) throw new HttpError(409, 'This order has no order lines yet. The merchandiser must add them on the Order tab first.');
}

// ---------- TNA, inspections, shipments: a table of lines each ----------
function eachLine(doc, part, check) {
  doc[part].forEach((line, i) => check(line, (message, field) => {
    throw new HttpError(400, `Line ${i + 1}: ${message}`, [`${part}.${i}.${field}`]);
  }));
}

function checkTna(doc) {
  let last = Math.max(0, ...doc.tna.map((t) => t.seq ?? 0));
  eachLine(doc, 'tna', (line, stop) => {
    if (line.actualDate > today()) stop('Actual date cannot be in the future.', 'actualDate');
    if (line.seq == null) line.seq = ++last;
  });
  doc.tna.sort((a, b) => a.seq - b.seq);
}

function checkInspections(doc) {
  const all = ordered(doc);
  eachLine(doc, 'inspections', (line, stop) => {
    if (all && line.inspectedQty > all) stop(`Checked quantity (${line.inspectedQty}) is more than the order quantity (${all}).`, 'inspectedQty');
    if (line.defectQty > line.inspectedQty) stop('Defects cannot be more than the checked quantity.', 'defectQty');
    if (line.inspectionDate > today()) stop('Inspection date cannot be in the future.', 'inspectionDate');
    if (line.inspectionDate < doc.orderDate) stop(`Inspection date cannot be before the order date (${shortDate(doc.orderDate)}).`, 'inspectionDate');
  });
}

function checkShipments(doc, before) {
  const all = ordered(doc);
  const result = finalResult(doc);
  eachLine(doc, 'shipments', (line, stop) => {
    if (line.shipmentDate < doc.orderDate) stop(`Shipment date cannot be before the order date (${shortDate(doc.orderDate)}).`, 'shipmentDate');
    // goods leave the factory only after the final inspection has passed
    const wasOut = LEFT_FACTORY.includes(before.get(String(line._id))?.status);
    if (!wasOut && LEFT_FACTORY.includes(line.status) && result !== 'Pass') {
      stop(`The latest Final inspection of this order is: ${result}. It must be Pass before shipping.`, 'status');
    }
  });
  if (shipped(doc) > all) {
    throw new HttpError(409, `Too much quantity. All shipments together (${shipped(doc)}) are more than the order (${all}).`);
  }
  const left = new Set(doc.shipments.map((s) => String(s._id)));
  const used = doc.payments.filter((p) => p.shipment && !left.has(p.shipment)).length;
  if (used) throw new HttpError(409, `A shipment you removed has ${used} payment(s). Delete those first.`);
}

const PARTS = {
  tna: { fields: ['seq', 'task', 'responsible', 'plannedDate', 'actualDate', 'remarks'], check: checkTna },
  inspections: {
    fields: ['type', 'inspectionDate', 'inspectedQty', 'defectQty', 'aqlLevel', 'result', 'inspector', 'remarks'],
    check: checkInspections,
  },
  shipments: {
    fields: ['shipmentDate', 'mode', 'vesselFlightNo', 'blAwbNo', 'portOfLoading', 'portOfDischarge', 'quantity', 'status', 'remarks'],
    check: checkShipments,
  },
};

for (const [part, { fields, check }] of Object.entries(PARTS)) {
  purchaseOrdersRouter.put(`/:id/${part}`, may('EDIT', PART_MODULES[part]), async (req, res) => {
    const doc = await findById(PurchaseOrder, req.params.id);
    sameVersion(doc.versions[part], req.body?.version);
    needsFactory(doc);
    if (part !== 'tna') needsLines(doc);
    const before = new Map(doc[part].map((l) => [String(l._id), l.toObject()]));
    fillLines(doc, part, fields, req.body?.lines, accessLevel(req.user.role, PART_MODULES[part]));
    await validateDoc(doc);
    check(doc, before);
    doc.versions[part] += 1;
    await saveDoc(doc);
    res.json(await show(doc, req.user.role));
  });
}

// ---------- payments: one at a time, each with its own lines ----------
const PAYMENT = ['type', 'paymentDate', 'shipment', 'method', 'reference', 'status', 'remarks'];
const PAYMENT_LINE = ['costHead', 'amount', 'bank', 'transactionRef', 'note'];

async function savePayment(doc, payment, req) {
  needsFactory(doc);
  needsLines(doc);
  fill(payment, PAYMENT, req.body);
  if (!['Approved', 'Hold'].includes(payment.status)) payment.status = 'Pending'; // calculated below
  fillLines(payment, 'lines', PAYMENT_LINE, req.body?.lines ?? [], accessLevel(req.user.role, 'PAYMENTS'));
  await validateDoc(doc, `payments.${doc.payments.indexOf(payment)}`);
  if (payment.shipment && !doc.shipments.some((s) => String(s._id) === payment.shipment)) {
    throw new HttpError(400, 'This shipment does not belong to this order.', ['shipment']);
  }
  if (payment.paymentDate < addDays(doc.orderDate, -90)) {
    throw new HttpError(400, `Payment date is more than 90 days before the order date (${shortDate(doc.orderDate)}). Please check it.`, ['paymentDate']);
  }
  calculate(doc);
  doc.versions.payments += 1;
  await saveDoc(doc);
}

function findPayment(doc, id) {
  const payment = doc.payments.find((p) => String(p._id) === id);
  if (!payment) throw new HttpError(404, 'This payment no longer exists.');
  return payment;
}

purchaseOrdersRouter.post('/:id/payments', may('EDIT', 'PAYMENTS'), async (req, res) => {
  const doc = await findById(PurchaseOrder, req.params.id);
  sameVersion(doc.versions.payments, req.body?.version);
  doc.payments.push({});
  await savePayment(doc, doc.payments.at(-1), req);
  res.status(201).json(await show(doc, req.user.role));
});

purchaseOrdersRouter.put('/:id/payments/:paymentId', may('EDIT', 'PAYMENTS'), async (req, res) => {
  const doc = await findById(PurchaseOrder, req.params.id);
  sameVersion(doc.versions.payments, req.body?.version);
  await savePayment(doc, findPayment(doc, req.params.paymentId), req);
  res.json(await show(doc, req.user.role));
});

purchaseOrdersRouter.delete('/:id/payments/:paymentId', may('FULL', 'PAYMENTS'), async (req, res) => {
  const doc = await findById(PurchaseOrder, req.params.id);
  findPayment(doc, req.params.paymentId).deleteOne();
  calculate(doc);
  doc.versions.payments += 1;
  await saveDoc(doc);
  res.json(await show(doc, req.user.role));
});
