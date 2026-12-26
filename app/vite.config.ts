import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  }));
  return files.flat();
}

function offlinePrecache() {
  let outputDirectory = '';
  return {
    name: 'agreement-review-offline-precache',
    configResolved(config: { root: string; build: { outDir: string } }) {
      outputDirectory = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const workerPath = resolve(outputDirectory, 'sw.js');
      const files = await listFiles(outputDirectory);
      const entries = files
        .filter((path) => path !== workerPath)
        .map((path) => `./${relative(outputDirectory, path).split('\\').join('/')}`)
        .sort();
      const precache = JSON.stringify(entries);
      const version = createHash('sha256').update(precache).digest('hex').slice(0, 12);
      const worker = (await readFile(workerPath, 'utf8'))
        .replace('__PRECACHE__', precache)
        .replace('__BUILD__', version);
      await writeFile(workerPath, worker);
    },
  };
}

export default defineConfig({
  base: './',
  clearScreen: false,
  server: { strictPort: true, host: '127.0.0.1' },
  build: { target: ['es2022'], sourcemap: false },
  plugins: [offlinePrecache()],
});
