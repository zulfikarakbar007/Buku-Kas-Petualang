import { useMemo } from 'react';
import { playSfx } from '../bkp/audio';
import { type Entry, rp } from '../bkp/data';

interface RpgStatusRecapProps {
  monthEntries: Entry[];
  katMap: Record<string, string>;
  masuk: number;
  keluar: number;
  sisa: number;
  carryBalance: number;
  saldoAkhir: number;
  carryOver: boolean;
  prevKeluar?: number;
  onSelectCategory?: (kat: string, color: string) => void;
}

const STAT_COLORS = [
  '#f06050',
  '#ffd038',
  '#58b8f8',
  '#58d850',
  '#c48cff',
  '#ff9848',
  '#5ce1d6',
  '#e8c488',
];

export function RpgStatusRecap({
  monthEntries,
  katMap,
  masuk,
  keluar,
  sisa,
  carryBalance,
  saldoAkhir,
  carryOver,
  prevKeluar,
  onSelectCategory,
}: RpgStatusRecapProps) {
  const categoryStats = useMemo(() => {
    const totals = new Map<string, number>();
    for (const x of monthEntries) {
      if (x.tipe === 'in') continue;
      totals.set(x.kat, (totals.get(x.kat) ?? 0) + x.jml);
    }
    const known = Object.keys(katMap);
    const items = Array.from(totals.entries())
      .map(([kat, amount]) => ({
        kat,
        amount,
        pct: keluar > 0 ? Math.round((amount / keluar) * 100) : 0,
        order: known.indexOf(kat),
      }))
      .sort((a, b) => b.amount - a.amount || a.order - b.order);

    return items.map((item, idx) => ({
      ...item,
      color: STAT_COLORS[idx % STAT_COLORS.length],
    }));
  }, [monthEntries, katMap, keluar]);

  // HP Dompet calculation
  const availableBudget = (carryOver ? Math.max(0, carryBalance) : 0) + masuk;
  const remaining = carryOver ? saldoAkhir : sisa;

  let hpPct = 0;
  let hpColor = '#58d850';
  let hpStatus = 'AMAN';

  if (availableBudget <= 0 && keluar <= 0) {
    hpPct = 0;
    hpColor = '#8a7a68';
    hpStatus = 'KOSONG';
  } else if (availableBudget <= 0 || remaining < 0) {
    hpPct = 0;
    hpColor = '#f05244';
    hpStatus = 'KRITIS!';
  } else {
    hpPct = Math.max(0, Math.min(100, Math.round((remaining / availableBudget) * 100)));
    if (hpPct > 50) {
      hpColor = '#58d850';
      hpStatus = 'SEHAT';
    } else if (hpPct >= 20) {
      hpColor = '#ffd038';
      hpStatus = 'WASPADA';
    } else {
      hpColor = '#f05244';
      hpStatus = 'KRITIS!';
    }
  }

  const topLeak = categoryStats[0];
  const spendDelta = typeof prevKeluar === 'number' && prevKeluar > 0 ? keluar - prevKeluar : null;

  return (
    <div className="bkp-box bkp-status-box tabular-nums">
      <div className="bkp-status-scroll">
        {/* HP Dompet Bar */}
      <div className="mb-3 rounded-[2px] border-2 border-[#b87838] bg-[#382010] p-2">
        <div className="mb-1 flex items-baseline justify-between gap-2 text-[17px]">
          <span className="font-['Press_Start_2P'] text-[10px] text-[#ffe060]">
            HP {hpStatus}
          </span>
          <span style={{ color: hpColor }}>
            {availableBudget <= 0 && keluar <= 0 ? '—' : `${hpPct}%`}
          </span>
        </div>
        <div className="bkp-hp-track">
          <div
            className="bkp-hp-fill"
            style={{ width: `${hpPct}%`, backgroundColor: hpColor }}
          />
        </div>
      </div>

      {/* Numeric totals */}
      <div className="space-y-0.5 text-[18px]">
        {carryOver && (
          <div className="flex justify-between gap-2 text-[#e5cfa8]">
            <span>Saldo awal</span>
            <span>Rp {rp(carryBalance)}</span>
          </div>
        )}
        <div className="flex justify-between gap-2" style={{ color: '#80ff90' }}>
          <span>Pemasukan</span>
          <span>Rp {rp(masuk)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Pengeluaran</span>
          <span>Rp {rp(keluar)}</span>
        </div>
        {carryOver ? (
          <>
            <div className="flex justify-between gap-2 text-[#e5cfa8]">
              <span>Selisih periode</span>
              <span>Rp {rp(sisa)}</span>
            </div>
            <div className="flex justify-between gap-2 border-t border-dashed border-[#b87838]/70 pt-1 text-[#ffe060]">
              <span>Saldo akhir</span>
              <span>Rp {rp(saldoAkhir)}</span>
            </div>
          </>
        ) : (
          <div className="flex justify-between gap-2 border-t border-dashed border-[#b87838]/70 pt-1 text-[#ffe060]">
            <span>Sisa</span>
            <span>Rp {rp(sisa)}</span>
          </div>
        )}
      </div>

      {/* Spend comparison vs previous period */}
      {spendDelta !== null && (
        <div className="mt-2 rounded-[2px] border border-dashed border-[#b87838]/70 bg-[#382010]/70 px-2 py-1 text-center text-[16px]">
          {spendDelta > 0 ? (
            <span className="text-[#ffb8a8]">
              Keluar naik +Rp {rp(spendDelta)} dari periode lalu
            </span>
          ) : spendDelta < 0 ? (
            <span className="text-[#80ff90]">
              Lebih hemat Rp {rp(Math.abs(spendDelta))} dari periode lalu
            </span>
          ) : (
            <span className="text-[#e5cfa8]">Pengeluaran sama dengan periode lalu</span>
          )}
        </div>
      )}

      {/* Top leak callout & ranked Bar stats */}
      <div className="mt-3 border-t border-dashed border-[#b87838]/70 pt-2.5">
        {categoryStats.length === 0 ? (
          <div className="text-center text-[17px] text-[#e5cfa8]">
            Belum ada pengeluaran di periode ini.
          </div>
        ) : (
          <>
            {topLeak && (
              <div className="mb-2.5 rounded-[2px] border-2 border-[#f06050] bg-[#4a1c18] px-2.5 py-1.5 text-[17px]">
                <div className="font-['Press_Start_2P'] text-[9px] text-[#ffd038]">
                  POS TERBESAR
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="truncate text-[#fff0c8]">{topLeak.kat}</span>
                  <span className="shrink-0 text-[#ffb8a8]">
                    {topLeak.pct}% · Rp {rp(topLeak.amount)}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              {categoryStats.map((item) => (
                <div key={item.kat} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2 text-[17px]">
                      <span className="truncate">{item.kat}</span>
                      <span className="shrink-0 text-[#ffe060]">
                        {item.pct}% · Rp {rp(item.amount)}
                      </span>
                    </div>
                    <div className="bkp-bar-track">
                      <div
                        className="bkp-bar-fill"
                        style={{
                          width: `${Math.max(4, Math.min(100, item.pct))}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </div>
                  {onSelectCategory && (
                    <button
                      type="button"
                      aria-label={`Lihat rincian ${item.kat}`}
                      className="bkp-btn h-[36px] w-[34px] shrink-0 px-0 text-[16px]"
                      onClick={() => {
                        playSfx([660, 880]);
                        onSelectCategory(item.kat, item.color);
                      }}
                    >
                      ▶
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      </div>
    </div>
  );
}
