import { HttpError } from './errors.js';

const isBlank = (v) => v == null || (typeof v === 'string' && !v.trim());

// Only the known fields are taken from the request; an emptied field is removed from the record.
export function fill(doc, fields, body) {
  for (const field of fields) doc.set(field, isBlank(body?.[field]) ? undefined : body[field]);
}

export async function findById(Model, id) {
  const doc = /^\d{1,15}$/.test(id) ? await Model.findById(Number(id)) : null;
  if (!doc) throw new HttpError(404, 'This record no longer exists. It may have been deleted by someone else.');
  return doc;
}

// Puts the lines of the request in the document. Empty lines are dropped, saved lines keep their _id.
// As in the Forms, only FULL access (the administrator) may take away a line that was saved before.
export function fillLines(doc, list, fields, lines, level) {
  if (!Array.isArray(lines) || lines.length > 300) throw new HttpError(400, 'The lines are not valid.');
  const saved = new Set(doc[list].map((l) => String(l._id)));
  const next = [];
  for (const line of lines) {
    const values = Object.fromEntries(fields.filter((f) => !isBlank(line?.[f])).map((f) => [f, line[f]]));
    if (!Object.keys(values).length) continue;
    if (saved.delete(String(line._id))) values._id = line._id;
    next.push(values);
  }
  if (saved.size && level !== 'FULL') throw new HttpError(403, 'Only the administrator can delete lines that were saved.');
  doc.set(list, next);
}

// Stops when a factory that is chosen now is not active; an older choice stays valid.
export function mustBeActive(factory, before, path) {
  if (factory.status !== 'Active' && before !== factory._id) {
    throw new HttpError(400, `Factory ${factory.name} is Inactive. Please choose an active factory.`, [path]);
  }
}

// Checks that every number points to an existing record, and returns those records by number.
// entries: [[number, path of the input], ...]
export async function findAll(Model, label, entries, select = '_id') {
  const used = entries.filter(([id]) => id != null);
  const docs = await Model.find({ _id: { $in: used.map(([id]) => id) } }).select(select).lean();
  const byId = new Map(docs.map((d) => [d._id, d]));
  const missing = used.find(([id]) => !byId.has(id));
  if (missing) throw new HttpError(400, `${label} ${missing[0]} does not exist. Please choose one from the list.`, [missing[1]]);
  return byId;
}
