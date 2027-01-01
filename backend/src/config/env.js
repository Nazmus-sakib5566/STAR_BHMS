import path from 'node:path';
import dotenv from 'dotenv';

// found from any folder the program is started in
dotenv.config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

const { MONGODB_URI, JWT_SECRET, PORT = '5000', NODE_ENV = 'development' } = process.env;

const problems = [];
if (!MONGODB_URI || MONGODB_URI.includes('<')) problems.push('MONGODB_URI is not set');
if (!JWT_SECRET || JWT_SECRET.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
if (problems.length) {
  console.error(`Check backend/.env (see .env.example): ${problems.join('; ')}.`);
  process.exit(1);
}

export const env = {
  mongoUri: MONGODB_URI,
  jwtSecret: JWT_SECRET,
  port: Number(PORT),
  isProduction: NODE_ENV === 'production',
};
