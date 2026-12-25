import type { SpecialTask } from './specialTask';
async function read(task: SpecialTask) {
  if (task.kind !== 'document') {
    const { readPacked } = await import('./packed');
    return readPacked(task);
  }
  const data = new Uint8Array(await task.file.arrayBuffer());
  if (task.format === 'sqlite') return (await import('./sqlite')).readDatabase(data);
  if (task.format === 'mobi' || task.format === 'azw3')
    return (await import('./kindle')).readKindle(data, task.format);
  return (await import('./legacyOffice')).readLegacy(data, task.format);
}
self.onmessage = async ({ data }: MessageEvent<SpecialTask>) => {
  try {
    self.postMessage({ value: await read(data) });
  } catch (reason) {
    self.postMessage({ error: reason instanceof RangeError ? 'limit' : 'invalid' });
  }
};
