import { ImageSource, Texture } from 'pixi.js';
import { masksFrom, type Manifest, type ManifestItem } from '../level/masks';
import type { MaskSet } from '../level/coverage';
import type { Level } from '../rules/types';

export interface LoadedLevel {
  level: Level & { solution?: number[] };
  room: Texture;
  textures: Map<string, Texture>;
  sizes: Record<string, ManifestItem>;
  masks: MaskSet;
}

/** Gives up when nothing at all has arrived for a while. Slow but steady downloads carry on. */
class Patience {
  private readonly stop = new AbortController();
  private timer = 0;
  readonly signal = this.stop.signal;

  constructor(private readonly ms: number) {
    this.renew();
  }
  renew(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.stop.abort(), this.ms);
  }
  end(): void {
    clearTimeout(this.timer);
  }
}

async function get(url: string, patience: Patience): Promise<Blob> {
  const reply = await fetch(url, { signal: patience.signal });
  if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
  const parts: BlobPart[] = [];
  const reader = reply.body!.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    patience.renew();
    if (done) return new Blob(parts, { type: reply.headers.get('content-type') ?? '' });
    parts.push(value);
  }
}

/** Goes through a blob, because a sandboxed page may not draw a directly linked picture with WebGL. */
async function texture(url: string, patience: Patience): Promise<Texture> {
  const local = URL.createObjectURL(await get(url, patience));
  const img = new Image();
  await new Promise<void>((done, fail) => {
    img.onload = () => done();
    img.onerror = () => fail(new Error(`Could not load ${url}`));
    img.src = local;
  }).finally(() => URL.revokeObjectURL(local));
  return new Texture({ source: new ImageSource({ resource: img, autoGenerateMipmaps: true, scaleMode: 'linear' }) });
}

/** Loads a level and all its pictures. Fails as a whole if any one is missing or the connection stalls. */
export async function loadLevel(id: string, patienceMs = 12_000): Promise<LoadedLevel> {
  const patience = new Patience(patienceMs);
  const json = async <T>(url: string) => JSON.parse(await (await get(url, patience)).text()) as T;
  try {
    const level = await json<LoadedLevel['level']>(`levels/${id}.json`);
    const art = `art/${level.room}`;
    const manifest = await json<Manifest>(`${art}/manifest.json`);
    const keys = [...new Set(level.items.map((i) => `${i.type}-${i.look}`))];
    const [room, ...items] = await Promise.all([
      texture(`${art}/${manifest.room}`, patience),
      ...keys.map((k) => texture(`${art}/${manifest.items[k].file}`, patience)),
    ]);
    return { level, room, textures: new Map(keys.map((k, i) => [k, items[i]])), sizes: manifest.items, masks: masksFrom(manifest) };
  } finally {
    patience.end();
  }
}
