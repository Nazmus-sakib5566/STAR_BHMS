// Makes the first ADMIN user: npm run create-admin
import readline from 'node:readline/promises';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { passwordProblem, hashPassword } from '../src/utils/password.js';

const rl = readline.createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator]();
const ask = async (question) => {
  process.stdout.write(question);
  return ((await lines.next()).value ?? '').trim();
};

try {
  await connectDb();
  const username = await ask('Username: ');
  const password = await ask('Password (6 or more characters, shown while typing): ');
  if (!username || /\s/.test(username)) throw new Error('Username is empty or has spaces.');
  if (passwordProblem(password)) throw new Error(passwordProblem(password));
  if (await User.exists({ username: username.toUpperCase() })) throw new Error('This username already exists.');
  const user = await User.create({ username, passwordHash: await hashPassword(password), role: 'ADMIN' });
  console.log(`\nAdmin ${user.username} created.`);
} catch (err) {
  console.error(`\nNot created: ${err.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  await mongoose.disconnect();
}
