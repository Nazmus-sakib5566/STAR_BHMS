import { Router } from 'express';
import { requireLogin, requireAccess } from '../middleware/auth.js';
import { accessLevel } from '../config/access.js';
import { HttpError, checkVersion, validateDoc, saveDoc } from '../utils/errors.js';
import { listPage, searchFilter } from '../utils/list.js';
import { fill, fillLines, findAll, findById } from '../utils/documents.js';
import { quotationsOfBuyer, toQuotation } from '../utils/chain.js';
import { shortDate } from '../utils/dates.js';
import { nextId } from '../models/fields.js';
import { Requirement, TechPack, Quotation, Sample, PurchaseOrder } from '../models/orders.js';

const FIELDS = ['quotation', 'sampleType', 'submissionDate', 'approvalStatus', 'feedback'];
const NEEDS_FEEDBACK = ['Rejected', 'Approved with Comments', 'Resubmit Required'];
const isApproved = (status) => status.startsWith('Approved');
const may = (level) => [requireLogin, requireAccess('SAMPLES', level)];

async function saveSample(doc, req) {
  const wasApproved = !doc.isNew && isApproved(doc.approvalStatus);
  fill(doc, FIELDS, req.body);
  fillLines(doc, 'lines', ['sizes', 'colour', 'quantity', 'note'], req.body?.lines ?? [], accessLevel(req.user.role, 'SAMPLES'));
  await validateDoc(doc);

  const from = (await findAll(Quotation, 'Quotation', [[doc.quotation, 'quotation']], 'quotationDate')).get(doc.quotation).quotationDate;
  if (from && doc.submissionDate < from) {
    throw new HttpError(400, `Submission date cannot be before the quotation date (${shortDate(from)}).`, ['submissionDate']);
  }
  if (NEEDS_FEEDBACK.includes(doc.approvalStatus) && !doc.feedback) {
    throw new HttpError(400, `Please write the buyer's feedback for status "${doc.approvalStatus}".`, ['feedback']);
  }
  if (wasApproved && !isApproved(doc.approvalStatus)) {
    const n = await PurchaseOrder.countDocuments({ sample: doc._id });
    if (n) throw new HttpError(409, `This sample already has ${n} purchase order(s); its status must stay approved.`, ['approvalStatus']);
  }
  if (doc.isNew) doc._id = await nextId(Sample);
  await saveDoc(doc);
}

// QC may open samples but not quotations, so prices are left out here
const withBuyer = { ...toQuotation, select: 'requirement quotationDate' };
const show = async (doc) => (await doc.populate(withBuyer)).toObject();

export const samplesRouter = Router();

samplesRouter.get('/', may('VIEW'), async (req, res) => {
  const filter = searchFilter(req.query.search, ['sampleType', 'approvalStatus']);
  if (filter.$or) {
    filter.$or.push({ quotation: { $in: await quotationsOfBuyer(req.query.search) } });
    if (/^\d{1,15}$/.test(req.query.search.trim())) filter.$or.push({ _id: Number(req.query.search) });
  }
  const list = await listPage(Sample, filter, { _id: -1 }, req.query.page, withBuyer);
  res.json({
    ...list,
    items: list.items.map((s) => ({
      _id: s._id,
      buyer: s.quotation?.requirement?.buyer?.name,
      quotation: s.quotation?._id,
      sampleType: s.sampleType,
      submissionDate: s.submissionDate,
      quantity: s.lines.reduce((n, l) => n + l.quantity, 0),
      status: s.approvalStatus,
    })),
  });
});

// approved samples, with what a new purchase order takes over from them
samplesRouter.get('/approved', may('VIEW'), requireAccess('QUOTATIONS', 'VIEW'), async (req, res) => {
  const all = await Sample.find({ approvalStatus: /^Approved/ }).sort({ _id: -1 }).populate(toQuotation).lean();
  res.json(all.map((s) => ({
    _id: s._id,
    name: `${s._id} - ${s.quotation?.requirement?.buyer?.name ?? ''} (${s.sampleType})`,
    fobPrice: s.quotation?.fobPrice,
    currency: s.quotation?.currency,
    commissionPct: s.quotation?.commissionPct,
    styles: (s.quotation?.requirement?.lines ?? []).map((l) => l.styleNo),
  })));
});

// lines proposed for a new sample, as in the Forms: one per colour of the requirement, with the sizes of that style
samplesRouter.get('/lines', may('EDIT'), async (req, res) => {
  const quotation = await findById(Quotation, String(req.query.quotation ?? ''));
  const requirement = await Requirement.findById(quotation.requirement).lean();
  const styles = (requirement?.lines ?? []).map((l) => l.styleNo.toUpperCase());
  const techPacks = await TechPack.find({ styleCode: { $in: styles } }).select('styleCode baseSize').lean();
  res.json((requirement?.lines ?? []).flatMap((line) => {
    const [names, ratio] = line.sizeRatio.split('='); // "S:M:L = 1:2:1"; without names the base size of the tech pack
    const sizes = ratio === undefined
      ? techPacks.find((t) => t.styleCode === line.styleNo.toUpperCase())?.baseSize ?? ''
      : names.replaceAll(' ', '').replaceAll(':', ', ');
    return line.colours.split(',').map((c) => c.trim()).filter(Boolean).map((colour) => ({ sizes: sizes.slice(0, 50), colour }));
  }));
});

samplesRouter.get('/:id', may('VIEW'), async (req, res) => {
  res.json(await show(await findById(Sample, req.params.id)));
});

samplesRouter.post('/', may('EDIT'), async (req, res) => {
  const doc = new Sample({ _id: 0 }); // the real number is given while saving
  await saveSample(doc, req);
  res.status(201).json(await show(doc));
});

samplesRouter.put('/:id', may('EDIT'), async (req, res) => {
  const doc = await findById(Sample, req.params.id);
  checkVersion(doc, req.body);
  await saveSample(doc, req);
  res.json(await show(doc));
});

samplesRouter.delete('/:id', may('FULL'), async (req, res) => {
  const doc = await findById(Sample, req.params.id);
  const n = await PurchaseOrder.countDocuments({ sample: doc._id });
  if (n) throw new HttpError(409, `This sample cannot be deleted: ${n} purchase order(s) use it.`);
  await doc.deleteOne();
  res.json({ message: 'Deleted successfully.' });
});
