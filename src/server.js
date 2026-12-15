const { app } = require('./app');
const { env } = require('./config/env');
const { disconnectPrisma } = require('./config/prisma');
const { ensureDatabaseReady } = require('./config/bootstrapDb');

async function startServer() {
  await ensureDatabaseReady().catch((err) => {
    console.error('[construction-new-backend] Database bootstrap error:', err.message);
  });

  const server = app.listen(env.port, () => {
    console.log(
      `[construction-new-backend] Listening on http://localhost:${env.port}/api/v1/health (${env.nodeEnv})`
    );
    if (env.warnings.length > 0) {
      env.warnings.forEach((w) => console.warn(`[CONFIG NOTICE] ${w}`));
    }
  });

  async function gracefulShutdown(signal) {
    console.log(`[construction-new-backend] Received ${signal}. Shutting down cleanly...`);
    server.close(async () => {
      await disconnectPrisma();
      process.exit(0);
    });
  }

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer();
