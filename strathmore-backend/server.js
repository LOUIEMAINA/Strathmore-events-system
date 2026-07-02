import dotenv from 'dotenv';
dotenv.config();

// NOTE: these are dynamic imports (not static `import ... from`) deliberately.
// Static ES Module imports are hoisted above ALL other code in the file —
// including the dotenv.config() call above — so a static import of db.js
// would build the MySQL connection pool using empty/undefined env vars,
// before dotenv ever populated process.env. Dynamic import() runs at its
// actual position in the code, after dotenv.config() has completed.
const { default: app } = await import('./app.js');
const { verifyConnection } = await import('./src/config/db.js');

process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION] Shutting down...', err);
  process.exit(1);
});

const PORT = process.env.PORT || 5001;

const startServer = async () => {
  try {
    await verifyConnection();
  } catch (err) {
    console.error('[MySQL] Could not connect to the database. Check your .env settings.', err.message);
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`[Server] Strathmore Event Management API (MySQL) running on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  });

  process.on('unhandledRejection', (err) => {
    console.error('[UNHANDLED REJECTION] Shutting down gracefully...', err);
    server.close(() => process.exit(1));
  });

  process.on('SIGTERM', () => {
    console.log('[Server] SIGTERM received. Closing server gracefully...');
    server.close(() => console.log('[Server] Process terminated.'));
  });
};

startServer();
