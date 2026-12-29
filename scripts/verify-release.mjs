// Run in the isolated release directory. The public Git checkout has no album.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const encrypted = /^[a-f0-9]{64}\.bin$/;
const manifestName = 'manifest.json';

function requireFile(path) {
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Missing release file: ' + path);
  }
}

// Called by the private packer only after it has verified all expected assets.
// A normal deployment reads the saved manifest. It must never regenerate it.
export function albumInventory(directory) {
  if (!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error('Missing album-data directory. Use the complete release archive.');
  }
  const names = readdirSync(directory).filter(name => name !== manifestName).sort();
  if (!names.length) throw new Error('Empty protected album.');
  const digest = createHash('sha256');
  for (const name of names) {
    const path = join(directory, name);
    const entry = lstatSync(path);
    if (!encrypted.test(name) || !entry.isFile() || entry.size <= 28) {
      throw new Error('Unexpected or incomplete file in protected album.');
    }
    // Both the filename and the binary digest have a fixed byte length.
    digest.update(name).update(createHash('sha256').update(readFileSync(path)).digest());
  }
  return { version: 1, count: names.length, sha256: digest.digest('hex') };
}

function checkAlbum(directory, expected) {
  const actual = albumInventory(directory);
  if (expected?.version !== 1 || actual.count !== expected.count || actual.sha256 !== expected.sha256) {
    throw new Error('Album inventory mismatch. Restore the complete release archive.');
  }
}

function checkPublicTree(directory) {
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (entry.name === 'album-data' || encrypted.test(entry.name) || entry.name === '.env') {
      throw new Error('Private release files found in a public directory.');
    }
  }
}

export async function verifyRelease(phase, root = process.cwd(), env = process.env) {
  if (phase !== 'source' && phase !== 'output') throw new Error('Expected source or output.');
  const album = join(root, 'album-data');
  const manifest = join(album, manifestName);
  requireFile(manifest);
  const expected = JSON.parse(readFileSync(manifest, 'utf8'));

  if (phase === 'source') {
    checkAlbum(album, expected);
    checkPublicTree(join(root, 'public'));
    requireFile(join(root, 'src/pages/posts/special/index.astro'));
    requireFile(join(root, 'src/pages/api/album/[...file].ts'));
    if (env.VERCEL_ENV === 'production') {
      if (!/^[a-f0-9]{64}$/.test(env.SPECIAL_ALBUM_CODE_HASH || '')) {
        throw new Error('Missing album access configuration.');
      }
      // Authenticate one record with the production key. Never print the data.
      const { albumKeys, openFile, storedName } = await import(pathToFileURL(join(root, 'src/lib/album-files.mjs')));
      try {
        const name = 'index.json';
        openFile(name, readFileSync(join(album, storedName(name))), albumKeys(env.SPECIAL_TIMELINE_KEY).file);
      } catch {
        throw new Error('Cannot authenticate the encrypted album index.');
      }
    }
  } else {
    const output = join(root, '.vercel/output');
    checkAlbum(join(output, 'functions/_render.func/album-data'), expected);
    const site = join(output, 'static');
    checkPublicTree(site);
    const page = readFileSync(join(site, 'posts/special/index.html'), 'utf8');
    const config = JSON.parse(readFileSync(join(output, 'config.json'), 'utf8'));
    if (!page.includes('id="album-timeline"') || !page.includes('data-private') ||
        !config.routes.some(r => r.dest === '_render' && r.src?.includes('/api/album'))) {
      throw new Error('Album access page or server route missing from the build.');
    }
  }
  return expected.count;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const phase = process.argv[2];
  try {
    const count = await verifyRelease(phase);
    console.log(`Release check passed (${phase}): ${count} encrypted album files.`);
  } catch (error) {
    console.error('Release blocked:', error instanceof SyntaxError ? 'Invalid release metadata.' : error.message);
    process.exitCode = 1;
  }
}
