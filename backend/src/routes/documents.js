// The three single prints of the Oracle version: one requirement, the shipments of an order, the payments of an order.
// Every print is a list of sections: { heading, facts: [[label, value, kind]], columns, rows, totals } (kinds as in reports.js).
import { Router } from 'express';
import { requireLogin, requireAccess } from '../middleware/auth.js';
import { HttpError } from '../utils/errors.js';
import { findById } from '../utils/documents.js';
import { toSample } from '../utils/chain.js';
import { ordered, shipped, paid, payable } from '../utils/orders.js';
import { round2 } from '../models/fields.js';
import { Requirement, PurchaseOrder } from '../models/orders.js';

const DAY = 86400000;
const sum = (rows, key) => round2(rows.reduce((n, r) => n + (r[key] ?? 0), 0));
const may = (module) => [requireLogin, requireAccess(module, 'VIEW')];

async function findOrder(id) {
  const doc = await findById(PurchaseOrder, id);
  await doc.populate([toSample, { path: 'factory', select: 'name' }]);
  const order = doc.toObject();
  return { order, buyer: order.sample?.quotation?.requirement?.buyer };
}

export const documentsRouter = Router();

documentsRouter.get('/requirement/:id', may('REQUIREMENTS'), async (req, res) => {
  const doc = await findById(Requirement, req.params.id);
  await doc.populate([{ path: 'buyer', select: 'name company country' }, { path: 'lines.product', select: 'name' }]);
  const rows = doc.toObject().lines.map((l, i) => ({
    ...l, no: i + 1, product: l.product?.name, value: round2(l.quantity * l.targetPrice),
  }));
  res.json({
    title: `Buyer requirement ${doc._id}`,
    sections: [{
      facts: [
        ['Buyer', doc.buyer?.name], ['Company', doc.buyer?.company], ['Country', doc.buyer?.country],
        ['Requirement date', doc.requirementDate, 'date'], ['Shipment date', doc.shipmentDate, 'date'], ['Season', doc.seasonYear],
      ],
      columns: [
        ['no', 'Line'], ['styleNo', 'Style no'], ['product', 'Product'], ['sizeRatio', 'Size ratio'], ['colours', 'Colour'],
        ['quantity', 'Quantity', 'number'], ['targetPrice', 'Target price', 'money'], ['value', 'Value', 'money'],
      ],
      rows,
      totals: [{ name: 'Total', quantity: sum(rows, 'quantity'), value: sum(rows, 'value') }],
    }],
  });
});

documentsRouter.get('/shipments/:id', may('SHIPMENTS'), async (req, res) => {
  const { order, buyer } = await findOrder(req.params.id);
  const rows = order.shipments.toSorted((a, b) => a.shipmentDate - b.shipmentDate).map((s, i) => ({
    ...s, no: i + 1, late: Math.max(0, Math.round((s.shipmentDate - order.deliveryDate) / DAY)),
  }));
  res.json({
    title: `Shipments of order ${order.orderNumber}`,
    sections: [{
      facts: [
        ['Buyer', buyer?.name], ['Company', buyer?.company], ['Factory', order.factory?.name],
        ['Order date', order.orderDate, 'date'], ['Delivery date', order.deliveryDate, 'date'],
        ['Order qty', ordered(order), 'number'], ['Shipped', shipped(order), 'number'],
        ['Balance to ship', ordered(order) - shipped(order), 'number'],
      ],
      columns: [
        ['no', 'No'], ['shipmentDate', 'Ship date', 'date'], ['mode', 'Mode'], ['vesselFlightNo', 'Vessel / flight'], ['blAwbNo', 'B/L or AWB no'],
        ['portOfLoading', 'Port of loading'], ['portOfDischarge', 'Port of discharge'], ['status', 'Status'],
        ['quantity', 'Shipped qty', 'number'], ['late', 'Late (days)', 'number'],
      ],
      rows,
      totals: [{ name: 'Total', quantity: shipped(order) }],
    }],
  });
});

// all payments of an order, or only the one in ?payment=
documentsRouter.get('/payments/:id', may('PAYMENTS'), async (req, res) => {
  const { order, buyer } = await findOrder(req.params.id);
  const one = req.query.payment;
  const payments = order.payments
    .filter((p) => !one || String(p._id) === one)
    .sort((a, b) => a.paymentDate - b.paymentDate);
  if (one && !payments.length) throw new HttpError(404, 'This payment no longer exists.');
  res.json({
    title: `${one ? 'Payment' : 'Payments'} of order ${order.orderNumber}`,
    sections: payments.map((p) => {
      const shipment = order.shipments.find((s) => String(s._id) === p.shipment);
      return {
        heading: p.type,
        facts: [
          ['Buyer', buyer?.name], ['Factory', order.factory?.name], ['Payment date', p.paymentDate, 'date'], ['Method', p.method],
          ['L/C or T/T no', p.reference], ['Status', p.status], ['Currency', order.currency],
          ...(shipment ? [['Shipment', `${shipment.mode}, ${shipment.blAwbNo ?? 'no B/L or AWB no'}`]] : []),
          ['Payable', payable(order, p.type), 'money'], ['Paid so far', paid(order, p.type), 'money'],
          ['Balance due', round2(payable(order, p.type) - paid(order, p.type)), 'money'],
          ...(p.remarks ? [['Remarks', p.remarks]] : []),
        ],
        columns: [
          ['no', 'Line'], ['costHead', 'Cost head'], ['bank', 'Bank'], ['transactionRef', 'Transaction ref'], ['note', 'Note'],
          ['amount', 'Paid amount', 'money'],
        ],
        rows: p.lines.map((l, i) => ({ ...l, no: i + 1 })),
        totals: [{ name: 'Total', amount: p.total }],
      };
    }),
  });
});
