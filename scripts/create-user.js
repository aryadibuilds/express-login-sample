/* Creates or updates a user with a bcrypt-hashed password.
 * Usage: node scripts/create-user.js <email> <name> <password> */
const bcrypt = require('bcrypt');
const db = require('../src/db/pool');

const BCRYPT_ROUNDS = 12;

async function main() {
  const [email, name, password] = process.argv.slice(2);
  if (!email || !name || !password) {
    console.error('Usage: node scripts/create-user.js <email> <name> <password>');
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const { rows } = await db.query(
    `INSERT INTO users (email, name, password_hash)
     VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash
     RETURNING id, email, name`,
    [email.toLowerCase(), name, passwordHash],
  );

  console.log('User saved:', rows[0]);
  await db.pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
