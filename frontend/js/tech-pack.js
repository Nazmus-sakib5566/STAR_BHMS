import { api, el } from './api.js';
import { startPage } from './layout.js';
import { statusBadge } from './badge.js';
import { drawTabBar, makePanels, drawFacts } from './tabs.js';
import { fieldSet, lineGrid, showError, ready, todayText } from './forms.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const SIZES = ['xs', 's', 'm', 'l', 'xl', 'xxl'];
const POINTS = [
  'Body length from HPS', 'Chest width 1" below armhole', 'Waist width', 'Bottom hem width', 'Shoulder width', 'Across front',
  'Across back', 'Sleeve length from shoulder', 'Sleeve opening', 'Armhole straight', 'Neck width', 'Front neck drop',
  'Back neck drop', 'Hip width', 'Inseam', 'Outseam', 'Thigh width', 'Leg opening', 'Front rise', 'Back rise', 'Hood height',
  'Hood width', 'Pocket placement from HPS', 'Collar height',
];

const date = (v) => new Date(v).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const may = (module) => ['EDIT', 'FULL'].includes(user.access[module]);

let user;
let doc;
const choices = { requirements: [], suppliers: [], factories: [] };
const forms = {}; // the open form of every tab
let requirement = null; // for a new tech pack: where its first values come from
let leaving = false;

// same rule as the server (utils/cost.js)
function perPiece(text) {
  const number = Number(/^\s*([\d.]+)/.exec(text)?.[1]);
  return /dzn|doz/i.test(text) ? number / 12 : number;
}
const lineCost = (quantity) => (v) => {
  const cost = perPiece(v[quantity]) * Number(v.unitPrice);
  return cost > 0 ? cost.toFixed(4) : '-';
};

function daysLeft(v) {
  if (!v.deadline) return '-';
  const days = Math.round((new Date(v.deadline) - new Date(todayText())) / 86400000);
  if (days < 0) return `Closed (${-days} days ago)`;
  return days ? `${days} day(s) left` : 'Due today';
}

// ---------- tabs ----------
const number = { type: 'number', required: true };
const SUPPLIER = () => ['supplier', 'Supplier', { options: choices.suppliers, width: 'm' }];

const TABS = {
  details: { title: 'Details', module: 'TECH_PACKS', locked: () => doc._id && doc.status !== 'Draft' },
  measurements: {
    title: 'Measurements',
    module: 'TECH_PACK_SPECS',
    defaults: { unit: 'CM' },
    columns: () => [
      ['code', 'Code', { max: 10, width: 's', placeholder: 'auto' }],
      ['point', 'Point of measure', { max: 100, list: 'points', width: 'l', required: true }],
      ['unit', 'Unit', { options: ['CM', 'INCH'], required: true }],
      ['tolerance', 'Tol. +/-', { ...number, width: 's' }],
      ...SIZES.map((s) => [s, s.toUpperCase(), { type: 'number', width: 's' }]),
    ],
  },
  fabrics: {
    title: 'Fabrics',
    module: 'FABRICS',
    columns: () => [
      SUPPLIER(),
      ['fabricType', 'Fabric type', { max: 50, width: 'm', required: true }],
      ['gsm', 'GSM', number],
      ['colour', 'Colour', { max: 50, width: 'm', required: true }],
      ['consumption', 'Consumption', { max: 50, width: 'm', required: true, placeholder: '1.60 Yards/Pc' }],
      ['unitPrice', 'Unit price', number],
      ['cost', 'Cost / pc', { calc: lineCost('consumption') }],
    ],
  },
  accessories: {
    title: 'Accessories',
    module: 'ACCESSORIES',
    columns: () => [
      SUPPLIER(),
      ['itemName', 'Item', { max: 50, width: 'm', required: true }],
      ['specification', 'Specification', { max: 50, width: 'm', required: true }],
      ['quantityPerPiece', 'Qty / pc', { max: 50, width: 'm', required: true, placeholder: '6 Pc' }],
      ['unitPrice', 'Unit price', number],
      ['cost', 'Cost / pc', { calc: lineCost('quantityPerPiece') }],
    ],
  },
  inquiries: {
    title: 'Inquiries',
    module: 'INQUIRIES',
    openWhenApproved: true,
    defaults: { inquiryDate: todayText() },
    columns: () => [
      ['factory', 'Factory', { options: choices.factories, width: 'l', required: true }],
      ['inquiryDate', 'Inquiry date', { type: 'date', width: 'm', required: true }],
      ['deadline', 'Deadline', { type: 'date', width: 'm', required: true }],
      ['left', 'Time left', { calc: daysLeft }],
    ],
  },
  history: { title: 'History' },
};
let tab = Object.hasOwn(TABS, query.get('part') ?? '') ? query.get('part') : 'details';

const isLocked = (name) => (TABS[name].locked ? TABS[name].locked() : doc.status === 'Approved' && !TABS[name].openWhenApproved);
const canEdit = (name) => may(TABS[name].module) && !isLocked(name);
const changedTabs = () => Object.keys(forms).filter((name) => canEdit(name) && forms[name].changed());

function say(text, good = true) {
  $('message').classList.toggle('success', good);
  $('message').textContent = text;
}

function drawTabs() {
  const titles = Object.fromEntries(Object.entries(TABS).map(([name, { title }]) => [name, title]));
  const shown = Object.keys(TABS).filter((name) => doc._id || name === 'details');
  const counts = Object.fromEntries(shown.map((name) => [name, doc[name]?.length]));
  drawTabBar(titles, shown, counts, tab, (name) => {
    tab = name;
    drawTabs();
  });
}

function drawDetails(box) {
  const isNew = !doc._id;
  const list = el('fieldset', { className: 'fields three' });
  box.append(list);
  const form = fieldSet(list, [
    ...(isNew ? [['requirement', 'Requirement', { options: choices.requirements, required: true }]] : []),
    ['styleCode', 'Style code', { max: 50, list: 'styles', required: true }],
    ['description', 'Garment description', { max: 50, required: true }],
    ['createdDate', 'Created date', { type: 'date', required: true }],
    ['season', 'Season', { max: 20, placeholder: 'SS-27' }],
    ['fit', 'Fit', { max: 30 }],
    ['baseSize', 'Base size', { max: 10, placeholder: 'M' }],
    ['sizeRange', 'Size range', { max: 50 }],
    ['colorways', 'Colorways', { max: 200 }],
    ['printWash', 'Print / wash', { max: 200 }],
    ['labelPacking', 'Labels / packing', { max: 250, area: true, wide: true }],
    ['remarks', 'Remarks', { max: 250, area: true, wide: true }],
  ], doc, canEdit('details'));
  if (isNew) {
    form.input('requirement').addEventListener('change', () => useRequirement(form).catch((e) => showError($('message'), e)));
    form.input('styleCode').addEventListener('change', () => useStyle(form));
  }
  return form;
}

function drawHistory(box) {
  const rows = [...doc.revisions].reverse().map((r) => el('tr', {},
    el('td', { text: `v${r.version}` }), el('td', {}, statusBadge(r.status)),
    el('td', { text: new Date(r.date).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) }),
    el('td', { text: r.changedBy ?? '-' }), el('td', { className: 'wrap', text: r.note ?? '' })));
  box.append(el('div', { className: 'table-scroll' }, el('table', {},
    el('thead', {}, el('tr', {}, ...['Version', 'Status', 'Date', 'By', 'Note'].map((text) => el('th', { text })))),
    el('tbody', {}, ...rows))));
}

function drawPanel(name) {
  const box = $(`panel-${name}`);
  box.replaceChildren();
  if (name === 'history') {
    drawHistory(box);
    return;
  }
  if (isLocked(name)) {
    box.append(el('p', { className: 'muted', text: `This tech pack is ${doc.status}, so this part is locked. Press Revise to change it.` }));
  }
  if (name === 'details') {
    forms[name] = drawDetails(box);
  } else {
    const grid = el('div');
    box.append(grid);
    forms[name] = lineGrid(grid, name, TABS[name].columns(), {
      lines: doc[name], canEdit: canEdit(name), canDelete: user.access[TABS[name].module] === 'FULL', defaults: TABS[name].defaults,
    });
  }
  if (!canEdit(name)) return;
  const save = el('button', { className: 'button', type: 'button', text: 'Save' });
  save.addEventListener('click', () => saveTab(name, save));
  const actions = el('div', { className: 'actions' }, save);
  if (name === 'measurements' && !doc.measurements.length) addCopy(actions);
  box.append(actions);
}

// ---------- page ----------
function drawHead() {
  $('title').textContent = doc._id ? `Tech pack ${doc.styleCode}` : 'New tech pack';
  document.title = `${$('title').textContent} - STAR Buying House`;
  $('status').replaceChildren(...(doc._id ? [statusBadge(doc.status)] : []));
  if (!doc._id) return;
  const r = doc.requirement;
  const facts = [
    ['Version', String(doc.version)],
    ['Requirement', el('a', { className: 'link', href: `requirement.html?id=${r._id}`, text: String(r._id) })],
    ['Buyer', r.buyer?.name ?? '-'],
    ['Shipment', r.shipmentDate ? date(r.shipmentDate) : '-'],
    ['Material cost / pc', doc.cost ? doc.cost.toFixed(4) : '-'],
    ...(doc.sentDate ? [['Sent', date(doc.sentDate)]] : []),
    ...(doc.approvedDate ? [['Approved', `${date(doc.approvedDate)} by ${doc.approvedBy}`]] : []),
  ];
  drawFacts(facts);

  const buttons = [];
  if (may('TECH_PACKS')) {
    for (const [name, a] of Object.entries(ACTIONS).filter(([, x]) => x.when.includes(doc.status))) {
      const button = el('button', { className: a.main ? 'button' : 'button button-plain', type: 'button', text: a.button });
      button.addEventListener('click', () => askNote(name));
      buttons.push(button);
    }
  }
  if (user.access.TECH_PACKS === 'FULL' && doc.status === 'Draft') {
    const button = el('button', { className: 'button button-danger', type: 'button', text: 'Delete' });
    button.addEventListener('click', remove);
    buttons.push(button);
  }
  // next step: the quotation is made from the requirement
  if (doc.status === 'Approved' && may('QUOTATIONS')) {
    buttons.push(el('a', { className: 'button', href: `requirement.html?id=${r._id}`, text: 'Next: requirement and quotation' }));
  }
  $('workflow').replaceChildren(...buttons);
  $('workflow').hidden = !buttons.length;
}

// keep: tabs with unsaved changes, they stay as they are
function draw(keep = []) {
  drawHead();
  for (const name of Object.keys(TABS)) {
    if (!keep.includes(name) && (doc._id || name === 'details')) drawPanel(name);
  }
  drawTabs();
  $('body').hidden = false;
}

async function saveTab(name, button) {
  if (!ready($('message'), forms[name])) return;
  button.disabled = true;
  try {
    const isNew = !doc._id;
    const values = forms[name].values();
    const body = name === 'details' ? { ...values, __v: doc.__v } : { lines: values, __v: doc.__v };
    const path = isNew ? '/tech-packs' : `/tech-packs/${doc._id}${name === 'details' ? '' : `/${name}`}`;
    const others = changedTabs().filter((t) => t !== name);
    doc = await api(path, { method: isNew ? 'POST' : 'PUT', body });
    history.replaceState(null, '', `?id=${doc._id}`);
    draw(others);
    say(isNew ? 'Tech pack created. Now fill in the measurements, fabrics and accessories, then send and approve it.' : `${TABS[name].title} saved successfully.`);
  } catch (error) {
    showError($('message'), error, forms[name]);
  } finally {
    button.disabled = false;
  }
}

async function remove() {
  if (!confirm(`Delete tech pack ${doc.styleCode}? This cannot be undone.`)) return;
  try {
    await api(`/tech-packs/${doc._id}`, { method: 'DELETE' });
    leaving = true;
    location.replace('records.html?type=tech-packs');
  } catch (error) {
    showError($('message'), error);
  }
}

// ---------- copy a measurement chart ----------
async function addCopy(actions) {
  const list = await api('/tech-packs/with-measurements').catch(() => []);
  if (!list.length) return;
  const select = el('select', { 'aria-label': 'Copy the chart of' }, el('option', { value: '', text: 'Copy the chart of...' }),
    ...list.map((t) => el('option', { value: String(t._id), text: t.name })));
  const box = el('div', { className: 'field' }, select);
  select.addEventListener('change', async () => {
    if (!select.value) return;
    if (forms.measurements.changed()) {
      say('Copy works only into an empty chart. This one already has lines.', false);
      select.value = '';
      return;
    }
    try {
      const source = await api(`/tech-packs/${select.value}`);
      source.measurements.forEach(({ _id, ...line }) => forms.measurements.add(line));
      box.remove();
      say('Chart copied. Change what is different for this style, then press Save.');
    } catch (error) {
      showError($('message'), error);
    }
  });
  actions.append(box);
}

// ---------- work flow ----------
const ACTIONS = {
  send: { button: 'Send to factory', main: true, when: ['Draft'], label: 'Note (not required)', done: 'Tech pack sent to factory.' },
  approve: { button: 'Approve', main: true, when: ['Sent to Factory'], label: 'Note (not required)', done: 'Tech pack approved.' },
  comments: { button: 'Comments', when: ['Sent to Factory'], label: 'Comments of the factory / buyer *', done: 'Comments saved.' },
  revise: {
    button: 'Revise', when: ['Sent to Factory', 'Comments', 'Approved'], label: 'What changes in the new version? *', done: 'New version started as Draft.',
  },
};
let action;

function askNote(name) {
  if (changedTabs().length) {
    say(`Please save your changes first: ${changedTabs().map((t) => TABS[t].title).join(', ')}.`, false);
    return;
  }
  action = name;
  $('noteTitle').textContent = `${ACTIONS[name].button}: ${doc.styleCode}, version ${doc.version}`;
  $('noteLabel').textContent = ACTIONS[name].label;
  $('noteSave').textContent = ACTIONS[name].button;
  $('note').value = '';
  $('noteMessage').textContent = '';
  $('noteDialog').showModal();
  $('note').focus();
}

$('noteCancel').addEventListener('click', () => $('noteDialog').close());
$('noteForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('noteSave').disabled = true;
  try {
    doc = await api(`/tech-packs/${doc._id}/${action}`, { method: 'POST', body: { note: $('note').value, __v: doc.__v } });
    $('noteDialog').close();
    draw();
    say(ACTIONS[action].done);
  } catch (error) {
    showError($('noteMessage'), error);
  } finally {
    $('noteSave').disabled = false;
  }
});

// ---------- new tech pack: first values from the requirement ----------
function setIfEmpty(form, name, value, max) {
  if (!form.input(name).value && value) form.input(name).value = String(value).slice(0, max);
}

async function useRequirement(form) {
  const no = form.input('requirement').value;
  requirement = no ? await api(`/requirements/${no}`) : null;
  const made = new Set(requirement?.techPacks.map((t) => t.styleCode.toUpperCase()));
  const styles = (requirement?.lines ?? []).map((l) => l.styleNo).filter((s) => !made.has(s.toUpperCase()));
  $('styles').replaceChildren(...styles.map((s) => el('option', { value: s })));
  if (requirement?.shipmentDate) {
    // January to June is Spring/Summer, July to December is Autumn/Winter
    const [year, month] = requirement.shipmentDate.split('-');
    setIfEmpty(form, 'season', `${Number(month) <= 6 ? 'SS' : 'AW'}-${year.slice(2)}`, 20);
  }
  if (styles.length === 1) setIfEmpty(form, 'styleCode', styles[0], 50);
  useStyle(form);
}

function useStyle(form) {
  const style = form.input('styleCode').value.trim().toUpperCase();
  const line = requirement?.lines.find((l) => l.styleNo.toUpperCase() === style);
  if (!line) return;
  setIfEmpty(form, 'description', line.product?.name, 50);
  setIfEmpty(form, 'sizeRange', line.sizeRatio, 50);
  setIfEmpty(form, 'colorways', line.colours, 200);
}

// ---------- start ----------
window.addEventListener('beforeunload', (event) => {
  if (!leaving && doc && changedTabs().length) event.preventDefault();
});

async function start() {
  const id = query.get('id');
  const part = ['details', 'history'].includes(tab) ? '' : `&part=${tab}`;
  user = await startPage(`records.html?type=tech-packs${id ? part : ''}`);
  if (!user) return;
  makePanels(TABS);
  $('points').replaceChildren(...POINTS.map((p) => el('option', { value: p })));

  const options = (module, needed, path) => (may(needed) && user.access[module] !== 'NONE' ? api(path) : []);
  const [suppliers, factories] = await Promise.all([
    options('SUPPLIERS', 'FABRICS', '/suppliers/options'), options('FACTORIES', 'INQUIRIES', '/factories/options'),
  ]);
  choices.suppliers = suppliers;
  choices.factories = factories.filter((f) => f.status === 'Active');

  if (id) {
    doc = await api(`/tech-packs/${encodeURIComponent(id)}`);
    draw();
    return;
  }
  if (!may('TECH_PACKS')) throw new Error('Your role cannot add tech packs.');
  tab = 'details';
  choices.requirements = await api('/requirements/options');
  doc = { createdDate: todayText(), requirement: query.get('requirement') ?? '', styleCode: query.get('style') ?? '' };
  draw();
  if (doc.requirement) await useRequirement(forms.details);
}

start().catch((error) => showError($('message'), error));
