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

async function get(url: string): Promise<Response> {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
  return reply;
}
const json = async <T>(url: string) => (await get(url)).json() as Promise<T>;

/** Goes through a blob, because a sandboxed page may not draw a directly linked picture with WebGL. */
async function texture(url: string): Promise<Texture> {
  const local = URL.createObjectURL(await (await get(url)).blob());
  const img = new Image();
  await new Promise<void>((done, fail) => {
    img.onload = () => done();
    img.onerror = () => fail(new Error(`Could not load ${url}`));
    img.src = local;
  }).finally(() => URL.revokeObjectURL(local));
  return new Texture({ source: new ImageSource({ resource: img, autoGenerateMipmaps: true, scaleMode: 'linear' }) });
}

/** Loads a level and all its pictures. Fails as a whole if any one is missing. */
export async function loadLevel(id: string): Promise<LoadedLevel> {
  const level = await json<LoadedLevel['level']>(`levels/${id}.json`);
  const art = `art/${level.room}`;
  const manifest = await json<Manifest>(`${art}/manifest.json`);
  const keys = [...new Set(level.items.map((i) => `${i.type}-${i.look}`))];
  const [room, ...items] = await Promise.all([
    texture(`${art}/${manifest.room}`),
    ...keys.map((k) => texture(`${art}/${manifest.items[k].file}`)),
  ]);
  return { level, room, textures: new Map(keys.map((k, i) => [k, items[i]])), sizes: manifest.items, masks: masksFrom(manifest) };
}
