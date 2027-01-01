// Inputs for the requirement and tech pack pages: single fields, and tables with lines.
import { el } from './api.js';

const DAY = (v) => (v ? String(v).slice(0, 10) : '');
// a linked record comes as { _id, name }
const plain = (v) => (v && typeof v === 'object' ? v._id : v);

// today on this computer, as 2027-01-31
export function todayText() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

// options: array of texts, or of { _id, name }. The saved value is always shown, also when it is no longer in the list.
// none: text of the empty choice
function select({ options, none = '' }, value, attributes) {
  const list = options.map((o) => (typeof o === 'object' ? [String(o._id), o.name] : [o, o]));
  const now = String(plain(value) ?? '');
  if (now && !list.some(([v]) => v === now)) list.push([now, value.name ?? now]);
  const node = el('select', attributes, el('option', { value: '', text: none }), ...list.map(([v, text]) => el('option', { value: v, text })));
  node.value = now;
  return node;
}

// o: { type, max, options, none, list (id of a datalist), placeholder, step }
export function control(o, value, attributes) {
  if (o.options) return select(o, value, attributes);
  const more = { ...attributes, autocomplete: 'off' };
  if (o.max) more.maxlength = String(o.max);
  if (o.list) more.list = o.list;
  if (o.placeholder) more.placeholder = o.placeholder;
  if (o.type === 'number') Object.assign(more, { min: '0', step: 'any', inputmode: 'decimal' });
  const node = o.area ? el('textarea', { ...more, rows: '2' }) : el('input', { ...more, type: o.type ?? 'text' });
  node.value = o.type === 'date' ? DAY(value) : value ?? '';
  return node;
}

// ---------- single fields ----------
// fields: [name, label, options]. Draws them in box and returns { values, changed, mark }.
export function fieldSet(box, fields, record, canEdit) {
  box.replaceChildren(...fields.map(([name, label, o]) => el('div', { className: o.wide ? 'field wide' : 'field' },
    el('label', { for: `f-${name}`, text: o.required ? `${label} *` : label }),
    control(o, record[name], { id: `f-${name}`, name }))));
  box.disabled = !canEdit;
  const input = (name) => box.querySelector(`[name="${name}"]`);
  const values = () => Object.fromEntries(fields.map(([name]) => [name, input(name).value]));
  const opened = JSON.stringify(values());
  return {
    input,
    values,
    changed: () => JSON.stringify(values()) !== opened,
    controls: () => [...box.querySelectorAll('input, select, textarea')],
    mark: (path) => input(path),
  };
}

// ---------- lines ----------
// columns: [name, heading, options]; options.calc(values) shows a calculated value instead of an input (options.text: it is words, not a number).
// Options of the grid: lines, canEdit, canDelete (saved lines), defaults (for a new line; or a function that gets its index), extra(line) for a last cell,
// onInput(name, cells) runs after typing and may change other cells of the line.
export function lineGrid(box, name, columns, { lines, canEdit, canDelete, defaults = {}, extra, onInput }) {
  const body = el('tbody');
  const none = el('p', { className: 'muted', text: 'No lines yet.' });
  const rows = [];
  const inputs = columns.filter(([, , o]) => !o.calc);

  const valuesOf = (row) => Object.fromEntries(inputs.map(([n]) => [n, row.cells[n].value]));
  // a new line with nothing but its default values is not a line
  const isEmpty = (row) => !row.id && inputs.every(([n]) => !row.cells[n].value.trim() || row.cells[n].value === (row.start[n] ?? ''));
  const filled = () => rows.filter((row) => !isEmpty(row));
  const values = () => filled().map((row) => ({ _id: row.id, ...valuesOf(row) }));
  const number = () => {
    rows.forEach((row, i) => { row.no.textContent = i + 1; });
    none.hidden = rows.length > 0;
  };

  function add(line = {}) {
    const start = typeof defaults === 'function' ? defaults(rows.length) : defaults;
    const row = { id: line._id, start, cells: {}, no: el('td', { className: 'row-no muted' }) };
    const calcs = [];
    const cells = columns.map(([n, heading, o]) => {
      if (o.calc) {
        const cell = el('td', { className: o.text ? 'calc' : 'number calc' });
        calcs.push(() => { cell.textContent = o.calc(valuesOf(row)); });
        return cell;
      }
      row.cells[n] = control(o, line[n] ?? (line._id ? '' : start[n]), { 'aria-label': heading, className: o.width ? `w-${o.width}` : '' });
      row.cells[n].disabled = !canEdit;
      return el('td', {}, row.cells[n]);
    });
    const last = el('td');
    if (canEdit && (!line._id || canDelete)) {
      const remove = el('button', { className: 'icon-button', type: 'button', text: 'Remove' });
      remove.addEventListener('click', () => {
        rows.splice(rows.indexOf(row), 1);
        row.node.remove();
        number();
      });
      last.append(remove);
    }
    row.node = el('tr', {}, row.no, ...cells, ...(extra ? [el('td', { className: 'calc' }, ...extra(line))] : []), last);
    const calculate = () => calcs.forEach((c) => c());
    row.node.addEventListener('input', (event) => {
      onInput?.(inputs.find(([n]) => row.cells[n] === event.target)?.[0], row.cells);
      calculate();
    });
    calculate();
    rows.push(row);
    body.append(row.node);
    number();
    return row;
  }

  lines.forEach((line) => add(line));
  const head = [el('th', { text: '#' }), ...columns.map(([, text, o]) => el('th', { text: o.required ? `${text} *` : text, className: o.type === 'number' || (o.calc && !o.text) ? 'number' : '' })),
    ...(extra ? [el('th', { text: extra.heading })] : []), el('th')];
  const parts = [el('div', { className: 'table-scroll' }, el('table', { className: 'grid' }, el('thead', {}, el('tr', {}, ...head)), body)), none];
  if (canEdit) {
    const button = el('button', { className: 'button button-plain', type: 'button', text: 'Add line' });
    button.addEventListener('click', () => add().node.querySelector('input, select').focus());
    parts.push(button);
  }
  box.replaceChildren(...parts);
  const opened = JSON.stringify(values());

  return {
    add,
    // takes away the lines nobody filled in and adds new ones until there are count lines
    refill(count) {
      for (const row of rows.filter(isEmpty)) {
        rows.splice(rows.indexOf(row), 1);
        row.node.remove();
      }
      while (rows.length < count) add();
      number();
    },
    values,
    changed: () => JSON.stringify(values()) !== opened,
    controls: () => rows.flatMap((r) => Object.values(r.cells)),
    // path from the server, e.g. "fabrics.0.gsm"; line numbers count filled lines only
    mark(path) {
      const [list, index, field] = path.split('.');
      return list === name ? filled()[Number(index)]?.cells[field] : undefined;
    },
  };
}

// ---------- messages ----------
// Shows an error of the server and marks the inputs it is about.
export function showError(message, error, ...forms) {
  if (error.status === 401) {
    location.replace('index.html');
    return;
  }
  message.classList.remove('success');
  message.textContent = error.message;
  const wrong = (error.fields ?? []).map((path) => forms.map((f) => f.mark(path)).find(Boolean)).filter(Boolean);
  wrong.forEach((c) => c.setAttribute('aria-invalid', 'true'));
  wrong[0]?.focus();
}

// Clears old marks; false when a number or date field holds something the browser cannot read.
export function ready(message, ...forms) {
  const controls = forms.flatMap((f) => f.controls());
  controls.forEach((c) => c.removeAttribute('aria-invalid'));
  message.textContent = '';
  const bad = controls.find((c) => c.validity.badInput);
  if (!bad) return true;
  message.classList.remove('success');
  message.textContent = 'Please check the marked number or date.';
  bad.setAttribute('aria-invalid', 'true');
  bad.focus();
  return false;
}
