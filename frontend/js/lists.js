// Choice lists, the same as BASE_INFO in the Oracle version.
import { el } from './api.js';

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'BDT'];
export const COST_HEADS = [
  'Fabric Cost', 'Fabric & Garments Cost', 'Accessories & Trims Cost', 'Buying Commission', 'Inspection & QC Fee',
  'Freight & Logistics Charges', 'Customs & C&F Charges', 'Bank & L/C Charges',
];
export const SAMPLE_TYPES = ['Proto Sample', 'Fit Sample', 'Size Set Sample', 'PP Sample', 'Photo Sample', 'Shipment Sample'];
export const PAYMENT_METHODS = ['L/C', 'T/T', 'FTT', 'Bank Transfer', 'Cheque', 'Cash'];
export const BANKS = [
  'Standard Chartered Bank', 'HSBC Bangladesh', 'Eastern Bank PLC (EBL)', 'BRAC Bank PLC', 'The City Bank PLC', 'Prime Bank PLC',
];
export const PORTS = [
  'Chittagong Port', 'Mongla Port', 'Payra Port', 'Hazrat Shahjalal International Airport (DAC)',
  'Shah Amanat International Airport (CGP)', 'Osmani International Airport (ZYL)', "Cox's Bazar International Airport (CXB)",
];

export const fillList = (id, values) =>
  document.getElementById(id).replaceChildren(...values.map((value) => el('option', { value })));
