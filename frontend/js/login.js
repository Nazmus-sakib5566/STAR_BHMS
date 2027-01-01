import { api } from './api.js';

const form = document.getElementById('loginForm');
const button = document.getElementById('loginButton');
const message = document.getElementById('message');

const hour = new Date().getHours();
const part = [[5, 'night'], [12, 'morning'], [17, 'afternoon'], [24, 'evening']].find(([end]) => hour < end)[1];
document.getElementById('greeting').textContent = part === 'night' ? 'Welcome back' : `Good ${part}`;

const showPassword = document.getElementById('showPassword');
function setPasswordShown(shown) {
  form.password.type = shown ? 'text' : 'password';
  showPassword.textContent = shown ? 'Hide' : 'Show';
  showPassword.setAttribute('aria-pressed', String(shown));
}
showPassword.addEventListener('click', () => {
  setPasswordShown(form.password.type === 'password');
  form.password.focus();
});

const capsLock = document.getElementById('capsLock');
for (const type of ['keydown', 'keyup']) {
  form.password.addEventListener(type, (event) => {
    capsLock.textContent = event.getModifierState?.('CapsLock') ? 'Caps Lock is on' : '';
  });
}
form.password.addEventListener('blur', () => { capsLock.textContent = ''; });

api('/auth/me').then(() => location.replace('dashboard.html')).catch(() => {});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  message.textContent = '';
  message.classList.remove('success');
  const username = form.username.value.trim();
  const password = form.password.value;
  if (!username || !password) {
    message.textContent = 'Please enter both username and password.';
    (username ? form.password : form.username).focus();
    return;
  }
  setPasswordShown(false);
  button.disabled = true;
  button.textContent = 'Checking...';
  button.classList.add('loading');
  try {
    const user = await api('/auth/login', { method: 'POST', body: { username, password } });
    message.classList.add('success');
    message.textContent = `Welcome, ${user.username}`;
    button.textContent = 'Opening...';
    document.body.classList.add('leaving'); // short goodbye of the card, see style.css
    setTimeout(() => location.replace('dashboard.html'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 550);
  } catch (error) {
    message.textContent = error.message;
    form.password.value = '';
    form.password.focus();
    button.disabled = false;
    button.textContent = 'Log in';
    button.classList.remove('loading');
  }
});
