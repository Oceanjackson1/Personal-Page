// Run after npm run build. Test the delivered HTML, including Markdown's raw images.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'parse5';

const root = new URL('../.vercel/output/static/', import.meta.url);
const page = route => parse(readFileSync(new URL(route + 'index.html', root), 'utf8'));
const attr = (el, name) => el.attrs.find(a => a.name === name)?.value;
const find = (node, tag) => (node.childNodes || []).flatMap(child =>
  child.tagName === tag ? [child] : find(child, tag));

function checkCandidates(el, original) {
  const size = src => statSync(new URL(src.slice(1), root)).size;
  const candidates = attr(el, 'srcset').split(', ');
  assert.ok(candidates.length > 1);
  for (const candidate of candidates) {
    const [src, descriptor] = candidate.split(' ');
    assert.match(src, /^\/_astro\/.+\.(avif|webp)$/);
    assert.match(descriptor, /^\d+[wx]$/);
    assert.ok(size(src) > 0 && size(src) < size(original), candidate);
  }
}

test('avatar uses small high-density variants and keeps the original for sharing', () => {
  const home = page('');
  const [avatar] = find(home, 'img');
  assert.equal(attr(avatar, 'width'), '64');
  assert.equal(attr(avatar, 'height'), '64');
  assert.equal(attr(avatar, 'fetchpriority'), 'high');
  checkCandidates(avatar, '/avatar.jpg');
  const og = find(home, 'meta').find(el => attr(el, 'property') === 'og:image');
  assert.equal(new URL(attr(og, 'content')).pathname, '/avatar.jpg');
});

for (const [slug, count] of [['next-stop-thonglor', 1], ['ev-expected-value-life-decisions', 1], ['farewell-siam-bangkok', 3]]) {
  test(`${slug} keeps its originals and prioritizes its first picture`, () => {
    const pictures = find(page('posts/' + slug + '/'), 'picture');
    assert.equal(pictures.length, count);
    pictures.forEach((picture, i) => {
      const [img] = find(picture, 'img');
      assert.ok(attr(img, 'alt') && Number(attr(img, 'width')) && Number(attr(img, 'height')));
      assert.equal(attr(img, 'loading'), i ? 'lazy' : 'eager');
      assert.equal(attr(img, 'fetchpriority'), i ? 'low' : 'high');
      const sources = find(picture, 'source');
      assert.deepEqual(sources.map(el => attr(el, 'type')), ['image/avif', 'image/webp']);
      for (const source of sources) {
        assert.match(attr(source, 'sizes'), /100vw/);
        checkCandidates(source, attr(img, 'src'));
      }
    });
  });
}
