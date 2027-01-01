import { el } from './api.js';

const LEVELS = {
  good: ['Active', 'Approved', 'Approved with Comments', 'Delivered', 'Shipped', 'Pass', 'Paid', 'Done'],
  warn: ['Comments', 'Resubmit Required', 'Partial', 'No lines', 'Partially Paid', 'Hold'],
  bad: ['Inactive', 'Rejected', 'Overdue', 'Fail', 'Late'],
  plain: ['Draft', 'Pending', 'Not done'],
};

// a small bar that fills up to percent
export function progressBar(percent) {
  const fill = el('span', { className: 'bar-fill' });
  fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
  return el('span', { className: 'bar' }, fill);
}

export function statusBadge(status) {
  const level = Object.keys(LEVELS).find((name) => LEVELS[name].includes(status)) ?? 'info';
  return el('span', { className: `badge ${level}`, text: status });
}
