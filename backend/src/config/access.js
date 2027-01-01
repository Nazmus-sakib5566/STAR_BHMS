// Role rights, same as BH_ROLE_ACCESS in the Oracle version.
// FULL = add, change, delete   EDIT = add, change   VIEW = look only   NONE = cannot open
export const ROLES = ['ADMIN', 'MERCHANDISER', 'QC_OFFICER', 'ACCOUNTS', 'MANAGEMENT'];

const MODULES = [
  'BUYERS', 'PRODUCTS', 'SUPPLIERS', 'FACTORIES', 'FABRICS', 'ACCESSORIES',
  'REQUIREMENTS', 'TECH_PACKS', 'TECH_PACK_SPECS', 'INQUIRIES', 'SAMPLES',
  'TNA', 'QC_INSPECTIONS', 'QUOTATIONS', 'PURCHASE_ORDERS', 'SHIPMENTS', 'PAYMENTS',
  'RPT_BUYER_LIST', 'RPT_REQUIREMENT_SUMMARY', 'RPT_TECH_PACK_SHEET', 'RPT_QUOTATION_PO',
  'RPT_ORDER_STATUS', 'RPT_PAYMENT_OUTSTANDING', 'RPT_COMMISSION', 'USERS',
];

const RIGHTS = {
  MERCHANDISER: {
    EDIT: [
      'BUYERS', 'PRODUCTS', 'SUPPLIERS', 'FACTORIES', 'FABRICS', 'ACCESSORIES', 'REQUIREMENTS', 'TECH_PACKS',
      'TECH_PACK_SPECS', 'INQUIRIES', 'SAMPLES', 'TNA', 'QUOTATIONS', 'PURCHASE_ORDERS', 'SHIPMENTS',
    ],
    VIEW: [
      'QC_INSPECTIONS', 'PAYMENTS', 'RPT_BUYER_LIST', 'RPT_REQUIREMENT_SUMMARY', 'RPT_TECH_PACK_SHEET',
      'RPT_QUOTATION_PO', 'RPT_ORDER_STATUS',
    ],
  },
  QC_OFFICER: {
    EDIT: ['QC_INSPECTIONS'],
    VIEW: [
      'FACTORIES', 'FABRICS', 'ACCESSORIES', 'REQUIREMENTS', 'TECH_PACKS', 'TECH_PACK_SPECS', 'INQUIRIES',
      'SAMPLES', 'TNA', 'PURCHASE_ORDERS', 'SHIPMENTS', 'RPT_TECH_PACK_SHEET', 'RPT_ORDER_STATUS',
    ],
  },
  ACCOUNTS: {
    EDIT: ['PAYMENTS'],
    VIEW: [
      'BUYERS', 'FACTORIES', 'QUOTATIONS', 'PURCHASE_ORDERS', 'SHIPMENTS', 'RPT_BUYER_LIST', 'RPT_QUOTATION_PO',
      'RPT_ORDER_STATUS', 'RPT_PAYMENT_OUTSTANDING', 'RPT_COMMISSION',
    ],
  },
  MANAGEMENT: { EDIT: [], VIEW: MODULES.filter((m) => m !== 'USERS') },
};

export function accessLevel(role, module) {
  if (role === 'ADMIN') return 'FULL';
  const rights = RIGHTS[role];
  if (rights?.EDIT.includes(module)) return 'EDIT';
  if (rights?.VIEW.includes(module)) return 'VIEW';
  return 'NONE';
}

export const canOpen = (role, module) => accessLevel(role, module) !== 'NONE';

export const accessMap = (role) => Object.fromEntries(MODULES.map((m) => [m, accessLevel(role, m)]));
