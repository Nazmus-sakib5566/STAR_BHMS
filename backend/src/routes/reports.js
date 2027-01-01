// The seven reports of the Oracle version. columns: [key, heading, kind]; kind: number, money, date, or text when left out.
// sum: the columns to add up; byCurrency: one total for every currency.
import { Router } from 'express';
import { requireLogin } from '../middleware/auth.js';
import { canOpen } from '../config/access.js';
import { HttpError } from '../utils/errors.js';
import { today } from '../utils/dates.js';
import { toRequirement, toSample } from '../utils/chain.js';
import { ordered, shipped, paid, payable, finalResult, lateTasks } from '../utils/orders.js';
import { round2 } from '../models/fields.js';
import { Buyer } from '../models/masters.js';
import { Requirement, TechPack, Quotation, Sample, PurchaseOrder } from '../models/orders.js';

const all = (Model, populate) => Model.find().sort({ _id: 1 }).populate(populate).lean();
const orders = () => all(PurchaseOrder, [toSample, { path: 'factory', select: 'name' }]);
const buyerOf = (order) => order.sample?.quotation?.requirement?.buyer;
const buyerName = { path: 'buyer', select: 'name' };

const count = (list, key) => {
  const result = new Map();
  for (const x of list) result.set(key(x), (result.get(key(x)) ?? 0) + 1);
  return result;
};

const REPORTS = {
  'buyer-list': {
    title: 'Buyer List',
    module: 'RPT_BUYER_LIST',
    columns: [
      ['no', 'No'], ['name', 'Buyer'], ['company', 'Company'], ['country', 'Country'], ['email', 'Email'], ['phone', 'Phone'],
      ['requirements', 'Requirements', 'number'], ['orders', 'Orders', 'number'],
    ],
    sum: ['requirements', 'orders'],
    async rows() {
      const [buyers, requirements, purchaseOrders] = await Promise.all([all(Buyer), all(Requirement), orders()]);
      const requirementCount = count(requirements, (r) => r.buyer);
      const orderCount = count(purchaseOrders, (o) => buyerOf(o)?._id);
      return buyers.map((b) => ({ ...b, no: b._id, requirements: requirementCount.get(b._id) ?? 0, orders: orderCount.get(b._id) ?? 0 }));
    },
  },
  'requirement-summary': {
    title: 'Requirement Summary',
    module: 'RPT_REQUIREMENT_SUMMARY',
    columns: [
      ['no', 'No'], ['buyer', 'Buyer'], ['requirementDate', 'Date', 'date'], ['seasonYear', 'Season'], ['shipmentDate', 'Shipment', 'date'],
      ['styles', 'Styles'], ['quantity', 'Quantity', 'number'], ['target', 'Avg. target price', 'money'],
    ],
    sum: ['quantity'],
    async rows() {
      return (await all(Requirement, buyerName)).map((r) => ({
        ...r,
        no: r._id,
        buyer: r.buyer?.name,
        styles: r.lines.map((l) => l.styleNo).join(', '),
        quantity: ordered(r),
        target: r.lines.length ? round2(r.lines.reduce((n, l) => n + l.targetPrice, 0) / r.lines.length) : null,
      }));
    },
  },
  'tech-pack-sheet': {
    title: 'Tech Pack Sheet',
    module: 'RPT_TECH_PACK_SHEET',
    columns: [
      ['styleCode', 'Style'], ['description', 'Garment'], ['state', 'Status'], ['requirement', 'Requirement'], ['createdDate', 'Created', 'date'],
      ['fabrics', 'Fabrics'], ['accessories', 'Accessories'], ['factories', 'Factories asked'],
    ],
    async rows() {
      return (await all(TechPack, { path: 'inquiries.factory', select: 'name' })).map((t) => ({
        ...t,
        state: `v${t.version} ${t.status}`,
        fabrics: t.fabrics.map((f) => `${f.fabricType} ${f.gsm}gsm ${f.colour}`).join('; '),
        accessories: t.accessories.map((a) => `${a.itemName} x ${a.quantityPerPiece}`).join('; '),
        factories: t.inquiries.map((i) => i.factory?.name).join(', '),
      }));
    },
  },
  'quotation-po': {
    title: 'Quotation and Purchase Orders',
    module: 'RPT_QUOTATION_PO',
    columns: [
      ['currency', 'Currency'], ['no', 'Quotation'], ['buyer', 'Buyer'], ['quotationDate', 'Date', 'date'], ['fobPrice', 'FOB', 'number'],
      ['sample', 'Last sample'], ['orders', 'Purchase orders'], ['value', 'PO value', 'money'], ['commissionPct', 'Comm. %', 'number'],
    ],
    sum: ['value'],
    byCurrency: true,
    async rows() {
      const [quotations, samples, purchaseOrders] = await Promise.all([all(Quotation, toRequirement), all(Sample), orders()]);
      return quotations.map((q) => {
        const last = samples.findLast((s) => s.quotation === q._id);
        const own = purchaseOrders.filter((o) => o.sample?.quotation?._id === q._id);
        // an order can be in another currency than its quotation: then its value is named, not added
        const same = own.filter((o) => o.currency === q.currency);
        return {
          ...q,
          no: q._id,
          buyer: q.requirement?.buyer?.name,
          sample: last ? `${last.sampleType}: ${last.approvalStatus}` : '',
          orders: own.map((o) => (o.currency === q.currency ? o.orderNumber : `${o.orderNumber} (${o.currency} ${o.totalAmount})`)).join(', '),
          value: same.length ? round2(same.reduce((n, o) => n + (o.totalAmount ?? 0), 0)) : null,
        };
      });
    },
  },
  'order-status': {
    title: 'Order Status',
    module: 'RPT_ORDER_STATUS',
    columns: [
      ['orderNumber', 'Order no'], ['buyer', 'Buyer'], ['factory', 'Factory'], ['deliveryDate', 'Delivery', 'date'], ['quantity', 'Ordered', 'number'],
      ['shipped', 'Shipped', 'number'], ['balance', 'Balance', 'number'], ['final', 'Final QC'], ['late', 'Late tasks', 'number'],
    ],
    sum: ['quantity', 'shipped', 'balance', 'late'],
    async rows() {
      return (await orders()).map((o) => ({
        orderNumber: o.orderNumber,
        buyer: buyerOf(o)?.name,
        factory: o.factory?.name,
        deliveryDate: o.deliveryDate,
        quantity: ordered(o),
        shipped: shipped(o),
        balance: ordered(o) - shipped(o),
        final: finalResult(o),
        late: lateTasks(o, today()),
      }));
    },
  },
  'payment-outstanding': {
    title: 'Payment Outstanding',
    module: 'RPT_PAYMENT_OUTSTANDING',
    columns: [
      ['currency', 'Currency'], ['orderNumber', 'Order no'], ['buyer', 'Buyer'], ['value', 'Order value', 'money'],
      ['buyerPaid', 'Received from buyer', 'money'], ['buyerDue', 'Buyer due', 'money'],
      ['factoryPaid', 'Paid to factory', 'money'], ['factoryDue', 'Factory due', 'money'],
    ],
    sum: ['value', 'buyerPaid', 'buyerDue', 'factoryPaid', 'factoryDue'],
    byCurrency: true,
    async rows() {
      return (await orders()).map((o) => {
        const buyerPaid = paid(o, 'Buyer Payment');
        const factoryPaid = paid(o, 'Factory Payment');
        return {
          currency: o.currency,
          orderNumber: o.orderNumber,
          buyer: buyerOf(o)?.name,
          value: o.totalAmount ?? 0,
          buyerPaid,
          buyerDue: round2(payable(o, 'Buyer Payment') - buyerPaid),
          factoryPaid,
          factoryDue: round2(payable(o, 'Factory Payment') - factoryPaid),
        };
      });
    },
  },
  commission: {
    title: 'Commission',
    module: 'RPT_COMMISSION',
    columns: [
      ['currency', 'Currency'], ['orderNumber', 'Order no'], ['buyer', 'Buyer'], ['factory', 'Factory'], ['value', 'Order value', 'money'],
      ['commissionPct', 'Comm. %', 'number'], ['commission', 'Commission', 'money'], ['received', 'Received', 'money'], ['due', 'Due', 'money'],
    ],
    sum: ['value', 'commission', 'received', 'due'],
    byCurrency: true,
    async rows() {
      return (await orders()).map((o) => {
        const received = paid(o, 'Commission');
        return {
          currency: o.currency,
          orderNumber: o.orderNumber,
          buyer: buyerOf(o)?.name,
          factory: o.factory?.name,
          value: o.totalAmount ?? 0,
          commissionPct: o.commissionPct,
          commission: payable(o, 'Commission'),
          received,
          due: round2(payable(o, 'Commission') - received),
        };
      });
    },
  },
};

function totals(rows, { sum = [], byCurrency }) {
  if (!sum.length || !rows.length) return [];
  const groups = Map.groupBy(rows, (r) => (byCurrency ? r.currency : ''));
  return [...groups].map(([currency, list]) => ({
    name: byCurrency ? `Total ${currency}` : 'Total',
    ...Object.fromEntries(sum.map((key) => [key, round2(list.reduce((n, r) => n + (r[key] ?? 0), 0))])),
  }));
}

export const reportsRouter = Router();

reportsRouter.get('/:name', requireLogin, async (req, res) => {
  const report = Object.hasOwn(REPORTS, req.params.name) ? REPORTS[req.params.name] : null;
  if (!report) throw new HttpError(404, 'This report does not exist.');
  if (!canOpen(req.user.role, report.module)) {
    throw new HttpError(403, `Your role (${req.user.role}) cannot open this report. Please ask the administrator.`);
  }
  const rows = await report.rows();
  if (report.byCurrency) rows.sort((a, b) => a.currency.localeCompare(b.currency));
  res.json({
    title: report.title,
    columns: report.columns,
    rows: rows.map((r) => Object.fromEntries(report.columns.map(([key]) => [key, r[key] ?? null]))),
    totals: totals(rows, report),
  });
});
