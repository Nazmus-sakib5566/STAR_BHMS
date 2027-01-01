// Figures of one purchase order.
import { round2 } from '../models/fields.js';

const sum = (list, pick) => list.reduce((total, x) => total + (pick(x) || 0), 0);

export const LEFT_FACTORY = ['Shipped', 'In Transit', 'Delivered'];
export const PAYMENT_TYPES = ['Buyer Payment', 'Factory Payment', 'Commission'];

export const ordered = (o) => sum(o.lines ?? [], (l) => l.quantity);
export const shipped = (o) => sum(o.shipments ?? [], (s) => s.quantity);
export const delivered = (o) => sum(o.shipments ?? [], (s) => (s.status === 'Delivered' ? s.quantity : 0));
export const lateTasks = (o, now) => (o.tna ?? []).filter((t) => !t.actualDate && t.plannedDate < now).length;

export const paid = (o, type) => round2(sum((o.payments ?? []).filter((p) => p.type === type), (p) => sum(p.lines ?? [], (l) => l.amount)));

// the buyer pays the order value, the factory gets it less our commission, the commission is ours
export function payable(o, type) {
  const commission = o.commissionAmount ?? 0;
  if (type === 'Commission') return commission;
  return type === 'Factory Payment' ? round2((o.totalAmount ?? 0) - commission) : o.totalAmount ?? 0;
}

// result of the latest final inspection
export function finalResult(o) {
  let last = null;
  for (const i of o.inspections ?? []) {
    if (i.type === 'Final' && (!last || i.inspectionDate >= last.inspectionDate)) last = i;
  }
  return last?.result ?? 'Not done';
}

export function orderState(o, now) {
  const all = ordered(o);
  const out = shipped(o);
  if (all === 0) return 'No lines';
  if (delivered(o) >= all) return 'Delivered';
  if (out >= all) return 'Shipped';
  if (o.deliveryDate < now) return 'Overdue';
  return out > 0 ? 'Partial' : 'Open';
}
