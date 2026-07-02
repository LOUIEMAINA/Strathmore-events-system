import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'path';

import authRoutes from './src/routes/authRoutes.js';
import eventRoutes from './src/routes/eventRoutes.js';
import ticketRoutes from './src/routes/ticketRoutes.js';
import paymentRoutes from './src/routes/paymentRoutes.js';
import venueRoutes from './src/routes/venueRoutes.js';
import pool from './src/config/db.js';
import errorHandler from './src/middleware/errorMiddleware.js';
import AppError from './src/utils/AppError.js';

const app = express();

app.use((req, res, next) => {
  req.db = pool;
  next();
});

// ── Global middleware ────────────────────────────────────────────────────────
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

app.use('/uploads', express.static(path.join(process.cwd(), 'public', 'uploads')));

// ── Health check ──────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'success', message: 'Strathmore Event Management API (MySQL) is running.' });
});

// ── Route mounting ────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/venues', venueRoutes);

// ── 404 handler ───────────────────────────────────────────────────────────
app.all('*', (req, res, next) => {
  next(new AppError(`Cannot find ${req.originalUrl} on this server.`, 404));
});

// ── Centralized error handler (must be last) ─────────────────────────────────
app.use(errorHandler);

export default app;
