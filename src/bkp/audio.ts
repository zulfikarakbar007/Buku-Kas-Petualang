// Chiptune SFX, built-in MP3 tracks (Music 1 default, Music 2, Music 3),
// and IndexedDB custom MP3 player (max 2 custom tracks -> total 5 tracks) backed by HTMLAudioElement.

export interface SavedSong {
  id: number;
  nama: string;
  data: ArrayBuffer;
}

export interface BuiltinTrack {
  id: number;
  label: string;
  url?: string; // undefined means built-in chiptune sequencer
}

export const MAX_CUSTOM_SONGS = 2;

export const BUILTIN_TRACKS: BuiltinTrack[] = [
  {
    id: 0,
    label: 'Music 1',
    url: '/assets/aistudio/Alex_Morgan_Fantasy_Adventure_Quest_69dc269e.mp3',
  },
  {
    id: -1,
    label: 'Music 2',
    url: '/assets/aistudio/Vespidaze_Upbeat_RPG_Battle_2ab1e861.mp3',
  },
  {
    id: -2,
    label: 'Music 3',
    url: '/assets/aistudio/kaazoom-embers-on-the-flagstone-full-version-medieval-tavern-rpg-music-616112_5d5ae9ef.mp3',
  },
];

const LAGU = [
  392, 0, 494, 587, 659, 587, 494, 0,
  440, 0, 523, 659, 587, 523, 440, 0,
  392, 494, 587, 784, 659, 0, 587, 494,
  523, 440, 370, 440, 392, 0, 0, 0,
];
const BASS = [98, 110, 98, 73];

let audioCtx: AudioContext | null = null;
let bgmTimer: number | null = null;
let stepIndex = 0;

let mp3Audio: HTMLAudioElement | null = null;
let mp3ObjectUrl: string | null = null;
let currentMp3Id: number | null = null;
let isLoadingMp3 = false;
let playSeq = 0;

let musicState = { musik: true, lagu: 0, suara: true, volMusik: 50 };
let fallbackHandler: (() => void) | null = null;

function isChiptuneTrack(id: number): boolean {
  const builtin = BUILTIN_TRACKS.find((t) => t.id === id);
  return Boolean(builtin && !builtin.url);
}

function getMp3Volume(): number {
  const v = Math.max(0, Math.min(100, musicState.volMusik));
  // 50% maps to 0.35 (comfortable default), 100% maps to 0.70 (loud without distortion)
  return (v / 100) * 0.7;
}

function getChiptuneScale(): number {
  const v = Math.max(0, Math.min(100, musicState.volMusik));
  return (v / 50) * 1.0;
}

export function setAudioFallbackHandler(fn: (() => void) | null) {
  fallbackHandler = fn;
}

function ensureAudioContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {
        // Autoplay may be deferred until first user interaction
      });
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function isAudioRunning(): boolean {
  return Boolean(
    (audioCtx && audioCtx.state === 'running') || (mp3Audio && !mp3Audio.paused)
  );
}

export function syncAudioState(next: {
  musik: boolean;
  lagu: number;
  suara: boolean;
  volMusik: number;
}) {
  musicState = next;
  if (mp3Audio) {
    mp3Audio.volume = getMp3Volume();
  }
}

export function playSfx(notes: number[], enabled?: boolean) {
  const active = enabled ?? musicState.suara;
  if (!active) return;
  const ac = ensureAudioContext();
  if (!ac) return;
  try {
    notes.forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      const s = ac.currentTime + i * 0.08;
      o.type = 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.05, s);
      g.gain.exponentialRampToValueAtTime(0.001, s + 0.12);
      o.connect(g).connect(ac.destination);
      o.start(s);
      o.stop(s + 0.13);
    });
  } catch {
    // Ignore audio errors on restricted environments
  }
}

function playTone(ac: AudioContext, f: number, type: OscillatorType, vol: number, dur: number) {
  const scaled = Math.max(0.0001, Math.min(0.4, vol * getChiptuneScale()));
  if (musicState.volMusik <= 0) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const s = ac.currentTime;
  o.type = type;
  o.frequency.value = f;
  g.gain.setValueAtTime(scaled, s);
  g.gain.exponentialRampToValueAtTime(0.0005, s + dur);
  o.connect(g).connect(ac.destination);
  o.start(s);
  o.stop(s + dur);
}

function stopMp3Audio() {
  if (mp3Audio) {
    try {
      mp3Audio.pause();
      mp3Audio.removeAttribute('src');
      mp3Audio.load();
    } catch {
      // Ignore cleanup errors
    }
    mp3Audio = null;
  }
  if (mp3ObjectUrl) {
    URL.revokeObjectURL(mp3ObjectUrl);
    mp3ObjectUrl = null;
  }
  currentMp3Id = null;
}

export function pauseMusicForVisibility() {
  if (mp3Audio && !mp3Audio.paused) {
    mp3Audio.pause();
  }
}

export function resumeMusicAfterVisibility() {
  if (!musicState.musik || document.hidden) return;
  if (isChiptuneTrack(musicState.lagu)) {
    startMusicEngine();
    return;
  }
  if (mp3Audio && currentMp3Id === musicState.lagu) {
    if (mp3Audio.paused) {
      void mp3Audio.play().catch(() => {
        // Browser may require gesture to resume
      });
    }
    return;
  }
  startMusicEngine();
}

export function startMusicEngine() {
  ensureAudioContext();
  if (bgmTimer === null) {
    bgmTimer = window.setInterval(() => {
      if (
        !musicState.musik ||
        !isChiptuneTrack(musicState.lagu) ||
        document.hidden ||
        !audioCtx
      ) {
        return;
      }
      if (audioCtx.state !== 'running') return;
      const i = stepIndex++ % 32;
      if (LAGU[i]) playTone(audioCtx, LAGU[i], 'square', 0.018, 0.24);
      if (i % 4 === 0) playTone(audioCtx, BASS[Math.floor(i / 8)], 'triangle', 0.07, 0.5);
    }, 230);
  }

  if (!musicState.musik || document.hidden) {
    if (mp3Audio && !mp3Audio.paused) {
      mp3Audio.pause();
    }
    return;
  }

  if (isChiptuneTrack(musicState.lagu)) {
    if (mp3Audio) stopMp3Audio();
    return;
  }

  // Already playing or loading this exact MP3 track: never restart it (just unpause if paused)
  if (currentMp3Id === musicState.lagu) {
    if (mp3Audio) {
      mp3Audio.volume = getMp3Volume();
      if (mp3Audio.paused) {
        void mp3Audio.play().catch(() => {
          // Wait for user gesture if autoplay is deferred
        });
      }
    }
    return;
  }

  if (!isLoadingMp3 || currentMp3Id !== musicState.lagu) {
    void refreshMp3Playback(fallbackHandler ?? undefined);
  }
}

export function stopMusicEngine() {
  playSeq += 1;
  isLoadingMp3 = false;
  if (bgmTimer !== null) {
    window.clearInterval(bgmTimer);
    bgmTimer = null;
  }
  stopMp3Audio();
}

function openMusicDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open('bkp-musik', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('lagu')) {
          req.result.createObjectStore('lagu', { autoIncrement: true, keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (e) {
      reject(e);
    }
  });
}

async function runMusicTx<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openMusicDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('lagu', mode);
    const req = fn(tx.objectStore('lagu'));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listSongs(): Promise<SavedSong[]> {
  return runMusicTx<SavedSong[]>('readonly', (s) => s.getAll());
}

export async function addSongFiles(
  files: FileList | File[],
  maxTotalCustom = MAX_CUSTOM_SONGS
): Promise<{ added: number; skipped: number }> {
  const existing = await listSongs();
  const remaining = Math.max(0, maxTotalCustom - existing.length);
  const incoming = Array.from(files);
  const allowed = incoming.slice(0, remaining);
  let added = 0;

  for (const file of allowed) {
    const data = await file.arrayBuffer();
    const nama = file.name.replace(/\.mp3$/i, '').trim() || 'Lagu Tanpa Nama';
    await runMusicTx('readwrite', (s) => s.add({ nama, data }));
    added += 1;
  }
  return { added, skipped: incoming.length - added };
}

export async function deleteSong(id: number): Promise<void> {
  await runMusicTx('readwrite', (s) => s.delete(id));
}

export async function clearSongs(): Promise<void> {
  await runMusicTx('readwrite', (s) => s.clear());
}

export async function refreshMp3Playback(onFallbackToDefault?: () => void): Promise<void> {
  const targetId = musicState.lagu;
  const seq = ++playSeq;
  stopMp3Audio();
  isLoadingMp3 = false;

  if (!musicState.musik || isChiptuneTrack(targetId) || document.hidden) return;

  isLoadingMp3 = true;
  currentMp3Id = targetId;
  try {
    let audioSrc: string;
    let ownsObjectUrl = false;

    const builtin = BUILTIN_TRACKS.find((t) => t.id === targetId && t.url);
    if (builtin?.url) {
      audioSrc = builtin.url;
    } else if (targetId > 0) {
      const song = await runMusicTx<SavedSong | undefined>('readonly', (s) =>
        s.get(targetId)
      );
      if (seq !== playSeq) return;
      if (!song) {
        (onFallbackToDefault ?? fallbackHandler)?.();
        return;
      }
      audioSrc = URL.createObjectURL(new Blob([song.data], { type: 'audio/mpeg' }));
      ownsObjectUrl = true;
    } else {
      (onFallbackToDefault ?? fallbackHandler)?.();
      return;
    }

    if (seq !== playSeq || !musicState.musik || document.hidden || musicState.lagu !== targetId) {
      if (ownsObjectUrl) URL.revokeObjectURL(audioSrc);
      return;
    }

    const audio = new Audio(audioSrc);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = getMp3Volume();

    mp3Audio = audio;
    mp3ObjectUrl = ownsObjectUrl ? audioSrc : null;
    currentMp3Id = targetId;

    audio.onerror = () => {
      if (seq === playSeq && currentMp3Id === targetId) {
        stopMp3Audio();
        (onFallbackToDefault ?? fallbackHandler)?.();
      }
    };

    try {
      await audio.play();
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'AbortError') {
        return;
      }
      if (seq === playSeq) {
        stopMp3Audio();
        (onFallbackToDefault ?? fallbackHandler)?.();
      }
    }
  } catch {
    if (seq === playSeq) {
      stopMp3Audio();
      (onFallbackToDefault ?? fallbackHandler)?.();
    }
  } finally {
    if (seq === playSeq) {
      isLoadingMp3 = false;
    }
  }
}
