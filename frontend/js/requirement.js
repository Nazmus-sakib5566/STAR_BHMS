import { api, el } from './api.js';
import { startPage } from './layout.js';
import { statusBadge } from './badge.js';
import { fieldSet, lineGrid, showError, ready, todayText } from './forms.js';

const $ = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get('id');

let user;
let doc;
let fields;
let lines;
let choices = { buyers: [], products: [] };
let leaving = false;
let nextStyle = null; // number of the next free style
let automatic = new Set(); // style inputs that show an automatic number

const level = () => user.access.REQUIREMENTS;
const canEdit = () => ['EDIT', 'FULL'].includes(level());

const techPackOf = (line) => doc.techPacks.find((t) => t.styleCode.toUpperCase() === line.styleNo.trim().toUpperCase());

const openStyle = (line) => doc.openStyles?.find((o) => o.style === line.styleNo.trim().toUpperCase());
const PART_RIGHTS = { measurements: 'TECH_PACK_SPECS', fabrics: 'FABRICS', accessories: 'ACCESSORIES' };

// the tech pack of a saved style, or a link to the next step: make it, then fill in its parts
function techPackCell(line) {
  if (!line._id) return [];
  const techPack = techPackOf(line);
  const part = openStyle(line)?.part;
  if (techPack && part && ['EDIT', 'FULL'].includes(user.access[PART_RIGHTS[part]])) {
    return [el('a', { className: 'link', href: `tech-pack.html?id=${techPack._id}&part=${part}`, text: `Add ${part}` })];
  }
  if (techPack) return [el('a', { className: 'link', href: `tech-pack.html?id=${techPack._id}`, text: `v${techPack.version} ` }), statusBadge(techPack.status)];
  if (!['EDIT', 'FULL'].includes(user.access.TECH_PACKS)) return ['-'];
  const query = new URLSearchParams({ requirement: doc._id, style: line.styleNo });
  return [el('a', { className: 'link', href: `tech-pack.html?${query}`, text: 'Create tech pack' })];
}
techPackCell.heading = 'Tech pack';

// As in the Forms: a line gets the next free style number as soon as its product is chosen, and it can be typed over.
function proposeStyle(name, cells) {
  const style = cells.styleNo;
  if (name === 'styleNo') automatic.delete(style);
  if (name === 'product' && !cells.product.value && automatic.delete(style)) style.value = '';
  if (name === 'product' && cells.product.value && !style.value.trim()) automatic.add(style);
  numberStyles();
}

function numberStyles() {
  if (nextStyle === null) return;
  const inputs = [...$('lines').querySelectorAll('tbody input')];
  const typed = inputs.filter((i) => !automatic.has(i)).map((i) => Number(/^ST-(\d{1,6})$/i.exec(i.value.trim())?.[1] ?? 0));
  let number = Math.max(nextStyle, ...typed.map((n) => n + 1));
  for (const input of inputs.filter((i) => automatic.has(i))) input.value = `ST-${String(number++).padStart(3, '0')}`;
}

// Automatic numbers are sent empty: the server gives the real one, so two people never get the same number.
function linesToSend() {
  const shown = new Set([...automatic].filter((i) => i.isConnected).map((i) => i.value));
  return lines.values().map((l) => (shown.has(l.styleNo) ? { ...l, styleNo: '' } : l));
}

async function loadNextStyle() {
  automatic = new Set();
  nextStyle = (await api('/requirements/next-style')).number;
}

function draw() {
  $('title').textContent = doc._id ? `Requirement ${doc._id}` : 'New requirement';
  document.title = `${$('title').textContent} - STAR Buying House`;
  const buyers = choices.buyers.map((b) => ({ _id: b._id, name: `${b.name} (${b.company})` }));
  const products = choices.products.map((p) => ({ _id: p._id, name: `${p.name} (${p.category})` }));
  fields = fieldSet($('fields'), [
    ['buyer', 'Buyer', { options: buyers, required: true }],
    ['seasonYear', 'Season year', { type: 'number' }],
    ['requirementDate', 'Requirement date', { type: 'date' }],
    ['shipmentDate', 'Shipment date', { type: 'date' }],
  ], doc, canEdit());
  lines = lineGrid($('lines'), 'lines', [
    ['product', 'Product', { options: products, width: 'l', required: true }],
    ['styleNo', 'Style no', { max: 50, width: 'm', placeholder: 'automatic' }],
    ['quantity', 'Quantity', { type: 'number', required: true }],
    ['targetPrice', 'Target price', { type: 'number', required: true }],
    ['sizeRatio', 'Size ratio', { max: 50, width: 'm', required: true, placeholder: 'S:M:L = 1:2:1' }],
    ['colours', 'Colours', { max: 50, width: 'm', required: true }],
  ], { lines: doc.lines, canEdit: canEdit(), canDelete: level() === 'FULL', extra: techPackCell, onInput: proposeStyle });
  if (!doc._id) lines.add();
  // requirement > tech pack > quotation: the button comes when the tech pack of every style is finished
  const canQuote = doc._id && doc.lines.length && ['EDIT', 'FULL'].includes(user.access.QUOTATIONS);
  const notReady = doc.openStyles ?? [];
  $('wait').hidden = !canQuote || !notReady.length;
  $('wait').textContent = `Before the quotation, finish the tech packs. ${notReady.map((o) => `${o.style}: ${o.problem}`).join(', ')}.`;
  $('next').replaceChildren(...(canQuote && !notReady.length
    ? [el('a', { className: 'button button-plain', href: `document.html?type=quotation&requirement=${doc._id}`, text: 'Create quotation' })] : []),
    ...(doc._id ? [' ', el('a', { className: 'button button-plain', href: `report.html?document=requirement&id=${doc._id}`, target: '_blank', text: 'Print' })] : []));
  $('saveButton').hidden = !canEdit();
  $('deleteButton').hidden = !doc._id || level() !== 'FULL';
  $('form').hidden = false;
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!canEdit() || !ready($('message'), fields, lines)) return;
  $('saveButton').disabled = true;
  try {
    const body = { ...fields.values(), lines: linesToSend(), __v: doc.__v };
    doc = await api(doc._id ? `/requirements/${doc._id}` : '/requirements', { method: doc._id ? 'PUT' : 'POST', body });
    history.replaceState(null, '', `?id=${doc._id}`);
    automatic = new Set();
    draw();
    $('message').classList.add('success');
    $('message').textContent = `Requirement saved successfully. Requirement no: ${doc._id}`;
    await loadNextStyle();
  } catch (error) {
    showError($('message'), error, fields, lines);
  } finally {
    $('saveButton').disabled = false;
  }
});

$('lines').addEventListener('click', numberStyles); // after Remove the numbers close up

$('deleteButton').addEventListener('click', async () => {
  if (!confirm('Delete this requirement and all its lines? This cannot be undone.')) return;
  try {
    await api(`/requirements/${doc._id}`, { method: 'DELETE' });
    leaving = true;
    location.replace('records.html?type=requirements');
  } catch (error) {
    showError($('message'), error);
  }
});

window.addEventListener('beforeunload', (event) => {
  if (!leaving && canEdit() && (fields?.changed() || lines?.changed())) event.preventDefault();
});

async function start() {
  user = await startPage('records.html?type=requirements');
  if (!user) return;
  doc = id
    ? await api(`/requirements/${encodeURIComponent(id)}`)
    : { lines: [], techPacks: [], requirementDate: todayText(), seasonYear: new Date().getFullYear() };
  if (!id && !canEdit()) throw new Error('Your role cannot add requirements.');
  if (canEdit()) {
    const [buyers, products] = await Promise.all([api('/buyers/options'), api('/products/options'), loadNextStyle()]);
    choices = { buyers, products };
  }
  draw();
}

start().catch((error) => showError($('message'), error));
