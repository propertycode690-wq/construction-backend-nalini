const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
const { env } = require('./env');
const { getPrismaClient } = require('./prisma');
const { checkDatabaseConnection } = require('./databaseHealth');

const BACKEND_ROOT = path.resolve(__dirname, '../..');
const PRISMA_CLI_PATH = path.join(
  BACKEND_ROOT,
  'node_modules',
  'prisma',
  'build',
  'index.js'
);
const GENERATED_CLIENT_ENTRY = path.join(
  BACKEND_ROOT,
  'node_modules',
  '.prisma',
  'client',
  'index.js'
);

function runPrismaCli(args) {
  if (!fs.existsSync(PRISMA_CLI_PATH)) {
    throw new Error(
      `Prisma CLI not found at ${PRISMA_CLI_PATH}. Run "npm install" inside backend/.`
    );
  }
  execFileSync(process.execPath, [PRISMA_CLI_PATH, ...args], {
    cwd: BACKEND_ROOT,
    stdio: 'inherit',
    env: process.env,
  });
}

async function getMysqlConnection() {
  const parsed = new URL(env.databaseUrl);
  return mysql.createConnection({
    host: parsed.hostname,
    port: Number(parsed.port) || 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    connectTimeout: 4000,
  });
}

/**
 * Safely initializes Prisma Client, creates tables ONLY when `construction-new`
 * is completely empty (0 tables), and runs the idempotent seed ONLY when `users`
 * has 0 rows. Never drops, resets, or overwrites existing tables or data.
 */
async function ensureDatabaseReady() {
  const dbCheck = await checkDatabaseConnection();
  if (!dbCheck.connected) {
    console.warn(
      `[construction-new-backend] Database connection failed (${dbCheck.database}): ${dbCheck.message}`
    );
    return dbCheck;
  }

  console.log(
    `[construction-new-backend] Database connected successfully (${dbCheck.database} | ${dbCheck.version})`
  );

  // 1. Ensure Prisma Client is actually generated (not just the default uninitialized stub)
  const needsPrismaGenerate =
    !fs.existsSync(GENERATED_CLIENT_ENTRY) ||
    fs.readFileSync(GENERATED_CLIENT_ENTRY, 'utf8').includes('did not initialize yet');

  if (needsPrismaGenerate) {
    console.log('[construction-new-backend] Generating Prisma Client...');
    runPrismaCli(['generate']);
  }

  // 2. Inspect existing tables in `construction-new`
  let conn = await getMysqlConnection();
  let tableCount = 0;
  let userCount = 0;
  try {
    const [tables] = await conn.query('SHOW FULL TABLES');
    tableCount = tables.length;

    if (tableCount === 0) {
      await conn.end();
      conn = null;
      console.log(
        '[construction-new-backend] `construction-new` has 0 tables. Creating tables from schema.prisma...'
      );
      runPrismaCli(['db', 'push', '--skip-generate']);
      conn = await getMysqlConnection();
      const [afterTables] = await conn.query('SHOW FULL TABLES');
      tableCount = afterTables.length;
      console.log(
        `[construction-new-backend] Created ${tableCount} tables inside construction-new.`
      );
    }

    // 3. Seed only if `users` table is empty
    const [hasUsersTable] = await conn.query("SHOW TABLES LIKE 'users'");
    if (hasUsersTable.length > 0) {
      const [[row]] = await conn.query('SELECT COUNT(*) AS count FROM users');
      userCount = Number(row.count) || 0;
    }
  } finally {
    if (conn) {
      await conn.end().catch(() => {});
    }
  }

  if (userCount === 0) {
    console.log(
      '[construction-new-backend] Empty users table detected. Seeding initial roles, properties, projects, budgets & users...'
    );
    // eslint-disable-next-line global-require
    const { seedDatabase } = require('../../prisma/seed');
    const prisma = getPrismaClient();
    await seedDatabase(prisma);
  } else {
    // If seeded demo accounts still carry the legacy generic Password123! hash, upgrade them to role-specific passwords
    // eslint-disable-next-line global-require
    const bcrypt = require('bcryptjs');
    const prisma = getPrismaClient();
    const adminUser = await prisma.user.findUnique({ where: { id: 'usr-1' } });
    if (adminUser && (await bcrypt.compare('Password123!', adminUser.passwordHash))) {
      // eslint-disable-next-line global-require
      const { seedDatabase } = require('../../prisma/seed');
      await seedDatabase(prisma, { updateDemoPasswords: true });
    }
  }

  console.log(
    `[construction-new-backend] Database ready (${dbCheck.database} | ${tableCount} tables)`
  );
  return { ...dbCheck, tableCount };
}

module.exports = {
  ensureDatabaseReady,
};
