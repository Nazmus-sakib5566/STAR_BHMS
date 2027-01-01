import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDb() {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10000 });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // indexes, needed for the "already exists" checks
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
}
