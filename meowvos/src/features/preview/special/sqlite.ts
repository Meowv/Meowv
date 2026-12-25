import init, { type Database } from 'sql.js/dist/sql-wasm-browser.js';
import wasm from 'sql.js/dist/sql-wasm-browser.wasm?url';
import type { OfficePart, OfficeTable } from '../office/office';

function identifier(value: string) {
  if (!value || value.length > 255 || value.includes('\0')) throw new Error();
  return '"' + value.replaceAll('"', '""') + '"';
}

// 仅查询内存副本的普通表。忽略视图、虚拟表、生成列及内部表。
export function sampleTables(db: Database): OfficePart[] {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON');
  const tables =
    db.exec(
      "SELECT name FROM pragma_table_list WHERE schema='main' AND type='table' AND name NOT GLOB 'sqlite_*' ORDER BY name LIMIT 20",
    )[0]?.values ?? [];
  const parts: OfficePart[] = [];
  let left = 1024 ** 2;
  for (const [name] of tables) {
    if (typeof name !== 'string') continue;
    const columns =
      db.exec('SELECT name,type FROM pragma_table_xinfo(?) WHERE hidden=0 ORDER BY cid LIMIT 32', [
        name,
      ])[0]?.values ?? [];
    if (!columns.length) continue;
    const projections = columns.map(([column]) => {
      const field = identifier(String(column));
      return (
        'CASE typeof(' +
        field +
        ") WHEN 'blob' THEN '[BLOB '||length(" +
        field +
        ")||' B]' WHEN 'null' THEN 'NULL' ELSE substr(CAST(" +
        field +
        ' AS TEXT),1,256) END'
      );
    });
    const rows =
      db.exec('SELECT ' + projections.join(',') + ' FROM main.' + identifier(name) + ' LIMIT 50')[0]
        ?.values ?? [];
    const table: OfficeTable = {
      tag: 'table',
      sparse: false,
      columns: columns.map((_, i) => i + 1),
      labels: columns.map(([n, t]) => [n, t].filter(Boolean).join(' · ').slice(0, 300)),
      rows: [],
    };
    for (const [i, row] of rows.entries()) {
      const cells = new Map<number, { text: string }>();
      for (const [j, value] of row.entries()) {
        const text = String(value);
        left -= text.length;
        if (left < 0) throw new RangeError();
        cells.set(j + 1, { text });
      }
      table.rows.push({ index: i + 1, cells });
    }
    parts.push({ kind: 'xlsx', name, blocks: [table] });
  }
  if (!parts.length) throw new Error();
  return parts;
}
export async function readDatabase(data: Uint8Array) {
  const sql = await init({ locateFile: () => wasm });
  const db = new sql.Database(data);
  try {
    return sampleTables(db);
  } finally {
    db.close();
  }
}
