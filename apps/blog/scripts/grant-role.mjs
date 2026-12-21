// Sets a person's role. The only way to make the first admin: nothing in the app promotes anyone to a role the inviter does not hold, and no
// request can reach this. Run it on purpose, against the database you mean:
//
//   DATABASE_URL=postgres://... node scripts/grant-role.mjs <email> <reader|contributor|editor|admin> [--precreate]
//
// The person signs in once first (with Google or the e-mailed code), so the row exists and only its role changes. Without an account the script
// stops, unless --precreate: then it makes the row now, with an unconfirmed address, and the role waits for the sign-in. Only the e-mailed code
// can enter such a row (it is the proof of the address): Google refuses to attach itself to an address the blog never saw confirmed, so with
// MAIL_ADAPTER=off a precreated address would be locked out. The change is written to audit_events with the role and the user's id, never the address.
import pg from 'pg';
import { v7 as newId } from 'uuid';

const roles = ['reader', 'contributor', 'editor', 'admin'];
const args = process.argv.slice(2).map((value) => value.trim());
const precreate = args.includes('--precreate');
const [email = '', role = ''] = args.filter((value) => value !== '--precreate');
const address = email.toLowerCase();

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || !roles.includes(role)) {
  console.error(`Usage: node scripts/grant-role.mjs <email> <${roles.join('|')}> [--precreate]`);
  process.exit(1);
}
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL (or DATABASE_URL_UNPOOLED).');
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('begin');
  const found = await client.query('select id from users where email = $1 for update', [address]);
  const userId = found.rows[0]?.id ?? newId();
  if (found.rowCount === 0 && !precreate) throw new Error(`no account uses ${address} yet: sign in once with that address, then run this again (or pass --precreate; see the top of this file)`);
  if (found.rowCount === 0) await client.query("insert into users (id, name, email, email_verified, role) values ($1, '', $2, false, $3)", [userId, address, role]);
  else await client.query('update users set role = $2, updated_at = now() where id = $1', [userId, role]);
  await client.query("insert into audit_events (id, action, entity_type, entity_id, data) values ($1, 'role.granted', 'user', $2, $3)", [newId(), userId, { role }]);
  await client.query('commit');
  console.log(`${found.rowCount === 0 ? 'created' : 'updated'}: ${address} is now ${role} (host ${new URL(url).host})`);
} catch (error) {
  await client.query('rollback').catch(() => {});
  throw error;
} finally {
  await client.end();
}
