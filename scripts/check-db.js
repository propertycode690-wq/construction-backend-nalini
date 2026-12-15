/**
 * READ-ONLY database connectivity check for the existing XAMPP database `construction-new`.
 * Runs only SELECT / SHOW statements. It never creates, alters, or deletes anything.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mysql = require('mysql2/promise');

const REQUIRED_DB = 'construction-new';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url || url.includes('YOUR_USERNAME')) {
    console.error('DATABASE_URL is not configured in backend/.env yet.');
    process.exit(1);
  }

  const parsed = new URL(url);
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (dbName !== REQUIRED_DB) {
    console.error(`Refusing to run: database must be "${REQUIRED_DB}", found "${dbName}".`);
    process.exit(1);
  }

  const conn = await mysql.createConnection({
    host: parsed.hostname,
    port: Number(parsed.port) || 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: dbName,
  });

  const [[ver]] = await conn.query('SELECT VERSION() AS version, DATABASE() AS db');
  console.log(`Connected OK. Server version: ${ver.version} | Database: ${ver.db}`);

  const [tables] = await conn.query('SHOW FULL TABLES');
  if (tables.length === 0) {
    console.log('Database is EMPTY (0 tables).');
  } else {
    console.log(`Found ${tables.length} existing table(s):`);
    for (const row of tables) {
      const name = Object.values(row)[0];
      const [[c]] = await conn.query('SELECT COUNT(*) AS n FROM ??', [name]);
      console.log(` - ${name} (${c.n} rows)`);
    }
  }
  await conn.end();
}

main().catch((err) => {
  console.error('Connection check failed:', err.code || err.message);
  process.exit(1);
});
