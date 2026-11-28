import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const root = new URL('../src/Meowv.Api.Modules.Studio/Infrastructure/', import.meta.url);
const schema = readFileSync(new URL('StudioSchema.cs', root), 'utf8').match(/Ddl = """([\s\S]*?)""";/)[1];
const store = readFileSync(new URL('StudioAccountStore.cs', root), 'utf8');
const consume = store.match(/ConsumeEmailTokenSql = """([\s\S]*?)""";/)[1];
const now = '2026-11-28T13:00:00.0000000+00:00';
const later = '2026-11-28T14:00:00.0000000+00:00';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON;');
  db.exec(schema);
  for (const id of ['a', 'b']) {
    db.prepare(`INSERT INTO studio_users(id, username, username_lower, email, password_hash, role, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'prior-hash', 'user', ?, ?)`).run(id, id, id, id + '@fixture.test', now, now);
  }
  const insert = db.prepare('INSERT INTO studio_email_tokens VALUES (?, ?, ?, ?, ?, ?, null)');
  insert.run('first', 'a', 'VerifyEmail', 'first-hash', now, later);
  insert.run('second', 'a', 'ResetPassword', 'second-hash', now, later);
  return db;
}

test('single-use email tokens bind to the correct account, purpose and expiry', (t) => {
  const db = setup(t);
  const query = db.prepare(consume);
  const request = { id: 'first', userId: 'a', purpose: 'VerifyEmail', now };
  assert.equal(query.run({ ...request, userId: 'b' }).changes, 0);
  assert.equal(query.run({ ...request, purpose: 'ResetPassword' }).changes, 0);
  assert.equal(query.run({ ...request, now: later }).changes, 0);
  assert.equal(query.run(request).changes, 1);
  assert.equal(query.run(request).changes, 0);
  assert.equal(query.run({ ...request, id: 'second', purpose: 'ResetPassword' }).changes, 1);
});

test('email token consumption rolls back with the account change', (t) => {
  const db = setup(t);
  const query = db.prepare(consume);
  const request = { id: 'second', userId: 'a', purpose: 'ResetPassword', now };
  db.exec('BEGIN IMMEDIATE;');
  assert.equal(query.run(request).changes, 1);
  db.exec('ROLLBACK;');
  assert.equal(query.run(request).changes, 1);
  assert.equal(query.run(request).changes, 0);
});
