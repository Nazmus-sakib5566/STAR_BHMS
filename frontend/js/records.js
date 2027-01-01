import { api, el } from './api.js';
import { startPage } from './layout.js';
import { statusBadge } from './badge.js';
import { SCREENS } from './screens.js';

const $ = (id) => document.getElementById(id);
const type = new URLSearchParams(location.search).get('type');
const screen = Object.hasOwn(SCREENS, type) ? SCREENS[type] : null;
const part = Object.hasOwn(screen?.parts ?? {}, new URLSearchParams(location.search).get('part'))
  ? new URLSearchParams(location.search).get('part') : '';
const capital = (s) => s[0].toUpperCase() + s.slice(1);

let level = 'NONE';
let page = 1;
let search = '';
let current = null; // the record open in the dialog, null for a new one
let opened = ''; // form content when it was opened, to notice unsaved changes

const canEdit = () => level === 'EDIT' || level === 'FULL';

function say(text, good = false) {
  $('message').textContent = text;
  $('message').classList.toggle('success', good);
}

// true when the login has ended and the login page is being opened
function loggedOut(error) {
  if (error.status === 401) location.replace('index.html');
  return error.status === 401;
}

// ---------- list ----------
function cell(record, [field, , kind]) {
  const value = record[field];
  if (typeof kind === 'function') return el('td', { text: kind(value) });
  if (kind === 'status') return el('td', {}, statusBadge(value));
  if (kind === 'money') return el('td', { className: 'number', text: value ? value.toFixed(4) : '-' });
  if (kind === 'number') return el('td', { className: 'number', text: value == null ? '-' : value.toLocaleString('en-US') });
  return el('td', { className: 'wrap', text: value ?? '-' });
}

function row(record) {
  const [first, ...others] = screen.columns;
  const text = record[first[0]];
  const open = screen.page
    ? el('a', { className: 'link', text, href: `${screen.page}${screen.page.includes('?') ? '&' : '?'}id=${record._id}${part && `&part=${part}`}` })
    : el('button', { className: 'link', type: 'button', text });
  if (!screen.page) open.addEventListener('click', () => openDialog(record));
  return el('tr', {}, el('td', { className: 'wrap' }, open), ...others.map((c) => cell(record, c)));
}

async function load() {
  try {
    const list = await api(`/${type}?${new URLSearchParams({ search, page })}`);
    page = list.page;
    const empty = search ? `Nothing found for "${search}".` : `No ${screen.title.toLowerCase()} yet.`;
    $('rows').replaceChildren(...(list.items.length
      ? list.items.map(row)
      : [el('tr', {}, el('td', { className: 'muted', text: empty, colspan: String(screen.columns.length) }))]));
    $('count').textContent = `${list.total.toLocaleString('en-US')} ${search ? 'found' : 'in total'}`;
    $('pager').hidden = list.pages === 1;
    $('pageText').textContent = `Page ${list.page} of ${list.pages}`;
    $('previousButton').disabled = list.page === 1;
    $('nextButton').disabled = list.page === list.pages;
  } catch (error) {
    if (!loggedOut(error)) say(error.message);
  }
}

function find(text) {
  search = text.trim();
  page = 1;
  say('');
  return load();
}

// ---------- form ----------
function input([name, label, o], record) {
  const common = { id: `f-${name}`, name };
  if (o.max) common.maxlength = String(o.max);
  let control;
  if (o.select) {
    control = el('select', common, ...o.select.map((v) => el('option', { value: v, text: v.replace('_', ' ') })));
  } else if (o.area) {
    control = el('textarea', { ...common, rows: '3' });
  } else {
    control = el('input', { ...common, type: o.type ?? 'text', autocomplete: o.type === 'password' ? 'new-password' : 'off' });
    if (o.type === 'number') { control.min = '1'; control.step = 'any'; }
  }
  control.value = record?.[name] ?? o.value ?? '';
  const needed = o.required || (o.type === 'password' && !record);
  const box = el('div', { className: o.wide ? 'field wide' : 'field' },
    el('label', { for: common.id, text: needed ? `${label} *` : label }), control);
  const hint = (record && o.editHint) || o.hint;
  if (hint && canEdit()) {
    control.setAttribute('aria-describedby', `h-${name}`);
    box.append(el('small', { className: 'muted', id: `h-${name}`, text: hint }));
  }
  return box;
}

const values = () => Object.fromEntries(screen.fields.map(([name]) => [name, $(`f-${name}`).value]));
const changed = () => canEdit() && JSON.stringify(values()) !== opened;

function openDialog(record) {
  current = record;
  say('');
  $('formMessage').textContent = '';
  $('dialogTitle').textContent = record ? `${capital(screen.one)}: ${record[screen.columns[0][0]]}` : `New ${screen.one}`;
  $('fields').replaceChildren(...screen.fields.map((f) => input(f, record)));
  $('fields').disabled = !canEdit();
  $('saveButton').hidden = !canEdit();
  $('deleteButton').hidden = !record || level !== 'FULL';
  opened = JSON.stringify(values());
  $('dialog').showModal();
  (canEdit() ? $('fields').querySelector('input') : $('closeButton')).focus();
}

function closeDialog() {
  if (!changed() || confirm('Close without saving your changes?')) $('dialog').close();
}

function showProblem(error) {
  if (loggedOut(error)) return;
  $('formMessage').textContent = error.message;
  for (const name of error.fields ?? []) $(`f-${name}`)?.setAttribute('aria-invalid', 'true');
  $('fields').querySelector('[aria-invalid]')?.focus();
}

async function send(action, done) {
  const buttons = [$('saveButton'), $('deleteButton')];
  $('formMessage').textContent = '';
  for (const c of $('fields').querySelectorAll('[aria-invalid]')) c.removeAttribute('aria-invalid');
  buttons.forEach((b) => { b.disabled = true; });
  try {
    await action();
    $('dialog').close();
    await load();
    say(done, true);
  } catch (error) {
    showProblem(error);
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

const url = () => (current ? `/${type}/${current._id}` : `/${type}`);

$('recordForm').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!canEdit()) return;
  if ([...$('fields').elements].some((c) => c.validity?.badInput)) {
    $('formMessage').textContent = 'Please type numbers only in the number field.';
    return;
  }
  send(() => api(url(), { method: current ? 'PUT' : 'POST', body: values() }), `${capital(screen.one)} saved successfully.`);
});
$('deleteButton').addEventListener('click', () => {
  if (confirm(`Delete this ${screen.one}? This cannot be undone.`)) {
    send(() => api(url(), { method: 'DELETE' }), 'Deleted successfully.');
  }
});
$('closeButton').addEventListener('click', closeDialog);
$('dialog').addEventListener('cancel', (event) => { // Esc key
  event.preventDefault();
  closeDialog();
});

$('newButton').addEventListener('click', () => {
  if (screen.page) location.href = screen.page;
  else openDialog(null);
});
$('searchForm').addEventListener('submit', (event) => {
  event.preventDefault();
  find($('search').value);
});
$('showAllButton').addEventListener('click', () => {
  $('search').value = '';
  find('');
});
$('previousButton').addEventListener('click', () => { page -= 1; load(); });
$('nextButton').addEventListener('click', () => { page += 1; load(); });

// ---------- start ----------
async function start() {
  if (!screen) {
    location.replace('dashboard.html');
    return;
  }
  const title = part ? screen.parts[part] : screen.title;
  document.title = `${title} - STAR Buying House`;
  $('title').textContent = title;
  if (part) say(`Choose ${screen.choose} to open its ${title}.`, true);
  $('search').placeholder = screen.searchHint;
  $('newButton').textContent = `New ${screen.one}`;
  const user = await startPage();
  if (!user) return;
  level = user.access[screen.module];
  $('head').replaceChildren(...screen.columns.map(([, text, kind]) =>
    el('th', { text, scope: 'col', className: ['number', 'money'].includes(kind) ? 'number' : '' })));
  $('newButton').hidden = !canEdit() || Boolean(part);
  await load();
}

start().catch((error) => say(error.message));
