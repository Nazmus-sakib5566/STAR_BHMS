// Tech packs. Measurements, fabrics, accessories and inquiries are parts of a tech pack; each is saved on its own
// and has its own role rights. Work flow: Draft > Sent to Factory > Comments or Approved; Revise makes a new Draft.
import { Router } from 'express';
import { requireLogin, requireAccess } from '../middleware/auth.js';
import { accessLevel } from '../config/access.js';
import { HttpError, checkVersion, validateDoc, saveDoc } from '../utils/errors.js';
import { listPage, searchFilter } from '../utils/list.js';
import { fill, fillLines, findAll, findById, mustBeActive } from '../utils/documents.js';
import { perPiece, materialCost } from '../utils/cost.js';
import { today, shortDate } from '../utils/dates.js';
import { requirementsOfBuyer } from '../utils/chain.js';
import { nextId } from '../models/fields.js';
import { Supplier, Factory } from '../models/masters.js';
import { Requirement, TechPack } from '../models/orders.js';

const FIELDS = [
  'styleCode', 'description', 'createdDate', 'season', 'fit', 'baseSize', 'sizeRange', 'colorways', 'printWash',
  'labelPacking', 'remarks',
];
const SIZES = ['xs', 's', 'm', 'l', 'xl', 'xxl'];
const DUPLICATES = { styleCode: 'This style code already has a tech pack.' };

const may = (level, module = 'TECH_PACKS') => [requireLogin, requireAccess(module, level)];

// ---------- rules of the four parts ----------
function checkMeasurements(doc) {
  const used = new Set();
  const base = doc.baseSize?.toLowerCase();
  doc.measurements.forEach((line, i) => {
    const stop = (message, ...fields) => {
      throw new HttpError(400, `Line ${i + 1}: ${message}`, fields.map((f) => `measurements.${i}.${f}`));
    };
    const filled = SIZES.filter((s) => line[s] != null);
    if (!filled.length) stop('Enter the measurement for at least one size.', 's', 'm');
    filled.forEach((s, n) => {
      if (n && line[s] < line[filled[n - 1]]) {
        stop(`${line.point}: a bigger size cannot measure less than a smaller size. Check the grading.`, s);
      }
    });
    if (line.tolerance >= line[filled[0]]) stop('Tolerance must be smaller than the measurement itself.', 'tolerance');
    if (SIZES.includes(base) && line[base] == null) stop(`Base size ${doc.baseSize} needs a value on every line.`, base);
    if (used.has(line.code)) stop(`Code ${line.code} is already used in this chart.`, 'code');
    used.add(line.code);
  });
}

// lines without a code get the next free letter, after Z the next free number
function giveCodes(doc) {
  const used = new Set(doc.measurements.map((l) => l.code));
  const codes = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...Array.from({ length: 300 }, (_, i) => String(i + 27))];
  for (const line of doc.measurements.filter((l) => !l.code)) {
    line.code = codes.find((c) => !used.has(c));
    used.add(line.code);
  }
}

async function checkMaterial(doc, list, field, message) {
  doc[list].forEach((line, i) => {
    if (!(perPiece(line[field]) > 0)) throw new HttpError(400, `Line ${i + 1}: ${message}`, [`${list}.${i}.${field}`]);
  });
  await findAll(Supplier, 'Supplier', doc[list].map((l, i) => [l.supplier, `${list}.${i}.supplier`]));
}

async function checkInquiries(doc, before) {
  const factories = await findAll(Factory, 'Factory', doc.inquiries.map((l, i) => [l.factory, `inquiries.${i}.factory`]), 'name status');
  doc.inquiries.forEach((line, i) => {
    const stop = (message, field) => { throw new HttpError(400, `Line ${i + 1}: ${message}`, [`inquiries.${i}.${field}`]); };
    // an old inquiry stays valid when its factory became inactive later
    mustBeActive(factories.get(line.factory), before.get(String(line._id)), `inquiries.${i}.factory`);
    if (line.inquiryDate < doc.createdDate) {
      stop(`Inquiry date cannot be before the tech pack date (${shortDate(doc.createdDate)}).`, 'inquiryDate');
    }
    if (line.deadline < line.inquiryDate) stop('Deadline cannot be before the inquiry date.', 'deadline');
  });
}

const PARTS = {
  measurements: {
    module: 'TECH_PACK_SPECS', fields: ['code', 'point', 'unit', 'tolerance', ...SIZES], prepare: giveCodes, check: checkMeasurements,
  },
  fabrics: {
    module: 'FABRICS',
    fields: ['supplier', 'fabricType', 'gsm', 'colour', 'consumption', 'unitPrice'],
    check: (doc) => checkMaterial(doc, 'fabrics', 'consumption',
      'Start the consumption with a number more than 0, e.g. 1.60 Yards/Pc or 14.5 Yards/Dzn.'),
  },
  accessories: {
    module: 'ACCESSORIES',
    fields: ['supplier', 'itemName', 'specification', 'quantityPerPiece', 'unitPrice'],
    check: (doc) => checkMaterial(doc, 'accessories', 'quantityPerPiece', 'Start the quantity with a number more than 0, e.g. 6 Pc.'),
  },
  inquiries: {
    module: 'INQUIRIES', fields: ['factory', 'inquiryDate', 'deadline'], check: checkInquiries, openWhenApproved: true,
  },
};

// ---------- helpers ----------
async function show(doc) {
  await doc.populate([
    {
      path: 'requirement',
      select: 'buyer requirementDate shipmentDate lines.styleNo',
      populate: { path: 'buyer', select: 'name' },
    },
    { path: 'fabrics.supplier accessories.supplier', select: 'name' },
    { path: 'inquiries.factory', select: 'name' },
  ]);
  return { ...doc.toObject(), cost: materialCost(doc) };
}

function addHistory(doc, user, note) {
  doc.lastChangedBy = user.username;
  doc.revisions.push({ version: doc.version, status: doc.status, date: new Date(), changedBy: user.username, note });
}

async function checkHeader(doc) {
  await validateDoc(doc);
  const requirements = await findAll(Requirement, 'Requirement', [[doc.requirement, 'requirement']], 'requirementDate');
  const from = requirements.get(doc.requirement).requirementDate;
  if (from && doc.createdDate < from) {
    throw new HttpError(400, `Created date cannot be before the requirement date (${shortDate(from)}).`, ['createdDate']);
  }
}

// ---------- routes ----------
export const techPacksRouter = Router();

techPacksRouter.get('/', may('VIEW'), async (req, res) => {
  const filter = searchFilter(req.query.search, ['styleCode', 'description', 'season', 'status']);
  if (filter.$or) {
    filter.$or.push({ requirement: { $in: await requirementsOfBuyer(req.query.search) } });
  }
  const list = await listPage(TechPack, filter, { _id: -1 }, req.query.page,
    [{ path: 'requirement', select: 'buyer', populate: { path: 'buyer', select: 'name' } }]);
  res.json({
    ...list,
    items: list.items.map((t) => ({
      _id: t._id,
      styleCode: t.styleCode,
      description: t.description,
      buyer: t.requirement?.buyer?.name,
      season: t.season,
      version: t.version,
      status: t.status,
      parts: `${t.measurements.length} / ${t.fabrics.length} / ${t.accessories.length} / ${t.inquiries.length}`,
      cost: materialCost(t),
    })),
  });
});

// tech packs whose measurement chart can be copied
techPacksRouter.get('/with-measurements', may('VIEW', 'TECH_PACK_SPECS'), async (req, res) => {
  const all = await TechPack.find({ 'measurements.0': { $exists: true } }).sort({ _id: -1 }).select('styleCode description').lean();
  res.json(all.map((t) => ({ _id: t._id, name: `${t.styleCode} - ${t.description}` })));
});

techPacksRouter.get('/:id', may('VIEW'), async (req, res) => {
  res.json(await show(await findById(TechPack, req.params.id)));
});

techPacksRouter.post('/', may('EDIT'), async (req, res) => {
  const doc = new TechPack({ _id: 0 }); // the real number is given while saving
  fill(doc, ['requirement', ...FIELDS], req.body);
  await checkHeader(doc);
  doc._id = await nextId(TechPack);
  addHistory(doc, req.user, 'Tech pack created');
  await saveDoc(doc, DUPLICATES);
  res.status(201).json(await show(doc));
});

techPacksRouter.put('/:id', may('EDIT'), async (req, res) => {
  const doc = await findById(TechPack, req.params.id);
  checkVersion(doc, req.body);
  if (doc.status !== 'Draft') {
    throw new HttpError(409, `Only a Draft can be changed. This one is ${doc.status}: press Revise to start a new version.`);
  }
  fill(doc, FIELDS, req.body);
  await checkHeader(doc);
  doc.lastChangedBy = req.user.username;
  await saveDoc(doc, DUPLICATES);
  res.json(await show(doc));
});

for (const [part, { module, fields, prepare, check, openWhenApproved }] of Object.entries(PARTS)) {
  techPacksRouter.put(`/:id/${part}`, may('EDIT', module), async (req, res) => {
    const doc = await findById(TechPack, req.params.id);
    checkVersion(doc, req.body);
    if (doc.status === 'Approved' && !openWhenApproved) {
      throw new HttpError(409, 'This tech pack is Approved, so it is locked. To change it press Revise.');
    }
    const before = new Map(doc[part].map((l) => [String(l._id), l.factory]));
    fillLines(doc, part, fields, req.body?.lines, accessLevel(req.user.role, module));
    prepare?.(doc);
    await validateDoc(doc);
    await check(doc, before);
    doc.lastChangedBy = req.user.username;
    await saveDoc(doc);
    res.json(await show(doc));
  });
}

// ---------- work flow ----------
const TO_SEND = [
  ['season', 'season'], ['baseSize', 'base size'], ['sizeRange', 'size range'], ['colorways', 'colorways'],
  ['labelPacking', 'labels / packing'], ['measurements', 'measurement chart'], ['fabrics', 'fabric'], ['accessories', 'accessories'],
];

const ACTIONS = {
  send(doc) {
    if (doc.status !== 'Draft') throw new HttpError(409, `Only a Draft tech pack can be sent. This one is ${doc.status}.`);
    const missing = TO_SEND.filter(([f]) => !doc[f]?.length).map(([, label]) => label);
    if (missing.length) throw new HttpError(409, `Cannot send yet. Missing: ${missing.join(', ')}.`);
    doc.set({ status: 'Sent to Factory', sentDate: today() });
    return `Version ${doc.version} sent to factory`;
  },
  comments(doc, note) {
    if (doc.status !== 'Sent to Factory') throw new HttpError(409, 'Comments can only come back on a tech pack that was sent to the factory.');
    if (!note) throw new HttpError(400, 'Please write the factory / buyer comments in the note.', ['note']);
    doc.status = 'Comments';
  },
  approve(doc, note, user) {
    if (doc.status !== 'Sent to Factory') {
      throw new HttpError(409, 'Only a tech pack that is at the factory can be approved. With comments: Revise, send again, then approve.');
    }
    doc.set({ status: 'Approved', approvedDate: today(), approvedBy: user.username });
    return `Version ${doc.version} approved`;
  },
  revise(doc, note) {
    if (doc.status === 'Draft') throw new HttpError(409, 'This tech pack is still a Draft: just change it and save.');
    if (!note) throw new HttpError(400, 'Please write what changes in this new version in the note.', ['note']);
    doc.set({ status: 'Draft', version: doc.version + 1, sentDate: undefined, approvedDate: undefined, approvedBy: undefined });
  },
};

for (const [name, action] of Object.entries(ACTIONS)) {
  techPacksRouter.post(`/:id/${name}`, may('EDIT'), async (req, res) => {
    const doc = await findById(TechPack, req.params.id);
    checkVersion(doc, req.body);
    const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
    if (note.length > 250) throw new HttpError(400, 'The note can have at most 250 characters.', ['note']);
    const usual = action(doc, note, req.user);
    addHistory(doc, req.user, note || usual);
    await saveDoc(doc);
    res.json(await show(doc));
  });
}

techPacksRouter.delete('/:id', may('FULL'), async (req, res) => {
  const doc = await findById(TechPack, req.params.id);
  if (doc.status !== 'Draft') throw new HttpError(409, `Only a Draft tech pack can be deleted. This one is ${doc.status}.`);
  for (const part of Object.keys(PARTS)) {
    const n = doc[part].length;
    if (n) throw new HttpError(409, `This tech pack still has ${n} line(s) under ${part}. Delete those first.`);
  }
  await doc.deleteOne();
  res.json({ message: 'Deleted successfully.' });
});
