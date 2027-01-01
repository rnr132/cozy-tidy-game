import type { AlphaMask, MaskSet } from './coverage';

/** `w` and `h` are in room units; the shape is packed one bit per cell. */
export interface ManifestItem {
  file: string;
  w: number;
  h: number;
  mask: { w: number; h: number; bits: string };
}
export interface Manifest {
  room: string;
  items: Record<string, ManifestItem>;
}

function unpack({ w, h, bits }: ManifestItem['mask']): AlphaMask {
  const bytes = Uint8Array.from(atob(bits), (c) => c.charCodeAt(0));
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
  return { w, h, bits: out };
}

export function masksFrom(manifest: Manifest): MaskSet {
  return new Map(Object.entries(manifest.items).map(([key, item]) => [key, unpack(item.mask)]));
}
