// Quotations and samples: a form with lines. What they show is in DOCUMENTS.
import { api, el } from './api.js';
import { startPage } from './layout.js';
import { statusBadge } from './badge.js';
import { drawFacts } from './tabs.js';
import { fieldSet, lineGrid, showError, ready, todayText } from './forms.js';
import { CURRENCIES, COST_HEADS, SAMPLE_TYPES, fillList } from './lists.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const canChange = (access) => access === 'EDIT' || access === 'FULL';
const money = (v) => (v ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const link = (href, text) => el('a', { className: 'link', href, text });
const STATUSES = ['Pending', 'Approved', 'Approved with Comments', 'Rejected', 'Resubmit Required'];

const DOCUMENTS = {
  quotation: {
    title: 'Quotation',
    module: 'QUOTATIONS',
    path: '/quotations',
    list: 'records.html?type=quotations',
    linesTitle: 'Costs per piece',
    parent: ['requirement', '/requirements/options?ready=1'],
    start: () => ({ quotationDate: todayText(), currency: 'USD' }),
    fields: (parents) => [
      ['requirement', 'Requirement', { options: parents, required: true }],
      ['currency', 'Currency', { options: CURRENCIES, required: true }],
      ['quotationDate', 'Quotation date', { type: 'date' }],
      ['validityDate', 'Valid until', { type: 'date' }],
      ['cmPrice', 'CM price / pc', { type: 'number' }],
      ['commissionPct', 'Commission %', { type: 'number' }],
    ],
    columns: [
      ['costHead', 'Cost head', { max: 100, list: 'costHeads', width: 'l', required: true }],
      ['unitCost', 'Unit cost', { type: 'number', required: true }],
    ],
    facts: (d) => [
      ['Buyer', d.requirement.buyer?.name ?? '-'],
      ['FOB / pc', `${d.currency} ${money(d.fobPrice)}`],
      ['Requirement quantity', `${d.requirement.lines.reduce((n, l) => n + l.quantity, 0).toLocaleString('en-US')} pcs`],
      ['Requirement', link(`requirement.html?id=${d.requirement._id}`, String(d.requirement._id))],
    ],
    lineInfo: Object.assign((line) => (line._id ? [money(line.totalCost)] : []), { heading: 'Total cost' }),
    next: (d) => ['SAMPLES', `document.html?type=sample&quotation=${d._id}`, 'Create sample'],
  },
  sample: {
    title: 'Sample',
    module: 'SAMPLES',
    path: '/samples',
    list: 'records.html?type=samples',
    linesTitle: 'Sample pieces',
    parent: ['quotation', '/quotations/options'],
    start: () => ({ submissionDate: todayText(), sampleType: 'Proto Sample', approvalStatus: 'Pending' }),
    fields: (parents) => [
      ['quotation', 'Quotation', { options: parents, required: true }],
      ['sampleType', 'Sample type', { max: 50, list: 'sampleTypes', required: true }],
      ['submissionDate', 'Submission date', { type: 'date', required: true }],
      ['approvalStatus', 'Approval status', { options: STATUSES, required: true }],
      ['feedback', 'Buyer feedback', { max: 100, wide: true }],
    ],
    columns: [
      ['sizes', 'Sizes', { max: 50, width: 'm', required: true }],
      ['colour', 'Colour', { max: 50, width: 'm' }],
      ['quantity', 'Quantity', { type: 'number', required: true }],
      ['note', 'Measurement note', { max: 100, width: 'l' }],
    ],
    propose: (quotation) => api(`/samples/lines?quotation=${quotation}`),
    status: (d) => d.approvalStatus,
    facts: (d) => [['Buyer', d.quotation.requirement?.buyer?.name ?? '-'], ['Quotation', String(d.quotation._id)]],
    next: (d) => (d.approvalStatus.startsWith('Approved') ? ['PURCHASE_ORDERS', `order.html?sample=${d._id}`, 'Create purchase order'] : null),
  },
};

const type = Object.hasOwn(DOCUMENTS, query.get('type') ?? '') ? query.get('type') : 'quotation';
const D = DOCUMENTS[type];
let user;
let doc;
let parents = [];
let fields;
let lines;
let proposed = []; // lines the server proposes for a new sample
let leaving = false;
const canEdit = () => canChange(user.access[D.module]);

function draw() {
  $('title').textContent = doc._id ? `${D.title} ${doc._id}` : `New ${type}`;
  document.title = `${$('title').textContent} - STAR Buying House`;
  $('formTitle').textContent = D.title;
  $('linesTitle').textContent = D.linesTitle;
  $('status').replaceChildren(...(doc._id && D.status ? [statusBadge(D.status(doc))] : []));
  if (doc._id) drawFacts(D.facts(doc));

  const [parent] = D.parent;
  fields = fieldSet($('fields'), D.fields(parents), { ...doc, [parent]: doc[parent]?._id ? { _id: doc[parent]._id, name: String(doc[parent]._id) } : doc[parent] }, canEdit());
  lines = lineGrid($('lines'), 'lines', D.columns, {
    lines: doc.lines, canEdit: canEdit(), canDelete: user.access[D.module] === 'FULL', extra: D.lineInfo, defaults: (i) => proposed[i] ?? {},
  });
  if (!doc._id) lines.add();
  if (D.propose && canEdit()) {
    fields.input(parent).addEventListener('change', propose);
    propose();
  }

  const next = doc._id ? D.next(doc) : null;
  $('next').replaceChildren(...(next && canChange(user.access[next[0]])
    ? [el('a', { className: 'button button-plain', href: next[1], text: next[2] })] : []));
  $('saveButton').hidden = !canEdit();
  $('deleteButton').hidden = !doc._id || user.access[D.module] !== 'FULL';
  $('form').hidden = false;
}

// one line for every colour of the requirement, with the sizes of its style; lines without a quantity are not saved
async function propose() {
  const quotation = fields.input(D.parent[0]).value;
  const grid = lines;
  const list = quotation ? await D.propose(quotation).catch(() => []) : [];
  if (grid !== lines || quotation !== fields.input(D.parent[0]).value) return; // changed meanwhile
  proposed = list;
  if (!doc._id) grid.refill(Math.max(1, list.length));
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!canEdit() || !ready($('message'), fields, lines)) return;
  $('saveButton').disabled = true;
  try {
    const body = { ...fields.values(), lines: lines.values(), __v: doc.__v };
    doc = await api(doc._id ? `${D.path}/${doc._id}` : D.path, { method: doc._id ? 'PUT' : 'POST', body });
    history.replaceState(null, '', `?type=${type}&id=${doc._id}`);
    draw();
    $('message').classList.add('success');
    $('message').textContent = `${D.title} saved successfully. ${D.title} no: ${doc._id}`;
  } catch (error) {
    showError($('message'), error, fields, lines);
  } finally {
    $('saveButton').disabled = false;
  }
});

$('deleteButton').addEventListener('click', async () => {
  if (!confirm(`Delete this ${type} and all its lines? This cannot be undone.`)) return;
  try {
    await api(`${D.path}/${doc._id}`, { method: 'DELETE' });
    leaving = true;
    location.replace(D.list);
  } catch (error) {
    showError($('message'), error);
  }
});

window.addEventListener('beforeunload', (event) => {
  if (!leaving && fields && canEdit() && (fields.changed() || lines.changed())) event.preventDefault();
});

async function start() {
  user = await startPage(D.list);
  if (!user) return;
  $('back').href = D.list;
  fillList('costHeads', COST_HEADS);
  fillList('sampleTypes', SAMPLE_TYPES);
  const id = query.get('id');
  const [parent, parentPath] = D.parent;
  if (!id && !canEdit()) throw new Error(`Your role cannot add ${type}s.`);
  if (canEdit()) parents = await api(parentPath);
  doc = id ? await api(`${D.path}/${encodeURIComponent(id)}`) : { ...D.start(), [parent]: query.get(parent) ?? '', lines: [] };
  draw();
}

start().catch((error) => showError($('message'), error));
