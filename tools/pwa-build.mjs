import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

// Hash the finished production files, including the HTML, manifest and all icons.
// No runtime CDN, Workbox download, API, or user-photo cache is involved.
export async function generatePwa(directory) {
  const root = resolve(directory);
  // Hosts may inject a toolbar/identity script into HTML responses. Package the
  // pristine HTML as inert JSON so offline boot never caches that online wrapper.
  await writeFile(join(root, 'app-shell.json'), JSON.stringify({ html: await readFile(join(root, 'index.html'), 'utf8') }));
  async function files(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(entries.map(entry => entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]));
    return nested.flat();
  }
  const paths = (await files(root)).filter(file => !['sw.js', 'pwa-build.json', 'index.html'].includes(relative(root, file))).sort();
  const resources = await Promise.all(paths.map(async file => ({
    path: relative(root, file).replaceAll('\\', '/'),
    sha256: createHash('sha256').update(await readFile(file)).digest('hex'),
  })));
  const template = await readFile(resolve('tools/service-worker.js'), 'utf8');
  const version = createHash('sha256').update(JSON.stringify(resources) + template).digest('hex').slice(0, 20);
  const worker = template.replace('__BUILD_VERSION__', version).replace('__RESOURCE_MANIFEST__', JSON.stringify(resources));
  await writeFile(join(root, 'sw.js'), worker);
  await writeFile(join(root, 'pwa-build.json'), JSON.stringify({ version, appVersion: '1.7.0', resources }, null, 2));
  console.log(`PWA: ${resources.length} local resources, verified build ${version}`);
}
