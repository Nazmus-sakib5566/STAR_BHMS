// Master Setup: buyers, products, suppliers, factories. "label" is the name shown in messages.
import mongoose from 'mongoose';
import { schema, labelled as text, positive } from './fields.js';

const ANY_CASE = { locale: 'en', strength: 2 };

const required = { required: true };

// "bangladesh" becomes "Bangladesh"; anything typed with capitals is left alone
const capitals = {
  set: (v) => (typeof v === 'string' && v === v.toLowerCase() ? v.replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : v),
};

const email = (more) => text('Email', 100, {
  lowercase: true,
  match: [/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/, 'Please enter a valid email address (example: name@company.com).'],
  ...more,
});

const phone = (more) => text('Phone', 30, {
  validate: [
    { validator: (v) => /^[0-9+\- ()]*$/.test(v), message: 'Phone may only contain digits, +, -, spaces and brackets.' },
    { validator: (v) => v.length >= 7, message: 'Phone number looks too short. Include the country code, e.g. +8801711000000' },
  ],
  ...more,
});

// unique without looking at capital or small letters; empty emails are not compared
const unique = (s, ...names) => s.index(Object.fromEntries(names.map((n) => [n, 1])), {
  unique: true, collation: ANY_CASE, partialFilterExpression: { [names[0]]: { $type: 'string' } },
});

const buyer = schema('BUYER_INFORMATION', {
  name: text('Buyer Name', 100, required),
  company: text('Company', 150, required),
  country: text('Country', 50, { ...required, ...capitals }),
  phone: phone(required),
  email: email(required),
  address: text('Address', 250, required),
});
unique(buyer, 'name', 'company');
unique(buyer, 'email');

const product = schema('PRODUCTS', {
  name: text('Product Name', 150, required),
  category: text('Category', 100, { ...required, ...capitals }),
  description: text('Description', 250),
});
unique(product, 'name', 'category');

const supplier = schema('SUPPLIER', {
  name: text('Supplier Name', 150, required),
  type: text('Type', 50, { ...required, ...capitals }),
  phone: phone(required),
  email: email(required),
  address: text('Address', 250, required),
});
unique(supplier, 'name');
unique(supplier, 'email');

const factory = schema('FACTORY', {
  name: text('Factory Name', 150, required),
  contactPerson: text('Contact Person', 100),
  phone: phone(),
  email: email(),
  address: text('Address', 250),
  compliance: text('Compliance', 100),
  monthlyCapacity: positive('Monthly capacity'),
  status: { type: String, label: 'Status', enum: ['Active', 'Inactive'], default: 'Active', required: true },
});
unique(factory, 'name');
unique(factory, 'email');

export const Buyer = mongoose.model('Buyer', buyer);
export const Product = mongoose.model('Product', product);
export const Supplier = mongoose.model('Supplier', supplier);
export const Factory = mongoose.model('Factory', factory);
