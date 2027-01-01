import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { authRouter } from './routes/auth.js';
import { dashboardRouter } from './routes/dashboard.js';
import { mastersRouter } from './routes/masters.js';
import { requirementsRouter } from './routes/requirements.js';
import { techPacksRouter } from './routes/techPacks.js';
import { quotationsRouter } from './routes/quotations.js';
import { samplesRouter } from './routes/samples.js';
import { purchaseOrdersRouter } from './routes/purchaseOrders.js';
import { reportsRouter } from './routes/reports.js';
import { documentsRouter } from './routes/documents.js';
import { usersRouter } from './routes/users.js';
import { HttpError } from './utils/errors.js';

const frontend = path.resolve(import.meta.dirname, '../../frontend');

export const app = express();

// plain http is used on the local PC, so the browser must not be told to switch to https
app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: null } } }));
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use('/api/auth', authRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/users', usersRouter);
app.use('/api/requirements', requirementsRouter);
app.use('/api/tech-packs', techPacksRouter);
app.use('/api/quotations', quotationsRouter);
app.use('/api/samples', samplesRouter);
app.use('/api/purchase-orders', purchaseOrdersRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/documents', documentsRouter);
app.use('/api', mastersRouter);
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found.' }));

app.use(express.static(frontend));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message, fields: err.fields });
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ message: status === 500 ? 'Server error. Please try again.' : 'Bad request.' });
});
