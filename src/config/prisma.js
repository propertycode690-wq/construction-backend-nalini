const { env } = require('./env');

let prismaInstance = null;

function getPrismaClient() {
  if (prismaInstance) {
    return prismaInstance;
  }

  // eslint-disable-next-line global-require
  const { PrismaClient } = require('@prisma/client');
  prismaInstance = new PrismaClient({
    datasources: env.databaseUrl ? { db: { url: env.databaseUrl } } : undefined,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

  return prismaInstance;
}

async function disconnectPrisma() {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}

module.exports = {
  getPrismaClient,
  disconnectPrisma,
};
