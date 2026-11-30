import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const source = path => readFileSync(new URL('../src/Meowv.Api.Modules.Studio/' + path, import.meta.url), 'utf8');
const sql = (text, name) => {
  const match = text.match(new RegExp('(?:const string ' + name + ') = """([\\s\\S]*?)""";'));
  assert.ok(match, name + ' SQL exists');
  return match[1];
};
const schema = sql(source('Infrastructure/StudioSchema.cs'), 'Ddl');
const backgroundSchema = sql(source('Infrastructure/StudioBackgroundSchema.cs'), 'Ddl');
const store = source('Infrastructure/StudioBackgroundStore.cs');
const saveSql = sql(store, 'SaveSql');
const deleteSql = sql(store, 'DeleteSql');
const readDeletionStateSql = sql(store, 'ReadDeletionStateSql');
const mergePreferencesSql = sql(source('Infrastructure/StudioAccountStore.cs'), 'MergePreferencesSql');
const now = '2026-11-27T00:00:00.0000000+00:00';

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(schema);
  db.exec(backgroundSchema);
  for (const id of ['a', 'b']) {
    db.prepare(`INSERT INTO studio_users(id,username,username_lower,email,password_hash,role,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?)`).run(id,id,id,id+'@example.test','test','user',now,now);
  }
  return db;
}

function runSql(db, script, parameters) {
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const statement of script.split(';').filter(value => value.trim())) {
      const supplied = Object.fromEntries(Object.entries(parameters).filter(([key]) => statement.includes(key)));
      db.prepare(statement).run(supplied);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function save(db, user = 'a', revision = '1'.repeat(64), content = 'first image') {
  runSql(db, saveSql, {
    $user:user, $content:Buffer.from(content), $type:'image/png', $revision:revision,
    $reference:'cloud-wallpaper:'+revision, $now:now,
  });
}

const preferences = (db, user = 'a') => JSON.parse(db.prepare('SELECT json FROM studio_preferences WHERE user_id=?').get(user).json);
const background = (db, user = 'a') => db.prepare('SELECT * FROM studio_backgrounds WHERE user_id=?').get(user);

test('additive background schema preserves existing account data and is repeatable', () => {
  const db = setup();
  db.exec(backgroundSchema);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM studio_users').get().count, 2);
  assert.match(source('Infrastructure/StudioDatabase.cs'), /EnsureSchema\(StudioBackgroundSchema.Owner/);
  assert.match(source('Infrastructure/StudioSchema.cs'), /Version = 1/);
  db.close();
});

test('upload replaces one user asset atomically and preserves other preference fields', () => {
  const db = setup();
  db.prepare('INSERT INTO studio_preferences VALUES(?,?,?)').run('a',JSON.stringify({ language:'zh', nested:{keep:true} }),now);
  save(db);
  save(db);
  assert.deepEqual(preferences(db), { language:'zh', nested:{keep:true}, backgroundImage:'cloud-wallpaper:'+'1'.repeat(64) });
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM studio_backgrounds').get().count, 1);
  assert.equal(Buffer.from(background(db).content).toString(), 'first image');
  db.close();
});

test('a stale device can save language without replacing the current cloud wallpaper', () => {
  const db = setup();
  const version = '2'.repeat(64);
  save(db, 'a', '1'.repeat(64));
  save(db, 'a', version);
  const patch = db.prepare(mergePreferencesSql);
  const saveFields = fields => JSON.parse(patch.get({ $id: 'a', $json: JSON.stringify(fields), $updatedAt: now }).json);
  assert.deepEqual(saveFields({ language: 'zh', legacyFlag: true }), {
    backgroundImage: 'cloud-wallpaper:' + version, language:'zh', legacyFlag:true,
  });
  assert.deepEqual(saveFields({ backgroundImage: null }), { language:'zh', legacyFlag:true, backgroundImage:null });
  assert.equal(background(db, 'a').revision, version);
  db.close();
});

test('patch keeps JSON types, replaces nested fields and matches older key casing', () => {
  const db = setup();
  db.prepare('INSERT INTO studio_preferences VALUES(?,?,?)')
    .run('a', '{"Language":"en","metadata":{"tags":[null,false,"2"]},"legacyFlag":false}', now);
  const patch = db.prepare(mergePreferencesSql);
  const saveFields = fields => JSON.parse(patch.get({ $id: 'a', $json: JSON.stringify(fields), $updatedAt: now }).json);
  assert.deepEqual(saveFields({ language: 'zh' }), {
    language:'zh', metadata:{tags:[null,false,"2"]}, legacyFlag:false,
  });
  assert.deepEqual(saveFields({ metadata: { enabled: true } }), {
    language:'zh', metadata:{enabled: true}, legacyFlag:false,
  });
  db.close();
});

test('preference failure rolls back the new image and retains the old version', () => {
  const db = setup();
  save(db);
  db.exec("CREATE TRIGGER reject_preferences BEFORE UPDATE ON studio_preferences BEGIN SELECT RAISE(ABORT,'fixture rejection'); END");
  assert.throws(() => save(db,'a','2'.repeat(64),'new image'), /fixture rejection/);
  assert.equal(background(db).revision,'1'.repeat(64));
  assert.equal(Buffer.from(background(db).content).toString(),'first image');
  assert.equal(preferences(db).backgroundImage,'cloud-wallpaper:'+'1'.repeat(64));
  db.close();
});

test('each account owns its background and account deletion cascades its asset', () => {
  const db = setup();
  save(db,'a','1'.repeat(64),'a image');
  save(db,'b','2'.repeat(64),'b image');
  db.prepare('DELETE FROM studio_users WHERE id=?').run('a');
  assert.equal(background(db,'a'),undefined);
  assert.equal(Buffer.from(background(db,'b').content).toString(),'b image');
  db.close();
});

test('cloud image removal preserves unrelated preferences and is repeatable', () => {
  const db = setup();
  save(db);
  db.prepare("UPDATE studio_preferences SET json=json_set(json,'$.language','en') WHERE user_id='a'").run();
  runSql(db,deleteSql,{$user:'a',$now:now,$reference:null});
  runSql(db,deleteSql,{$user:'a',$now:now,$reference:null});
  assert.equal(background(db),undefined);
  assert.deepEqual(preferences(db),{backgroundImage:null,language:'en'});
  db.close();
});

test('removing an older cloud asset preserves a later URL wallpaper choice', () => {
  const db = setup();
  save(db);
  db.prepare('UPDATE studio_preferences SET json=? WHERE user_id=?').run(JSON.stringify({ backgroundImage:'https://example.test/new.png',language:'zh' }),'a');
  runSql(db,deleteSql,{$user:'a',$now:now,$reference:null});
  assert.deepEqual(preferences(db),{backgroundImage:'https://example.test/new.png',language:'zh'});
  db.close();
});

test('deletion reads the current image revision per account and only clears the matching preference', () => {
  const db = setup();
  const read = db.prepare(readDeletionStateSql);
  const first = '1'.repeat(64);
  const second = '2'.repeat(64);
  save(db, 'a', first);
  save(db, 'a', second);
  assert.equal(read.get({ $user: 'a' }).revision, second);
  assert.equal(read.get({ $user: 'b' }).revision, '');
  assert.equal(read.get({ $user: 'missing' }), undefined);
  assert.match(store, /if \(expectedRevision is not null && currentRevision.Length > 0 && expectedRevision != currentRevision\)\s*return StudioBackgroundDeletion.RevisionConflict;\s*command.CommandText = DeleteSql/);
  assert.equal(background(db, 'a').revision, second);
  runSql(db, deleteSql, { $user: 'a', $now: now, $reference: 'cloud-wallpaper:' + second });
  assert.equal(background(db, 'a'), undefined);
  assert.equal(preferences(db).backgroundImage, null);
  db.close();
});

test('upload repairs malformed or non-object preference records', () => {
  const db = setup();
  db.prepare('INSERT INTO studio_preferences VALUES(?,?,?)').run('a','malformed',now);
  for (const value of ['malformed','[]','null','"text"']) {
    db.prepare('UPDATE studio_preferences SET json=? WHERE user_id=?').run(value,'a');
    save(db);
    assert.deepEqual(preferences(db),{backgroundImage:'cloud-wallpaper:'+'1'.repeat(64)});
  }
  db.close();
});

test('deletion tolerates malformed or non-object preference records', () => {
  const db = setup();
  for (const value of ['malformed','[]','null','"text"']) {
    save(db);
    db.prepare('UPDATE studio_preferences SET json=? WHERE user_id=?').run(value,'a');
    runSql(db,deleteSql,{$user:'a',$now:now,$reference:null});
    assert.deepEqual(preferences(db),{backgroundImage:null});
    assert.equal(background(db),undefined);
  }
  db.close();
});

test('background routes require the existing user policy and register generated JSON and DI', () => {
  const controller = source('Api/Controllers/StudioBackgroundController.cs');
  assert.match(controller,/Authorize\(Policy = StudioPolicies.User\)/);
  assert.doesNotMatch(controller,/FromQuery\] Guid|AllowAnonymous/);
  assert.match(source('Api/JsonContexts/StudioJsonContext.cs'),/JsonSerializable\(typeof\(StudioBackgroundResponse\)\)/);
  assert.match(source('Configuration/StudioRegistration.cs'),/AddSingleton<IStudioBackgroundStore, StudioBackgroundStore>/);
  assert.match(source('Configuration/StudioRegistration.cs'),/AddScoped<StudioBackgroundService>/);
});
