// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { utils, write } from 'cfb';
import init from 'sql.js/dist/sql-wasm-browser.js';
import { runTask } from './specialTask';
import { readPacked } from '../archive/packed';
import { sampleTables } from './sqlite';
import { kindleParagraphs, readKindle } from '../books/kindle';
import { readLegacy } from '../office/legacyOffice';

it('quotes identifiers, samples ordinary columns and leaves SQLite read-only', async () => {
  const sql = await init({
    wasmBinary: readFileSync('node_modules/sql.js/dist/sql-wasm-browser.wasm'),
  });
  const db = new sql.Database();
  try {
    db.exec(`CREATE TABLE "a""b" ("x""y" TEXT, data BLOB, computed AS (length(data)));
 CREATE VIEW other AS SELECT * FROM "a""b";
 WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<55)
 INSERT INTO "a""b" SELECT hex(zeroblob(200)),x'1234' FROM n;`);
    const parts = sampleTables(db);
    expect(parts.map((p) => p.name)).toEqual(['a"b']);
    const table = parts[0].blocks[0];
    if (table.tag !== 'table') throw new Error();
    expect(table.rows).toHaveLength(50);
    expect(table.labels).toEqual(['x"y · TEXT', 'data · BLOB']);
    expect(table.rows[0].cells.get(1)?.text).toHaveLength(256);
    expect(table.rows[0].cells.get(2)?.text).toBe('[BLOB 2 B]');
    expect(() => db.exec('CREATE TABLE unwanted(id)')).toThrow();
  } finally {
    db.close();
  }
});
it('reads one gzip member and rejects excessive expansion', async () => {
  const file = new File([Uint8Array.from(gzipSync('content'))], 'sample.txt.gz');
  const result = await readPacked({ kind: 'extract', format: 'gz', file, index: 0 });
  expect(result instanceof Blob && (await result.text())).toBe('content');
  const bomb = new File([Uint8Array.from(gzipSync(new Uint8Array(2 ** 21)))], 'large.gz');
  await expect(readPacked({ kind: 'list', format: 'gz', file: bomb })).rejects.toThrow(RangeError);
});
it('keeps Kindle text inert and rejects protected records', async () => {
  expect(
    kindleParagraphs(
      '<head>hidden</head><p>Hello &amp; &#65;</p><script>hidden</script><img src="https://invalid.example/">',
    ),
  ).toEqual([{ tag: 'p', text: 'Hello & A' }]);
  const data = new Uint8Array(160);
  const v = new DataView(data.buffer);
  v.setUint16(76, 2);
  v.setUint32(78, 96);
  v.setUint32(112, 0x4d4f4249);
  v.setUint16(96, 1);
  v.setUint16(108, 1);
  await expect(readKindle(data, 'mobi')).rejects.toThrow();
});
it('reads BIFF8 packed numbers but rejects macro storage', () => {
  const file = utils.cfb_new();
  utils.cfb_add(
    file,
    'Workbook',
    Buffer.from(
      '090802000006850009001700000000000100410a000000090802000006bd001200000000000000aa00000000000b01000001000a000000',
      'hex',
    ),
  );
  const read = () => readLegacy(write(file, { type: 'buffer' }), 'xls');
  const table = read()[0].blocks[0];
  if (table.tag !== 'table') throw new Error();
  expect([...table.rows[0].cells.values()]).toEqual([{ text: '42' }, { text: '0.66' }]);
  utils.cfb_add(file, 'VBA/project', Buffer.from('blocked'));
  expect(read).toThrow();
});

it.each(['cancel', 'timeout'])('terminates the parser worker on %s', async (mode) => {
  const terminate = vi.fn();
  vi.useFakeTimers();
  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate;
      postMessage() {}
    },
  );
  try {
    const controller = new AbortController();
    const result = runTask(
      { kind: 'list', file: new File([], 'a.tar'), format: 'tar' },
      controller.signal,
    );
    if (mode === 'cancel') controller.abort();
    else vi.advanceTimersByTime(20000);
    await expect(result).rejects.toMatchObject({
      name: mode === 'cancel' ? 'AbortError' : 'RangeError',
    });
    expect(terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
it('rejects a gzip payload renamed to a tarball', async () => {
  const file = new File([Uint8Array.from(gzipSync('content'))], 'a.tar.gz');
  await expect(readPacked({ kind: 'list', format: 'gz', file })).rejects.toThrow();
});
