// Buyers, products, suppliers and factories work the same way: list, add, change, delete.
import { Router } from 'express';
import { requireLogin, requireAccess } from '../middleware/auth.js';
import { HttpError, saveDoc } from '../utils/errors.js';
import { listPage, searchFilter } from '../utils/list.js';
import { fill, findById } from '../utils/documents.js';
import { nextId } from '../models/fields.js';
import { Buyer, Product, Supplier, Factory } from '../models/masters.js';
import { Requirement, TechPack, PurchaseOrder } from '../models/orders.js';

const EMAIL_USED = 'This email is already used by another record.';

// how many detail lines of a collection point to this record
async function countLines(Model, list, field, id) {
  const docs = await Model.find({ [`${list}.${field}`]: id }).select(`${list}.${field}`).lean();
  return docs.reduce((n, d) => n + d[list].filter((line) => line[field] === id).length, 0);
}

const MASTERS = [
  {
    path: 'buyers',
    module: 'BUYERS',
    Model: Buyer,
    fields: ['name', 'company', 'country', 'phone', 'email', 'address'],
    search: ['name', 'company', 'country', 'email', 'phone'],
    duplicates: { name: 'This buyer already exists for this company.', email: EMAIL_USED },
    async inUse(id) {
      const n = await Requirement.countDocuments({ buyer: id });
      return n && `This buyer has ${n} requirement(s) and cannot be deleted.`;
    },
  },
  {
    path: 'products',
    module: 'PRODUCTS',
    Model: Product,
    fields: ['name', 'category', 'description'],
    search: ['name', 'category', 'description'],
    duplicates: { name: 'A product with this name already exists in this category.' },
    async inUse(id) {
      const n = await countLines(Requirement, 'lines', 'product', id);
      return n && `This product is used in ${n} requirement line(s) and cannot be deleted.`;
    },
  },
  {
    path: 'suppliers',
    module: 'SUPPLIERS',
    Model: Supplier,
    fields: ['name', 'type', 'phone', 'email', 'address'],
    search: ['name', 'type', 'email', 'phone'],
    duplicates: { name: 'A supplier with this name already exists.', email: EMAIL_USED },
    async inUse(id) {
      const fabrics = await countLines(TechPack, 'fabrics', 'supplier', id);
      if (fabrics) return `This supplier is used in ${fabrics} fabric line(s) and cannot be deleted.`;
      const accessories = await countLines(TechPack, 'accessories', 'supplier', id);
      return accessories && `This supplier is used in ${accessories} accessories line(s) and cannot be deleted.`;
    },
  },
  {
    path: 'factories',
    module: 'FACTORIES',
    Model: Factory,
    fields: ['name', 'contactPerson', 'phone', 'email', 'monthlyCapacity', 'compliance', 'status', 'address'],
    search: ['name', 'contactPerson', 'phone', 'email', 'compliance', 'status'],
    duplicates: { name: 'A factory with this name already exists.', email: EMAIL_USED },
    async inUse(id) {
      const n = await PurchaseOrder.countDocuments({ factory: id });
      const inquiries = await countLines(TechPack, 'inquiries', 'factory', id);
      if (!n && !inquiries) return null;
      const where = n ? `${n} purchase order(s)` : `${inquiries} inquiry(ies)`;
      return `This factory has ${where} and cannot be deleted. Set its status to Inactive instead.`;
    },
  },
];

export const mastersRouter = Router();

for (const { path, module, Model, fields, search, duplicates, inUse } of MASTERS) {
  const may = (level) => [requireLogin, requireAccess(module, level)];

  mastersRouter.get(`/${path}`, may('VIEW'), async (req, res) => {
    res.json(await listPage(Model, searchFilter(req.query.search, search), { name: 1, _id: 1 }, req.query.page));
  });

  // all names, for the choice lists of other screens
  mastersRouter.get(`/${path}/options`, may('VIEW'), async (req, res) => {
    res.json(await Model.find().sort({ name: 1, _id: 1 }).collation({ locale: 'en', strength: 2 })
      .select('name company category status').lean());
  });

  mastersRouter.post(`/${path}`, may('EDIT'), async (req, res) => {
    const doc = new Model({ _id: await nextId(Model) });
    fill(doc, fields, req.body);
    await saveDoc(doc, duplicates);
    res.status(201).json(doc);
  });

  mastersRouter.put(`/${path}/:id`, may('EDIT'), async (req, res) => {
    const doc = await findById(Model, req.params.id);
    fill(doc, fields, req.body);
    await saveDoc(doc, duplicates);
    res.json(doc);
  });

  mastersRouter.delete(`/${path}/:id`, may('FULL'), async (req, res) => {
    const doc = await findById(Model, req.params.id);
    const problem = await inUse(doc._id);
    if (problem) throw new HttpError(409, problem);
    await doc.deleteOne();
    res.json({ message: 'Deleted successfully.' });
  });
}
