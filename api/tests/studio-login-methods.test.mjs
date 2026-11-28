import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const root = new URL('../src/Meowv.Api.Modules.Studio/', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const constant = (source, name) => source.match(new RegExp(name + ' = """([\\s\\S]*?)""";'))[1];
const store = read('Infrastructure/StudioIdentityStore.cs');
const now = '2026-11-29T00:00:00.0000000+08:00';

function setup(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(constant(read('Infrastructure/StudioSchema.cs'), 'Ddl'));
  db.exec(constant(read('Infrastructure/StudioIdentitySchema.cs'), 'Ddl'));
  const insert = db.prepare(`INSERT INTO studio_users
    (id,username,username_lower,email,password_hash,role,email_verified,created_at,updated_at)
    VALUES (?,?,?,?,?,'user',?,?,?)`);
  insert.run('a','a','a','a@example.test','fixture-hash',1,now,now);
  insert.run('b','b','b','b@example.test','',0,now,now);
  insert.run('c','c','c','c@example.test','fixture-hash',0,now,now);
  const link = db.prepare(constant(store,'LinkSql'));
  const confirm = db.prepare(constant(store,'ConfirmLinkSql'));
  const canRemove = db.prepare(constant(store,'UnlinkSql'));
  const exists = db.prepare(constant(store,'LinkExistsSql'));
  return {
    db,
    bind(userId, provider, subject) {
      link.run({userId,provider,subject,now});
      return Boolean(confirm.get({userId,provider,subject}));
    },
    remove(userId, provider, requireVerifiedEmail = 1) {
      return Boolean(canRemove.get({userId,provider,requireVerifiedEmail})) || !exists.get({userId,provider});
    },
  };
}

test('verified subject can only belong to one account per provider', t => {
  const {bind,db} = setup(t);
  assert.equal(bind('a','github','id-a'),true);
  assert.equal(bind('a','github','id-a'),true);
  assert.equal(bind('b','github','id-a'),false);
  assert.equal(bind('a','github','replacement'),false);
  assert.equal(bind('b','google','id-a'),true);
  assert.equal(bind('deleted','wechat','id-a'),false);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM studio_external_identities').get().total,2);
});

test('unlink checks the current owner and retains a usable password', t => {
  const {bind,remove,db} = setup(t);
  for(const id of ['a','b','c']) assert.equal(bind(id,'github',id),true);
  assert.equal(remove('b','github'),false);
  assert.equal(remove('c','github'),false);
  assert.equal(remove('a','github'),true);
  assert.equal(remove('a','github'),true);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM studio_external_identities').get().total,2);
  assert.equal(remove('c','github',0),true);
  assert.equal(remove('b','github',0),false);
  db.prepare('DELETE FROM studio_users WHERE id=?').run('b');
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM studio_external_identities').get().total,0);
});

test('public routes derive the owner from the session and expose no subject binding method', () => {
  const controller = read('Api/Controllers/StudioLoginMethodsController.cs');
  assert.match(controller,/Authorize\(Policy = StudioPolicies.User\)/);
  assert.match(controller,/StudioCurrentUser.Id\(User\)/);
  assert.doesNotMatch(controller,/LinkVerifiedSubjectAsync|\[HttpPost|\[HttpPut/);
  assert.match(read('Api/JsonContexts/StudioJsonContext.cs'),/JsonSerializable\(typeof\(StudioLoginMethodsResponse\)\)/);
});
