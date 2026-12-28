export type Jenis = 'out' | 'in';
export type TimeMode = 'auto' | 'pagi' | 'siang' | 'sore' | 'malam';

export interface Entry {
  id: number;
  tgl: string; // YYYY-MM-DD
  nama: string;
  jml: number;
  kat: string;
  tipe: Jenis;
  catatan?: string;
}

export interface BkpDB {
  t: Entry[];
  ingat: Record<string, string>;
  arah?: Record<string, Jenis>;
  suara: boolean;
  lagu: number;
  waktu: TimeMode;
  musik: boolean;
  volMusik: number; // 0-100
  namaUser: string;
  tglGajian: number; // 1-31
  carryOver: boolean;
  bulan: string[];
  kat?: Record<string, string>;
  masuk?: string[];
  lain?: string;
}

export const BLN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const BLN_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export const WAKTU_MODES: TimeMode[] = ['auto', 'pagi', 'siang', 'sore', 'malam'];

export const DEFAULT_KAT: Record<string, string> = {
  '🍙 Makan & Minum':
    'nasi,ayam,bebek,ikan,lele,sate,bakso,mie,soto,rawon,martabak,gorengan,roti,kue,jajan,snack,sarapan,makan,warteg,kopi,teh,es,jus,boba,susu,gofood,grabfood,shopeefood',
  '🐎 Transportasi':
    'bensin,pertalite,pertamax,solar,parkir,tol,ojek,ojol,gojek,goride,gocar,grab,maxim,taksi,angkot,krl,mrt,kereta,tiket pesawat,bengkel,servis motor,ganti oli,tambal ban',
  '📜 Tagihan & Pulsa':
    'listrik,token,pln,air pdam,wifi,internet,indihome,pulsa,paket data,kuota,bpjs,asuransi,iuran,pajak',
  '🎒 Belanja Kebutuhan':
    'beras,telur,minyak goreng,gula,garam,sayur,buah,daging,galon,elpiji,gas lpg,sabun,sampo,odol,deterjen,tisu,baju,celana,sepatu,indomaret,alfamart',
  '🏠 Tempat Tinggal & Cicilan':
    'kos,kontrakan,sewa rumah,kpr,cicilan,angsuran,paylater,renovasi,tukang',
  '🧪 Kesehatan':
    'obat,apotek,vitamin,suplemen,dokter,klinik,rumah sakit,puskesmas,masker,kacamata',
  '🎮 Hiburan & Hobi':
    'game,top up,steam,genshin,netflix,spotify,bioskop,konser,liburan,hotel,wisata,gym,buku,komik,biji kopi,filter kopi,alat seduh',
  '💰 Lain-lain': '',
};

export const DEFAULT_MASUK: string[] = [
  '💼 Gaji',
  '🎁 Bonus & THR',
  '🛠 Usaha & Sampingan',
  '💎 Pemasukan Lain',
];

const STORAGE_KEY = 'bkp';

export function clampPayday(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Math.max(1, Math.min(31, Math.round(val)));
}

export function clampVolume(val: number): number {
  if (!Number.isFinite(val)) return 50;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function createDefaultDB(): BkpDB {
  return {
    t: [],
    ingat: {},
    arah: {},
    suara: true,
    lagu: 0,
    waktu: 'auto',
    musik: true,
    volMusik: 50,
    namaUser: '',
    tglGajian: 1,
    carryOver: true,
    bulan: [],
    kat: { ...DEFAULT_KAT },
    masuk: [...DEFAULT_MASUK],
    lain: '💰 Lain-lain',
  };
}

function sanitizeEntries(raw: unknown): Entry[] {
  if (!Array.isArray(raw)) return [];
  const out: Entry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<Entry>;
    if (
      typeof rec.tgl !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(rec.tgl) ||
      typeof rec.nama !== 'string' ||
      !rec.nama.trim() ||
      typeof rec.jml !== 'number' ||
      !Number.isFinite(rec.jml) ||
      rec.jml <= 0 ||
      typeof rec.kat !== 'string'
    ) {
      continue;
    }
    const id =
      typeof rec.id === 'number' && Number.isFinite(rec.id)
        ? rec.id
        : Date.now() + out.length;
    const cleanNote =
      typeof rec.catatan === 'string' ? rec.catatan.trim().slice(0, 120) : '';
    const entry: Entry = {
      id,
      tgl: rec.tgl,
      nama: rec.nama.trim(),
      jml: Math.round(rec.jml),
      kat: rec.kat,
      tipe: rec.tipe === 'in' ? 'in' : 'out',
    };
    if (cleanNote) entry.catatan = cleanNote;
    out.push(entry);
  }
  return out;
}

export function sanitizeDB(parsed: Partial<BkpDB>): BkpDB {
  const base = createDefaultDB();
  return {
    ...base,
    ...parsed,
    t: sanitizeEntries(parsed.t),
    ingat: parsed.ingat && typeof parsed.ingat === 'object' ? parsed.ingat : {},
    arah: parsed.arah && typeof parsed.arah === 'object' ? parsed.arah : {},
    bulan: Array.isArray(parsed.bulan)
      ? parsed.bulan.filter((m): m is string => typeof m === 'string' && /^\d{4}-\d{2}$/.test(m))
      : [],
    kat:
      parsed.kat && typeof parsed.kat === 'object' && Object.keys(parsed.kat).length
        ? parsed.kat
        : { ...DEFAULT_KAT },
    masuk:
      Array.isArray(parsed.masuk) && parsed.masuk.length ? parsed.masuk : [...DEFAULT_MASUK],
    lain: typeof parsed.lain === 'string' && parsed.lain ? parsed.lain : '💰 Lain-lain',
    suara: typeof parsed.suara === 'boolean' ? parsed.suara : true,
    musik: typeof parsed.musik === 'boolean' ? parsed.musik : true,
    lagu: typeof parsed.lagu === 'number' && Number.isFinite(parsed.lagu) ? parsed.lagu : 0,
    volMusik: typeof parsed.volMusik === 'number' ? clampVolume(parsed.volMusik) : 50,
    namaUser: typeof parsed.namaUser === 'string' ? parsed.namaUser.trim().slice(0, 15) : '',
    tglGajian: typeof parsed.tglGajian === 'number' ? clampPayday(parsed.tglGajian) : 1,
    carryOver: typeof parsed.carryOver === 'boolean' ? parsed.carryOver : true,
    waktu: WAKTU_MODES.includes(parsed.waktu as TimeMode) ? (parsed.waktu as TimeMode) : 'auto',
  };
}

export function loadDB(): { db: BkpDB; error: string | null } {
  const base = createDefaultDB();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { db: base, error: null };
    const parsed = JSON.parse(raw) as Partial<BkpDB>;
    return { db: sanitizeDB(parsed), error: null };
  } catch {
    return {
      db: base,
      error: 'Gagal membaca data tersimpan di perangkat.',
    };
  }
}

export function saveDB(db: BkpDB): string | null {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return null;
  } catch {
    return 'Gagal menyimpan data! Penyimpanan perangkat mungkin penuh atau diblokir.';
  }
}

export type BackupScope = 'data' | 'all';

export function buildBackupJson(db: BkpDB, scope: BackupScope = 'all'): string {
  const payloadData =
    scope === 'data'
      ? {
          t: db.t,
          bulan: db.bulan,
          kat: db.kat,
          masuk: db.masuk,
          ingat: db.ingat,
          arah: db.arah,
          lain: db.lain,
        }
      : db;

  const payload = {
    app: 'buku-kas-petualang',
    version: 3,
    scope,
    exportedAt: new Date().toISOString(),
    data: payloadData,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackupJson(raw: string): {
  data: BkpDB | null;
  scope: BackupScope;
  error: string | null;
} {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { data: null, scope: 'all', error: 'Format file cadangan tidak valid.' };
    }
    const isWrapped =
      parsed.app === 'buku-kas-petualang' && parsed.data && typeof parsed.data === 'object';
    const candidate = isWrapped ? (parsed.data as Partial<BkpDB>) : (parsed as Partial<BkpDB>);
    const scope: BackupScope = isWrapped && parsed.scope === 'data' ? 'data' : 'all';

    if (!Array.isArray(candidate.t)) {
      return {
        data: null,
        scope: 'all',
        error: 'File JSON bukan cadangan Buku Kas Petualang.',
      };
    }
    return { data: sanitizeDB(candidate), scope, error: null };
  } catch {
    return {
      data: null,
      scope: 'all',
      error: 'Gagal membaca file JSON. Pastikan file tidak rusak.',
    };
  }
}

export function mergeEntries(existing: Entry[], incoming: Entry[]): {
  merged: Entry[];
  addedCount: number;
} {
  const merged = [...existing];
  const seenIds = new Set(existing.map((x) => x.id));
  const entrySig = (x: Entry) =>
    `${x.tgl}|${x.tipe}|${x.nama.toLowerCase()}|${x.jml}|${x.kat}|${(x.catatan ?? '').toLowerCase()}`;
  const seenSig = new Set(existing.map(entrySig));
  let addedCount = 0;
  let maxId = existing.reduce((m, x) => Math.max(m, x.id), Date.now());

  for (const item of incoming) {
    const sig = entrySig(item);
    if (seenSig.has(sig)) continue;
    let nextId = item.id;
    if (seenIds.has(nextId)) {
      maxId += 1;
      nextId = maxId;
    }
    seenIds.add(nextId);
    seenSig.add(sig);
    merged.push({ ...item, id: nextId });
    addedCount += 1;
  }
  return { merged, addedCount };
}

export function rp(n: number): string {
  return Math.round(n).toLocaleString('id-ID');
}

export function hariIni(): string {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 6e4)
    .toISOString()
    .slice(0, 10);
}

export function nm(k: string): string {
  const monthIdx = Number(k.slice(5, 7)) - 1;
  return `${BLN[monthIdx] ?? 'Bulan'} ${k.slice(0, 4)}`;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function daysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

export function clampDayInMonth(year: number, month1To12: number, day: number): number {
  return Math.min(Math.max(1, day), daysInMonth(year, month1To12));
}

export function shiftMonthKey(periodKey: string, delta: number): string {
  const y = Number(periodKey.slice(0, 4));
  const m = Number(periodKey.slice(5, 7));
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/**
 * Returns the date range [start, end] (inclusive, YYYY-MM-DD) for a named period.
 * Per user preference, when payday > 1 the period name follows its END month.
 * Example (payday = 25): period "2026-05" covers 2026-04-25 to 2026-05-24.
 */
export function getCycleRange(
  periodKey: string,
  payday: number
): { start: string; end: string; label: string } {
  const pd = clampPayday(payday);
  const y = Number(periodKey.slice(0, 4));
  const m = Number(periodKey.slice(5, 7));

  if (pd <= 1) {
    const last = daysInMonth(y, m);
    const start = `${y}-${pad2(m)}-01`;
    const end = `${y}-${pad2(m)}-${pad2(last)}`;
    return { start, end, label: `1–${last} ${BLN_SHORT[m - 1] ?? ''}` };
  }

  const prevKey = shiftMonthKey(periodKey, -1);
  const py = Number(prevKey.slice(0, 4));
  const pm = Number(prevKey.slice(5, 7));

  const startDay = clampDayInMonth(py, pm, pd);
  const endDay = Math.max(1, clampDayInMonth(y, m, pd) - 1);

  const start = `${py}-${pad2(pm)}-${pad2(startDay)}`;
  const end = `${y}-${pad2(m)}-${pad2(endDay)}`;
  const label = `${startDay} ${BLN_SHORT[pm - 1] ?? ''} – ${endDay} ${BLN_SHORT[m - 1] ?? ''}`;
  return { start, end, label };
}

/**
 * Maps any YYYY-MM-DD transaction date to its owning YYYY-MM period key.
 */
export function getPeriodForDate(dateStr: string, payday: number): string {
  const pd = clampPayday(payday);
  const monthKey = dateStr.slice(0, 7);
  if (pd <= 1) return monthKey;

  const y = Number(monthKey.slice(0, 4));
  const m = Number(monthKey.slice(5, 7));
  const endDay = Math.max(1, clampDayInMonth(y, m, pd) - 1);
  const endOfThisPeriod = `${y}-${pad2(m)}-${pad2(endDay)}`;

  return dateStr > endOfThisPeriod ? shiftMonthKey(monthKey, 1) : monthKey;
}

export function arah(nama: string, db: BkpDB): Jenis {
  const s = nama.toLowerCase().trim();
  if (db.arah && db.arah[s]) return db.arah[s];
  if (
    !/\b(bayar|beli|kasih|kirim)\b/.test(s) &&
    /\b(gaji|bonus|thr|uang makan|uang transport|komisi|honor|cashback|jual)\b/.test(s)
  ) {
    return 'in';
  }
  return 'out';
}

export function tebakKeluar(nama: string, db: BkpDB): string {
  const s = nama.toLowerCase().trim();
  if (db.ingat[s]) return db.ingat[s];
  const kat = db.kat ?? DEFAULT_KAT;
  let best = db.lain || '💰 Lain-lain';
  let len = 0;
  for (const [k, v] of Object.entries(kat)) {
    for (const rawWord of v.split(',')) {
      const w = rawWord.trim().toLowerCase();
      if (w && w.length > len && ` ${s} `.includes(` ${w} `)) {
        best = k;
        len = w.length;
      }
    }
  }
  return best;
}

export function tebakMasuk(nama: string, db: BkpDB): string {
  const s = nama.toLowerCase().trim();
  if (db.ingat['in:' + s]) return db.ingat['in:' + s];
  const masuk = db.masuk && db.masuk.length ? db.masuk : DEFAULT_MASUK;
  if (/gaji|upah|uang makan|uang transport/.test(s)) return masuk[0] ?? '💼 Gaji';
  if (/bonus|thr/.test(s)) return masuk[1] ?? masuk[0] ?? '🎁 Bonus & THR';
  if (/komisi|jual|proyek|freelance|endorse|job/.test(s))
    return masuk[2] ?? masuk[0] ?? '🛠 Usaha & Sampingan';
  return masuk[3] ?? masuk[masuk.length - 1] ?? '💎 Pemasukan Lain';
}

export function getActiveTimePeriod(mode: TimeMode): Exclude<TimeMode, 'auto'> {
  if (mode !== 'auto') return mode;
  const j = new Date().getHours();
  if (j >= 5 && j < 10) return 'pagi';
  if (j >= 10 && j < 15) return 'siang';
  if (j >= 15 && j < 18) return 'sore';
  return 'malam';
}

export function stripLeadingEmoji(label: string): string {
  return label.replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

export function getLeadingEmoji(label: string): string {
  const m = label.match(/^[^\p{L}\p{N}]+/u);
  return m ? m[0].trim() : '';
}
