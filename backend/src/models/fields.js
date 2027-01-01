// Shared pieces for the collections. IDs are numbers, as in Oracle, so the old data can be brought over.
import mongoose from 'mongoose';

const id = { type: Number, required: true };
const DAY = 86400000;

export const ref = (model, required = true, label = model) => ({ type: Number, ref: model, required, index: true, label });

// Fields with a label give messages that can be shown to the user.
export const labelled = (label, max, more = {}) => ({
  type: String, trim: true, label, maxlength: [max, `${label} can have at most ${max} characters.`], ...more,
});
export const positive = (label, more = {}) => ({
  type: Number,
  label,
  validate: { validator: (v) => v == null || (v > 0 && v < 1e12), message: `${label} must be more than 0.` },
  ...more,
});
export const round2 = (v) => (v == null || Number.isNaN(Number(v)) ? v : Math.round((Number(v) + Number.EPSILON) * 100) / 100);
export const price = (label, more = {}) => positive(label, { required: true, set: round2, ...more });
export const notNegative = (label, more = {}) => ({
  type: Number,
  label,
  validate: { validator: (v) => v == null || (v >= 0 && v < 1e12), message: `${label} cannot be negative.` },
  ...more,
});
export const percent = (label) => ({
  type: Number, label, min: [0, `${label} must be between 0 and 100.`], max: [100, `${label} must be between 0 and 100.`],
});
export const choice = (label, values, more = {}) => ({ type: String, label, enum: values, required: true, ...more });
export const currency = () => choice('Currency', ['USD', 'EUR', 'GBP', 'BDT'], { default: 'USD' });
// a calendar day, kept as midnight UTC
export const day = (label, more = {}) => ({
  type: Date,
  label,
  validate: {
    validator: (v) => v == null || (v.getTime() % DAY === 0 && v.getUTCFullYear() >= 2000 && v.getUTCFullYear() <= 2100),
    message: `${label} is not a valid date.`,
  },
  ...more,
});

// __v is raised by every save, so two people cannot overwrite each other's lines without noticing
export const schema = (collection, fields) =>
  new mongoose.Schema({ _id: id, ...fields }, { timestamps: true, collection, optimisticConcurrency: true });

export const model = (name, collection, fields) => mongoose.model(name, schema(collection, fields));

// Next number of a counter. "highest" is the highest number already used, e.g. after old records were copied in.
export async function nextNumber(name, highest) {
  const counter = await mongoose.connection.collection('COUNTERS').findOneAndUpdate(
    { _id: name },
    [{ $set: { seq: { $add: [{ $max: ['$seq', highest] }, 1] } } }],
    { upsert: true, returnDocument: 'after' },
  );
  return counter.seq;
}

// The number nextNumber would give now, without using it up.
export async function peekNumber(name, highest) {
  const counter = await mongoose.connection.collection('COUNTERS').findOne({ _id: name });
  return Math.max(counter?.seq ?? 0, highest) + 1;
}

export async function nextId(Model) {
  const last = await Model.findOne().sort({ _id: -1 }).select('_id').lean();
  return nextNumber(Model.collection.name, last?._id ?? 0);
}
