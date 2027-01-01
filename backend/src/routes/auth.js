import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { User } from '../models/User.js';
import { accessMap } from '../config/access.js';
import { startSession, endSession, requireLogin } from '../middleware/auth.js';

const MAX_TRIES = 5;
const WRONG = 'Invalid username or password.';
// compared when the username does not exist, so both cases take the same time
const DUMMY_HASH = bcrypt.hashSync('no-such-user', 12);

const userInfo = (u) => ({ username: u.username, role: u.role, access: accessMap(u.role) });

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Please try again in 15 minutes.' },
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    return res.status(400).json({ message: 'Please enter both username and password.' });
  }

  const user = await User.findOne({ username: username.trim().toUpperCase() }).select('+passwordHash');
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user) return res.status(401).json({ message: WRONG });
  if (!user.isActive) {
    return res.status(403).json({ message: 'Your account is locked or inactive. Contact the System Administrator.' });
  }

  if (!ok) {
    const after = await User.findByIdAndUpdate(user._id, { $inc: { failedLogins: 1 } }, { returnDocument: 'after' });
    // the admin is never locked, otherwise nobody could unlock the others
    if (after && after.role !== 'ADMIN' && after.failedLogins >= MAX_TRIES) {
      await User.updateOne({ _id: user._id }, { isActive: false });
      return res.status(403).json({
        message: 'Too many wrong attempts. Your account is now locked. Contact the System Administrator.',
      });
    }
    return res.status(401).json({ message: WRONG });
  }

  await User.updateOne({ _id: user._id }, { failedLogins: 0, lastLogin: new Date() });
  startSession(res, user);
  res.json(userInfo(user));
});

authRouter.post('/logout', (req, res) => {
  endSession(res);
  res.json({ message: 'Logged out.' });
});

authRouter.get('/me', requireLogin, (req, res) => res.json(userInfo(req.user)));
