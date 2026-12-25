import init from 'sql.js/dist/sql-wasm-browser.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm?url';
self.onmessage = async ({ data }) => {
  try {
    const SQL = await init({ locateFile: () => wasm });
    const db = new SQL.Database(data.bytes);
    try {
      db.exec('PRAGMA trusted_schema=OFF');
      const result = db.exec(data.sql).at(-1);
      const schema =
        db
          .exec('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name LIMIT 100')[0]
          ?.values.flat() ?? [];
      const bytes = db.export();
      if (bytes.length > 64 * 1024 ** 2) throw Error('数据库超过 64 MiB');
      self.postMessage({
        bytes,
        schema,
        columns: result?.columns ?? [],
        rows: result?.values
          .slice(0, 5000)
          .map((row) =>
            row.map((v) =>
              v instanceof Uint8Array
                ? 'BLOB ' + v.length + ' B'
                : v === null
                  ? 'NULL'
                  : String(v).slice(0, 2048),
            ),
          ),
        count: result?.values.length ?? 0,
      });
    } finally {
      db.close();
    }
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : '执行失败' });
  }
};
