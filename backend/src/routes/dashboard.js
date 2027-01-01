import { Router } from 'express';
import { requireLogin } from '../middleware/auth.js';
import { canOpen } from '../config/access.js';
import { today, addDays } from '../utils/dates.js';
import { toSample } from '../utils/chain.js';
import { LEFT_FACTORY, ordered, shipped, delivered, paid, lateTasks, orderState } from '../utils/orders.js';
import { Buyer } from '../models/masters.js';
import { Requirement, TechPack, Quotation, Sample, PurchaseOrder } from '../models/orders.js';

const LATEST = 8;

const sum = (list, pick) => list.reduce((total, x) => total + (pick(x) || 0), 0);

// most orders use this currency; money in other currencies is never added to it
function mainCurrency(orders) {
  const counts = {};
  for (const o of orders) counts[o.currency] = (counts[o.currency] ?? 0) + 1;
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] ?? 'USD';
}

export const dashboardRouter = Router();

dashboardRouter.get('/', requireLogin, async (req, res) => {
  const now = today();
  const seesPayments = canOpen(req.user.role, 'PAYMENTS');

  const [buyers, requirements, techPacks, quotations, samples, pendingSamples, rawOrders] = await Promise.all([
    Buyer.countDocuments(),
    Requirement.countDocuments(),
    TechPack.countDocuments(),
    Quotation.countDocuments(),
    Sample.countDocuments(),
    Sample.countDocuments({ approvalStatus: { $in: ['Pending', 'Resubmit Required'] } }),
    PurchaseOrder.find().sort({ orderDate: -1, _id: -1 }).lean(),
  ]);

  const orders = rawOrders.map((o) => ({ ...o, ordered: ordered(o), shipped: shipped(o), delivered: delivered(o) }));
  const currency = mainCurrency(orders);
  const sameCurrency = orders.filter((o) => o.currency === currency);
  const orderValue = sum(sameCurrency, (o) => o.totalAmount);
  const unshipped = orders.filter((o) => o.ordered === 0 || o.shipped < o.ordered);
  const withoutQc = orders.filter((o) => o.shipments.some((x) => LEFT_FACTORY.includes(x.status))
    && !o.inspections.some((i) => i.type === 'Final' && i.result === 'Pass'));

  let payment = null; // only for roles that may open Payment
  if (seesPayments) {
    const received = sum(sameCurrency, (o) => paid(o, 'Buyer Payment'));
    payment = { received, due: orderValue - received };
  }

  const latest = await PurchaseOrder.populate(orders.slice(0, LATEST), toSample);

  res.json({
    currency,
    kpi: {
      buyers,
      requirements,
      activeOrders: orders.filter((o) => o.ordered === 0 || o.delivered < o.ordered).length,
      orders: orders.length,
      orderValue,
      orderedQty: sum(orders, (o) => o.ordered),
      shippedQty: sum(orders, (o) => o.shipped),
      pendingSamples,
      payment,
    },
    pipeline: [
      { label: 'Requirements', count: requirements },
      { label: 'Tech Packs', count: techPacks },
      { label: 'Quotations', count: quotations },
      { label: 'Samples', count: samples },
      { label: 'Purchase Orders', count: orders.length },
      { label: 'Shipments', count: sum(orders, (o) => o.shipments.length) },
    ],
    alerts: {
      overdueOrders: unshipped.filter((o) => o.deliveryDate < now).length,
      dueIn14Days: unshipped.filter((o) => o.deliveryDate >= now && o.deliveryDate <= addDays(now, 14)).length,
      lateTasks: sum(orders, (o) => lateTasks(o, now)),
      shippedWithoutQc: withoutQc.length,
    },
    latestOrders: latest.map((o) => ({
      id: o._id,
      orderNumber: o.orderNumber,
      buyer: o.sample?.quotation?.requirement?.buyer?.name ?? '',
      deliveryDate: o.deliveryDate,
      quantity: o.ordered,
      amount: o.totalAmount ?? 0,
      currency: o.currency,
      shippedPct: o.ordered ? Math.floor((o.shipped * 100) / o.ordered) : null,
      state: orderState(o, now),
    })),
  });
});
