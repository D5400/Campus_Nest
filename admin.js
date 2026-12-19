require('dotenv').config();

const db = require('./src/db');
const { issueCode } = require('./src/services/auth-codes');

const args = process.argv.slice(2);
const command = args.shift();
const valueFlags = {};
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--') && args[i + 1] && !args[i + 1].startsWith('--')) {
    valueFlags[args[i].slice(2)] = args[++i];
  }
}
const positional = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) {
    i++;
  } else {
    positional.push(args[i]);
  }
}

async function requireAdmin() {
  const email = String(valueFlags['acting-email'] || '').trim().toLowerCase();
  if (!email) throw new Error('Provide --acting-email admin@example.com.');
  const [rows] = await db.execute("SELECT id,role FROM users WHERE email=? AND role='admin' AND is_active=TRUE LIMIT 1", [email]);
  if (!rows.length) throw new Error('The acting account is not an authorized active administrator.');
  return rows[0];
}

async function findUser(identifier) {
  if (!identifier) throw new Error('Provide an email address or numeric user ID.');
  const [rows] = /^\d+$/.test(identifier)
    ? await db.execute('SELECT * FROM users WHERE id=? LIMIT 1', [Number(identifier)])
    : await db.execute('SELECT * FROM users WHERE email=? LIMIT 1', [identifier.trim().toLowerCase()]);
  if (!rows.length) throw new Error('User not found.');
  return rows[0];
}

async function main() {
  if (!command) throw new Error('Usage: node admin.js <pending|users|approve|reject|suspend|reactivate|generate-otp> --acting-email admin@example.com [email-or-id]');
  await requireAdmin();

  if (command === 'pending') {
    const [rows] = await db.query("SELECT id,full_name,email,phone,role,account_status,created_at FROM users WHERE account_status='pending_verification' ORDER BY created_at");
    console.table(rows);
  } else if (command === 'users') {
    const [rows] = await db.query('SELECT id,full_name,email,phone,role,is_active,email_verified,phone_verified,account_status,created_at FROM users ORDER BY created_at DESC');
    console.table(rows);
  } else if (['approve', 'reject', 'suspend', 'reactivate'].includes(command)) {
    const identifier = positional[0];
    const user = await findUser(identifier);
    if (command === 'approve') {
      await db.execute("UPDATE users SET is_verified=TRUE,is_active=TRUE,email_verified=TRUE,account_status='active',session_version=session_version+1 WHERE id=?", [user.id]);
      console.log(`Approved ${user.email}.`);
    } else if (command === 'reject') {
      await db.execute("UPDATE users SET is_active=FALSE,account_status='suspended',session_version=session_version+1 WHERE id=?", [user.id]);
      console.log(`Rejected/suspended ${user.email}.`);
    } else if (command === 'suspend') {
      await db.execute("UPDATE users SET is_active=FALSE,account_status='suspended',session_version=session_version+1 WHERE id=?", [user.id]);
      console.log(`Suspended ${user.email}.`);
    } else {
      await db.execute("UPDATE users SET is_active=TRUE,account_status=IF(email_verified=TRUE AND (phone IS NULL OR phone_verified=TRUE),'active','pending_verification'),session_version=session_version+1 WHERE id=?", [user.id]);
      console.log(`Reactivated ${user.email}.`);
    }
  } else if (command === 'generate-otp') {
    const identifier = positional[0];
    const user = await findUser(identifier);
    const delivery = await issueCode({ userId: user.id, purpose: 'email_verification', channel: 'email' });
    console.log(`Verification code issued for ${user.email}; expires in ${delivery.expires_in_seconds / 60} minutes.`);
  } else {
    throw new Error(`Unknown command: ${command}`);
  }
} 

main().finally(() => db.end()).catch(error => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
