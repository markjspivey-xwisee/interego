import test from 'node:test';
import assert from 'node:assert/strict';
import decode from 'jsqr';
import { learningLinkQr, learningLinkQrSvg } from '../src/author/learning-link-qr.ts';

const config = { origin: 'https://127.0.0.1:64444', owner: 'fictional' };
const linkId = '92bcdee2-4727-490d-979c-93fa30e70482';
const href = config.origin + '/learning-link/' + linkId;

test('offline decode of the downloadable QR: same exact URL/SVG after version replacement', () => {
  const v1 = learningLinkQr(config, { linkId, href, version: 1 });
  const v2 = learningLinkQr(config, { linkId, href, version: 2 });
  assert.deepEqual(v1, v2);
  const svg = learningLinkQrSvg(v1);
  assert.equal(svg, learningLinkQrSvg(v2));
  const path = svg.match(/<path fill="black" d="([^"]+)"\/><\/svg>$/)?.[1];
  assert.ok(path);
  assert.doesNotMatch(svg, /<script|<image|href=|url\(/i);
  const scale = 8;
  const width = v1.size * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const [, x, y] of path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    assert.ok(+x >= 4 && +y >= 4 && +x < v1.size - 4 && +y < v1.size - 4);
    for (let u = 0; u < scale; u++) for (let v = 0; v < scale; v++) {
      const offset = (((+y * scale + v) * width) + (+x * scale + u)) * 4;
      pixels.fill(0, offset, offset + 3);
    }
  }
  assert.equal(decode(pixels, width, width)?.data, href);
});

test('QR rejects different host, identifier, fragment and query carrying identity', () => {
  for (const invalid of [href.replace('127.0.0.1','example.invalid'), href + '#v2',
    href + '?learner=someone', href.replace(linkId, '12bcdee2-4727-490d-979c-93fa30e70482')]) {
    assert.throws(() => learningLinkQr(config, { linkId, href: invalid, version: 1 }), /invalid learning link/);
  }
});
