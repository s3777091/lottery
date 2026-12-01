// Short festival sounds for the winner board on the flag: a drum hit per row, a drum roll before the names, a gong.
import { brandUrl } from '@/lib/brand';

const FILES = {
  tung: '/brand/folk-tung-v1.mp3',
  roll: '/brand/folk-roll-v1.mp3',
  gong: '/brand/folk-gong-v1.mp3',
} as const;
export type FolkSound = keyof typeof FILES;

const loaded = new Map<FolkSound, HTMLAudioElement>();

export function preloadFolkSounds() {
  for (const name of Object.keys(FILES) as FolkSound[]) {
    if (loaded.has(name)) continue;
    const audio = new Audio(brandUrl(FILES[name]));
    audio.preload = 'auto';
    loaded.set(name, audio);
  }
}

/** Plays a fresh copy, so hits that follow each other quickly overlap instead of cutting each other off. */
export function playFolkSound(name: FolkSound, volume: number): HTMLAudioElement {
  const audio = (loaded.get(name)?.cloneNode() as HTMLAudioElement | undefined) ?? new Audio(brandUrl(FILES[name]));
  audio.volume = Math.max(0, Math.min(1, volume));
  void audio.play().catch(() => {});
  return audio;
}
