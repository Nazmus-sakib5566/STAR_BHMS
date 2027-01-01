import { Router } from 'express';
import { requireLogin, requireAccess } from '../middleware/auth.js';
import { accessLevel } from '../config/access.js';
import { HttpError, checkVersion, validateDoc, saveDoc } from '../utils/errors.js';
import { listPage, searchFilter } from '../utils/list.js';
import { fill, fillLines, findAll, findById } from '../utils/documents.js';
import { openStyles, readyForQuotation } from '../utils/ready.js';
import { nextId, nextNumber, peekNumber } from '../models/fields.js';
import { Buyer, Product } from '../models/masters.js';
import { Requirement, TechPack, Quotation } from '../models/orders.js';

const FIELDS = ['buyer', 'requirementDate', 'shipmentDate', 'seasonYear'];
const LINE = ['product', 'styleNo', 'quantity', 'targetPrice', 'sizeRatio', 'colours'];
const STYLE = /^ST-(\d{1,6})$/i;

const may = (level) => [requireLogin, requireAccess('REQUIREMENTS', level)];

const styleText = (n) => `ST-${String(n).padStart(3, '0')}`;

// highest ST- number used so far; typed: styles of the requirement that is being saved
async function highestStyle(typed = []) {
  const styles = [...await Requirement.distinct('lines.styleNo', { 'lines.styleNo': STYLE }),
    ...await TechPack.distinct('styleCode', { styleCode: STYLE }), ...typed];
  return styles.reduce((max, s) => Math.max(max, Number(STYLE.exec(s)?.[1] ?? 0)), 0);
}

async function saveRequirement(doc, req) {
  const hadLines = doc.lines.length > 0;
  fill(doc, FIELDS, req.body);
  fillLines(doc, 'lines', LINE, req.body?.lines ?? [], accessLevel(req.user.role, 'REQUIREMENTS'));
  if (hadLines && !doc.lines.length) throw new HttpError(409, 'The last line cannot be deleted. Delete the whole requirement instead.');

  // a style number that was left empty is given only when the rest is right
  const open = doc.lines.filter((l) => !l.styleNo);
  for (const line of open) line.styleNo = 'auto';
  await validateDoc(doc);
  if (doc.shipmentDate && doc.requirementDate && doc.shipmentDate < doc.requirementDate) {
    throw new HttpError(400, 'Shipment date cannot be before the requirement date.', ['shipmentDate']);
  }
  await findAll(Buyer, 'Buyer', [[doc.buyer, 'buyer']]);
  await findAll(Product, 'Product', doc.lines.map((l, i) => [l.product, `lines.${i}.product`]));
  if (open.length) {
    const highest = await highestStyle(doc.lines.map((l) => l.styleNo));
    for (const line of open) line.styleNo = styleText(await nextNumber('STYLE_NO', highest));
  }
  if (doc.isNew) doc._id = await nextId(Requirement);
  await saveDoc(doc);
}

// the requirement with names, and the tech pack of every style (a style that is ordered again has it from an older requirement)
async function show(doc) {
  await doc.populate([{ path: 'buyer', select: 'name company' }, { path: 'lines.product', select: 'name category' }]);
  const styles = doc.lines.map((l) => l.styleNo.trim().toUpperCase());
  const techPacks = await TechPack.find({ $or: [{ requirement: doc._id }, { styleCode: { $in: styles } }] })
    .select('styleCode version status').sort({ _id: 1 }).lean();
  return { ...doc.toObject(), techPacks, openStyles: await openStyles(doc) };
}

async function usedIn(id) {
  const [techPacks, quotations] = await Promise.all([
    TechPack.countDocuments({ requirement: id }), Quotation.countDocuments({ requirement: id }),
  ]);
  return { techPacks, quotations };
}

// The tech pack and the quotation are made for these styles, so they cannot be changed under them.
async function checkStyles(doc, sent) {
  const key = (style) => String(style ?? '').trim().toUpperCase();
  const quotations = await Quotation.countDocuments({ requirement: doc._id });
  const techPacks = new Set((await TechPack.find({ requirement: doc._id }).select('styleCode').lean()).map((t) => t.styleCode));
  const byId = new Map(doc.lines.map((l) => [String(l._id), l]));
  sent.forEach((line, i) => {
    const old = byId.get(String(line?._id));
    if (!old && quotations && LINE.some((f) => String(line?.[f] ?? '').trim())) {
      throw new HttpError(409, `This requirement already has ${quotations} quotation(s), so no style can be added. Please make a new requirement for it.`, [`lines.${i}.product`]);
    }
    if (old && key(line.styleNo) !== key(old.styleNo) && (quotations || techPacks.has(key(old.styleNo)))) {
      const what = techPacks.has(key(old.styleNo)) ? 'a tech pack' : 'a quotation';
      throw new HttpError(409, `Style ${old.styleNo} already has ${what}, so its style no cannot be changed.`, [`lines.${i}.styleNo`]);
    }
  });
}

export const requirementsRouter = Router();

requirementsRouter.get('/', may('VIEW'), async (req, res) => {
  const filter = searchFilter(req.query.search, ['lines.styleNo']);
  if (filter.$or) {
    const buyers = await Buyer.find(searchFilter(req.query.search, ['name', 'company'])).select('_id').lean();
    filter.$or.push({ buyer: { $in: buyers.map((b) => b._id) } });
    if (/^\d{1,15}$/.test(req.query.search.trim())) filter.$or.push({ _id: Number(req.query.search) });
  }
  const list = await listPage(Requirement, filter, { _id: -1 }, req.query.page, [{ path: 'buyer', select: 'name' }]);
  res.json({
    ...list,
    items: list.items.map((r) => ({
      _id: r._id,
      buyer: r.buyer?.name,
      requirementDate: r.requirementDate,
      shipmentDate: r.shipmentDate,
      seasonYear: r.seasonYear,
      styles: r.lines.map((l) => l.styleNo).join(', '),
      quantity: r.lines.reduce((n, l) => n + l.quantity, 0),
    })),
  });
});

requirementsRouter.get('/options', may('VIEW'), async (req, res) => {
  let all = await Requirement.find().sort({ _id: -1 }).select('buyer lines.styleNo').populate({ path: 'buyer', select: 'name' }).lean();
  if (req.query.ready) all = await readyForQuotation(all); // for a new quotation
  res.json(all.map((r) => ({ _id: r._id, name: `${r._id} - ${r.buyer?.name ?? ''}` })));
});

// the number a new style would get now, to show it before saving
requirementsRouter.get('/next-style', may('EDIT'), async (req, res) => {
  res.json({ number: await peekNumber('STYLE_NO', await highestStyle()) });
});

requirementsRouter.get('/:id', may('VIEW'), async (req, res) => {
  res.json(await show(await findById(Requirement, req.params.id)));
});

requirementsRouter.post('/', may('EDIT'), async (req, res) => {
  const doc = new Requirement({ _id: 0 }); // the real number is given while saving
  await saveRequirement(doc, req);
  res.status(201).json(await show(doc));
});

requirementsRouter.put('/:id', may('EDIT'), async (req, res) => {
  const doc = await findById(Requirement, req.params.id);
  checkVersion(doc, req.body);
  const before = doc.lines.map((l) => String(l._id));
  const sent = new Set((Array.isArray(req.body?.lines) ? req.body.lines : []).map((l) => String(l?._id)));
  if (before.some((id) => !sent.has(id))) {
    const { techPacks, quotations } = await usedIn(doc._id);
    const where = techPacks ? `${techPacks} tech pack(s)` : `${quotations} quotation(s)`;
    if (techPacks + quotations) throw new HttpError(409, `This requirement already has ${where}, so its lines cannot be deleted.`);
  }
  if (Array.isArray(req.body?.lines)) await checkStyles(doc, req.body.lines);
  await saveRequirement(doc, req);
  res.json(await show(doc));
});

requirementsRouter.delete('/:id', may('FULL'), async (req, res) => {
  const doc = await findById(Requirement, req.params.id);
  const { techPacks, quotations } = await usedIn(doc._id);
  if (techPacks + quotations) {
    throw new HttpError(409, `This requirement is used in ${techPacks} tech pack(s) and ${quotations} quotation(s), so it cannot be deleted. Delete those first.`);
  }
  await doc.deleteOne();
  res.json({ message: 'Deleted successfully.' });
});
