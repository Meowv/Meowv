import { expect, it } from 'vitest';
import { APP_REGISTRY, appShortcut } from '@/domain/systemApps';
import { readLayoutBackup } from './backup';

it('excludes only built-in apps from the item quota', () => {
  const apps = APP_REGISTRY.map(appShortcut);
  const custom = Array.from({ length: 5001 }, (_, i) => ({
    id: `custom-${i}`,
    type: 'app',
    title: 'User',
  }));
  const read = (page: unknown[]) => readLayoutBackup({ layout: { pages: [page] } });
  for (const count of [4999, 5000]) {
    expect(read([...apps, ...custom.slice(0, count)])).toHaveProperty(
      'itemCount',
      apps.length + count,
    );
  }
  expect(read([...apps, ...custom])).toHaveProperty(
    'errorPath',
    `layout.pages[0][${apps.length + 5000}].id`,
  );
  expect(read([{ ...apps[0], type: 'folder' }, ...custom.slice(0, 5000)])).toHaveProperty(
    'errorPath',
  );
  // Existing backups need not contain newly added shortcuts.
  expect(read(custom.slice(0, 5000))).toHaveProperty('itemCount', 5000);
  expect(read(custom.slice(0, 256).map((item) => ({ ...item, icon: 'x'.repeat(8192) })))).toEqual({
    errorPath: 'layout',
  });
});
