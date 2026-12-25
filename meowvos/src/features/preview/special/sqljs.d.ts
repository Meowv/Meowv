declare module 'sql.js/dist/sql-wasm-browser.js' {
  export interface Database {
    exec(
      query: string,
      params?: string[],
    ): { columns: string[]; values: (string | number | null | Uint8Array)[][] }[];
    export(): Uint8Array;
    close(): void;
  }
  export default function init(
    options: { locateFile: () => string } | { wasmBinary: Uint8Array },
  ): Promise<{ Database: new (bytes?: Uint8Array) => Database }>;
}
