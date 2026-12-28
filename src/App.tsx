import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addSongFiles,
  BUILTIN_TRACKS,
  clearSongs,
  deleteSong,
  listSongs,
  MAX_CUSTOM_SONGS,
  pauseMusicForVisibility,
  playSfx,
  resumeMusicAfterVisibility,
  type SavedSong,
  setAudioFallbackHandler,
  startMusicEngine,
  stopMusicEngine,
  syncAudioState,
} from './bkp/audio';
import {
  arah,
  type BackupScope,
  type BkpDB,
  buildBackupJson,
  clampPayday,
  clampVolume,
  createDefaultDB,
  DEFAULT_KAT,
  DEFAULT_MASUK,
  type Entry,
  getCycleRange,
  getLeadingEmoji,
  getPeriodForDate,
  hariIni,
  type Jenis,
  loadDB,
  mergeEntries,
  nm,
  parseBackupJson,
  rp,
  saveDB,
  shiftMonthKey,
  tebakKeluar,
  tebakMasuk,
  WAKTU_MODES,
} from './bkp/data';
import { exportToExcel } from './bkp/excel';
import { saveExportFile } from './bkp/nativeFile';
import { clearNativeDB, loadNativeDB, persistNativeDB } from './bkp/nativeStorage';
import { PixelScene } from './components/PixelScene';
import { ChainScrollBox } from './components/ChainScrollBox';
import { RpgStatusRecap } from './components/RpgStatusRecap';
import { usePWAInstall } from './hooks/usePWAInstall';

type Screen =
  | 'onboarding'
  | 'sambutan'
  | 'judul'
  | 'baru'
  | 'muat'
  | 'status'
  | 'opsi'
  | 'opsi-sound'
  | 'opsi-bg'
  | 'opsi-data'
  | 'opsi-backup'
  | 'export-mode'
  | 'musik'
  | 'hapus-lagu'
  | 'kelola'
  | 'tgl-gajian'
  | 'ganti-nama'
  | 'import-confirm'
  | 'import-mode'
  | 'layar'
  | 'hapus1'
  | 'hapus2'
  | 'exit';

interface MenuItem {
  label: string;
  action: () => void;
  active?: boolean;
  danger?: boolean;
}

function TitleLeaf({ side }: { side: 'left' | 'right' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 12 10"
      className={`bkp-title-leaf ${side}`}
      style={{ imageRendering: 'pixelated' }}
    >
      <rect x="0" y="5" width="2" height="2" fill="#2d5f2e" />
      <rect x="2" y="3" width="2" height="4" fill="#3f8f43" />
      <rect x="4" y="1" width="3" height="6" fill="#57b654" />
      <rect x="7" y="2" width="3" height="4" fill="#3f8f43" />
      <rect x="10" y="4" width="2" height="2" fill="#2d5f2e" />
      <rect x="5" y="2" width="2" height="2" fill="#89db6d" />
      <rect x="3" y="7" width="4" height="2" fill="#2d5f2e" />
    </svg>
  );
}

function MenuBox({
  title,
  items,
  isHome = false,
  footer,
  extraContent,
  onBack,
}: {
  title: React.ReactNode;
  items: MenuItem[];
  isHome?: boolean;
  footer?: React.ReactNode;
  extraContent?: React.ReactNode;
  onBack?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const skipFocusSfxRef = useRef<boolean>(false);
  const activeIdx = items.findIndex((item) => item.active);

  useEffect(() => {
    const btns = Array.from(
      containerRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []
    );
    const target = btns[activeIdx >= 0 ? activeIdx : 0];
    if (target) {
      skipFocusSfxRef.current = true;
      target.focus();
      skipFocusSfxRef.current = false;
    }
    // Only auto-focus when switching menu screen or when async items finish loading
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, items.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const btns = Array.from(
        containerRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []
      );
      if (!btns.length) return;
      e.preventDefault();
      const idx = btns.indexOf(document.activeElement as HTMLButtonElement);
      const next = (idx + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length;
      btns[next].focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <main className={`bkp-main ${isHome ? 'bkp-home' : ''}`}>
      <h1 className="bkp-title">
        <TitleLeaf side="left" />
        {title}
        <TitleLeaf side="right" />
      </h1>
      <div className="bkp-box bkp-menu" ref={containerRef}>
        {extraContent}
        {items.map((item, i) => (
          <button
            key={i}
            type="button"
            className={`bkp-menu-btn ${item.active ? 'is-active' : ''} ${
              item.danger ? 'is-danger' : ''
            }`}
            onFocus={() => {
              if (!skipFocusSfxRef.current) playSfx([440]);
            }}
            onClick={() => {
              playSfx([660, 880]);
              item.action();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      {footer}
      {onBack && (
        <div className="bkp-back-row">
          <button
            type="button"
            className="bkp-btn"
            onClick={() => {
              playSfx([660, 880]);
              onBack();
            }}
          >
            ◀ Kembali
          </button>
        </div>
      )}
    </main>
  );
}

export default function App() {
  const [initial] = useState(() => loadDB());
  const [storageReady, setStorageReady] = useState<boolean>(() => !Capacitor.isNativePlatform());
  const storageReadyRef = useRef<boolean>(storageReady);
  useEffect(() => {
    storageReadyRef.current = storageReady;
  }, [storageReady]);
  const [db, setDb] = useState<BkpDB>(initial.db);
  const [screen, setScreen] = useState<Screen>(() =>
    initial.db.namaUser.trim() ? 'sambutan' : 'onboarding'
  );
  const screenRef = useRef<Screen>(screen);
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  const [activeMonth, setActiveMonth] = useState<string>(() =>
    getPeriodForDate(hariIni(), initial.db.tglGajian)
  );
  const [statusMonth, setStatusMonth] = useState<string>(() =>
    getPeriodForDate(hariIni(), initial.db.tglGajian)
  );
  const [statusCategory, setStatusCategory] = useState<{ kat: string; color: string } | null>(null);
  const statusCategoryRef = useRef<{ kat: string; color: string } | null>(null);
  useEffect(() => {
    statusCategoryRef.current = statusCategory;
  }, [statusCategory]);
  const [statusDetailSort, setStatusDetailSort] = useState<'newest' | 'largest'>('newest');
  const [newMonthVal, setNewMonthVal] = useState<string>(() =>
    getPeriodForDate(hariIni(), initial.db.tglGajian)
  );
  const [newPaydayDraft, setNewPaydayDraft] = useState<number>(initial.db.tglGajian);
  const [paydayDraft, setPaydayDraft] = useState<number>(initial.db.tglGajian);
  const [nameDraft, setNameDraft] = useState<string>(initial.db.namaUser);
  const [msg, setMsg] = useState<string>(initial.error ?? '');
  const [msgIsError, setMsgIsError] = useState<boolean>(Boolean(initial.error));

  // Ledger form state
  const [editId, setEditId] = useState<number | null>(null);
  const [jenis, setJenis] = useState<Jenis>('out');
  const [tgl, setTgl] = useState<string>(hariIni());
  const [nama, setNama] = useState<string>('');
  const [jml, setJml] = useState<string>('');
  const [catatan, setCatatan] = useState<string>('');
  const [kat, setKat] = useState<string>(() => tebakKeluar('', initial.db));
  const [pilihJenisManual, setPilihJenisManual] = useState<boolean>(false);
  const [pilihKatManual, setPilihKatManual] = useState<boolean>(false);
  const [deleteArmId, setDeleteArmId] = useState<number | null>(null);
  const [expandedNoteId, setExpandedNoteId] = useState<number | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const namaInputRef = useRef<HTMLInputElement | null>(null);
  const jmlInputRef = useRef<HTMLInputElement | null>(null);

  // Search & filter state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterJenis, setFilterJenis] = useState<'all' | Jenis>('all');
  const [filterKat, setFilterKat] = useState<string>('');

  // Music library state
  const [songs, setSongs] = useState<SavedSong[]>([]);
  const [musicMsg, setMusicMsg] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // JSON Import state
  const [pendingImport, setPendingImport] = useState<BkpDB | null>(null);
  const [pendingImportScope, setPendingImportScope] = useState<BackupScope>('all');
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  // Category manager state
  const [catMsg, setCatMsg] = useState<string>('');
  const [newCatJenis, setNewCatJenis] = useState<Jenis>('out');
  const [newCatName, setNewCatName] = useState<string>('');
  const [newCatKeys, setNewCatKeys] = useState<string>('');
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});

  const { isInstallable, isInstalled, install } = usePWAInstall();

  const katMap = useMemo(() => db.kat ?? DEFAULT_KAT, [db.kat]);
  const masukList = useMemo(
    () => (db.masuk && db.masuk.length ? db.masuk : DEFAULT_MASUK),
    [db.masuk]
  );

  // Keep audio engine synced with DB preferences
  useEffect(() => {
    syncAudioState({
      musik: db.musik,
      lagu: db.lagu,
      suara: db.suara,
      volMusik: db.volMusik,
    });
  }, [db.musik, db.lagu, db.suara, db.volMusik]);

  // Hydrate permanent Directory.Data storage on native Capacitor builds before rendering UI
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;

    loadNativeDB()
      .then((res) => {
        if (!active) return;
        const loaded = res.db;
        const period = getPeriodForDate(hariIni(), loaded.tglGajian);
        setDb(loaded);
        setActiveMonth(period);
        setStatusMonth(period);
        setNewMonthVal(period);
        setNewPaydayDraft(loaded.tglGajian);
        setPaydayDraft(loaded.tglGajian);
        setNameDraft(loaded.namaUser);
        setKat(tebakKeluar('', loaded));
        if (res.error) {
          setMsg(res.error);
          setMsgIsError(true);
        }
        const nextScreen: Screen = loaded.namaUser.trim() ? 'sambutan' : 'onboarding';
        screenRef.current = nextScreen;
        setScreen(nextScreen);
        syncAudioState({
          musik: loaded.musik,
          lagu: loaded.lagu,
          suara: loaded.suara,
          volMusik: loaded.volMusik,
        });
      })
      .catch(() => {
        // Fall back to initial localStorage snapshot cleanly
      })
      .finally(() => {
        if (!active) return;
        storageReadyRef.current = true;
        setStorageReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  // Auto-start music only once user has finished initial name onboarding
  useEffect(() => {
    setAudioFallbackHandler(() => {
      setDb((prev) => {
        const next = { ...prev, lagu: 0 };
        if (storageReadyRef.current) {
          saveDB(next);
          persistNativeDB(next);
        }
        syncAudioState({
          musik: next.musik,
          lagu: 0,
          suara: next.suara,
          volMusik: next.volMusik,
        });
        return next;
      });
    });

    if (
      storageReadyRef.current &&
      screenRef.current !== 'onboarding' &&
      screenRef.current !== 'sambutan'
    ) {
      startMusicEngine();
    }

    const unlockAudio = () => {
      if (
        !storageReadyRef.current ||
        screenRef.current === 'onboarding' ||
        screenRef.current === 'sambutan'
      ) {
        return;
      }
      startMusicEngine();
    };
    const onVis = () => {
      if (
        !storageReadyRef.current ||
        screenRef.current === 'onboarding' ||
        screenRef.current === 'sambutan'
      ) {
        return;
      }
      if (document.hidden) {
        pauseMusicForVisibility();
      } else {
        resumeMusicAfterVisibility();
      }
    };
    window.addEventListener('pointerdown', unlockAudio);
    window.addEventListener('touchstart', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('touchstart', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      document.removeEventListener('visibilitychange', onVis);
      setAudioFallbackHandler(null);
    };
  }, []);

  const commitDB = useCallback((next: BkpDB) => {
    setDb(next);
    const err = saveDB(next);
    if (err) {
      setMsg(err);
      setMsgIsError(true);
    }
    if (storageReadyRef.current) {
      persistNativeDB(next);
    }
    syncAudioState({
      musik: next.musik,
      lagu: next.lagu,
      suara: next.suara,
      volMusik: next.volMusik,
    });
  }, []);

  const loadSongList = useCallback(async (feedback = '') => {
    try {
      const items = await listSongs();
      setSongs(items);
      setMusicMsg(feedback);
    } catch {
      setSongs([]);
      setMusicMsg('Penyimpanan lagu tidak tersedia di sini.');
    }
  }, []);

  const openMonth = useCallback(
    (periodKey: string, overridePayday?: number, presetKat?: string) => {
      const pd = clampPayday(overridePayday ?? db.tglGajian);
      const range = getCycleRange(periodKey, pd);
      const today = hariIni();
      const defaultDate = today >= range.start && today <= range.end ? today : range.start;

      setActiveMonth(periodKey);
      setEditId(null);
      setJenis('out');
      setPilihJenisManual(false);
      setPilihKatManual(false);
      setDeleteArmId(null);
      setSearchQuery('');
      setFilterJenis(presetKat ? 'out' : 'all');
      setFilterKat(presetKat ?? '');
      setNama('');
      setJml('');
      setTgl(defaultDate);
      setKat(tebakKeluar('', db));
      setMsg('');
      setMsgIsError(false);

      const needBulan = !db.bulan.includes(periodKey);
      const needPayday = pd !== db.tglGajian;
      if (needBulan || needPayday) {
        commitDB({
          ...db,
          tglGajian: pd,
          bulan: needBulan ? [...db.bulan, periodKey] : db.bulan,
        });
      }
      setScreen('layar');
    },
    [db, commitDB]
  );

  const handleGoHome = () => {
    setJenis('out');
    setEditId(null);
    setDeleteArmId(null);
    setMsg('');
    setMsgIsError(false);
    setScreen('judul');
    startMusicEngine();
  };

  const handleSubmitOnboarding = (e: FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim().slice(0, 15);
    if (!clean) return;
    const next: BkpDB = { ...db, namaUser: clean };
    commitDB(next);
    startMusicEngine();
    playSfx([660, 880], next.suara);
    setScreen('sambutan');
  };

  const handleEnterFromWelcome = () => {
    playSfx([660, 880]);
    startMusicEngine();
    setScreen('judul');
  };

  const handleSaveRenameUser = (e: FormEvent) => {
    e.preventDefault();
    const clean = nameDraft.trim().slice(0, 15);
    if (!clean) return;
    commitDB({ ...db, namaUser: clean });
    playSfx([988, 1319]);
    setMsg(`Nama diubah menjadi ${clean}.`);
    setMsgIsError(false);
    setScreen('opsi-data');
  };

  const handleSavePayday = (e: FormEvent) => {
    e.preventDefault();
    const pd = clampPayday(paydayDraft);
    commitDB({ ...db, tglGajian: pd });
    setActiveMonth(getPeriodForDate(hariIni(), pd));
    playSfx([988, 1319]);
    setMsg(`Siklus gajian diset setiap tanggal ${pd}.`);
    setMsgIsError(false);
    setScreen('opsi-data');
  };

  // Android hardware / gesture Back button support when running as a Capacitor APK
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    let removeFn: (() => void) | null = null;

    void CapApp.addListener('backButton', () => {
      const cur = screenRef.current;
      if (cur === 'status' && statusCategoryRef.current) {
        setStatusCategory(null);
        return;
      }
      if (
        cur === 'status' ||
        cur === 'baru' ||
        cur === 'muat' ||
        cur === 'opsi' ||
        cur === 'layar' ||
        cur === 'exit'
      ) {
        setJenis('out');
        setEditId(null);
        setDeleteArmId(null);
        setMsg('');
        setMsgIsError(false);
        setScreen('judul');
        startMusicEngine();
        return;
      }
      if (cur === 'opsi-sound' || cur === 'opsi-bg' || cur === 'opsi-data') {
        setScreen('opsi');
        return;
      }
      if (cur === 'musik') {
        setScreen('opsi-sound');
        return;
      }
      if (cur === 'hapus-lagu') {
        setScreen('musik');
        return;
      }
      if (cur === 'opsi-backup') {
        setScreen('opsi-data');
        return;
      }
      if (cur === 'export-mode' || cur === 'import-confirm' || cur === 'import-mode') {
        setPendingImport(null);
        setScreen('opsi-backup');
        return;
      }
      if (
        cur === 'kelola' ||
        cur === 'tgl-gajian' ||
        cur === 'ganti-nama' ||
        cur === 'hapus1' ||
        cur === 'hapus2'
      ) {
        setScreen('opsi-data');
        return;
      }
      void CapApp.exitApp();
    }).then((handle) => {
      if (active) {
        removeFn = () => {
          void handle.remove();
        };
      } else {
        void handle.remove();
      }
    });

    return () => {
      active = false;
      removeFn?.();
    };
  }, []);

  const handleExitApp = () => {
    stopMusicEngine();
    if (Capacitor.isNativePlatform()) {
      void CapApp.exitApp();
      return;
    }
    const w = window as unknown as {
      AndroidBridge?: { exitApp?: () => void };
      Android?: { exitApp?: () => void };
      Capacitor?: { Plugins?: { App?: { exitApp?: () => void } } };
    };
    if (typeof w.AndroidBridge?.exitApp === 'function') {
      w.AndroidBridge.exitApp();
      return;
    }
    if (typeof w.Android?.exitApp === 'function') {
      w.Android.exitApp();
      return;
    }
    if (typeof w.Capacitor?.Plugins?.App?.exitApp === 'function') {
      w.Capacitor.Plugins.App.exitApp();
      return;
    }
    try {
      window.close();
    } catch {
      // Blocked by standard browser/PWA security
    }
    setScreen('exit');
  };

  const handleExport = async (
    entries: Entry[],
    filename: string,
    monthKey?: string,
    cycleLabel?: string
  ) => {
    if (isExporting) return;
    setIsExporting(true);
    setMsg('Menyiapkan file Excel...');
    setMsgIsError(false);
    try {
      await exportToExcel(entries, filename, monthKey, cycleLabel);
      setMsg(`File ${filename} siap diunduh.`);
      setMsgIsError(false);
      playSfx([988, 1319]);
    } catch {
      setMsg('Ekspor dibatalkan atau gagal.');
      setMsgIsError(true);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportJson = async (scope: BackupScope) => {
    try {
      const content = buildBackupJson(db, scope);
      const filename =
        scope === 'data'
          ? `buku-kas-catatan-${hariIni()}.json`
          : `buku-kas-semua-${hariIni()}.json`;
      const result = await saveExportFile(content, filename, 'application/json');
      if (result.canceled) {
        setMsg('Ekspor dibatalkan.');
        setMsgIsError(false);
        setScreen('opsi-backup');
        return;
      }
      playSfx([988, 1319]);
      setMsg(
        Capacitor.isNativePlatform()
          ? `Cadangan ${filename} siap disimpan/dibagikan.`
          : `Cadangan ${filename} berhasil diunduh.`
      );
      setMsgIsError(false);
      setScreen('opsi-backup');
    } catch {
      setMsg('Gagal membuat file cadangan JSON.');
      setMsgIsError(true);
      setScreen('opsi-backup');
    }
  };

  const handlePickJsonImport = async (files: FileList | null) => {
    if (!files || !files.length) return;
    try {
      const text = await files[0].text();
      const { data, scope, error } = parseBackupJson(text);
      if (!data || error) {
        setMsg(error ?? 'File cadangan tidak valid.');
        setMsgIsError(true);
        return;
      }
      setPendingImport(data);
      setPendingImportScope(scope);
      setMsg('');
      setMsgIsError(false);
      if (db.t.length > 0) {
        setScreen('import-mode');
      } else {
        setScreen('import-confirm');
      }
    } catch {
      setMsg('Gagal membaca file cadangan.');
      setMsgIsError(true);
    } finally {
      if (jsonInputRef.current) jsonInputRef.current.value = '';
    }
  };

  const applyImportReplace = () => {
    if (!pendingImport) return;
    const next: BkpDB =
      pendingImportScope === 'data'
        ? {
            ...db,
            t: pendingImport.t,
            bulan: pendingImport.bulan,
            kat: pendingImport.kat ?? { ...DEFAULT_KAT },
            masuk: pendingImport.masuk ?? [...DEFAULT_MASUK],
            ingat: pendingImport.ingat,
            arah: pendingImport.arah ?? {},
            lain: pendingImport.lain ?? db.lain,
          }
        : {
            ...pendingImport,
            namaUser: pendingImport.namaUser || db.namaUser,
          };
    commitDB(next);
    setPendingImport(null);
    playSfx([988, 1319]);
    setMsg(
      pendingImportScope === 'data'
        ? `Berhasil memulihkan ${next.t.length} catatan (pengaturan perangkat tetap aman).`
        : `Berhasil memulihkan ${next.t.length} catatan beserta pengaturan.`
    );
    setMsgIsError(false);
    setScreen('opsi-backup');
  };

  const applyImportMerge = () => {
    if (!pendingImport) return;
    const { merged, addedCount } = mergeEntries(db.t, pendingImport.t);
    const nextKat = { ...(pendingImport.kat ?? {}), ...(db.kat ?? {}) };
    const nextMasuk = Array.from(
      new Set([...(db.masuk ?? DEFAULT_MASUK), ...(pendingImport.masuk ?? [])])
    );
    const nextBulan = Array.from(new Set([...db.bulan, ...pendingImport.bulan]));
    const next: BkpDB = {
      ...db,
      t: merged,
      kat: Object.keys(nextKat).length ? nextKat : { ...DEFAULT_KAT },
      masuk: nextMasuk.length ? nextMasuk : [...DEFAULT_MASUK],
      ingat: { ...pendingImport.ingat, ...db.ingat },
      arah: { ...(pendingImport.arah ?? {}), ...(db.arah ?? {}) },
      bulan: nextBulan,
    };
    commitDB(next);
    setPendingImport(null);
    playSfx([988, 1319]);
    setMsg(`${addedCount} catatan baru berhasil digabungkan.`);
    setMsgIsError(false);
    setScreen('opsi-backup');
  };

  const handlePickMp3Files = async (files: FileList | null) => {
    if (!files || !files.length) return;
    try {
      const { added, skipped } = await addSongFiles(files, MAX_CUSTOM_SONGS);
      if (added === 0) {
        await loadSongList(`Slot penuh (maks ${MAX_CUSTOM_SONGS} lagu tambahan).`);
      } else if (skipped > 0) {
        await loadSongList(`${added} ditambahkan, ${skipped} dilewati (maks 5 lagu).`);
      } else {
        await loadSongList(`${added} lagu ditambahkan.`);
      }
      playSfx([988, 1319]);
    } catch {
      setMusicMsg('Gagal menyimpan lagu MP3 ke perangkat.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const selectSong = (id: number) => {
    const next: BkpDB = { ...db, lagu: id, musik: true };
    commitDB(next);
    startMusicEngine();
  };

  const removeCustomSongById = async (songId: number) => {
    if (songId <= 0) return;
    try {
      await deleteSong(songId);
      if (db.lagu === songId) {
        const next: BkpDB = { ...db, lagu: 0 };
        commitDB(next);
        startMusicEngine();
      }
      await loadSongList('Lagu tambahan dihapus.');
      playSfx([220, 165]);
    } catch {
      setMusicMsg('Gagal menghapus lagu.');
    }
  };

  // Ledger computed values (payday cycle aware!)
  const activeCycle = useMemo(
    () => getCycleRange(activeMonth, db.tglGajian),
    [activeMonth, db.tglGajian]
  );

  const monthEntries = useMemo(
    () =>
      db.t
        .filter((x) => getPeriodForDate(x.tgl, db.tglGajian) === activeMonth)
        .sort((a, b) => a.tgl.localeCompare(b.tgl) || a.id - b.id),
    [db.t, db.tglGajian, activeMonth]
  );

  const hasActiveFilter =
    searchQuery.trim().length > 0 || filterJenis !== 'all' || filterKat !== '';

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthEntries.filter((x) => {
      if (filterJenis !== 'all' && x.tipe !== filterJenis) return false;
      if (filterKat && x.kat !== filterKat) return false;
      if (
        q &&
        !x.nama.toLowerCase().includes(q) &&
        !x.kat.toLowerCase().includes(q) &&
        !(x.catatan ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [monthEntries, searchQuery, filterJenis, filterKat]);

  const filterSummary = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    for (const x of filteredEntries) {
      if (x.tipe === 'in') masuk += x.jml;
      else keluar += x.jml;
    }
    return { count: filteredEntries.length, masuk, keluar };
  }, [filteredEntries]);

  const groupedDates = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const x of filteredEntries) {
      const list = map.get(x.tgl) ?? [];
      list.push(x);
      map.set(x.tgl, list);
    }
    return Array.from(map.entries());
  }, [filteredEntries]);

  const monthTotals = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    for (const x of monthEntries) {
      if (x.tipe === 'in') masuk += x.jml;
      else keluar += x.jml;
    }
    const carryBalance = db.t.reduce((sum, x) => {
      if (getPeriodForDate(x.tgl, db.tglGajian) < activeMonth) {
        return sum + (x.tipe === 'in' ? x.jml : -x.jml);
      }
      return sum;
    }, 0);
    const sisa = masuk - keluar;
    return { masuk, keluar, sisa, carryBalance, saldoAkhir: carryBalance + sisa };
  }, [monthEntries, db.t, db.tglGajian, activeMonth]);

  const statusData = useMemo(() => {
    const prevKey = shiftMonthKey(statusMonth, -1);
    const entries = db.t
      .filter((x) => getPeriodForDate(x.tgl, db.tglGajian) === statusMonth)
      .sort((a, b) => a.tgl.localeCompare(b.tgl) || a.id - b.id);
    let masuk = 0;
    let keluar = 0;
    let prevKeluar = 0;
    let carryBalance = 0;
    for (const x of db.t) {
      const p = getPeriodForDate(x.tgl, db.tglGajian);
      if (p < statusMonth) {
        carryBalance += x.tipe === 'in' ? x.jml : -x.jml;
      }
      if (p === prevKey && x.tipe !== 'in') {
        prevKeluar += x.jml;
      }
    }
    for (const x of entries) {
      if (x.tipe === 'in') masuk += x.jml;
      else keluar += x.jml;
    }
    const sisa = masuk - keluar;
    return {
      entries,
      cycle: getCycleRange(statusMonth, db.tglGajian),
      masuk,
      keluar,
      sisa,
      carryBalance,
      saldoAkhir: carryBalance + sisa,
      prevKeluar,
    };
  }, [db.t, db.tglGajian, statusMonth]);

  const statusDetailData = useMemo(() => {
    if (!statusCategory) return null;
    const raw = statusData.entries.filter(
      (x) => x.tipe !== 'in' && x.kat === statusCategory.kat
    );
    const items = [...raw].sort((a, b) =>
      statusDetailSort === 'largest'
        ? b.jml - a.jml || b.tgl.localeCompare(a.tgl) || b.id - a.id
        : b.tgl.localeCompare(a.tgl) || b.id - a.id
    );
    const total = raw.reduce((s, x) => s + x.jml, 0);
    const pct = statusData.keluar > 0 ? Math.round((total / statusData.keluar) * 100) : 0;
    return { items, total, pct };
  }, [statusCategory, statusData.entries, statusData.keluar, statusDetailSort]);

  const activeCategoryOptions = jenis === 'in' ? masukList : Object.keys(katMap);
  const allFilterCategories = useMemo(
    () => Array.from(new Set([...Object.keys(katMap), ...masukList])),
    [katMap, masukList]
  );

  const applyJenisChange = (nextJenis: Jenis, currentNama: string, resetKatManual: boolean) => {
    if (nextJenis === jenis && !resetKatManual) return;
    setJenis(nextJenis);
    if (nextJenis === 'in' && jenis !== 'in') {
      playSfx([988, 1319]);
    }
    const guessed =
      nextJenis === 'in' ? tebakMasuk(currentNama, db) : tebakKeluar(currentNama, db);
    if (resetKatManual || !pilihKatManual) {
      setKat(guessed);
      if (resetKatManual) setPilihKatManual(false);
    }
  };

  const handleNamaChange = (val: string) => {
    setNama(val);
    let nextJ = jenis;
    if (!pilihJenisManual) {
      const detected = arah(val, db);
      if (detected !== jenis) {
        nextJ = detected;
        setJenis(detected);
        if (detected === 'in') playSfx([988, 1319]);
      }
    }
    if (!pilihKatManual) {
      setKat(nextJ === 'in' ? tebakMasuk(val, db) : tebakKeluar(val, db));
    }
  };

  const handleSubmitEntry = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = nama.trim();
    const amount = Math.round(Number(jml));
    if (!cleanName || !Number.isFinite(amount) || amount < 1 || !tgl) {
      setMsg('Isi nama, tanggal, dan jumlah yang valid.');
      setMsgIsError(true);
      return;
    }

    const inc = jenis === 'in';
    const guessed = inc ? tebakMasuk(cleanName, db) : tebakKeluar(cleanName, db);
    const nextIngat = { ...db.ingat };
    if (kat !== guessed) {
      nextIngat[(inc ? 'in:' : '') + cleanName.toLowerCase()] = kat;
    }

    const nextArah = { ...(db.arah ?? {}) };
    if (jenis !== arah(cleanName, db)) {
      nextArah[cleanName.toLowerCase()] = jenis;
    }

    const cleanNote = catatan.trim().slice(0, 120);
    let nextT: Entry[];
    if (editId !== null) {
      nextT = db.t.map((item) => {
        if (item.id !== editId) return item;
        const nextItem: Entry = {
          id: item.id,
          tgl,
          nama: cleanName,
          jml: amount,
          kat,
          tipe: jenis,
        };
        if (cleanNote) nextItem.catatan = cleanNote;
        return nextItem;
      });
    } else {
      const maxId = db.t.reduce((m, item) => Math.max(m, item.id), 0);
      const nextId = Math.max(Date.now(), maxId + 1);
      const newEntry: Entry = {
        id: nextId,
        tgl,
        nama: cleanName,
        jml: amount,
        kat,
        tipe: jenis,
      };
      if (cleanNote) newEntry.catatan = cleanNote;
      nextT = [...db.t, newEntry];
    }

    const targetPeriod = getPeriodForDate(tgl, db.tglGajian);
    const nextBulan = db.bulan.includes(targetPeriod) ? db.bulan : [...db.bulan, targetPeriod];
    const nextDb: BkpDB = {
      ...db,
      t: nextT,
      ingat: nextIngat,
      arah: nextArah,
      bulan: nextBulan,
    };

    commitDB(nextDb);
    playSfx([988, 1319]);

    setActiveMonth(targetPeriod);
    setEditId(null);
    setJenis('out');
    setPilihJenisManual(false);
    setPilihKatManual(false);
    setNama('');
    setJml('');
    setCatatan('');
    setKat(tebakKeluar('', nextDb));
    setMsg(
      inc
        ? `Dompetmu mendapat ${rp(amount)} EXP!`
        : `Dompetmu menerima ${rp(amount)} damage!`
    );
    setMsgIsError(false);
    namaInputRef.current?.focus();
  };

  const handleStartEdit = (entry: Entry) => {
    setEditId(entry.id);
    setJenis(entry.tipe);
    setTgl(entry.tgl);
    setNama(entry.nama);
    setJml(String(entry.jml));
    setCatatan(entry.catatan ?? '');
    setKat(entry.kat);
    setPilihJenisManual(true);
    setPilihKatManual(true);
    setDeleteArmId(null);
    setMsg('Mode ubah');
    setMsgIsError(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditId(null);
    const today = hariIni();
    setTgl(today >= activeCycle.start && today <= activeCycle.end ? today : activeCycle.start);
    setJenis('out');
    setNama('');
    setJml('');
    setCatatan('');
    setKat(tebakKeluar('', db));
    setPilihJenisManual(false);
    setPilihKatManual(false);
    setMsg('');
    setMsgIsError(false);
  };

  const handleDeleteClick = (id: number) => {
    if (deleteArmId !== id) {
      setDeleteArmId(id);
      return;
    }
    const nextT = db.t.filter((x) => x.id !== id);
    commitDB({ ...db, t: nextT });
    if (editId === id) {
      handleCancelEdit();
    }
    setDeleteArmId(null);
    playSfx([220, 165]);
    setMsg('Catatan dihapus.');
    setMsgIsError(false);
  };

  // Category Manager helpers
  const allCatNames = () => [...Object.keys(katMap), ...masukList];
  const categoryNameExists = (candidate: string) =>
    allCatNames().some((k) => k.toLowerCase() === candidate.toLowerCase());

  const handleRenameCategory = (oldName: string, isIncome: boolean, e: FormEvent) => {
    e.preventDefault();
    const key = `${isIncome ? 'in' : 'out'}:${oldName}`;
    const newName = (renameDrafts[key] ?? oldName).trim();
    if (!newName || newName === oldName) return;
    if (newName.toLowerCase() !== oldName.toLowerCase() && categoryNameExists(newName)) {
      setCatMsg('Nama itu sudah dipakai.');
      return;
    }

    const nextKat = { ...katMap };
    const nextMasuk = [...masukList];
    let nextLain = db.lain || '💰 Lain-lain';

    if (isIncome) {
      const idx = nextMasuk.indexOf(oldName);
      if (idx >= 0) nextMasuk[idx] = newName;
    } else {
      if (oldName === nextLain) nextLain = newName;
      const rebuilt: Record<string, string> = {};
      for (const [k, v] of Object.entries(nextKat)) {
        rebuilt[k === oldName ? newName : k] = v;
      }
      Object.keys(nextKat).forEach((k) => delete nextKat[k]);
      Object.assign(nextKat, rebuilt);
    }

    const nextT = db.t.map((x) =>
      x.kat === oldName && (x.tipe === 'in') === isIncome ? { ...x, kat: newName } : x
    );
    const nextIngat: Record<string, string> = {};
    for (const [k, v] of Object.entries(db.ingat)) {
      nextIngat[k] = v === oldName && k.startsWith('in:') === isIncome ? newName : v;
    }

    commitDB({
      ...db,
      kat: nextKat,
      masuk: nextMasuk,
      lain: nextLain,
      t: nextT,
      ingat: nextIngat,
    });
    if (kat === oldName && (jenis === 'in') === isIncome) {
      setKat(newName);
    }
    playSfx([988, 1319]);
    setCatMsg('Nama kategori diganti.');
  };

  const handleAddCategory = (e: FormEvent) => {
    e.preventDefault();
    const clean = newCatName.trim();
    if (!clean) return;
    if (categoryNameExists(clean)) {
      setCatMsg('Nama itu sudah dipakai.');
      return;
    }
    const keys = newCatKeys
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const nextKat = { ...katMap };
    const nextMasuk = [...masukList];
    const nextIngat = { ...db.ingat };

    if (newCatJenis === 'in') {
      nextMasuk.push(clean);
      keys.forEach((w) => {
        nextIngat['in:' + w] = clean;
      });
    } else {
      nextKat[clean] = keys.join(',');
    }

    commitDB({ ...db, kat: nextKat, masuk: nextMasuk, ingat: nextIngat });
    setNewCatName('');
    setNewCatKeys('');
    playSfx([988, 1319]);
    setCatMsg('Kategori ditambahkan.');
  };

  // Period list (payday cycle aware)
  const savedMonthList = useMemo(
    () =>
      Array.from(
        new Set([...db.bulan, ...db.t.map((x) => getPeriodForDate(x.tgl, db.tglGajian))])
      )
        .sort()
        .reverse(),
    [db.bulan, db.t, db.tglGajian]
  );

  if (!storageReady) {
    return <div className="min-h-[100dvh] bg-[#3B2816]" aria-busy="true" />;
  }

  return (
    <>
      <PixelScene timeMode={db.waktu} />

      <input
        ref={fileInputRef}
        type="file"
        accept=".mp3,audio/mpeg"
        multiple
        hidden
        onChange={(e) => void handlePickMp3Files(e.target.files)}
      />

      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => void handlePickJsonImport(e.target.files)}
      />

      {screen === 'onboarding' && (
        <main className="bkp-main bkp-home">
          <form className="bkp-box" onSubmit={handleSubmitOnboarding}>
            <label className="block text-center text-[20px] text-[#fff0c8]">
              Siapa namamu, Petualang?
              <input
                type="text"
                required
                autoFocus
                maxLength={15}
                placeholder="Maks. 15 karakter"
                className="bkp-input mt-2 text-center"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
              />
            </label>
            <button type="submit" className="bkp-btn mt-3 w-full bg-[#1c6030]">
              Mulai
            </button>
          </form>
        </main>
      )}

      {screen === 'sambutan' && (
        <main
          role="button"
          tabIndex={0}
          className="bkp-main bkp-home cursor-pointer select-none"
          onClick={handleEnterFromWelcome}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleEnterFromWelcome();
            }
          }}
        >
          <div className="bkp-box text-center">
            <div className="font-['Press_Start_2P'] text-[13px] leading-relaxed text-[#ffe060] drop-shadow-[2px_2px_#382010]">
              Selamat Datang,
              <br />
              {db.namaUser}!
            </div>
            <div className="bkp-blink mt-3 text-[19px] text-[#fff0c8]">
              Ketuk layar untuk mulai
            </div>
          </div>
        </main>
      )}

      {screen === 'judul' && (
        <MenuBox
          isHome
          title={(() => {
            const titleUser = (db.namaUser.trim() || 'PETUALANG').toUpperCase();
            return (
              <>
                ★ BUKU KAS ★
                <br />
                <span className={titleUser.length > 10 ? 'text-[clamp(9px,2.7vw,12px)]' : ''}>
                  {titleUser}
                </span>
              </>
            );
          })()}
          items={[
            {
              label: 'NEW GAME',
              action: () => {
                setNewPaydayDraft(db.tglGajian);
                setNewMonthVal(getPeriodForDate(hariIni(), db.tglGajian));
                setScreen('baru');
              },
            },
            { label: 'LOAD GAME', action: () => setScreen('muat') },
            ...(db.t.length > 0
              ? [
                  {
                    label: 'STATUS',
                    action: () => {
                      setStatusMonth(getPeriodForDate(hariIni(), db.tglGajian));
                      setStatusCategory(null);
                      setStatusDetailSort('newest');
                      setScreen('status');
                    },
                  },
                ]
              : []),
            {
              label: 'OPTIONS',
              action: () => {
                setMsg('');
                setMsgIsError(false);
                setScreen('opsi');
              },
            },
            { label: 'EXIT', action: handleExitApp },
          ]}
        />
      )}

      {screen === 'status' && (
        <main className="bkp-main bkp-ledger">
          <h1 className="bkp-title">
            <TitleLeaf side="left" />
            {statusCategory ? 'RINCIAN POS' : 'STATUS'}
            <TitleLeaf side="right" />
          </h1>

          {/* Period switcher */}
          <div className="bkp-box flex items-center justify-between gap-2">
            <button
              type="button"
              className="bkp-btn min-w-[40px] px-2"
              aria-label="Periode sebelumnya"
              onClick={() => {
                playSfx([440]);
                setStatusMonth((prev) => shiftMonthKey(prev, -1));
              }}
            >
              ◀
            </button>
            <div className="min-w-0 flex-1 text-center">
              <div className="font-['Press_Start_2P'] text-[11px] leading-snug text-[#ffe060]">
                {nm(statusMonth)}
              </div>
              {db.tglGajian > 1 && (
                <div className="text-[16px] text-[#e5cfa8]">{statusData.cycle.label}</div>
              )}
            </div>
            <button
              type="button"
              className="bkp-btn min-w-[40px] px-2"
              aria-label="Periode berikutnya"
              onClick={() => {
                playSfx([440]);
                setStatusMonth((prev) => shiftMonthKey(prev, 1));
              }}
            >
              ▶
            </button>
          </div>

          {statusCategory && statusDetailData ? (
            <>
              <div className="bkp-box tabular-nums">
                <div className="mb-2 border-b border-dashed border-[#b87838]/70 pb-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-['Press_Start_2P'] text-[11px] leading-snug text-[#fff0c8]">
                      {statusCategory.kat}
                    </span>
                    <span className="shrink-0 text-[18px] text-[#ffe060]">
                      {statusDetailData.pct}%
                    </span>
                  </div>
                  <div className="bkp-bar-track mt-1.5">
                    <div
                      className="bkp-bar-fill"
                      style={{
                        width: `${Math.max(
                          statusDetailData.total > 0 ? 4 : 0,
                          Math.min(100, statusDetailData.pct)
                        )}%`,
                        backgroundColor: statusCategory.color,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[17px]">
                    <span className="text-[#ffb8a8]">
                      Total: Rp {rp(statusDetailData.total)} · {statusDetailData.items.length} item
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        className={`bkp-chip ${statusDetailSort === 'newest' ? 'is-selected' : ''}`}
                        onClick={() => {
                          playSfx([440]);
                          setStatusDetailSort('newest');
                        }}
                      >
                        Terbaru
                      </button>
                      <button
                        type="button"
                        className={`bkp-chip ${statusDetailSort === 'largest' ? 'is-selected' : ''}`}
                        onClick={() => {
                          playSfx([440]);
                          setStatusDetailSort('largest');
                        }}
                      >
                        Terbesar
                      </button>
                    </div>
                  </div>
                </div>

                {statusDetailData.items.length === 0 ? (
                  <div className="text-center text-[17px] text-[#e5cfa8]">
                    Tidak ada pengeluaran {statusCategory.kat} di periode ini.
                  </div>
                ) : (
                  <ChainScrollBox className="bkp-tx-scroll">
                    {statusDetailData.items.map((x) => (
                      <div key={x.id} className="bkp-card-item">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="break-words text-[19px] leading-tight text-[#fff0c8]">
                              {x.nama}
                            </div>
                            <div className="text-[15px] text-[#e5cfa8]">
                              {x.tgl.slice(8)}/{x.tgl.slice(5, 7)}/{x.tgl.slice(0, 4)}
                            </div>
                            {x.catatan && (
                              <div className="mt-0.5 break-words text-[15px] leading-snug text-[#d6be96]">
                                {x.catatan}
                              </div>
                            )}
                          </div>
                          <div className="shrink-0 text-right text-[18px] text-[#ffe060]">
                            -Rp {rp(x.jml)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </ChainScrollBox>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="bkp-btn"
                  onClick={() => {
                    playSfx([660, 880]);
                    setStatusCategory(null);
                  }}
                >
                  ◀ Kembali
                </button>
                <button
                  type="button"
                  className="bkp-btn bg-[#1c6030]"
                  onClick={() => {
                    playSfx([660, 880]);
                    openMonth(statusMonth, undefined, statusCategory.kat);
                  }}
                >
                  Buka catatan ▶
                </button>
              </div>
            </>
          ) : (
            <>
              <RpgStatusRecap
                monthEntries={statusData.entries}
                katMap={katMap}
                masuk={statusData.masuk}
                keluar={statusData.keluar}
                sisa={statusData.sisa}
                carryBalance={statusData.carryBalance}
                saldoAkhir={statusData.saldoAkhir}
                carryOver={db.carryOver}
                prevKeluar={statusData.prevKeluar}
                onSelectCategory={(katName, color) => {
                  setStatusDetailSort('newest');
                  setStatusCategory({ kat: katName, color });
                }}
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="bkp-btn"
                  onClick={() => {
                    playSfx([660, 880]);
                    handleGoHome();
                  }}
                >
                  ◀ Kembali
                </button>
                <button
                  type="button"
                  className="bkp-btn bg-[#1c6030]"
                  onClick={() => {
                    playSfx([660, 880]);
                    openMonth(statusMonth);
                  }}
                >
                  Buka catatan ▶
                </button>
              </div>
            </>
          )}
        </main>
      )}

      {screen === 'exit' && (
        <MenuBox
          isHome
          title="Sampai jumpa!"
          items={[{ label: 'KEMBALI', action: handleGoHome }]}
        />
      )}

      {screen === 'baru' && (
        <main className="bkp-main bkp-home">
          <h1 className="bkp-title">
            <TitleLeaf side="left" />
            NEW GAME
            <TitleLeaf side="right" />
          </h1>
          <div className="bkp-box">
            <label className="block text-[19px] text-[#fff0c8]">
              Pilih bulan laporan
              <input
                type="month"
                className="bkp-input mt-1"
                value={newMonthVal}
                onChange={(e) => setNewMonthVal(e.target.value)}
              />
            </label>
            <label className="mt-3 block text-[19px] text-[#fff0c8]">
              Tanggal gajian (1–31)
              <input
                type="number"
                min={1}
                max={31}
                inputMode="numeric"
                className="bkp-input mt-1 tabular-nums"
                value={newPaydayDraft}
                onChange={(e) => setNewPaydayDraft(Number(e.target.value))}
              />
            </label>
            {newMonthVal && (
              <div className="mt-2 text-center text-[17px] text-[#ffe060]">
                Periode: {getCycleRange(newMonthVal, clampPayday(newPaydayDraft)).label}
              </div>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="bkp-btn flex-1"
                onClick={() => {
                  playSfx([660, 880]);
                  handleGoHome();
                }}
              >
                Kembali
              </button>
              <button
                type="button"
                className="bkp-btn flex-1 bg-[#1c6030]"
                onClick={() => {
                  if (newMonthVal) {
                    playSfx([660, 880]);
                    openMonth(newMonthVal, clampPayday(newPaydayDraft));
                  }
                }}
              >
                Mulai
              </button>
            </div>
          </div>
        </main>
      )}

      {screen === 'muat' && (
        <MenuBox
          isHome
          title="LOAD GAME"
          extraContent={
            savedMonthList.length === 0 ? (
              <div className="text-center text-[18px] text-[#e5cfa8]">
                Belum ada bulan tersimpan.
              </div>
            ) : undefined
          }
          items={savedMonthList.map((k) => ({
            label: nm(k),
            action: () => openMonth(k),
          }))}
          onBack={handleGoHome}
        />
      )}

      {screen === 'opsi' && (
        <MenuBox
          isHome
          title="OPTIONS"
          items={[
            { label: 'SOUND', action: () => setScreen('opsi-sound') },
            { label: 'BACKGROUND', action: () => setScreen('opsi-bg') },
            {
              label: 'DATA',
              action: () => {
                setMsg('');
                setMsgIsError(false);
                setScreen('opsi-data');
              },
            },
            ...(!isInstalled && isInstallable
              ? [
                  {
                    label: 'PASANG KE HP',
                    action: () => void install(),
                  },
                ]
              : []),
          ]}
          onBack={handleGoHome}
        />
      )}

      {screen === 'opsi-sound' && (
        <MenuBox
          isHome
          title="SOUND"
          extraContent={
            <div className="mb-2 border-b border-dashed border-[#b87838]/60 pb-2">
              <div className="mb-1 flex items-center justify-between text-[18px] text-[#ffe060]">
                <label htmlFor="vol-musik">Volume Musik</label>
                <span className="tabular-nums">{db.volMusik}%</span>
              </div>
              <input
                id="vol-musik"
                type="range"
                min={0}
                max={100}
                step={5}
                className="bkp-slider"
                value={db.volMusik}
                onChange={(e) => {
                  const vol = clampVolume(Number(e.target.value));
                  commitDB({ ...db, volMusik: vol });
                }}
              />
            </div>
          }
          items={[
            {
              label: `SUARA: ${db.suara ? 'ON' : 'OFF'}`,
              action: () => commitDB({ ...db, suara: !db.suara }),
            },
            {
              label: `MUSIK: ${db.musik ? 'ON' : 'OFF'}`,
              action: () => {
                const next = { ...db, musik: !db.musik };
                commitDB(next);
                startMusicEngine();
              },
            },
            {
              label: 'PILIH MUSIK',
              action: () => {
                void loadSongList('');
                setScreen('musik');
              },
            },
          ]}
          onBack={() => setScreen('opsi')}
        />
      )}

      {screen === 'opsi-bg' && (
        <MenuBox
          isHome
          title="BACKGROUND"
          items={WAKTU_MODES.map((m) => ({
            label: m.toUpperCase(),
            active: db.waktu === m,
            action: () => commitDB({ ...db, waktu: m }),
          }))}
          onBack={() => setScreen('opsi')}
        />
      )}

      {screen === 'opsi-data' && (
        <MenuBox
          isHome
          title="DATA"
          items={[
            {
              label: 'BACKUP',
              action: () => {
                setMsg('');
                setMsgIsError(false);
                setScreen('opsi-backup');
              },
            },
            {
              label: 'KELOLA KATEGORI',
              action: () => {
                setCatMsg('');
                setRenameDrafts({});
                setScreen('kelola');
              },
            },
            {
              label: `TGL GAJIAN: ${db.tglGajian}`,
              action: () => {
                setPaydayDraft(db.tglGajian);
                setScreen('tgl-gajian');
              },
            },
            {
              label: `CARRY-OVER: ${db.carryOver ? 'ON' : 'OFF'}`,
              action: () => commitDB({ ...db, carryOver: !db.carryOver }),
            },
            {
              label: 'GANTI NAMA',
              action: () => {
                setNameDraft(db.namaUser);
                setScreen('ganti-nama');
              },
            },
            { label: 'HAPUS DATA', danger: true, action: () => setScreen('hapus1') },
          ]}
          footer={
            msg ? (
              <div className="bkp-box text-center">
                <div className={`bkp-msg mt-0 text-[18px] ${msgIsError ? 'bkp-msg-error' : ''}`}>
                  {msg}
                </div>
              </div>
            ) : null
          }
          onBack={() => setScreen('opsi')}
        />
      )}

      {screen === 'opsi-backup' && (
        <MenuBox
          isHome
          title="BACKUP"
          items={[
            ...(db.t.length
              ? [
                  {
                    label: isExporting ? 'MENYIAPKAN...' : 'EXPORT EXCEL',
                    action: () => void handleExport(db.t, 'buku-kas-semua.xlsx'),
                  },
                ]
              : []),
            {
              label: 'EXPORT DATA',
              action: () => {
                setMsg('');
                setMsgIsError(false);
                setScreen('export-mode');
              },
            },
            { label: 'IMPORT DATA', action: () => jsonInputRef.current?.click() },
          ]}
          footer={
            msg ? (
              <div className="bkp-box text-center">
                <div className={`bkp-msg mt-0 text-[18px] ${msgIsError ? 'bkp-msg-error' : ''}`}>
                  {msg}
                </div>
              </div>
            ) : null
          }
          onBack={() => {
            setMsg('');
            setMsgIsError(false);
            setScreen('opsi-data');
          }}
        />
      )}

      {screen === 'export-mode' && (
        <MenuBox
          isHome
          title="EXPORT DATA"
          items={[
            {
              label: 'DATA SAJA',
              action: () => void handleExportJson('data'),
            },
            {
              label: 'SEMUA DATA',
              action: () => void handleExportJson('all'),
            },
          ]}
          footer={
            <div className="bkp-box bkp-note-box">
              <div className="bkp-note-item">
                <span className="bkp-note-label">DATA SAJA</span>
                <span className="bkp-note-desc">Catatan, kategori &amp; ingatan.</span>
              </div>
              <div className="bkp-note-item">
                <span className="bkp-note-label">SEMUA DATA</span>
                <span className="bkp-note-desc">Termasuk nama &amp; pengaturan.</span>
              </div>
            </div>
          }
          onBack={() => setScreen('opsi-backup')}
        />
      )}

      {screen === 'ganti-nama' && (
        <main className="bkp-main bkp-home">
          <h1 className="bkp-title">
            <TitleLeaf side="left" />
            GANTI NAMA
            <TitleLeaf side="right" />
          </h1>
          <form className="bkp-box" onSubmit={handleSaveRenameUser}>
            <label className="block text-[19px] text-[#fff0c8]">
              Nama petualang
              <input
                type="text"
                required
                autoFocus
                maxLength={15}
                placeholder="Maks. 15 karakter"
                className="bkp-input mt-2"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
              />
            </label>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="bkp-btn flex-1"
                onClick={() => {
                  playSfx([660, 880]);
                  setScreen('opsi-data');
                }}
              >
                Batal
              </button>
              <button type="submit" className="bkp-btn flex-1 bg-[#1c6030]">
                Simpan
              </button>
            </div>
          </form>
        </main>
      )}

      {screen === 'tgl-gajian' && (
        <main className="bkp-main bkp-home">
          <h1 className="bkp-title">
            <TitleLeaf side="left" />
            TGL GAJIAN
            <TitleLeaf side="right" />
          </h1>
          <form className="bkp-box" onSubmit={handleSavePayday}>
            <label className="block text-[19px] text-[#fff0c8]">
              Awal siklus (1–31)
              <input
                type="number"
                min={1}
                max={31}
                inputMode="numeric"
                required
                className="bkp-input mt-2 tabular-nums"
                value={paydayDraft}
                onChange={(e) => setPaydayDraft(Number(e.target.value))}
              />
            </label>
            <div className="mt-2 text-center text-[17px] text-[#ffe060]">
              Contoh {nm(activeMonth)}:<br />
              {getCycleRange(activeMonth, clampPayday(paydayDraft)).label}
            </div>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="bkp-btn flex-1"
                onClick={() => {
                  playSfx([660, 880]);
                  setScreen('opsi-data');
                }}
              >
                Batal
              </button>
              <button type="submit" className="bkp-btn flex-1 bg-[#1c6030]">
                Simpan
              </button>
            </div>
          </form>
        </main>
      )}

      {screen === 'import-confirm' && pendingImport && (
        <MenuBox
          isHome
          title={`Import ${pendingImport.t.length} catatan?`}
          items={[
            { label: 'YA, IMPORT', action: applyImportReplace },
            {
              label: 'BATAL',
              action: () => {
                setPendingImport(null);
                setScreen('opsi-backup');
              },
            },
          ]}
        />
      )}

      {screen === 'import-mode' && pendingImport && (
        <MenuBox
          isHome
          title="DATA SUDAH ADA"
          extraContent={
            <div className="mb-2 border-b border-dashed border-[#b87838]/60 pb-2 text-center text-[18px] text-[#fff0c8]">
              Tersimpan: <b>{db.t.length}</b> catatan
              <br />
              File baru: <b>{pendingImport.t.length}</b> catatan
            </div>
          }
          items={[
            { label: 'GABUNGKAN', action: applyImportMerge },
            { label: 'TIMPA SEMUA', action: applyImportReplace },
            {
              label: 'BATAL',
              action: () => {
                setPendingImport(null);
                setScreen('opsi-backup');
              },
            },
          ]}
        />
      )}

      {screen === 'hapus1' && (
        <main className="bkp-main bkp-home">
          <h1 className="bkp-title">
            <TitleLeaf side="left" />
            Hapus semua data?
            <TitleLeaf side="right" />
          </h1>
          <div className="bkp-confirm-row">
            <button
              type="button"
              aria-label="Batal"
              className="bkp-btn bkp-confirm-no"
              onClick={() => {
                playSfx([660, 880]);
                setScreen('opsi-data');
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="h-9 w-9"
                style={{ imageRendering: 'pixelated' }}
              >
                <path
                  d="M2 1h2v1h1v1h2V2h1V1h2v2H9v1H8v1H7v2h1v1h1v1h1v2H8v-1H7V9H5v1H4v1H2V9h1V8h1V7h1V5H4V4H3V3H2V1z"
                  fill="#fff0c8"
                />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Ya, lanjut"
              className="bkp-btn bkp-confirm-yes"
              onClick={() => {
                playSfx([660, 880]);
                setScreen('hapus2');
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="h-9 w-9"
                style={{ imageRendering: 'pixelated' }}
              >
                <path
                  d="M10 2h2v2h-1v1h-1v1H9v1H8v1H7v1H6v1H4V9H3V8H2V7H1V5h2v1h1v1h1v1h1V7h1V6h1V5h1V4h1V2z"
                  fill="#fff0c8"
                />
              </svg>
            </button>
          </div>
        </main>
      )}

      {screen === 'hapus2' && (
        <main className="bkp-main bkp-home">
          <h1 className="bkp-title">
            <TitleLeaf side="left" />
            Anda Yakin?
            <TitleLeaf side="right" />
          </h1>
          <div className="bkp-confirm-row">
            <button
              type="button"
              aria-label="Hapus permanen"
              className="bkp-btn bkp-confirm-yes"
              onClick={() => {
                playSfx([440, 330]);
                stopMusicEngine();
                void clearSongs().catch(() => {
                  // Ignore IndexedDB errors on restricted environments
                });
                void clearNativeDB().catch(() => {
                  // Ignore native filesystem errors on restricted environments
                });
                setSongs([]);
                try {
                  localStorage.removeItem('bkp');
                } catch {
                  // Ignore storage errors
                }
                const fresh = createDefaultDB();
                setDb(fresh);
                syncAudioState({
                  musik: fresh.musik,
                  lagu: fresh.lagu,
                  suara: fresh.suara,
                  volMusik: fresh.volMusik,
                });
                setNameDraft('');
                setPaydayDraft(fresh.tglGajian);
                setNewPaydayDraft(fresh.tglGajian);
                setStatusCategory(null);
                setStatusDetailSort('newest');
                setSearchQuery('');
                setFilterJenis('all');
                setFilterKat('');
                setEditId(null);
                setCatatan('');
                setExpandedNoteId(null);
                setDeleteArmId(null);
                setMsg('');
                setMsgIsError(false);
                setScreen('onboarding');
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="h-9 w-9"
                style={{ imageRendering: 'pixelated' }}
              >
                <path
                  d="M10 2h2v2h-1v1h-1v1H9v1H8v1H7v1H6v1H4V9H3V8H2V7H1V5h2v1h1v1h1v1h1V7h1V6h1V5h1V4h1V2z"
                  fill="#fff0c8"
                />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Batal"
              className="bkp-btn bkp-confirm-no"
              onClick={() => {
                playSfx([660, 880]);
                setScreen('opsi-data');
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="h-9 w-9"
                style={{ imageRendering: 'pixelated' }}
              >
                <path
                  d="M2 1h2v1h1v1h2V2h1V1h2v2H9v1H8v1H7v2h1v1h1v1h1v2H8v-1H7V9H5v1H4v1H2V9h1V8h1V7h1V5H4V4H3V3H2V1z"
                  fill="#fff0c8"
                />
              </svg>
            </button>
          </div>
        </main>
      )}

      {screen === 'musik' && (
        <MenuBox
          isHome
          title="PILIH MUSIK"
          items={[
            ...BUILTIN_TRACKS.map((track) => ({
              label: track.label,
              active: db.lagu === track.id,
              action: () => selectSong(track.id),
            })),
            ...songs.map((s) => ({
              label: s.nama,
              active: db.lagu === s.id,
              action: () => selectSong(s.id),
            })),
            ...(songs.length < MAX_CUSTOM_SONGS
              ? [
                  {
                    label: '+ Tambahkan Music',
                    action: () => fileInputRef.current?.click(),
                  },
                ]
              : []),
            ...(db.lagu > 0
              ? [
                  {
                    label: 'HAPUS LAGU TERPILIH',
                    action: () => void removeCustomSongById(db.lagu),
                  },
                ]
              : songs.length >= MAX_CUSTOM_SONGS
                ? [
                    {
                      label: 'HAPUS LAGU TAMBAHAN',
                      action: () => setScreen('hapus-lagu'),
                    },
                  ]
                : []),
          ]}
          footer={
            <div className="bkp-box text-center text-[17px]">
              {musicMsg ? (
                <div className="text-[#ffe060]">{musicMsg}</div>
              ) : (
                <div className="text-[#e5cfa8]">
                  Slot: {BUILTIN_TRACKS.length + songs.length}/
                  {BUILTIN_TRACKS.length + MAX_CUSTOM_SONGS} lagu
                </div>
              )}
            </div>
          }
          onBack={() => setScreen('opsi-sound')}
        />
      )}

      {screen === 'hapus-lagu' && (
        <MenuBox
          isHome
          title="HAPUS LAGU"
          items={songs.map((s) => ({
            label: `✖ ${s.nama}`,
            action: () => {
              void removeCustomSongById(s.id).then(() => setScreen('musik'));
            },
          }))}
          onBack={() => setScreen('musik')}
        />
      )}

      {screen === 'kelola' && (
        <main className="bkp-main bkp-ledger">
          <h1 className="bkp-title">
            <TitleLeaf side="left" />
            KATEGORI
            <TitleLeaf side="right" />
          </h1>

          <div className="bkp-box">
            <div className="mb-2 text-[#ffe060]">Pengeluaran</div>
            {Object.keys(katMap).map((k) => {
              const key = `out:${k}`;
              return (
                <form
                  key={key}
                  className="mb-2 flex gap-2"
                  onSubmit={(e) => handleRenameCategory(k, false, e)}
                >
                  <input
                    className="bkp-input flex-1"
                    aria-label="Nama kategori"
                    required
                    maxLength={40}
                    value={renameDrafts[key] ?? k}
                    onChange={(e) =>
                      setRenameDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                  />
                  <button type="submit" className="bkp-btn shrink-0">
                    Ganti
                  </button>
                </form>
              );
            })}

            <div className="mt-3 mb-2 text-[#80ff90]">Pemasukan</div>
            {masukList.map((k) => {
              const key = `in:${k}`;
              return (
                <form
                  key={key}
                  className="mb-2 flex gap-2"
                  onSubmit={(e) => handleRenameCategory(k, true, e)}
                >
                  <input
                    className="bkp-input flex-1"
                    aria-label="Nama kategori"
                    required
                    maxLength={40}
                    value={renameDrafts[key] ?? k}
                    onChange={(e) =>
                      setRenameDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                  />
                  <button type="submit" className="bkp-btn shrink-0">
                    Ganti
                  </button>
                </form>
              );
            })}
          </div>

          <div className="bkp-box">
            <div className="mb-2 text-[#ffe060]">Tambah kategori</div>
            <form className="bkp-form-grid" onSubmit={handleAddCategory}>
              <select
                className="bkp-select"
                aria-label="Jenis"
                value={newCatJenis}
                onChange={(e) => setNewCatJenis(e.target.value as Jenis)}
              >
                <option value="out">Pengeluaran</option>
                <option value="in">Pemasukan</option>
              </select>
              <input
                className="bkp-input"
                required
                maxLength={40}
                placeholder="Nama kategori"
                aria-label="Nama kategori baru"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
              />
              <input
                className="bkp-input"
                placeholder="Kata kunci, pisah koma"
                aria-label="Kata kunci"
                value={newCatKeys}
                onChange={(e) => setNewCatKeys(e.target.value)}
              />
              <button type="submit" className="bkp-btn bg-[#1c6030]">
                Tambah
              </button>
            </form>
            <div className="bkp-msg" role="status">
              {catMsg}
            </div>
          </div>

          <button
            type="button"
            className="bkp-btn"
            onClick={() => {
              playSfx([660, 880]);
              setScreen('opsi-data');
            }}
          >
            ◀ Kembali
          </button>
        </main>
      )}

      {screen === 'layar' && (
        <main className="bkp-main bkp-ledger">
          <h1 className="bkp-title">
            <TitleLeaf side="left" />
            {nm(activeMonth)}
            <TitleLeaf side="right" />
          </h1>
          {db.tglGajian > 1 && (
            <div className="bkp-cycle-badge">Siklus: {activeCycle.label}</div>
          )}

          {/* Entry Form Box */}
          <div className="bkp-box">
            <form className="bkp-form-grid" onSubmit={handleSubmitEntry}>
              <select
                id="jn"
                aria-label="Jenis"
                disabled={editId !== null}
                value={jenis}
                onChange={(e) => {
                  setPilihJenisManual(true);
                  applyJenisChange(e.target.value as Jenis, nama, true);
                }}
                className={`bkp-select ${jenis === 'in' ? 'bkp-select-income' : ''}`}
              >
                <option value="out">Pengeluaran</option>
                <option value="in">Pemasukan</option>
              </select>

              <input
                type="date"
                required
                aria-label="Tanggal"
                className="bkp-input tabular-nums"
                value={tgl}
                onChange={(e) => setTgl(e.target.value)}
              />

              <input
                ref={namaInputRef}
                type="text"
                inputMode="text"
                enterKeyHint="next"
                required
                aria-label="Nama"
                placeholder={jenis === 'in' ? 'Sumber pemasukan' : 'Nama barang'}
                className="bkp-input"
                value={nama}
                onChange={(e) => handleNamaChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    jmlInputRef.current?.focus();
                  }
                }}
              />

              <input
                ref={jmlInputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                autoComplete="off"
                required
                aria-label="Jumlah"
                placeholder="Jumlah (Rp)"
                className="bkp-input tabular-nums"
                value={jml}
                onChange={(e) => setJml(e.target.value.replace(/\D+/g, ''))}
              />

              <select
                aria-label="Kategori"
                className="bkp-select"
                value={activeCategoryOptions.includes(kat) ? kat : activeCategoryOptions[0] ?? ''}
                onChange={(e) => {
                  setPilihKatManual(true);
                  setKat(e.target.value);
                }}
              >
                {activeCategoryOptions.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>

              <input
                type="text"
                inputMode="text"
                enterKeyHint="done"
                maxLength={120}
                aria-label="Catatan"
                placeholder="Catatan (opsional)"
                className="bkp-input"
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
              />

              <div className="flex gap-2 min-[560px]:col-span-2">
                {editId !== null && (
                  <button type="button" className="bkp-btn" onClick={handleCancelEdit}>
                    Batal
                  </button>
                )}
                <button type="submit" className="bkp-btn flex-1 bg-[#1c6030]">
                  {editId !== null ? 'Simpan ubahan' : 'Catat'}
                </button>
              </div>
            </form>
            <div className={`bkp-msg ${msgIsError ? 'bkp-msg-error' : ''}`} role="status">
              {msg}
            </div>
          </div>

          {/* Search & Filter + Transaction List Box */}
          <div className="bkp-box">
            {monthEntries.length > 0 && (
              <div className="mb-3 border-b border-dashed border-[#b87838]/70 pb-2">
                <input
                  type="search"
                  placeholder="Cari nama barang / kategori..."
                  aria-label="Cari transaksi"
                  className="bkp-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', 'Semua'],
                      ['in', 'Masuk'],
                      ['out', 'Keluar'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`bkp-chip ${filterJenis === val ? 'is-selected' : ''}`}
                      onClick={() => setFilterJenis(val)}
                    >
                      {label}
                    </button>
                  ))}
                  <select
                    aria-label="Filter kategori"
                    className="bkp-select max-w-[170px] flex-1"
                    value={filterKat}
                    onChange={(e) => setFilterKat(e.target.value)}
                  >
                    <option value="">Semua kategori</option>
                    {allFilterCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      className="bkp-chip"
                      onClick={() => {
                        setSearchQuery('');
                        setFilterJenis('all');
                        setFilterKat('');
                      }}
                    >
                      Reset
                    </button>
                  )}
                </div>
                {hasActiveFilter && (
                  <div className="mt-1.5 text-[16px] text-[#ffe060] tabular-nums">
                    {filterSummary.count} hasil
                    {filterSummary.masuk > 0 && ` · +${rp(filterSummary.masuk)}`}
                    {filterSummary.keluar > 0 && ` · -${rp(filterSummary.keluar)}`}
                  </div>
                )}
              </div>
            )}

            {monthEntries.length === 0 ? (
              <div>Tas masih kosong. Catat pengeluaran pertamamu.</div>
            ) : filteredEntries.length === 0 ? (
              <div>Tidak ada catatan yang cocok dengan pencarian.</div>
            ) : (
              <ChainScrollBox className="bkp-tx-scroll">
                {/* Mobile compact stacked view (< 640px) */}
                <div className="sm:hidden">
                  {groupedDates.map(([dateKey, items]) => {
                    const dayIn = items
                      .filter((x) => x.tipe === 'in')
                      .reduce((s, x) => s + x.jml, 0);
                    const dayOut = items
                      .filter((x) => x.tipe !== 'in')
                      .reduce((s, x) => s + x.jml, 0);
                    return (
                      <div key={dateKey} className="mb-3 last:mb-0">
                        <div className="bkp-date-header tabular-nums">
                          <span>
                            Tgl {dateKey.slice(8)}/{dateKey.slice(5, 7)}
                          </span>
                          <span className="flex gap-2">
                            {dayIn > 0 && (
                              <span className="text-[#80ff90]">+{rp(dayIn)}</span>
                            )}
                            {dayOut > 0 && (
                              <span className="text-[#ffb8a8]">-{rp(dayOut)}</span>
                            )}
                          </span>
                        </div>
                        {items.map((x) => {
                          const isInc = x.tipe === 'in';
                          const katEmoji = getLeadingEmoji(x.kat);
                          return (
                            <div key={x.id} className="bkp-card-item">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="bkp-cat-slot"
                                  title={x.kat}
                                  aria-label={x.kat}
                                >
                                  {katEmoji || x.kat.trim().charAt(0).toUpperCase() || '•'}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[18px] leading-tight text-[#fff0c8]">
                                    {x.nama}
                                  </div>
                                  <div className="flex items-baseline gap-1.5 text-[16px] leading-tight tabular-nums">
                                    <span style={{ color: isInc ? '#80ff90' : '#ffe060' }}>
                                      {isInc ? '+' : '-'}
                                      {rp(x.jml)}
                                    </span>
                                    {!katEmoji && (
                                      <span className="truncate text-[14px] text-[#cbb28c]">
                                        · {x.kat}
                                      </span>
                                    )}
                                  </div>
                                  {x.catatan && (
                                    <button
                                      type="button"
                                      className={`mt-0.5 block w-full text-left text-[14px] leading-snug text-[#d6be96] ${
                                        expandedNoteId === x.id
                                          ? 'break-words whitespace-normal'
                                          : 'truncate'
                                      }`}
                                      onClick={() =>
                                        setExpandedNoteId((prev) =>
                                          prev === x.id ? null : x.id
                                        )
                                      }
                                    >
                                      {x.catatan}
                                    </button>
                                  )}
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    className="bkp-btn bkp-icon-btn"
                                    aria-label="Ubah"
                                    title="Ubah"
                                    onClick={() => handleStartEdit(x)}
                                  >
                                    ✎
                                  </button>
                                  <button
                                    type="button"
                                    className={`bkp-btn bkp-icon-btn ${
                                      deleteArmId === x.id ? 'is-armed' : ''
                                    }`}
                                    aria-label="Hapus"
                                    title="Hapus"
                                    onClick={() => handleDeleteClick(x.id)}
                                  >
                                    {deleteArmId === x.id ? 'Yakin?' : '✖'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop table view (>= 640px) */}
                <div className="bkp-table-wrap hidden sm:block">
                  <table className="bkp-table">
                    <tbody>
                      {(() => {
                        let tableNo = 0;
                        return groupedDates.map(([dateKey, items]) => {
                          const dayIn = items
                            .filter((x) => x.tipe === 'in')
                            .reduce((s, x) => s + x.jml, 0);
                          const dayOut = items
                            .filter((x) => x.tipe !== 'in')
                            .reduce((s, x) => s + x.jml, 0);
                          return [
                            <tr key={`tot-${dateKey}`} className="bkp-day-row">
                              <td colSpan={6} className="tabular-nums">
                                Tgl {dateKey.slice(8)}/{dateKey.slice(5, 7)}:{' '}
                                {dayIn > 0 && (
                                  <span style={{ color: '#80ff90' }}>+{rp(dayIn)}</span>
                                )}
                                {dayIn > 0 && dayOut > 0 && ' | '}
                                {dayOut > 0 && (
                                  <span style={{ color: '#ffb8a8' }}>-{rp(dayOut)}</span>
                                )}
                              </td>
                            </tr>,
                            ...items.map((x) => {
                              tableNo += 1;
                              const isInc = x.tipe === 'in';
                              return (
                                <tr key={x.id}>
                                  <td className="tabular-nums">{tableNo}</td>
                                  <td className="whitespace-nowrap tabular-nums">
                                    {x.tgl.slice(8)}/{x.tgl.slice(5, 7)}
                                  </td>
                                  <td>
                                    <div>{x.nama}</div>
                                    {x.catatan && (
                                      <div className="text-[14px] leading-tight text-[#d6be96]">
                                        {x.catatan}
                                      </div>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap">{x.kat}</td>
                                  <td
                                    className="num"
                                    style={{ color: isInc ? '#80ff90' : '#fff0c8' }}
                                  >
                                    {isInc ? '+' : '-'}
                                    {rp(x.jml)}
                                  </td>
                                  <td className="whitespace-nowrap text-right">
                                    <button
                                      type="button"
                                      className="bkp-btn bkp-icon-btn mr-1"
                                      aria-label="Ubah"
                                      title="Ubah"
                                      onClick={() => handleStartEdit(x)}
                                    >
                                      ✎
                                    </button>
                                    <button
                                      type="button"
                                      className={`bkp-btn bkp-icon-btn ${
                                        deleteArmId === x.id ? 'is-armed' : ''
                                      }`}
                                      aria-label="Hapus"
                                      title="Hapus"
                                      onClick={() => handleDeleteClick(x.id)}
                                    >
                                      {deleteArmId === x.id ? 'Yakin?' : '✖'}
                                    </button>
                                  </td>
                                </tr>
                              );
                            }),
                          ];
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </ChainScrollBox>
            )}
          </div>

          {/* Compact Period Summary + shortcut to dedicated STATUS page */}
          <div className="bkp-box tabular-nums">
            <div className="space-y-0.5 text-[18px]">
              {db.carryOver && (
                <div className="flex justify-between gap-2 text-[#e5cfa8]">
                  <span>Saldo awal</span>
                  <span>Rp {rp(monthTotals.carryBalance)}</span>
                </div>
              )}
              <div className="flex justify-between gap-2" style={{ color: '#80ff90' }}>
                <span>Pemasukan</span>
                <span>Rp {rp(monthTotals.masuk)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Pengeluaran</span>
                <span>Rp {rp(monthTotals.keluar)}</span>
              </div>
              <div className="flex justify-between gap-2 border-t border-dashed border-[#b87838]/70 pt-1 text-[#ffe060]">
                <span>{db.carryOver ? 'Saldo akhir' : 'Sisa'}</span>
                <span>Rp {rp(db.carryOver ? monthTotals.saldoAkhir : monthTotals.sisa)}</span>
              </div>
            </div>
            <button
              type="button"
              className="bkp-btn mt-2.5 w-full"
              onClick={() => {
                playSfx([660, 880]);
                setStatusMonth(activeMonth);
                setStatusCategory(null);
                setStatusDetailSort('newest');
                setScreen('status');
              }}
            >
              Lihat Status Dompet ▶
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="bkp-btn"
              onClick={() => {
                playSfx([660, 880]);
                handleGoHome();
              }}
            >
              ◀ Menu utama
            </button>
            {monthEntries.length > 0 && (
              <button
                type="button"
                className="bkp-btn bg-[#1c6030]"
                disabled={isExporting}
                onClick={() =>
                  void handleExport(
                    monthEntries,
                    `buku-kas-${activeMonth}.xlsx`,
                    activeMonth,
                    db.tglGajian > 1 ? activeCycle.label : undefined
                  )
                }
              >
                {isExporting ? 'Menyiapkan...' : 'Export periode ini'}
              </button>
            )}
          </div>
        </main>
      )}
    </>
  );
}
