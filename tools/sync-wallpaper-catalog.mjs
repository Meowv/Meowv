import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const manifestName = 'wallpapers.catalog.json'
const buckets = ['desktop:dynamic', 'desktop:static', 'mobile:dynamic', 'mobile:static']

async function main() {
  const [source = join(root, 'studio/public/data'), target = join(root, 'studioNew/public/data')] = process.argv.slice(2)
  if (resolve(source) === resolve(target)) throw new Error('壁纸目录的源目录和目标目录不能相同。')

  const snapshot = await readFile(join(source, manifestName), 'utf8')
  const manifest = JSON.parse(snapshot)
  if (manifest.schemaVersion !== 2 || manifest.encryption !== 'aes-256-gcm' ||
    manifest.encryptionVersion !== 2 || manifest.compression !== 'gzip') {
    throw new Error('壁纸清单格式不受支持。')
  }

  const entries = buckets.map(bucket => manifest.catalogs?.[bucket])
  if (manifest.bootstrap) entries.push({ file: manifest.bootstrap, fileSize: manifest.bootstrapFileSize })
  for (const entry of entries) {
    if (!entry || !/^wallpapers\.catalog\.[a-z0-9.-]+\.bin$/.test(entry.file)) throw new Error('壁纸清单缺少有效分片。')
    const file = await stat(join(source, entry.file))
    if (!file.isFile() || !file.size || (entry.fileSize !== undefined && file.size !== entry.fileSize)) {
      throw new Error('壁纸分片大小与清单不符。')
    }
  }

  await mkdir(dirname(target), { recursive: true })
  const staging = await mkdtemp(join(dirname(target), '.wallpaper-catalog-'))
  try {
    for (const { file, fileSize } of entries) {
      await copyFile(join(source, file), join(staging, file))
      const staged = await stat(join(staging, file))
      if (fileSize !== undefined && staged.size !== fileSize) throw new Error('壁纸分片在同步期间改变。')
    }
    await writeFile(join(staging, manifestName), snapshot)
    await mkdir(target, { recursive: true })
    for (const { file } of entries) await rename(join(staging, file), join(target, file))
    // The manifest only points to shards already installed in the target directory.
    await rename(join(staging, manifestName), join(target, manifestName))
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
