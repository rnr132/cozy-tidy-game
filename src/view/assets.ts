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

async function json<T>(url: string): Promise<T> {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
  return reply.json() as Promise<T>;
}

async function texture(url: string): Promise<Texture> {
  const img = new Image();
  await new Promise<void>((done, fail) => {
    img.onload = () => done();
    img.onerror = () => fail(new Error(`Could not load ${url}`));
    img.src = url;
  });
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
