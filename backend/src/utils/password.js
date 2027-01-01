import bcrypt from 'bcryptjs';

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 6) return 'Password must be at least 6 characters.';
  if (Buffer.byteLength(password) > 72) return 'Password is too long (at most 72 characters).'; // bcrypt ignores the rest
  return null;
}

export const hashPassword = (password) => bcrypt.hash(password, 12);
