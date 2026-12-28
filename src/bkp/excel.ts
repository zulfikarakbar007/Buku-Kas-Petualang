import ExcelJS from 'exceljs';
import { type Entry, nm, stripLeadingEmoji } from './data';
import { saveExportFile } from './nativeFile';

export async function exportToExcel(
  entries: Entry[],
  filename: string,
  monthKey?: string,
  cycleLabel?: string
): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Catatan', {
    views: [{ state: 'frozen', ySplit: 3 }],
    pageSetup: { fitToPage: true, fitToHeight: 0, orientation: 'landscape' },
  });
  const rk = wb.addWorksheet('Rekap');

  const d = [...entries].sort((x, y) => x.tgl.localeCompare(y.tgl) || x.id - y.id);
  const RP = '"Rp" #,##0';
  const isi = (argb: string): ExcelJS.FillPattern => ({
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb },
  });
  const tepi: Partial<ExcelJS.Border> = {
    style: 'thin',
    color: { argb: 'FFB87838' },
  };
  const kepala = (r: ExcelJS.Row) =>
    r.eachCell((c) => {
      c.fill = isi('FF603820');
      c.font = { bold: true, color: { argb: 'FFFFF0C8' } };
      c.border = { top: tepi, left: tepi, bottom: tepi, right: tepi };
    });

  const judulSheet = (s: ExcelJS.Worksheet, teks: string, colCount: number) => {
    s.mergeCells(1, 1, 1, colCount);
    const cell = s.getCell('A1');
    cell.value = teks;
    cell.font = { bold: true, size: 16, color: { argb: 'FF603820' } };
    cell.alignment = { horizontal: 'center' };
  };

  ws.columns = [6, 14, 34, 26, 18, 18, 32].map((width) => ({ width }));
  const periodTitle =
    filename.includes('semua') || !monthKey
      ? 'Semua Data'
      : `${nm(monthKey)}${cycleLabel ? ` (${cycleLabel})` : ''}`;
  judulSheet(ws, 'Buku Kas Petualang: ' + periodTitle, 7);
  ws.getRow(3).values = [
    'No',
    'Tanggal',
    'Nama',
    'Kategori',
    'Pemasukan',
    'Pengeluaran',
    'Catatan',
  ];
  kepala(ws.getRow(3));

  d.forEach((x, i) => {
    const inc = x.tipe === 'in';
    const r = ws.addRow([
      i + 1,
      new Date(x.tgl + 'T00:00:00Z'),
      x.nama,
      stripLeadingEmoji(x.kat),
      inc ? x.jml : null,
      inc ? null : x.jml,
      x.catatan ?? '',
    ]);
    r.getCell(2).numFmt = 'dd/mm/yyyy';
    r.getCell(5).numFmt = RP;
    r.getCell(6).numFmt = RP;
    for (let col = 1; col <= 7; col++) {
      const cell = r.getCell(col);
      cell.border = { top: tepi, left: tepi, bottom: tepi, right: tepi };
      if (i % 2 === 1) cell.fill = isi('FFFFF4D8');
    }
  });

  const akhir = 3 + d.length;
  const jum = (inc: boolean) =>
    d.filter((x) => (x.tipe === 'in') === inc).reduce((s, x) => s + x.jml, 0);

  const totalRow = ws.addRow([
    '',
    '',
    '',
    'TOTAL',
    d.length > 0 ? { formula: `SUM(E4:E${akhir})`, result: jum(true) } : 0,
    d.length > 0 ? { formula: `SUM(F4:F${akhir})`, result: jum(false) } : 0,
  ]);
  const sisaRow = ws.addRow([
    '',
    '',
    '',
    'SISA',
    { formula: `E${akhir + 1}-F${akhir + 1}`, result: jum(true) - jum(false) },
  ]);
  for (const r of [totalRow, sisaRow]) {
    r.font = { bold: true };
    r.getCell(5).numFmt = RP;
    r.getCell(6).numFmt = RP;
  }

  rk.columns = [{ width: 16 }, { width: 32 }, { width: 20 }];
  judulSheet(rk, 'Rekap per Kategori', 3);
  rk.getRow(3).values = ['Jenis', 'Kategori', 'Jumlah'];
  kepala(rk.getRow(3));

  const grup: Record<string, number> = {};
  for (const x of d) {
    const key =
      (x.tipe === 'in' ? 'Pemasukan' : 'Pengeluaran') + '|' + stripLeadingEmoji(x.kat);
    grup[key] = (grup[key] || 0) + x.jml;
  }
  for (const [k, v] of Object.entries(grup).sort()) {
    const sep = k.indexOf('|');
    const row = rk.addRow([k.slice(0, sep), k.slice(sep + 1), v]);
    row.getCell(3).numFmt = RP;
  }

  const buffer = await wb.xlsx.writeBuffer();
  await saveExportFile(
    new Uint8Array(buffer as ArrayBuffer),
    filename,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}
