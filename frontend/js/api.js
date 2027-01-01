// a moving line on top of the page shows that the server is working
let running = 0;
function busy(change) {
  running += change;
  document.documentElement.classList.toggle('busy', running > 0);
}

// One place for all server calls. Throws an Error with a message that can be shown to the user.
export async function api(path, { method = 'GET', body } = {}) {
  let res;
  busy(1);
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the server. Check that the backend is running.');
  } finally {
    busy(-1);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.message || 'Something went wrong.');
    error.status = res.status;
    error.fields = data.fields; // inputs to mark
    throw error;
  }
  return data;
}

// Makes an element; text is always set as text, never as HTML.
export function el(tag, { className, text, ...attributes } = {}, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}
