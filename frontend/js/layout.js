import { api, el } from './api.js';

// js/theme.js listens to it; style.css shows one of the two names
function modeButton() {
  const name = (className, icon, text) => el('span', { className, 'aria-label': `${text} mode` },
    el('span', { text: icon, 'aria-hidden': 'true' }), el('span', { className: 'word', text: ` ${text}` }));
  return el('button', { className: 'button mode-button', type: 'button' }, name('to-dark', '\u{1F319}', 'Night'), name('to-light', '\u2600\uFE0E', 'Light'));
}

function drawTopbar(user) {
  const menuButton = el('button', {
    id: 'menuButton', className: 'menu-button', type: 'button', text: '\u2630', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'menubar',
  });
  const logoutButton = el('button', { id: 'logoutButton', className: 'button button-light', type: 'button', text: 'Log out' });
  document.getElementById('topbar').replaceChildren(
    menuButton,
    el('img', { src: 'images/star_logo.jpg', alt: '', width: '40', height: '40' }),
    el('strong', { className: 'brand', text: 'STAR Buying House' }),
    el('span', { className: 'user-name', text: `${user.username} (${user.role.replace('_', ' ')})` }),
    modeButton(),
    logoutButton,
  );
}

// [name, module for the role rights, page]
const MENU = [
  ['', [['Dashboard', null, 'dashboard.html']]],
  ['Master Setup', [
    ['Buyers', 'BUYERS', 'records.html?type=buyers'], ['Products', 'PRODUCTS', 'records.html?type=products'],
    ['Suppliers', 'SUPPLIERS', 'records.html?type=suppliers'], ['Factories', 'FACTORIES', 'records.html?type=factories'],
    ['Fabrics', 'FABRICS', 'records.html?type=tech-packs&part=fabrics'],
    ['Accessories', 'ACCESSORIES', 'records.html?type=tech-packs&part=accessories'],
  ]],
  ['Merchandising', [
    ['Requirements', 'REQUIREMENTS', 'records.html?type=requirements'],
    ['Tech Packs', 'TECH_PACKS', 'records.html?type=tech-packs'],
    ['Measurement Chart', 'TECH_PACK_SPECS', 'records.html?type=tech-packs&part=measurements'],
    ['Factory Inquiries', 'INQUIRIES', 'records.html?type=tech-packs&part=inquiries'], ['Sample Approval', 'SAMPLES', 'records.html?type=samples'],
  ]],
  ['Production & QC', [
    ['Production TNA', 'TNA', 'records.html?type=purchase-orders&part=tna'],
    ['QC Inspection', 'QC_INSPECTIONS', 'records.html?type=purchase-orders&part=inspections'],
  ]],
  ['Costing & Purchase', [
    ['Quotations', 'QUOTATIONS', 'records.html?type=quotations'],
    ['Purchase Orders', 'PURCHASE_ORDERS', 'records.html?type=purchase-orders'],
    ['Shipments', 'SHIPMENTS', 'records.html?type=purchase-orders&part=shipments'],
    ['Payments', 'PAYMENTS', 'records.html?type=purchase-orders&part=payments'],
  ]],
  ['Reports', [
    ['Buyer List', 'RPT_BUYER_LIST', 'report.html?name=buyer-list'],
    ['Requirement Summary', 'RPT_REQUIREMENT_SUMMARY', 'report.html?name=requirement-summary'],
    ['Tech Pack Sheet', 'RPT_TECH_PACK_SHEET', 'report.html?name=tech-pack-sheet'],
    ['Quotation and PO', 'RPT_QUOTATION_PO', 'report.html?name=quotation-po'],
    ['Order Status', 'RPT_ORDER_STATUS', 'report.html?name=order-status'],
    ['Payment Outstanding', 'RPT_PAYMENT_OUTSTANDING', 'report.html?name=payment-outstanding'],
    ['Commission', 'RPT_COMMISSION', 'report.html?name=commission'],
  ]],
  ['System', [['User Management', 'USERS', 'records.html?type=users']]],
];

const isCurrent = (href, menuHref) => new URL(href, location.href).href === new URL(menuHref ?? location.href.split('#')[0], location.href).href;

function menuItem([label, , href], menuHref) {
  const link = el('a', { className: 'menu-item', text: label, href });
  if (isCurrent(href, menuHref)) link.setAttribute('aria-current', 'page');
  return link;
}

// every menu group has its own colour, see [data-theme] in style.css
const THEMES = {
  'Master Setup': 'blue', Merchandising: 'violet', 'Production & QC': 'teal', 'Costing & Purchase': 'orange', Reports: 'rose', System: 'green',
};
function setTheme(menuHref) {
  const group = MENU.find(([, items]) => items.some(([, , href]) => isCurrent(href, menuHref)));
  document.body.dataset.theme = THEMES[group?.[0]] ?? 'blue';
}

// The menu bar, as in the Forms: a title opens its list; with one list open, pointing at another title opens that one.
function drawMenu(user, menuHref) {
  const bar = document.getElementById('menubar');
  let open = null;
  const show = (group) => {
    if (open) {
      open.list.hidden = true;
      open.button.setAttribute('aria-expanded', 'false');
    }
    open = group;
    if (!group) return;
    group.list.hidden = false;
    group.list.classList.remove('to-left'); // a list that would leave the screen opens to the left
    group.list.classList.toggle('to-left', group.list.getBoundingClientRect().right > document.documentElement.clientWidth);
    group.button.setAttribute('aria-expanded', 'true');
  };

  for (const [title, items] of MENU) {
    const links = items.filter(([, module]) => !module || user.access[module] !== 'NONE').map((item) => menuItem(item, menuHref));
    if (!links.length) continue;
    if (!title) {
      links.forEach((link) => link.classList.add('menu-title'));
      bar.append(...links);
      continue;
    }
    const here = links.some((link) => link.hasAttribute('aria-current'));
    const button = el('button', { className: `menu-title${here ? ' here' : ''}`, type: 'button', text: title, 'aria-expanded': 'false' });
    const list = el('div', { className: 'menu-list' }, ...links);
    list.hidden = true;
    const group = { button, list };
    button.addEventListener('click', () => show(open === group ? null : group));
    button.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse' && open && open !== group) show(group);
    });
    bar.append(el('div', { className: 'menu-group' }, button, list));
  }

  document.addEventListener('click', (event) => {
    if (open && !bar.contains(event.target)) show(null);
  });
  bar.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !bar.contains(event.relatedTarget)) show(null);
  });
  bar.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !open) return;
    open.button.focus();
    show(null);
  });
  return bar;
}

// Checks the login, then draws the top bar and the menu of this role. Returns the user, or null when not logged in.
// menuHref: the menu item to mark, for pages that are not in the menu themselves.
export async function startPage(menuHref) {
  setTheme(menuHref);
  let user;
  try {
    user = await api('/auth/me');
  } catch (error) {
    if (error.status === 401) {
      location.replace('index.html');
      return null;
    }
    throw error;
  }

  drawTopbar(user);

  const bar = drawMenu(user, menuHref);
  const menuButton = document.getElementById('menuButton');
  menuButton.addEventListener('click', () => {
    menuButton.setAttribute('aria-expanded', String(bar.classList.toggle('open')));
  });

  document.getElementById('logoutButton').addEventListener('click', async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
      location.replace('index.html');
    } catch (error) {
      document.getElementById('message').textContent = error.message;
    }
  });
  return user;
}
