// Creates tables, seeds roles/permissions and creates the first admin account.
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./pool');

async function main() {
  const schema = fs.readFileSync(path.join(__dirname, '..', '..', 'db', 'schema.sql'), 'utf8');
  await db.query(schema);
  console.log('Schema applied and roles seeded.');

  const email = (process.env.ADMIN_EMAIL || 'admin@sentinel.local').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'ChangeMe!12345';

  // Never create an admin with the well-known default password on a real (non-local) database.
  let dbHost = '';
  try { dbHost = new URL(process.env.DATABASE_URL).hostname; } catch { /* ignore */ }
  const isLocal = ['localhost', '127.0.0.1', '::1', ''].includes(dbHost);
  if (!isLocal && password === 'ChangeMe!12345') {
    console.error('Refusing to create an admin with the default password on a remote database.');
    console.error('Set ADMIN_PASSWORD to a strong, unique password and run this again.');
    await db.pool.end();
    process.exit(1);
  }

  const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rowCount === 0) {
    const hash = await bcrypt.hash(password, 12);
    await db.query(
      `INSERT INTO users (email, full_name, password_hash, role_id)
       VALUES ($1, $2, $3, (SELECT id FROM roles WHERE name = 'admin'))`,
      [email, 'System Administrator', hash]
    );
    console.log(`Admin account created: ${email}`);
    console.log('Change this password after your first login.');
  } else {
    console.log('Admin account already exists, skipping.');
  }
  // Optional read-only style demo account for recruiters (a manager can view but not change anything).
  const demoEmail = (process.env.DEMO_MANAGER_EMAIL || '').toLowerCase();
  const demoPassword = process.env.DEMO_MANAGER_PASSWORD || '';
  if (demoEmail && demoPassword) {
    const demo = await db.query('SELECT id FROM users WHERE email = $1', [demoEmail]);
    if (demo.rowCount === 0) {
      const hash = await bcrypt.hash(demoPassword, 12);
      await db.query(
        `INSERT INTO users (email, full_name, password_hash, role_id)
         VALUES ($1, 'Demo Manager', $2, (SELECT id FROM roles WHERE name = 'manager'))`,
        [demoEmail, hash]
      );
      console.log(`Demo manager account created: ${demoEmail}`);
    } else {
      console.log('Demo manager already exists, skipping.');
    }
  }
  await db.pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
