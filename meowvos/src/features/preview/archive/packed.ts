import { ArchiveReader, libarchiveWasm } from 'libarchive-wasm';
import wasmUrl from 'libarchive-wasm/dist/libarchive.wasm?url';
import type { PackedItem, SpecialTask } from '../special/specialTask';

const maxMember = 32 * 1024 ** 2;
async function gunzip(file: File, max: number) {
  const stream = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks: BlobPart[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.length;
      if (size > max || size > Math.max(1024 ** 2, file.size * 200)) throw new RangeError();
      chunks.push(value.slice());
    }
    return new Blob(chunks);
  } finally {
    await stream.cancel();
  }
}

export async function readPacked(task: Exclude<SpecialTask, { kind: 'document' }>) {
  const { file, format } = task;
  const tarball = format === 'tgz' || /\.tar\.gz$/i.test(file.name);
  let input: Blob = file;
  if (format === 'gz' || format === 'tgz') {
    input = await gunzip(file, tarball ? 64 * 1024 ** 2 : maxMember);
    if (!tarball) {
      if (task.kind === 'extract') {
        if (task.index !== 0) throw new Error();
        return input;
      }
      return [
        {
          filename: file.name.slice(0, -3) || 'data',
          directory: false,
          encrypted: false,
          size: input.size,
          index: 0,
        },
      ];
    }
  }
  if (tarball && (await input.slice(257, 262).text()) !== 'ustar') throw new Error();
  const mod = await libarchiveWasm({ locateFile: () => wasmUrl });
  const reader = new ArchiveReader(mod, new Int8Array(await input.arrayBuffer()));
  const list: PackedItem[] = [];
  let index = 0,
    total = 0,
    chars = 0;
  try {
    if (!reader.archive || !reader.pointer) throw new Error();
    for (const entry of reader.entries()) {
      const id = index++;
      if (index > 2000) throw new RangeError();
      const kind = entry.getFiletype();
      if (
        (kind !== 'Directory' && kind !== 'File') ||
        entry.getHardlinkTarget() ||
        entry.getSymlinkTarget()
      )
        continue;
      const filename = entry.getPathname().replace(/^(?:\.\/)+/, '');
      if (!filename && kind === 'Directory') continue;
      const size = entry.getSize();
      chars += filename.length;
      total += size;
      if (
        !Number.isSafeInteger(size) ||
        size < 0 ||
        chars > 256 * 1024 ||
        total > 128 * 1024 ** 2 ||
        total > Math.max(1024 ** 2, file.size * 200)
      )
        throw new RangeError();
      const encrypted = entry.isEncrypted();
      if (task.kind === 'extract' && task.index === id) {
        if (kind !== 'File' || encrypted || size > maxMember) throw new Error();
        // 最后额外读取一次，检查过长条目和解压器报告的校验错误。
        const ptr = mod.module._malloc(65536);
        if (!ptr) throw new RangeError();
        try {
          const output = new Uint8Array(size);
          let offset = 0;
          for (;;) {
            const n = mod.read_data(reader.archive, ptr, 65536);
            if (n < 0 || n > 65536 || offset + n > size) throw new Error();
            if (!n) break;
            output.set(mod.module.HEAP8.subarray(ptr, ptr + n), offset);
            offset += n;
          }
          if (offset !== size) throw new Error();
          return new Blob([output]);
        } finally {
          mod.module._free(ptr);
        }
      }
      list.push({ index: id, filename, size, encrypted, directory: kind === 'Directory' });
    }
    if (task.kind === 'extract' || !list.length || mod.error_string(reader.archive))
      throw new Error();
    return list;
  } finally {
    reader.free();
  }
}
