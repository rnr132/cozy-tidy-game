import { masksFrom, type Manifest } from '../src/level/masks';

test('unpacks shapes row by row, highest bit first', () => {
  // 101 / 010 packed is 1010 1000 = 0xA8
  const m: Manifest = { room: 'room.webp', items: { 'mug-1': { file: 'mug-1.webp', w: 18, h: 12, mask: { w: 3, h: 2, bits: 'qA==' } } } };
  const mask = masksFrom(m).get('mug-1')!;
  expect([mask.w, mask.h]).toEqual([3, 2]);
  expect([...mask.bits]).toEqual([1, 0, 1, 0, 1, 0]);
});
