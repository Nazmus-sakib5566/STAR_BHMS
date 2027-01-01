// What each list screen shows. columns: [field, heading]. fields: [field, label, options].
const date = (v) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never');
const day = (v) => (v ? new Date(v).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }) : '-');
const STATUS = { select: ['Active', 'Inactive'], value: 'Active', required: true };
const ROLES = ['ADMIN', 'MERCHANDISER', 'QC_OFFICER', 'ACCOUNTS', 'MANAGEMENT'];

const phone = { type: 'tel', max: 30, hint: 'With country code, e.g. +8801711000000' };
const email = { type: 'email', max: 100 };
const address = { area: true, max: 250, wide: true };
const required = { required: true };

export const SCREENS = {
  buyers: {
    title: 'Buyers',
    one: 'buyer',
    module: 'BUYERS',
    searchHint: 'Name, company, country, email or phone',
    columns: [['name', 'Buyer'], ['company', 'Company'], ['country', 'Country'], ['phone', 'Phone'], ['email', 'Email']],
    fields: [
      ['name', 'Buyer name', { max: 100, ...required }],
      ['company', 'Company', { max: 150, ...required }],
      ['country', 'Country', { max: 50, ...required }],
      ['phone', 'Phone', { ...phone, ...required }],
      ['email', 'Email', { ...email, ...required }],
      ['address', 'Address', { ...address, ...required }],
    ],
  },
  products: {
    title: 'Products',
    one: 'product',
    module: 'PRODUCTS',
    searchHint: 'Name, category or description',
    columns: [['name', 'Product'], ['category', 'Category'], ['description', 'Description']],
    fields: [
      ['name', 'Product name', { max: 150, ...required }],
      ['category', 'Category', { max: 100, ...required }],
      ['description', 'Description', { area: true, max: 250, wide: true }],
    ],
  },
  suppliers: {
    title: 'Suppliers',
    one: 'supplier',
    module: 'SUPPLIERS',
    searchHint: 'Name, type, email or phone',
    columns: [['name', 'Supplier'], ['type', 'Type'], ['phone', 'Phone'], ['email', 'Email']],
    fields: [
      ['name', 'Supplier name', { max: 150, ...required }],
      ['type', 'Type', { max: 50, hint: 'e.g. Fabric, Accessories', ...required }],
      ['phone', 'Phone', { ...phone, ...required }],
      ['email', 'Email', { ...email, ...required }],
      ['address', 'Address', { ...address, ...required }],
    ],
  },
  factories: {
    title: 'Factories',
    one: 'factory',
    module: 'FACTORIES',
    searchHint: 'Name, contact, phone, email, compliance or status',
    columns: [
      ['name', 'Factory'], ['contactPerson', 'Contact person'], ['phone', 'Phone'],
      ['monthlyCapacity', 'Monthly capacity', 'number'], ['compliance', 'Compliance'], ['status', 'Status', 'status'],
    ],
    fields: [
      ['name', 'Factory name', { max: 150, ...required }],
      ['contactPerson', 'Contact person', { max: 100 }],
      ['phone', 'Phone', phone],
      ['email', 'Email', email],
      ['monthlyCapacity', 'Monthly capacity (pcs)', { type: 'number' }],
      ['compliance', 'Compliance', { max: 100, hint: 'e.g. BSCI, WRAP' }],
      ['status', 'Status', STATUS],
      ['address', 'Address', address],
    ],
  },
  // the ones with "page" open on a page of their own
  requirements: {
    title: 'Requirements',
    one: 'requirement',
    module: 'REQUIREMENTS',
    page: 'requirement.html',
    searchHint: 'Requirement no, buyer or style no',
    columns: [
      ['_id', 'No'], ['buyer', 'Buyer'], ['requirementDate', 'Date', day], ['shipmentDate', 'Shipment', day],
      ['seasonYear', 'Season year'], ['styles', 'Styles'], ['quantity', 'Quantity', 'number'],
    ],
  },
  'tech-packs': {
    title: 'Tech Packs',
    one: 'tech pack',
    module: 'TECH_PACKS',
    page: 'tech-pack.html',
    choose: 'a style',
    parts: {
      fabrics: 'Fabrics', accessories: 'Accessories', measurements: 'Measurement Chart', inquiries: 'Factory Inquiries',
    },
    searchHint: 'Style, description, buyer, season or status',
    columns: [
      ['styleCode', 'Style'], ['description', 'Garment'], ['buyer', 'Buyer'], ['season', 'Season'], ['version', 'Version', 'number'],
      ['status', 'Status', 'status'], ['parts', 'Measure / Fabric / Access. / Inquiry'], ['cost', 'Material cost / pc', 'money'],
    ],
  },
  quotations: {
    title: 'Quotations',
    one: 'quotation',
    module: 'QUOTATIONS',
    page: 'document.html?type=quotation',
    searchHint: 'Quotation no, buyer or currency',
    columns: [
      ['_id', 'No'], ['buyer', 'Buyer'], ['requirement', 'Requirement'], ['quotationDate', 'Date', day], ['validityDate', 'Valid until', day],
      ['currency', 'Currency'], ['fobPrice', 'FOB / pc', 'money'], ['commissionPct', 'Comm. %', 'number'],
    ],
  },
  samples: {
    title: 'Sample Approval',
    one: 'sample',
    module: 'SAMPLES',
    page: 'document.html?type=sample',
    searchHint: 'Sample no, buyer, type or status',
    columns: [
      ['_id', 'No'], ['buyer', 'Buyer'], ['quotation', 'Quotation'], ['sampleType', 'Type'], ['submissionDate', 'Submitted', day],
      ['quantity', 'Quantity', 'number'], ['status', 'Status', 'status'],
    ],
  },
  'purchase-orders': {
    title: 'Purchase Orders',
    one: 'purchase order',
    module: 'PURCHASE_ORDERS',
    page: 'order.html',
    choose: 'an order',
    parts: { tna: 'Production TNA', inspections: 'QC Inspection', shipments: 'Shipments', payments: 'Payments' },
    searchHint: 'Order no, style, buyer or factory',
    columns: [
      ['orderNumber', 'Order no'], ['buyer', 'Buyer'], ['factory', 'Factory'], ['deliveryDate', 'Delivery', day], ['quantity', 'Ordered', 'number'],
      ['shipped', 'Shipped', 'number'], ['amount', 'Amount'], ['status', 'Status', 'status'],
    ],
  },
  users: {
    title: 'User Management',
    one: 'user',
    module: 'USERS',
    searchHint: 'Username or role',
    columns: [['username', 'Username'], ['role', 'Role'], ['status', 'Status', 'status'], ['lastLogin', 'Last login', date]],
    fields: [
      ['username', 'Username', { max: 50, hint: 'No spaces', ...required }],
      ['role', 'Role', { select: ROLES, value: 'MERCHANDISER', ...required }],
      ['status', 'Status', { ...STATUS, hint: 'Set to Active to unlock a locked user' }],
      ['password', 'Password', { type: 'password', max: 72, hint: 'At least 6 characters', editHint: 'Leave empty to keep the old password' }],
    ],
  },
};
