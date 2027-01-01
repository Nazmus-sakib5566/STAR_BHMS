import { api, el } from './api.js';
import { startPage } from './layout.js';
import { statusBadge, progressBar } from './badge.js';

const $ = (id) => document.getElementById(id);
const number = (n) => Math.round(n).toLocaleString('en-US');
// dates are stored as midnight UTC, so they are also shown in UTC
const date = (d) => new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

// counts the numbers of the cards up from 0, the first time only
let counted = false;
function countUp() {
  if (counted || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  counted = true;
  const cards = [...document.querySelectorAll('.kpi-value')].map((node) => {
    const text = node.textContent;
    return { node, text, end: Number(text.replace(/[,%]/g, '')) };
  }).filter((c) => c.end > 0);
  const start = performance.now();
  requestAnimationFrame(function step(now) {
    const part = Math.min(1, Math.max(0, now - start) / 900);
    for (const { node, text, end } of cards) {
      node.textContent = part === 1 ? text : number(end * (1 - (1 - part) ** 3)) + (text.endsWith('%') ? '%' : '');
    }
    if (part < 1) requestAnimationFrame(step);
  });
}

function kpi(label, value, note) {
  return el('article', { className: 'kpi' },
    el('h2', { text: label }), el('p', { className: 'kpi-value', text: value }), el('p', { className: 'muted', text: note }));
}

function show(data) {
  const { kpi: k, currency } = data;
  const shippedPct = k.orderedQty ? Math.floor((k.shippedQty * 100) / k.orderedQty) : 0;
  $('kpis').replaceChildren(
    kpi('Buyers', number(k.buyers), `${number(k.requirements)} requirement(s)`),
    kpi('Active orders', number(k.activeOrders), `of ${number(k.orders)} order(s)`),
    kpi('Order value', number(k.orderValue), `${currency}, all orders`),
    kpi('Shipped', `${shippedPct}%`, `${number(k.shippedQty)} of ${number(k.orderedQty)} pcs`),
    kpi('Pending samples', number(k.pendingSamples), 'waiting for approval'),
    k.payment
      ? kpi('Buyer due', number(k.payment.due), `${currency}, received ${number(k.payment.received)}`)
      : kpi('Buyer due', '-', 'not for your role'),
  );

  countUp();

  const max = Math.max(1, ...data.pipeline.map((p) => p.count));
  $('pipeline').replaceChildren(...data.pipeline.map((p) => {
    return el('div', { className: 'bar-row' },
      el('span', { text: p.label }), progressBar((p.count * 100) / max), el('strong', { text: number(p.count) }));
  }));

  const a = data.alerts;
  const alerts = [
    ['Overdue orders, not fully shipped', a.overdueOrders, 'bad'],
    ['Orders to deliver within 14 days', a.dueIn14Days, 'warn'],
    ['Late TNA tasks', a.lateTasks, 'bad'],
    ['Shipped without a passed final QC', a.shippedWithoutQc, 'warn'],
  ];
  $('alerts').replaceChildren(...alerts.map(([label, count, level]) =>
    el('li', {}, el('span', { text: label }), el('strong', { className: `badge ${count ? level : 'good'}`, text: number(count) }))));

  const rows = data.latestOrders.map((o) => el('tr', {},
    el('td', {}, el('a', { className: 'link', href: `order.html?id=${o.id}`, text: o.orderNumber })),
    el('td', { text: o.buyer || '-' }),
    el('td', { text: date(o.deliveryDate) }),
    el('td', { className: 'number', text: number(o.quantity) }),
    el('td', { className: 'number', text: `${o.currency} ${number(o.amount)}` }),
    el('td', { className: 'number' }, ...(o.shippedPct === null ? ['-'] : [progressBar(o.shippedPct), ` ${o.shippedPct}%`])),
    el('td', {}, statusBadge(o.state))));
  $('orders').replaceChildren(...(rows.length
    ? rows
    : [el('tr', {}, el('td', { className: 'muted', text: 'No purchase orders yet.', colspan: '7' }))]));
}

async function load() {
  $('message').textContent = '';
  $('refreshButton').disabled = true;
  try {
    show(await api('/dashboard'));
  } catch (error) {
    if (error.status === 401) location.replace('index.html');
    else $('message').textContent = error.message;
  } finally {
    $('refreshButton').disabled = false;
  }
}

$('todayText').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
$('refreshButton').addEventListener('click', load);
try {
  if (await startPage()) await load();
} catch (error) {
  $('message').textContent = error.message;
}
