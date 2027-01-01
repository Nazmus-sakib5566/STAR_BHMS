// User Management, ADMIN only.
import { Router } from 'express';
import mongoose from 'mongoose';
import { requireLogin, requireAccess, startSession } from '../middleware/auth.js';
import { ROLES } from '../config/access.js';
import { User } from '../models/User.js';
import { HttpError, saveDoc } from '../utils/errors.js';
import { listPage, searchFilter } from '../utils/list.js';
import { passwordProblem, hashPassword } from '../utils/password.js';

const duplicates = { username: 'This username is already taken.' };

const show = (u) => ({
  _id: u._id, username: u.username, role: u.role, status: u.isActive ? 'Active' : 'Inactive',
  lastLogin: u.lastLogin, failedLogins: u.failedLogins,
});

// Checks the request and puts it in the user document.
async function fill(user, { username, role, status, password } = {}) {
  const name = typeof username === 'string' ? username.trim() : '';
  const missing = [!name && 'username', !role && 'role', !status && 'status', user.isNew && !password && 'password']
    .filter(Boolean);
  if (missing.length) {
    const labels = missing.map((m) => m[0].toUpperCase() + m.slice(1)).join(', ');
    throw new HttpError(400, `Please fill in: ${labels}.`, missing);
  }
  if (/\s/.test(name)) throw new HttpError(400, 'Username cannot contain spaces.', ['username']);
  if (name.length > 50) throw new HttpError(400, 'Username can have at most 50 characters.', ['username']);
  if (!ROLES.includes(role)) throw new HttpError(400, 'Role is not valid.', ['role']);
  if (!['Active', 'Inactive'].includes(status)) throw new HttpError(400, 'Status is not valid.', ['status']);

  const isActive = status === 'Active';
  if (password) {
    const problem = passwordProblem(password);
    if (problem) throw new HttpError(400, problem, ['password']);
    user.passwordHash = await hashPassword(password);
    user.sessionVersion += 1;
  }
  // unlocking, or a new password, gives the user all login attempts back
  if (password || (isActive && !user.isActive)) user.failedLogins = 0;
  user.set({ username: name, role, isActive });
}

async function find(id) {
  const user = mongoose.isValidObjectId(id) ? await User.findById(id) : null;
  if (!user) throw new HttpError(404, 'This user no longer exists.');
  return user;
}

export const usersRouter = Router();
usersRouter.use(requireLogin, requireAccess('USERS', 'FULL'));

usersRouter.get('/', async (req, res) => {
  const list = await listPage(User, searchFilter(req.query.search, ['username', 'role']), { username: 1 }, req.query.page);
  res.json({ ...list, items: list.items.map(show) });
});

usersRouter.post('/', async (req, res) => {
  const user = new User();
  await fill(user, req.body);
  await saveDoc(user, duplicates);
  res.status(201).json(show(user));
});

// Nobody can change or delete their own admin access, so at least one active admin always stays.
usersRouter.put('/:id', async (req, res) => {
  const user = await find(req.params.id);
  const isSelf = user._id.equals(req.user._id);
  if (isSelf && (req.body?.role !== 'ADMIN' || req.body?.status !== 'Active')) {
    throw new HttpError(409, 'You cannot remove your own admin access.', ['role', 'status']);
  }
  await fill(user, req.body);
  await saveDoc(user, duplicates);
  if (isSelf) startSession(res, user); // stay logged in after changing the own password
  res.json(show(user));
});

usersRouter.delete('/:id', async (req, res) => {
  const user = await find(req.params.id);
  if (user._id.equals(req.user._id)) throw new HttpError(409, 'You cannot delete the user you are logged in with.');
  await user.deleteOne();
  res.json({ message: 'Deleted successfully.' });
});
