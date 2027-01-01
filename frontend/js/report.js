// The seven reports (?name=) and the single prints (?document=requirement|shipments|payments&id=).
import { api, el } from './api.js';
import { startPage } from './layout.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);

const SHOW = {
  number: (v) => v.toLocaleString('en-US', { maximumFractionDigits: 4 }),
  money: (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  date: (v) => new Date(v).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }),
};
const isNumber = (kind) => kind === 'number' || kind === 'money';
const show = (value, kind) => (value == null || value === '' ? '-' : (SHOW[kind] ?? String)(value));

const cell = (value, kind) => el('td', {
  className: isNumber(kind) ? 'number' : kind === 'date' ? '' : 'wrap', text: show(value, kind),
});

function table({ columns, rows, totals }) {
  const lines = rows.map((r) => el('tr', {}, ...columns.map(([key, , kind]) => cell(r[key], kind))));
  const sums = totals.map((t) => el('tr', {}, ...columns.map(([key, , kind], i) => {
    if (i === 0) return el('td', { text: t.name });
    return t[key] === undefined ? el('td') : cell(t[key], kind);
  })));
  return el('div', { className: 'table-scroll' }, el('table', { className: 'report' },
    el('thead', {}, el('tr', {}, ...columns.map(([, text, kind]) => el('th', { text, className: isNumber(kind) ? 'number' : '' })))),
    el('tbody', {}, ...(lines.length ? lines : [el('tr', {}, el('td', { className: 'muted', text: 'Nothing to show yet.', colspan: String(columns.length) }))])),
    el('tfoot', {}, ...sums)));
}

const section = (s) => el('section', { className: 'panel' },
  ...(s.heading ? [el('h2', { text: s.heading })] : []),
  ...(s.facts ? [el('dl', { className: 'facts' }, ...s.facts.map(([label, value, kind]) =>
    el('div', {}, el('dt', { text: `${label}:` }), el('dd', { text: show(value, kind) }))))] : []),
  table(s));

async function start() {
  if (!await startPage()) return;
  const print = query.get('document');
  const payment = query.get('payment');
  const report = await api(print
    ? `/documents/${encodeURIComponent(print)}/${encodeURIComponent(query.get('id') ?? '')}${payment ? `?payment=${encodeURIComponent(payment)}` : ''}`
    : `/reports/${encodeURIComponent(query.get('name') ?? '')}`);
  const sections = report.sections ?? [report];
  document.title = `${report.title} - STAR Buying House`;
  $('title').textContent = report.title;
  const now = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  $('info').textContent = print ? `Printed: ${now}` : `${report.rows.length} line(s), ${now}`;
  $('sections').replaceChildren(...(sections.length ? sections.map(section) : [el('p', { className: 'muted', text: 'Nothing to show yet.' })]));
  $('printButton').hidden = false;
}

$('printButton').addEventListener('click', () => print());
start().catch((error) => { $('message').textContent = error.message; });
