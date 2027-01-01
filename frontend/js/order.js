// A purchase order with its TNA, QC inspections, shipments and payments, each on its own tab.
import { api, el } from './api.js';
import { startPage } from './layout.js';
import { statusBadge, progressBar } from './badge.js';
import { drawTabBar, makePanels, drawFacts } from './tabs.js';
import { fieldSet, lineGrid, showError, ready, todayText } from './forms.js';
import { CURRENCIES, COST_HEADS, BANKS, PORTS, PAYMENT_METHODS, fillList } from './lists.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const TABS = { details: 'Order', tna: 'Production TNA', inspections: 'QC Inspection', shipments: 'Shipments', payments: 'Payments' };
const MODULES = { details: 'PURCHASE_ORDERS', tna: 'TNA', inspections: 'QC_INSPECTIONS', shipments: 'SHIPMENTS', payments: 'PAYMENTS' };
const DAY = 86400000;

const date = (v) => new Date(v).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const count = (v) => v.toLocaleString('en-US');
const money = (v) => (v ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

let user;
let doc;
let tab = Object.hasOwn(TABS, query.get('part') ?? '') ? query.get('part') : 'details';
let samples = [];
let factories = [];
const forms = {}; // open forms of every tab
const versions = {}; // the version of every tab when it was drawn
let leaving = false;

const canEdit = (name) => ['EDIT', 'FULL'].includes(user.access[MODULES[name]]);
const canDelete = (name) => user.access[MODULES[name]] === 'FULL';
const changedTabs = () => Object.keys(forms).filter((name) => canEdit(name) && forms[name].some((f) => f.changed()));

function say(text, good = true) {
  $('message').classList.toggle('success', good);
  $('message').textContent = text;
}

// ---------- the three tabs that are a table ----------
function taskState(v) {
  if (!v.plannedDate) return '-';
  const days = Math.round((new Date(v.actualDate || todayText()) - new Date(v.plannedDate)) / DAY);
  const late = days > 0 ? `${days} day(s) late` : '';
  if (v.actualDate) return late ? `Done, ${late}` : 'Done';
  return late || 'Pending';
}

const defectRate = (v) => (Number(v.inspectedQty) > 0 && v.defectQty !== '' ? (Number(v.defectQty) * 100) / Number(v.inspectedQty) : null);
const number = { type: 'number', required: true };
const day = { type: 'date', width: 'm', required: true };

const TABLES = {
  tna: {
    columns: [
      ['seq', 'No', { type: 'number', width: 's', placeholder: 'auto' }],
      ['task', 'Task', { max: 100, width: 'l', required: true }],
      ['responsible', 'Responsible', { max: 50, width: 'm' }],
      ['plannedDate', 'Planned', day],
      ['actualDate', 'Actual', { type: 'date', width: 'm' }],
      ['state', 'Status', { calc: taskState, text: true }],
      ['remarks', 'Remarks', { max: 200, width: 'm' }],
    ],
  },
  inspections: {
    defaults: () => ({ type: 'Inline', inspectionDate: todayText(), defectQty: '0', aqlLevel: '2.5', result: 'Pending' }),
    columns: [
      ['type', 'Type', { options: ['Inline', 'Pre-Final', 'Final'], width: 'm', required: true }],
      ['inspectionDate', 'Date', day],
      ['inspectedQty', 'Checked', number],
      ['defectQty', 'Defects', number],
      ['rate', 'Defect %', { calc: (v) => (defectRate(v) === null ? '-' : `${defectRate(v).toFixed(2)}%`) }],
      ['aqlLevel', 'AQL', { options: ['1.0', '1.5', '2.5', '4.0', '6.5'] }],
      ['result', 'Result', { options: ['Pass', 'Fail', 'Pending'], width: 'm', required: true }],
      ['inspector', 'Inspector', { max: 100, width: 'm' }],
      ['remarks', 'Remarks', { max: 200, width: 'm' }],
    ],
    // within the AQL is a Pass, above it a Fail; the inspector can still change it
    onInput(name, cells) {
      if (!['inspectedQty', 'defectQty', 'aqlLevel'].includes(name)) return;
      const rate = defectRate({ inspectedQty: cells.inspectedQty.value, defectQty: cells.defectQty.value });
      if (rate !== null && cells.aqlLevel.value) cells.result.value = rate <= Number(cells.aqlLevel.value) ? 'Pass' : 'Fail';
    },
  },
  shipments: {
    defaults: () => ({ shipmentDate: todayText(), mode: 'Ship', status: 'Pending' }),
    columns: [
      ['shipmentDate', 'Date', day],
      ['mode', 'Mode', { options: ['Ship', 'Air'], required: true }],
      ['vesselFlightNo', 'Vessel / flight', { max: 100, width: 'n' }],
      ['blAwbNo', 'B/L or AWB no', { max: 100, width: 'n' }],
      ['portOfLoading', 'Port of loading', { max: 100, list: 'ports', width: 'n' }],
      ['portOfDischarge', 'Port of discharge', { max: 100, width: 'n' }],
      ['quantity', 'Qty', number],
      ['status', 'Status', { options: ['Pending', 'Shipped', 'In Transit', 'Delivered'], width: 'n', required: true }],
      ['remarks', 'Remarks', { max: 250, width: 'n' }],
    ],
  },
};

// standard garment calendar: [task, responsible, 'O' = days after the order date / 'D' = days before delivery, days]
const STANDARD_TNA = [
  ['Order confirmation', 'Merchandiser', 'O', 0], ['Lab dip / strike-off approval', 'Merchandiser', 'O', 7], ['Fabric booking', 'Factory', 'O', 10],
  ['Accessories / trims booking', 'Factory', 'O', 14], ['PP sample approval', 'Merchandiser', 'D', 45], ['Fabric in-house', 'Factory', 'D', 40],
  ['Accessories in-house', 'Factory', 'D', 35], ['Cutting start', 'Factory', 'D', 30], ['Sewing start', 'Factory', 'D', 25],
  ['Inline inspection', 'QC', 'D', 18], ['Sewing complete', 'Factory', 'D', 12], ['Finishing and packing', 'Factory', 'D', 8],
  ['Final inspection', 'QC', 'D', 5], ['Ex-factory / shipment', 'Merchandiser', 'D', 0],
];

function addStandardTna(button) {
  const start = new Date(doc.orderDate).getTime();
  const end = new Date(doc.deliveryDate).getTime();
  STANDARD_TNA.forEach(([task, responsible, from, days], i) => {
    const planned = Math.max(start, from === 'O' ? start + days * DAY : end - days * DAY);
    forms.tna[0].add({ seq: i + 1, task, responsible, plannedDate: new Date(planned).toISOString() });
  });
  button.remove();
  say('14 standard tasks were added. Check the dates, then press Save.');
}

function drawTable(name, box) {
  const t = TABLES[name];
  const grid = el('div');
  box.append(grid);
  forms[name] = [lineGrid(grid, name, t.columns, {
    lines: doc[name], canEdit: canEdit(name), canDelete: canDelete(name), defaults: t.defaults?.(), onInput: t.onInput,
  })];
  const print = name === 'shipments' && doc.shipments.length ? [printLink('shipments', 'Print shipments')] : [];
  if (!canEdit(name)) {
    box.append(el('div', { className: 'actions' }, ...print));
    return;
  }
  const actions = el('div', { className: 'actions' }, saveButton(name, () => ({
    path: `/${name}`, method: 'PUT', body: { lines: forms[name][0].values() }, done: `${TABS[name]} saved successfully.`,
  })), ...print);
  if (name === 'tna' && !doc.tna.length) {
    const button = el('button', { className: 'button button-plain', type: 'button', text: 'Add standard tasks' });
    button.addEventListener('click', () => addStandardTna(button));
    actions.append(button);
  }
  box.append(actions);
}

// opens the print of a part in a new tab, so unsaved changes here are not lost
const printLink = (part, text, more = '') => el('a', {
  className: 'button button-plain', href: `report.html?document=${part}&id=${doc._id}${more}`, target: '_blank', text,
});

// ---------- saving ----------
// what(): { path, method, body, done }; the part of the order that is saved is drawn again, unsaved other tabs stay
function saveButton(name, what) {
  const button = el('button', { className: 'button', type: 'button', text: 'Save' });
  button.addEventListener('click', () => {
    if (ready($('message'), ...forms[name])) send(name, what(), button);
  });
  return button;
}

async function send(name, { path, method, body, done }, button) {
  button.disabled = true;
  try {
    const others = changedTabs().filter((t) => t !== name);
    doc = await api(doc._id ? `/purchase-orders/${doc._id}${path}` : '/purchase-orders', { method, body: body && { ...body, version: versions[name] } });
    history.replaceState(null, '', `?id=${doc._id}`);
    draw(others);
    say(done);
  } catch (error) {
    showError($('message'), error, ...forms[name]);
  } finally {
    button.disabled = false;
  }
}

// ---------- order ----------
function drawDetails(box) {
  const fields = el('fieldset', { className: 'fields three' });
  const grid = el('div');
  box.append(fields, el('h2', { text: 'Order lines' }), grid);
  const header = fieldSet(fields, [
    ['sample', 'Approved sample', { options: samples, required: true }],
    ['orderNumber', 'Order number', { max: 50, required: true }],
    ['factory', 'Factory', { options: factories, required: true }],
    ['orderDate', 'Order date', { type: 'date', required: true }],
    ['deliveryDate', 'Delivery date', { type: 'date', required: true }],
    ['paymentTerms', 'Payment terms', { max: 50, placeholder: 'LC at sight' }],
    ['currency', 'Currency', { options: CURRENCIES, required: true }],
    ['commissionPct', 'Commission %', { type: 'number' }],
  ], doc, canEdit('details'));
  const lines = lineGrid(grid, 'lines', [
    ['styleNumber', 'Style number', { max: 50, list: 'styles', width: 'm', required: true }],
    ['colour', 'Colour', { max: 50, width: 'm' }],
    ['size', 'Size', { max: 20 }],
    ['quantity', 'Order qty', number],
    ['unitPrice', 'Unit price', number],
    ['subtotal', 'Subtotal', { calc: (v) => money(Number(v.quantity) * Number(v.unitPrice)) }],
  ], { lines: doc.lines, canEdit: canEdit('details'), canDelete: canDelete('details') });
  forms.details = [header, lines];
  if (!doc._id) lines.add();

  // currency, commission and styles come from the quotation of the sample
  const useSample = () => {
    const sample = samples.find((s) => String(s._id) === header.input('sample').value);
    fillList('styles', sample?.styles ?? []);
    if (!sample || doc._id) return;
    if (!header.input('currency').value && sample.currency) header.input('currency').value = sample.currency;
    if (!header.input('commissionPct').value) header.input('commissionPct').value = sample.commissionPct ?? '';
    say(`Quoted FOB for this sample: ${sample.currency} ${sample.fobPrice ?? '-'}`);
  };
  header.input('sample').addEventListener('change', useSample);
  useSample();

  if (!canEdit('details')) return;
  const actions = el('div', { className: 'actions' }, saveButton('details', () => ({
    path: '', method: doc._id ? 'PUT' : 'POST', body: { ...header.values(), lines: lines.values() }, done: 'Purchase order saved successfully.',
  })));
  if (doc._id && canDelete('details')) {
    const button = el('button', { className: 'button button-danger', type: 'button', text: 'Delete order' });
    button.addEventListener('click', removeOrder);
    actions.append(button);
  }
  box.append(actions);
}

async function removeOrder() {
  if (!confirm(`Delete purchase order ${doc.orderNumber}? This cannot be undone.`)) return;
  try {
    await api(`/purchase-orders/${doc._id}`, { method: 'DELETE' });
    leaving = true;
    location.replace('records.html?type=purchase-orders');
  } catch (error) {
    showError($('message'), error);
  }
}

// ---------- payments ----------
const shipmentName = (s) => `${date(s.shipmentDate)}, ${count(s.quantity)} pcs`;

function drawPayments(box) {
  forms.payments = [];
  const editor = el('div');
  const row = (p) => {
    const open = el('button', { className: 'link', type: 'button', text: p.type });
    open.addEventListener('click', () => openPayment(editor, p));
    return el('tr', {}, el('td', {}, open), el('td', { text: date(p.paymentDate) }), el('td', { text: p.method ?? '-' }),
      el('td', { text: p.reference ?? '-' }), el('td', { className: 'number', text: money(p.total) }), el('td', {}, statusBadge(p.status)));
  };
  const none = el('tr', {}, el('td', { className: 'muted', text: 'No payments yet.', colspan: '6' }));
  box.append(
    el('dl', { className: 'facts totals' }, ...doc.money.map((m) => el('div', {}, el('dt', { text: `${m.type}:` }),
      el('dd', { text: `${doc.currency} ${money(m.paid)} of ${money(m.due)}, due ${money(m.due - m.paid)}` })))),
    el('div', { className: 'table-scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Type', 'Date', 'Method', 'Reference', 'Amount', 'Status'].map((text) =>
        el('th', { text, className: text === 'Amount' ? 'number' : '' })))),
      el('tbody', {}, ...(doc.payments.length ? doc.payments.map(row) : [none])))),
  );
  const actions = el('div', { className: 'actions' });
  if (canEdit('payments') && doc.lines.length) {
    const button = el('button', { className: 'button button-plain', type: 'button', text: 'New payment' });
    button.addEventListener('click', () => openPayment(editor, null));
    actions.append(button);
  }
  if (doc.payments.length) actions.append(printLink('payments', 'Print payments'));
  box.append(actions, editor);
}

function openPayment(editor, payment) {
  if (forms.payments.some((f) => f.changed()) && !confirm('Close the open payment without saving your changes?')) return;
  const value = payment ?? { type: 'Buyer Payment', paymentDate: todayText(), method: /^l\/?c/i.test(doc.paymentTerms ?? '') ? 'L/C' : 'T/T', lines: [] };
  const status = ['Approved', 'Hold'].includes(value.status) ? value.status : 'Automatic';
  const fields = el('fieldset', { className: 'fields three' });
  const grid = el('div');
  const header = fieldSet(fields, [
    ['type', 'Type', { options: ['Buyer Payment', 'Factory Payment', 'Commission'], required: true }],
    ['paymentDate', 'Date', { type: 'date', required: true }],
    ['shipment', 'Shipment', { options: (doc.shipments ?? []).map((s) => ({ _id: s._id, name: shipmentName(s) })), none: doc.shipments?.length ? 'Not for one shipment' : 'No shipment yet (not required)' }],
    ['method', 'Method', { options: PAYMENT_METHODS }],
    ['reference', 'L/C or T/T no', { max: 100 }],
    ['status', 'Status', { options: ['Automatic', 'Approved', 'Hold'], required: true }],
    ['remarks', 'Remarks', { max: 250, wide: true }],
  ], { ...value, status }, canEdit('payments'));
  const lines = lineGrid(grid, 'lines', [
    ['costHead', 'Cost head', { max: 100, list: 'costHeads', width: 'l', required: true }],
    ['amount', `Amount (${doc.currency})`, number],
    ['bank', 'Bank', { max: 100, list: 'banks', width: 'm' }],
    ['transactionRef', 'Transaction ref', { max: 100, width: 'm' }],
    ['note', 'Note', { max: 250, width: 'm' }],
  ], { lines: value.lines, canEdit: canEdit('payments'), canDelete: canDelete('payments') });
  forms.payments = [header, lines];
  if (!payment) lines.add();

  const actions = el('div', { className: 'actions' });
  const path = `/payments${payment ? `/${payment._id}` : ''}`;
  if (canEdit('payments')) {
    actions.append(saveButton('payments', () => ({
      path, method: payment ? 'PUT' : 'POST', body: { ...header.values(), lines: lines.values() }, done: 'Payment saved. Totals and status are updated.',
    })));
  }
  const close = el('button', { className: 'button button-plain', type: 'button', text: 'Close' });
  close.addEventListener('click', () => {
    if (canEdit('payments') && forms.payments.some((f) => f.changed()) && !confirm('Close without saving your changes?')) return;
    forms.payments = [];
    editor.replaceChildren();
  });
  actions.append(close);
  if (payment) actions.append(printLink('payments', 'Print this payment', `&payment=${payment._id}`));
  if (payment && canDelete('payments')) {
    const button = el('button', { className: 'button button-danger', type: 'button', text: 'Delete payment' });
    button.addEventListener('click', () => {
      if (confirm('Delete this payment and its lines? This cannot be undone.')) send('payments', { path, method: 'DELETE', done: 'Payment deleted.' }, button);
    });
    actions.append(button);
  }
  editor.replaceChildren(el('div', { className: 'editor' }, el('h3', { text: payment ? 'Payment' : 'New payment' }), fields, grid, actions));
  editor.scrollIntoView({ block: 'nearest' });
}

// ---------- page ----------
function drawHead() {
  $('title').textContent = doc._id ? `Purchase order ${doc.orderNumber}` : 'New purchase order';
  document.title = `${$('title').textContent} - STAR Buying House`;
  if (!doc._id) return;
  $('status').replaceChildren(statusBadge(doc.state));
  drawFacts([
    ['Buyer', doc.buyer ?? '-'],
    ['Factory', doc.factory?.name ?? '-'],
    ['Delivery', date(doc.deliveryDate)],
    ['Shipped', `${count(doc.shippedQuantity)} of ${count(doc.quantity)} pcs`],
    ['Total', `${doc.currency} ${money(doc.totalAmount)}`],
    ['Commission', `${doc.currency} ${money(doc.commissionAmount)}`],
    ...(doc.fobPrice ? [['Quoted FOB', String(doc.fobPrice)]] : []),
    ...(doc.finalResult ? [['Final inspection', statusBadge(doc.finalResult)]] : []),
  ]);
  const buyer = doc.money?.find((m) => m.type === 'Buyer Payment');
  const steps = [['Shipped', doc.shippedQuantity, doc.quantity], ...(buyer ? [['Paid by buyer', buyer.paid, buyer.due]] : [])];
  $('progress').replaceChildren(...steps.filter(([, , all]) => all > 0).map(([label, done, all]) => {
    const percent = Math.floor((done * 100) / all);
    return el('div', { className: 'bar-row' }, el('span', { text: label }), progressBar(percent), el('strong', { text: `${percent}%` }));
  }));
  $('warnings').replaceChildren(...(doc.warnings ?? []).map((text) => el('li', { text })));
}

const shownTabs = () => Object.keys(TABS).filter((name) => name === 'details' || (doc._id && doc[name]));

function drawTabs() {
  const counts = Object.fromEntries(shownTabs().map((name) => [name, doc[name]?.length]));
  drawTabBar(TABS, shownTabs(), counts, tab, (name) => {
    tab = name;
    drawTabs();
  });
}

// keep: tabs with unsaved changes, they stay as they are
function draw(keep = []) {
  drawHead();
  for (const name of shownTabs().filter((n) => !keep.includes(n))) {
    const box = $(`panel-${name}`);
    box.replaceChildren();
    versions[name] = doc.versions?.[name];
    if (name === 'details') drawDetails(box);
    else if (name === 'payments') drawPayments(box);
    else drawTable(name, box);
  }
  drawTabs();
  $('body').hidden = false;
}

window.addEventListener('beforeunload', (event) => {
  if (!leaving && doc && changedTabs().length) event.preventDefault();
});

async function start() {
  const id = query.get('id');
  user = await startPage(`records.html?type=purchase-orders${id && tab !== 'details' ? `&part=${tab}` : ''}`);
  if (!user) return;
  makePanels(TABS);
  fillList('ports', PORTS);
  fillList('costHeads', COST_HEADS);
  fillList('banks', BANKS);
  if (!id && !canEdit('details')) throw new Error('Your role cannot add purchase orders.');
  if (canEdit('details')) {
    [samples, factories] = await Promise.all([api('/samples/approved'), api('/factories/options')]);
    factories = factories.filter((f) => f.status === 'Active');
  }
  if (id) {
    doc = await api(`/purchase-orders/${encodeURIComponent(id)}`);
    if (!shownTabs().includes(tab)) tab = 'details';
  } else {
    tab = 'details';
    doc = { orderDate: todayText(), sample: query.get('sample') ?? '', lines: [] };
  }
  draw();
}

start().catch((error) => showError($('message'), error));
