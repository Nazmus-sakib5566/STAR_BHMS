// buyer > requirement > quotation > sample > purchase order
import { Buyer } from '../models/masters.js';
import { Requirement, Quotation, Sample } from '../models/orders.js';
import { searchFilter } from './list.js';

const ids = async (Model, filter) => (await Model.find(filter).select('_id').lean()).map((d) => d._id);

// numbers of all records that belong to buyers with this text in their name
export const requirementsOfBuyer = async (search) =>
  ids(Requirement, { buyer: { $in: await ids(Buyer, searchFilter(search, ['name', 'company'])) } });
export const quotationsOfBuyer = async (search) => ids(Quotation, { requirement: { $in: await requirementsOfBuyer(search) } });
export const samplesOfBuyer = async (search) => ids(Sample, { quotation: { $in: await quotationsOfBuyer(search) } });

// populate settings that reach the buyer
export const toRequirement = {
  path: 'requirement', select: 'buyer shipmentDate lines', populate: { path: 'buyer', select: 'name company' },
};
export const toQuotation = { path: 'quotation', select: 'requirement fobPrice currency commissionPct quotationDate', populate: toRequirement };
export const toSample = { path: 'sample', select: 'quotation sampleType approvalStatus', populate: toQuotation };
