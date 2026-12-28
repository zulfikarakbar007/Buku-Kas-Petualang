import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { type BkpDB, hariIni, loadDB, sanitizeDB, saveDB } from './data';

const MAIN_PATH = 'buku-kas.json';
const TMP_PATH = 'buku-kas.tmp.json';
const BACKUP_DIR = 'backups';

const MAX_DAILY = 7;
const MAX_MONTHLY = 12;
const MAX_YEARLY = 10;

let writeChain: Promise<void> = Promise.resolve();

function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

function enqueueWrite(task: () => Promise<void>): Promise<void> {
  const next = writeChain.then(task, task);
  writeChain = next.catch(() => {
    // Keep the sequential write queue alive after any transient error
  });
  return next;
}

async function ensureBackupDir(): Promise<void> {
  try {
    await Filesystem.mkdir({
      path: BACKUP_DIR,
      directory: Directory.Data,
      recursive: true,
    });
  } catch {
    // Directory may already exist
  }
}

async function readJsonFromPath(path: string): Promise<BkpDB | null> {
  try {
    const res = await Filesystem.readFile({
      path,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
    if (typeof res.data !== 'string' || !res.data.trim()) return null;
    const parsed: unknown = JSON.parse(res.data);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return null;
    }
    return sanitizeDB(parsed as Partial<BkpDB>);
  } catch {
    return null;
  }
}

async function writeAtomicMain(db: BkpDB): Promise<void> {
  const payload = JSON.stringify(db);
  await Filesystem.writeFile({
    path: TMP_PATH,
    data: payload,
    directory: Directory.Data,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  try {
    await Filesystem.rename({
      from: TMP_PATH,
      to: MAIN_PATH,
      directory: Directory.Data,
      toDirectory: Directory.Data,
    });
  } catch {
    // Fallback if platform rename cannot overwrite an existing file
    await Filesystem.writeFile({
      path: MAIN_PATH,
      data: payload,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      recursive: true,
    });
    await Filesystem.deleteFile({
      path: TMP_PATH,
      directory: Directory.Data,
    }).catch(() => {});
  }
}

async function pruneGroup(names: string[], prefix: string, keep: number): Promise<void> {
  const matched = names.filter((n) => n.startsWith(prefix) && n.endsWith('.json')).sort();
  if (matched.length <= keep) return;
  const toRemove = matched.slice(0, matched.length - keep);
  for (const name of toRemove) {
    await Filesystem.deleteFile({
      path: `${BACKUP_DIR}/${name}`,
      directory: Directory.Data,
    }).catch(() => {});
  }
}

async function writeSnapshots(db: BkpDB): Promise<void> {
  await ensureBackupDir();
  const payload = JSON.stringify(db);
  const today = hariIni(); // YYYY-MM-DD
  const month = today.slice(0, 7); // YYYY-MM
  const year = today.slice(0, 4); // YYYY

  const targets = [
    `${BACKUP_DIR}/daily-${today}.json`,
    `${BACKUP_DIR}/monthly-${month}.json`,
    `${BACKUP_DIR}/yearly-${year}.json`,
  ];

  for (const path of targets) {
    await Filesystem.writeFile({
      path,
      data: payload,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
      recursive: true,
    });
  }

  try {
    const listing = await Filesystem.readdir({
      path: BACKUP_DIR,
      directory: Directory.Data,
    });
    const names = listing.files.map((f) => (typeof f === 'string' ? f : f.name));
    await pruneGroup(names, 'daily-', MAX_DAILY);
    await pruneGroup(names, 'monthly-', MAX_MONTHLY);
    await pruneGroup(names, 'yearly-', MAX_YEARLY);
  } catch {
    // Ignore pruning errors
  }
}

async function recoverFromNewestSnapshot(): Promise<BkpDB | null> {
  try {
    const listing = await Filesystem.readdir({
      path: BACKUP_DIR,
      directory: Directory.Data,
    });
    const files = listing.files
      .map((f) => (typeof f === 'string' ? f : f.name))
      .filter((n) => n.endsWith('.json'));

    const ordered = [
      ...files.filter((n) => n.startsWith('daily-')).sort().reverse(),
      ...files.filter((n) => n.startsWith('monthly-')).sort().reverse(),
      ...files.filter((n) => n.startsWith('yearly-')).sort().reverse(),
    ];

    for (const name of ordered) {
      const recovered = await readJsonFromPath(`${BACKUP_DIR}/${name}`);
      if (recovered) return recovered;
    }
  } catch {
    // No backups directory yet
  }
  return null;
}

export async function loadNativeDB(): Promise<{ db: BkpDB; error: string | null }> {
  const local = loadDB();
  if (!isNative()) return local;

  // 1. Primary permanent file in Directory.Data
  const main = await readJsonFromPath(MAIN_PATH);
  if (main) {
    saveDB(main);
    return { db: main, error: null };
  }

  // 2. Recover from newest valid auto-snapshot if main file is missing/corrupt
  const recovered = await recoverFromNewestSnapshot();
  if (recovered) {
    try {
      await enqueueWrite(() => writeAtomicMain(recovered));
    } catch {
      // Keep recovered data in memory/localStorage even if repair write fails
    }
    saveDB(recovered);
    return { db: recovered, error: null };
  }

  // 3. First-time migration from localStorage mirror
  const hasLocalData = Boolean(local.db.namaUser.trim() || local.db.t.length > 0);
  if (hasLocalData) {
    try {
      await enqueueWrite(async () => {
        await writeAtomicMain(local.db);
        await writeSnapshots(local.db);
      });
    } catch {
      // Keep working with localStorage mirror if filesystem write fails
    }
  }

  return local;
}

export function persistNativeDB(db: BkpDB): void {
  if (!isNative()) return;
  void enqueueWrite(async () => {
    await writeAtomicMain(db);
    await writeSnapshots(db);
  });
}

export async function clearNativeDB(): Promise<void> {
  if (!isNative()) return;
  await enqueueWrite(async () => {
    await Filesystem.deleteFile({
      path: MAIN_PATH,
      directory: Directory.Data,
    }).catch(() => {});
    await Filesystem.deleteFile({
      path: TMP_PATH,
      directory: Directory.Data,
    }).catch(() => {});
    await Filesystem.rmdir({
      path: BACKUP_DIR,
      directory: Directory.Data,
      recursive: true,
    }).catch(() => {});
  });
}
