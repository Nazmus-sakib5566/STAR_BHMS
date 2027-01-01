import mongoose from 'mongoose';
import { ROLES } from '../config/access.js';

const userSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 50, match: /^\S+$/ },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true, enum: ROLES },
    isActive: { type: Boolean, default: true },
    failedLogins: { type: Number, default: 0 },
    lastLogin: Date,
    sessionVersion: { type: Number, default: 0 }, // raised with a new password: older logins stop working
  },
  { timestamps: true, collection: 'APP_USERS' },
);

export const User = mongoose.model('User', userSchema);
