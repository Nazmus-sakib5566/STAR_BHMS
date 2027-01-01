import { Router } from 'express';
import { requireLogin, requireAccess } from '../middleware/auth.js';
import { accessLevel } from '../config/access.js';
import { HttpError, checkVersion, validateDoc, saveDoc } from '../utils/errors.js';
import { listPage, searchFilter } from '../utils/list.js';
import { fill, fillLines, findAll, findById } from '../utils/documents.js';
import { requirementsOfBuyer, toRequirement } from '../utils/chain.js';
import { nextId, round2 } from '../models/fields.js';
import { Requirement, TechPack, Quotation, Sample } from '../models/orders.js';

const FIELDS = ['requirement', 'quotationDate', 'validityDate', 'cmPrice', 'commissionPct', 'currency'];
const may = (level) => [requireLogin, requireAccess('QUOTATIONS', level)];

// Every style needs its tech pack first, because the costs come from it. A style code is used once in the whole system,
// so a style that is ordered again uses the tech pack it already has.
async function checkTechPacks(requirement) {
  const styles = [...new Set(requirement.lines.map((l) => l.styleNo.trim().toUpperCase()))];
  const made = await TechPack.distinct('styleCode', { styleCode: { $in: styles } });
  const missing = styles.filter((s) => !made.includes(s));
  if (missing.length) {
    throw new HttpError(409, `Please make the tech pack first. No tech pack yet for style: ${missing.join(', ')}.`, ['requirement']);
  }
}

async function saveQuotation(doc, req) {
  fill(doc, FIELDS, req.body);
  fillLines(doc, 'lines', ['costHead', 'unitCost'], req.body?.lines ?? [], accessLevel(req.user.role, 'QUOTATIONS'));
  await validateDoc(doc);
  if (doc.validityDate && doc.quotationDate && doc.validityDate < doc.quotationDate) {
    throw new HttpError(400, 'Validity date cannot be before the quotation date.', ['validityDate']);
  }
  const requirement = (await findAll(Requirement, 'Requirement', [[doc.requirement, 'requirement']], 'lines')).get(doc.requirement);
  // old quotations stay as they are
  if (doc.isNew || doc.isModified('requirement')) await checkTechPacks(requirement);

  // FOB per piece = (all unit costs + CM) plus the commission; total cost = unit cost x quantity of the requirement
  const quantity = requirement.lines.reduce((n, l) => n + l.quantity, 0) || 1;
  const cost = doc.lines.reduce((n, l) => n + l.unitCost, 0) + (doc.cmPrice ?? 0);
  doc.fobPrice = Math.round(cost * (1 + (doc.commissionPct ?? 0) / 100) * 10000) / 10000;
  for (const line of doc.lines) line.totalCost = round2(line.unitCost * quantity);

  if (doc.isNew) doc._id = await nextId(Quotation);
  await saveDoc(doc);
}

const show = async (doc) => (await doc.populate(toRequirement)).toObject();

export const quotationsRouter = Router();

quotationsRouter.get('/', may('VIEW'), async (req, res) => {
  const filter = searchFilter(req.query.search, ['currency']);
  if (filter.$or) {
    filter.$or.push({ requirement: { $in: await requirementsOfBuyer(req.query.search) } });
    if (/^\d{1,15}$/.test(req.query.search.trim())) filter.$or.push({ _id: Number(req.query.search) });
  }
  const list = await listPage(Quotation, filter, { _id: -1 }, req.query.page, toRequirement);
  res.json({
    ...list,
    items: list.items.map((q) => ({
      _id: q._id,
      buyer: q.requirement?.buyer?.name,
      requirement: q.requirement?._id,
      quotationDate: q.quotationDate,
      validityDate: q.validityDate,
      fobPrice: q.fobPrice,
      currency: q.currency,
      commissionPct: q.commissionPct,
    })),
  });
});

quotationsRouter.get('/options', may('VIEW'), async (req, res) => {
  const all = await Quotation.find().sort({ _id: -1 }).populate(toRequirement).lean();
  res.json(all.map((q) => ({
    _id: q._id, name: `${q._id} - ${q.requirement?.buyer?.name ?? ''} (FOB ${q.fobPrice ?? '-'} ${q.currency})`,
  })));
});

quotationsRouter.get('/:id', may('VIEW'), async (req, res) => {
  res.json(await show(await findById(Quotation, req.params.id)));
});

quotationsRouter.post('/', may('EDIT'), async (req, res) => {
  const doc = new Quotation({ _id: 0 }); // the real number is given while saving
  await saveQuotation(doc, req);
  res.status(201).json(await show(doc));
});

quotationsRouter.put('/:id', may('EDIT'), async (req, res) => {
  const doc = await findById(Quotation, req.params.id);
  checkVersion(doc, req.body);
  await saveQuotation(doc, req);
  res.json(await show(doc));
});

quotationsRouter.delete('/:id', may('FULL'), async (req, res) => {
  const doc = await findById(Quotation, req.params.id);
  const n = await Sample.countDocuments({ quotation: doc._id });
  if (n) throw new HttpError(409, `This quotation is used in ${n} sample(s), so it cannot be deleted. Delete those first.`);
  await doc.deleteOne();
  res.json({ message: 'Deleted successfully.' });
});
