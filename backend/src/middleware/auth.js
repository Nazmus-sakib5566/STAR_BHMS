import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { accessLevel } from '../config/access.js';
import { HttpError } from '../utils/errors.js';

const COOKIE = 'star_session';
const HOURS = 8;
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: env.isProduction, path: '/' };

export function startSession(res, user) {
  const token = jwt.sign({ sub: String(user._id), v: user.sessionVersion }, env.jwtSecret, { expiresIn: `${HOURS}h` });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: HOURS * 3600 * 1000 });
}

export const endSession = (res) => res.clearCookie(COOKIE, cookieOptions);

// The user is read on every request, so a locked account or changed role works at once.
export async function requireLogin(req, res, next) {
  let payload;
  try {
    payload = jwt.verify(req.cookies[COOKIE], env.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ message: 'Please log in first.' });
  }
  const user = await User.findById(payload.sub);
  if (!user?.isActive || payload.v !== user.sessionVersion) {
    endSession(res);
    return res.status(401).json({ message: 'Please log in first.' });
  }
  req.user = user;
  next();
}

const LEVELS = ['NONE', 'VIEW', 'EDIT', 'FULL'];
const ACTIONS = { VIEW: 'open this screen', EDIT: 'add or change records here', FULL: 'delete records here' };

// Use after requireLogin: requireAccess('BUYERS', 'EDIT')
export const requireAccess = (module, needed) => (req, res, next) => {
  const { role } = req.user;
  const level = accessLevel(role, module);
  if (LEVELS.indexOf(level) < LEVELS.indexOf(needed)) {
    const action = ACTIONS[level === 'NONE' ? 'VIEW' : needed];
    throw new HttpError(403, `Your role (${role}) cannot ${action}. Please ask the administrator.`);
  }
  next();
};
