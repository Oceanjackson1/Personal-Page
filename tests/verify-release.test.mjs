import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { albumInventory, verifyRelease } from '../scripts/verify-release.mjs';

const source = 'album-data';
const output = '.vercel/output';
const server = output + '/functions/_render.func/album-data';
const site = output + '/static';
const file = 'a'.repeat(64) + '.bin';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'ocean-release-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function put(name, data) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), data);
  }
  for (const dir of [source, server]) {
    put(dir + '/' + file, Buffer.alloc(90, 1));
    put(dir + '/' + 'b'.repeat(64) + '.bin', Buffer.alloc(50, 2));
  }
  put(source + '/manifest.json', JSON.stringify(albumInventory(join(root, source))));
  put('public/avatar.jpg', 'sample');
  put('src/pages/posts/special/index.astro', 'page');
  put('src/pages/api/album/[...file].ts', 'route');
  put(site + '/posts/special/index.html', '<body data-private><section id="album-timeline"></section></body>');
  put(output + '/config.json', JSON.stringify({ routes: [{ src: '^/api/album/.*', dest: '_render' }] }));
  return { root, put, check: phase => verifyRelease(phase, root, {}) };
}

test('source files and the server bundle match the saved inventory', async t => {
  const { check } = fixture(t);
  assert.equal(await check('source'), 2);
  assert.equal(await check('output'), 2);
});

test('a Git checkout without album data cannot pass the production check', async t => {
  const { root, check } = fixture(t);
  rmSync(join(root, source), { recursive: true });
  await assert.rejects(check('source'), /Missing release file/);
});

test('reject missing, renamed, corrupted, and symlinked assets', async t => {
  const { root, put, check } = fixture(t);
  const name = join(root, source, file);
  const moved = join(root, source, 'c'.repeat(64) + '.bin');
  renameSync(name, moved);
  await assert.rejects(check('source'), /inventory mismatch/);
  rmSync(moved);
  await assert.rejects(check('source'), /inventory mismatch/);
  put(source + '/' + file, Buffer.alloc(90, 3));
  await assert.rejects(check('source'), /inventory mismatch/);
  rmSync(name);
  symlinkSync(join(root, server, file), name);
  await assert.rejects(check('source'), /Unexpected or incomplete/);
});

test('production requires the existing access configuration', async t => {
  const { root } = fixture(t);
  await assert.rejects(verifyRelease('source', root, { VERCEL_ENV: 'production' }), /access configuration/);
});

test('reject an incomplete server bundle even with a complete source', async t => {
  const { root, check } = fixture(t);
  rmSync(join(root, server, file));
  await assert.rejects(check('output'), /inventory mismatch/);
});

test('reject private files in public source or static output', async t => {
  const { put, check } = fixture(t);
  put('public/album-data/manifest.json', '{}');
  put(site + '/images/' + file, 'sample');
  await assert.rejects(check('source'), /public directory/);
  await assert.rejects(check('output'), /public directory/);
});

test('reject a build that leaves out the album API or its access page', async t => {
  const { put, check } = fixture(t);
  put(output + '/config.json', '{"routes":[]}');
  await assert.rejects(check('output'), /server route/);
  put(output + '/config.json', '{"routes":[{"src":"^/api/album/.*","dest":"_render"}]}');
  put(site + '/posts/special/index.html', '<body></body>');
  await assert.rejects(check('output'), /access page/);
});
