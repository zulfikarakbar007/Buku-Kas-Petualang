import { useEffect, useRef } from 'react';
import { getActiveTimePeriod, type TimeMode } from '../bkp/data';

// langit atas, langit bawah, gunung, bukit, rumput, tanah, awan, bayang awan
const PAL: Record<Exclude<TimeMode, 'auto'>, string[]> = {
  pagi: ['#f8a850', '#ffe890', '#b88878', '#78a050', '#68b838', '#a86830', '#fff0b8', '#f0b870'],
  siang: ['#2878e0', '#a8e0ff', '#6888b8', '#48a058', '#50c038', '#a86830', '#ffffff', '#b8d0f0'],
  sore: ['#583888', '#ff9048', '#704870', '#586838', '#689030', '#884828', '#ffb0a0', '#c06888'],
  malam: ['#080c28', '#283870', '#182048', '#143038', '#1c5038', '#382830', '#485888', '#303860'],
};

const hexToRgb = (h: string): [number, number, number] => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const acak = (i: number) => ((Math.sin(i * 91.7) * 43758.5) % 1) * 0.5 + 0.5;

interface PixelSceneProps {
  timeMode: TimeMode;
}

export function PixelScene({ timeMode }: PixelSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<TimeMode>(timeMode);

  useEffect(() => {
    modeRef.current = timeMode;
  }, [timeMode]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const c = cv.getContext('2d');
    if (!c) return;

    let W = 0;
    let H = 0;
    let t = 0;
    let warna: [number, number, number][] | null = null;

    interface BirdFlock {
      x: number;
      yNorm: number; // fraction of H (0.16 - 0.46)
      speed: number;
      count: 2 | 3;
      wingBase: number;
      swayPhase: number;
      color: string;
      spawnedNext: boolean;
    }

    let birdFlocks: BirdFlock[] = [];
    let nextFlockDelay = 0;
    let lastFlockCount: 2 | 3 = 2;
    let lastFlockYNorm = 0.4;

    interface Dragonfly {
      xNorm: number;
      yOff: number; // pixels above G
      txNorm: number;
      tyOff: number;
      hoverTicks: number;
      dir: 1 | -1;
      wingShift: number;
    }

    const dragonflies: Dragonfly[] = [
      { xNorm: 0.22, yOff: 26, txNorm: 0.62, tyOff: 32, hoverTicks: 10, dir: 1, wingShift: 0 },
      { xNorm: 0.78, yOff: 18, txNorm: 0.34, tyOff: 22, hoverTicks: 22, dir: -1, wingShift: 1 },
    ];

    const createBirdFlock = (startX: number): BirdFlock => {
      const count: 2 | 3 = lastFlockCount === 3 ? 2 : 3;
      lastFlockCount = count;

      // Pick a noticeably different vertical lane than the previous flock
      let yNorm = 0.16 + Math.random() * 0.3;
      if (Math.abs(yNorm - lastFlockYNorm) < 0.1) {
        yNorm = lastFlockYNorm > 0.31 ? 0.16 + Math.random() * 0.11 : 0.36 + Math.random() * 0.1;
      }
      lastFlockYNorm = yNorm;

      return {
        x: startX,
        yNorm,
        speed: 0.56 + Math.random() * 0.2,
        count,
        wingBase: Math.random() * 4,
        swayPhase: Math.random() * Math.PI * 2,
        color: Math.random() > 0.5 ? '#2f1832' : '#3a1e38',
        spawnedNext: false,
      };
    };

    const ukur = () => {
      W = cv.width = Math.max(120, Math.ceil(window.innerWidth / 3));
      H = cv.height = Math.max(120, Math.ceil(window.innerHeight / 3));
    };

    const rect = (x: number, y: number, w: number, h: number, f: string) => {
      c.fillStyle = f;
      c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };

    const bulat = (x: number, y: number, r: number, f: string) => {
      const rr = Math.round(r);
      for (let d = -rr; d <= rr; d++) {
        const l = Math.round(Math.sqrt(Math.max(0, rr * rr - d * d)));
        rect(x - l, y + d, l * 2 + 1, 1, f);
      }
    };

    const gambar = () => {
      t += 1;
      const w = getActiveTimePeriod(modeRef.current);
      const target = PAL[w].map(hexToRgb);
      warna = warna
        ? warna.map((arr, i) => [
            arr[0] + (target[i][0] - arr[0]) * 0.12,
            arr[1] + (target[i][1] - arr[1]) * 0.12,
            arr[2] + (target[i][2] - arr[2]) * 0.12,
          ])
        : target;

      const [a, b, gn, bk, rm, tn, aw, ab] = warna.map(
        (x) => `rgb(${Math.round(x[0])},${Math.round(x[1])},${Math.round(x[2])})`
      );
      const G = Math.round(H * 0.88);

      // Sky gradient (banded pixel steps)
      for (let i = 0; i < 24; i++) {
        const m = i / 23;
        const r = Math.round(warna[0][0] + (warna[1][0] - warna[0][0]) * m);
        const g = Math.round(warna[0][1] + (warna[1][1] - warna[0][1]) * m);
        const bl = Math.round(warna[0][2] + (warna[1][2] - warna[0][2]) * m);
        rect(0, (i * G) / 24, W, Math.ceil(G / 24) + 1, `rgb(${r},${g},${bl})`);
      }

      // Responsive mountain & hill geometry (shows ~3 balanced peaks on both mobile and desktop)
      const mPeriod = Math.max(46, Math.min(120, W / 3.1));
      const mHalf = mPeriod / 2;
      const mPeakH = Math.min(H * 0.11, mHalf * 0.72);
      const mBase = H * 0.095;
      const getMountainY = (x: number) =>
        G -
        mBase -
        (1 - Math.abs((((x % mPeriod) + mPeriod) % mPeriod) - mHalf) / mHalf) * mPeakH +
        Math.sin((x / mPeriod) * Math.PI * 2 * 1.4) * Math.max(1.5, H * 0.011);

      const hPeriod = Math.max(42, W / 3.6);
      const hAmp = Math.max(5, Math.min(9, H * 0.032));
      const celR = Math.max(8, Math.min(11, Math.round(Math.min(W, H) * 0.062)));

      // Stars & moon or sun
      if (w === 'malam') {
        for (let i = 0; i < 60; i++) {
          if ((t + i * 7) % 40 > 5) {
            rect(acak(i) * W, acak(i + 99) * G * 0.6, 1, 1, '#fff');
          }
        }
        // Offline real-life moon phase calculation (synodic month = 29.530588853 days)
        const now = new Date();
        const knownNewMoonMs = Date.UTC(2000, 0, 6, 18, 14, 0);
        const synodicDays = 29.530588853;
        const daysSince = (now.getTime() - knownNewMoonMs) / 86400000;
        const phase = ((daysSince % synodicDays) + synodicDays) % synodicDays / synodicDays;
        const theta = phase * Math.PI * 2;
        const lx = Math.sin(theta);
        const lz = -Math.cos(theta);

        const mx = Math.round(W * 0.8);
        const my = Math.round(H * 0.14);
        const rr = Math.round(celR);
        for (let dy = -rr; dy <= rr; dy++) {
          for (let dx = -rr; dx <= rr; dx++) {
            const distSq = dx * dx + dy * dy;
            if (distSq > rr * rr) continue;
            const nx = dx / rr;
            const ny = dy / rr;
            const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
            const lit = nx * lx + nz * lz > 0.04;
            if (lit) {
              // Subtle pixel crater texture on the lit face
              const isCrater =
                (dx === -2 && dy === -1) ||
                (dx === -1 && dy === -1) ||
                (dx === 3 && dy === 2) ||
                (dx === 2 && dy === 3);
              rect(mx + dx, my + dy, 1, 1, isCrater ? '#d8d8b0' : '#f0f0d0');
            } else {
              // Faint dark side silhouette so even new/crescent moons remain visible
              const isRim = distSq >= (rr - 1) * (rr - 1);
              rect(mx + dx, my + dy, 1, 1, isRim ? '#28345c' : '#141e40');
            }
          }
        }
      } else {
        const sunPos: Record<'pagi' | 'siang' | 'sore', [number, number, string]> = {
          pagi: [W * 0.18, getMountainY(W * 0.18) - celR * 0.55, '#fff070'],
          siang: [W * 0.8, H * 0.13, '#fff8a0'],
          sore: [W * 0.82, getMountainY(W * 0.82) - celR * 0.55, '#ff7030'],
        };
        const [sx, sy, sf] = sunPos[w];
        bulat(sx, sy, celR + 4, b);
        bulat(sx, sy, celR, sf);
        bulat(sx - 3, sy - 3, Math.max(2, Math.round(celR * 0.36)), '#fffbe0');
      }

      // Fluffy drifting clouds
      const clouds: [number, number, number][] = [
        [0.18, 1, 0.09],
        [0.36, 0.6, 0.05],
        [0.55, 0.8, 0.14],
        [0.05, 0.7, 0.03],
      ];
      clouds.forEach(([y, s, v], i) => {
        const x = ((acak(i + 5) * W + t * v * 3) % (W + 80)) - 40;
        const Y = H * y;
        const r = 8 * s;
        for (const [f, dy] of [
          [ab, 2],
          [aw, 0],
        ] as [string, number][]) {
          bulat(x - r * 1.4, Y + dy, r * 0.7, f);
          bulat(x, Y - r * 0.5 + dy, r * 1.1, f);
          bulat(x + r * 1.5, Y + dy, r * 0.8, f);
          rect(x - r * 1.4, Y + dy, r * 3, r * 0.8, f);
        }
      });

      // Pixel sunset seagulls (classic V/M silhouettes) only during sore
      if (w === 'sore') {
        const drawBird = (bx: number, by: number, phase: number, color: string) => {
          const f = Math.floor(phase) % 4;
          if (f === 0) {
            // Wings up
            rect(bx - 3, by - 2, 1, 1, color);
            rect(bx - 2, by - 1, 1, 1, color);
            rect(bx - 1, by, 1, 1, color);
            rect(bx, by + 1, 1, 1, color);
            rect(bx + 1, by, 1, 1, color);
            rect(bx + 2, by - 1, 1, 1, color);
            rect(bx + 3, by - 2, 1, 1, color);
          } else if (f === 2) {
            // Wings down
            rect(bx - 3, by + 1, 1, 1, color);
            rect(bx - 2, by, 1, 1, color);
            rect(bx - 1, by - 1, 2, 1, color);
            rect(bx, by - 1, 2, 1, color);
            rect(bx + 2, by, 1, 1, color);
            rect(bx + 3, by + 1, 1, 1, color);
          } else {
            // Gliding mid-stroke
            rect(bx - 3, by, 2, 1, color);
            rect(bx - 1, by - 1, 3, 1, color);
            rect(bx + 2, by, 2, 1, color);
          }
        };

        // Start with the 3-bird flock already entering smoothly when switching to sore
        if (birdFlocks.length === 0 && nextFlockDelay <= 0) {
          birdFlocks.push(createBirdFlock(W * 0.14));
        }

        if (nextFlockDelay > 0) {
          nextFlockDelay -= 1;
          if (nextFlockDelay === 0) {
            birdFlocks.push(createBirdFlock(-24));
          }
        }

        for (const flock of birdFlocks) {
          flock.x += flock.speed;

          // Trigger the next flock once this one crosses ~2/3 of the screen
          if (!flock.spawnedNext && flock.x >= W * 0.66) {
            flock.spawnedNext = true;
            nextFlockDelay = 8 + Math.floor(Math.random() * 28);
          }

          const swayY = Math.sin(t / 14 + flock.swayPhase) * 2.5;
          const offsets: [number, number, number][] =
            flock.count === 3
              ? [
                  [0, 0, 0],
                  [-12, -8, 1.4],
                  [-14, 9, 2.6],
                ]
              : [
                  [0, 0, 0.5],
                  [-13, -7, 2.1],
                ];

          for (const [dx, dy, wingOffset] of offsets) {
            const by = Math.max(H * 0.12, Math.min(G * 0.62, H * flock.yNorm + dy + swayY));
            drawBird(flock.x + dx, by, t / 2.6 + flock.wingBase + wingOffset, flock.color);
          }
        }

        birdFlocks = birdFlocks.filter((flock) => flock.x < W + 40);
      } else {
        birdFlocks = [];
        nextFlockDelay = 0;
        lastFlockCount = 2;
      }

      // Distant mountains and rolling hills
      for (let x = 0; x < W; x += 2) {
        const g = getMountainY(x);
        rect(x, g, 2, G - g, gn);
        const h = G - H * 0.08 + Math.sin((x / hPeriod) * Math.PI * 2) * hAmp;
        rect(x, h, 2, G - h, bk);
      }

      // Trees
      const gelap = w === 'malam' ? '#103828' : '#286830';
      const daun = w === 'malam' ? '#1c5038' : w === 'sore' ? '#789838' : '#48a848';
      const treeScale = Math.max(0.72, Math.min(1, W / 240));
      const trees: [number, number][] = [
        [0.04, 1.3],
        [0.14, 0.8],
        [0.88, 0.9],
        [0.96, 1.2],
      ];
      for (const [p, s] of trees) {
        const x = W * p;
        const r = Math.max(5, Math.floor(11 * s * treeScale));
        const y = G - r * 2;
        rect(x - 2, y, 4, r * 2, '#684028');
        bulat(x, y, r, gelap);
        bulat(x - r * 0.6, y + 4, r * 0.6, gelap);
        bulat(x + r * 0.6, y + 4, r * 0.6, gelap);
        bulat(x - 3, y - 3, r * 0.55, daun);
      }

      // Soil & grass strip
      rect(0, G, W, H - G, tn);
      rect(0, G, W, 7, rm);
      for (let i = 0; i < 90; i++) {
        rect(acak(i + 3) * W, G + 9 + acak(i + 8) * (H - G - 9), 2, 1, 'rgba(0,0,0,0.2)');
      }

      // Swaying grass blades & tiny flowers
      const angin = Math.floor(t / 3);
      for (let x = 0, i = 0; x < W; x += 4, i++) {
        const o = Math.round(Math.sin(angin * 0.8 + x / 18));
        const h = Math.floor(5 + acak(i) * 7);
        for (const [dx, p, f] of [
          [0, h, gelap],
          [2, Math.floor(h * 0.7), rm],
          [-2, Math.floor(h * 0.6), daun],
        ] as [number, number, string][]) {
          rect(x + dx, G + 4 - p / 2, 1, p / 2, f);
          rect(x + dx + o, G + 4 - p, 1, p / 2 + 1, f);
        }
        if (i % 9 === 4) {
          rect(x + o - 1, G + 3 - h, 3, 3, i % 2 ? '#ff80a0' : '#fff');
          rect(x + o, G + 4 - h, 1, 1, '#ffd030');
        }
      }

      // Drifting leaves by day, fireflies at night
      for (let i = 0; i < 10; i++) {
        if (w === 'malam') {
          if ((t + i * 5) % 16 < 10) {
            rect(
              acak(i) * W + Math.sin(t / 9 + i) * 6,
              G - 6 - acak(i + 4) * 30,
              2,
              2,
              '#e8ff70'
            );
          }
        } else {
          rect((acak(i) * W + t * 1.5) % W, (acak(i + 4) * G + t * 0.7) % G, 2, 1, daun);
        }
      }

      // Morning critters: 3 fluttering pink butterflies near the flowers
      if (w === 'pagi') {
        const butterflies: {
          speed: number;
          offset: number;
          yOff: number;
          dir: 1 | -1;
          flapShift: number;
        }[] = [
          { speed: 0.46, offset: 0.16, yOff: 16, dir: 1, flapShift: 0 },
          { speed: 0.38, offset: 0.54, yOff: 25, dir: -1, flapShift: 2 },
          { speed: 0.52, offset: 0.82, yOff: 12, dir: 1, flapShift: 1 },
        ];
        const bSpan = W + 24;
        for (const bf of butterflies) {
          const rawX = (bf.offset * bSpan + t * bf.speed) % bSpan;
          const bx = bf.dir === 1 ? rawX - 12 : W + 12 - rawX;
          const by = G - bf.yOff + Math.sin(t / 5 + bf.flapShift * 2.1) * 4;
          const wingOpen = Math.floor(t / 2 + bf.flapShift) % 2 === 0;
          if (wingOpen) {
            // Wings open (cute pink pixel butterfly)
            rect(bx - 2, by - 2, 2, 2, '#ff74b8');
            rect(bx + 1, by - 2, 2, 2, '#ff74b8');
            rect(bx - 1, by - 1, 1, 1, '#ffd0e6');
            rect(bx + 1, by - 1, 1, 1, '#ffd0e6');
            rect(bx - 2, by, 1, 1, '#ff74b8');
            rect(bx + 2, by, 1, 1, '#ff74b8');
            rect(bx, by - 1, 1, 2, '#4a2438');
          } else {
            // Wings tucked up
            rect(bx - 1, by - 3, 1, 2, '#ff74b8');
            rect(bx + 1, by - 3, 1, 2, '#ff74b8');
            rect(bx, by - 1, 1, 2, '#4a2438');
          }
        }
      }

      // Afternoon critters: 2 blue-gold dragonflies with hover -> dart motion
      if (w === 'siang') {
        for (const df of dragonflies) {
          if (df.hoverTicks > 0) {
            df.hoverTicks -= 1;
          } else {
            const dx = df.txNorm - df.xNorm;
            const dy = df.tyOff - df.yOff;
            const dist = Math.hypot(dx, dy);
            if (dist < 0.025 && Math.abs(dy) < 2) {
              df.hoverTicks = 12 + Math.floor(Math.random() * 18);
              df.txNorm = 0.08 + Math.random() * 0.84;
              df.tyOff = 12 + Math.random() * 28;
            } else {
              const step = Math.min(0.022, dist * 0.25 + 0.008);
              df.xNorm += (dx / Math.max(0.001, dist)) * step;
              df.yOff += dy * 0.2;
              if (Math.abs(dx) > 0.004) df.dir = dx >= 0 ? 1 : -1;
            }
          }

          const px = df.xNorm * W;
          const py = G - df.yOff + (df.hoverTicks > 0 ? Math.sin(t / 2 + df.wingShift * 2) * 1.1 : 0);
          const wingUp = (t + df.wingShift) % 2 === 0;
          // Slender blue body + golden tail tip
          rect(px - df.dir * 2, py, 1, 1, '#ffd848');
          rect(px - df.dir, py, 1, 1, '#1fa8e8');
          rect(px, py, 2, 1, '#167ec0');
          // Shimmering pixel wings
          if (wingUp) {
            rect(px - 1, py - 2, 2, 1, '#e8fbff');
            rect(px + df.dir, py - 1, 1, 1, '#b8f0ff');
          } else {
            rect(px - 2, py - 1, 2, 1, '#e8fbff');
            rect(px + 1, py - 1, 2, 1, '#b8f0ff');
          }
        }
      }
    };

    ukur();
    gambar();

    const onResize = () => {
      ukur();
      gambar();
    };
    window.addEventListener('resize', onResize);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = reduced
      ? null
      : window.setInterval(() => {
          if (!document.hidden) gambar();
        }, 120);

    return () => {
      window.removeEventListener('resize', onResize);
      if (timer !== null) window.clearInterval(timer);
    };
  }, []);

  return <canvas id="bg" ref={canvasRef} aria-hidden="true" />;
}
