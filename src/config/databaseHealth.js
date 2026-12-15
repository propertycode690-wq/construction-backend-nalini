const mysql = require('mysql2/promise');
const { env } = require('./env');

const REQUIRED_DB = 'construction-new';

/**
 * Performs a lightweight, read-only connectivity check against the existing
 * XAMPP MySQL/MariaDB database `construction-new`.
 * Never creates, alters, or deletes any schema or data.
 */
async function checkDatabaseConnection() {
  const url = env.databaseUrl;
  if (!url || url.includes('YOUR_USERNAME')) {
    return {
      connected: false,
      database: REQUIRED_DB,
      message: 'DATABASE_URL is not configured in backend/.env',
    };
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return {
      connected: false,
      database: REQUIRED_DB,
      message: 'DATABASE_URL format is invalid',
    };
  }

  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (dbName !== REQUIRED_DB) {
    return {
      connected: false,
      database: dbName,
      message: `Refusing connection: database must be "${REQUIRED_DB}"`,
    };
  }

  let conn;
  try {
    conn = await mysql.createConnection({
      host: parsed.hostname,
      port: Number(parsed.port) || 3306,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      database: dbName,
      connectTimeout: 4000,
    });

    const [[row]] = await conn.query('SELECT VERSION() AS version, DATABASE() AS db');
    return {
      connected: true,
      database: row.db,
      version: row.version,
      message: 'Database connected successfully',
    };
  } catch (err) {
    return {
      connected: false,
      database: dbName,
      message: err.code || err.message || 'Unable to connect to MySQL',
    };
  } finally {
    if (conn) {
      await conn.end().catch(() => {});
    }
  }
}

module.exports = {
  checkDatabaseConnection,
};
