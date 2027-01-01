import { el } from './api.js';

// Draws the tab buttons in #tabs and shows the panel of the open tab.
// tabs: { name: title }, shown: names to draw, counts: { name: number }
export function drawTabBar(tabs, shown, counts, open, onOpen) {
  document.getElementById('tabs').replaceChildren(...shown.map((name) => {
    const button = el('button', {
      id: `tab-${name}`, className: 'tab', type: 'button', role: 'tab',
      text: counts[name] === undefined ? tabs[name] : `${tabs[name]} (${counts[name]})`,
      'aria-selected': String(name === open), 'aria-controls': `panel-${name}`,
    });
    button.addEventListener('click', () => {
      onOpen(name);
      document.getElementById(`tab-${name}`).focus();
    });
    return button;
  }));
  for (const name of Object.keys(tabs)) document.getElementById(`panel-${name}`).hidden = name !== open;
}

export function makePanels(tabs) {
  document.getElementById('panels').replaceChildren(...Object.keys(tabs).map((name) =>
    el('div', { id: `panel-${name}`, role: 'tabpanel', 'aria-labelledby': `tab-${name}` })));
}

// name: value pairs under the page title; a value is a text or an element
export function drawFacts(facts) {
  document.getElementById('facts').replaceChildren(...facts.map(([name, value]) =>
    el('div', {}, el('dt', { text: `${name}:` }), el('dd', {}, value))));
}
