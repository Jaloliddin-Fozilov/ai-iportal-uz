/**
 * Built-in topic-driven Lottie (Bodymovin v5.7) animation presets + smart prompt matcher.
 * Every preset generates valid Lottie JSON that renders frame-accurately via lottie-web
 * onto HTML5 Canvas (supporting both 60fps live preview and deterministic MP4 export).
 */

export interface LottiePresetMeta {
  id: string;
  label: string;
  category: string;
  keywords: string[];
}

export const LOTTIE_PRESETS: LottiePresetMeta[] = [
  {
    id: 'monument-dome',
    label: 'Tarixiy Gumbaz & Minora',
    category: 'Tarix & Arxitektura',
    keywords: ['tarix', 'yodgorlik', 'samarqand', 'buxoro', 'xiva', 'registon', 'madrasa', 'meros', 'qadimiy', 'masjid', 'minora', 'arxitektura'],
  },
  {
    id: 'globe-route',
    label: 'Sayyohlik Globusi',
    category: 'Sayohat & Xarita',
    keywords: ['sayohat', 'travel', 'turizm', 'xarita', 'shahar', 'yo‘l', 'poyezd', 'samolyot', 'dunyo', 'mamlakat', 'o‘zbekiston'],
  },
  {
    id: 'ai-neural',
    label: 'AI Neyron Yadro',
    category: 'Texnologiya & AI',
    keywords: ['ai', 'suniy', 'neyron', 'kod', 'dastur', 'saas', 'api', 'texnologiya', 'server', 'kompyuter', 'model'],
  },
  {
    id: 'growth-chart',
    label: 'O‘sish Grafik & Statistika',
    category: 'Biznes & Moliya',
    keywords: ['biznes', 'statistika', 'o‘sish', 'daromad', 'bozor', 'moliya', 'sotuv', 'foiz', 'natija', 'reyting'],
  },
  {
    id: 'rocket-launch',
    label: 'Tezkor Start / Raketa',
    category: 'Startap & Tezlik',
    keywords: ['startap', 'startup', 'tez', 'ishga tush', 'yangi', 'innovatsiya', 'loyiha', 'raketa', 'kuchli'],
  },
  {
    id: 'trophy-star',
    label: 'G‘alaba Kubogi & Yulduz',
    category: 'Sport & Top',
    keywords: ['top', 'chempion', 'sport', 'g‘alaba', 'rekord', 'eng yaxshi', 'mukofot', 'birinchi'],
  },
  {
    id: 'shield-pulse',
    label: 'Xavfsizlik Qalqoni',
    category: 'Himoya & Ishonch',
    keywords: ['xavfsiz', 'himoya', 'kafolat', 'ishonch', 'kiber', 'bank', 'qalqon'],
  },
  {
    id: 'artisan-cup',
    label: 'Issiq Taom & Kofe',
    category: 'Oshxona & Hunarmand',
    keywords: ['non', 'osh', 'kofe', 'qahva', 'restoran', 'taom', 'oshxona', 'kafe', 'choy', 'pishiriq'],
  },
];

function hexToLottieRgba(hex: string, alpha = 1): [number, number, number, number] {
  const clean = (hex || '#10b981').replace('#', '').trim();
  if (clean.length !== 6) return [0.06, 0.72, 0.5, alpha];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [Number(r.toFixed(3)), Number(g.toFixed(3)), Number(b.toFixed(3)), alpha];
}

function makePathShape(vertices: number[][], inTangents: number[][], outTangents: number[][], closed: boolean) {
  return {
    ty: 'sh',
    ks: {
      a: 0,
      k: {
        i: inTangents,
        o: outTangents,
        v: vertices,
        c: closed,
      },
    },
  };
}

function makeTrim(startFrame = 0, endFrame = 45) {
  return {
    ty: 'tm',
    s: { a: 0, k: 0 },
    e: {
      a: 1,
      k: [
        { t: startFrame, s: [0], e: [100], o: { x: [0.2], y: [1] }, i: { x: [0.8], y: [1] } },
        { t: endFrame, s: [100] },
      ],
    },
    o: { a: 0, k: 0 },
    m: 1,
  };
}

function makeStroke(rgba: [number, number, number, number], width = 6) {
  return {
    ty: 'st',
    c: { a: 0, k: rgba },
    o: { a: 0, k: 100 },
    w: { a: 0, k: width },
    lc: 2,
    lj: 2,
  };
}

function makeFill(rgba: [number, number, number, number]) {
  return {
    ty: 'fl',
    c: { a: 0, k: rgba },
    o: { a: 0, k: 100 },
  };
}

function makeBaseLottie(layers: unknown[], fr = 30, op = 90) {
  return {
    v: '5.7.4',
    fr,
    ip: 0,
    op,
    w: 256,
    h: 256,
    nm: 'iportal-lottie',
    ddd: 0,
    assets: [],
    layers,
  };
}

function makeShapeLayer(
  ind: number,
  nm: string,
  shapes: unknown[],
  opts?: {
    pos?: [number, number];
    rotAnim?: [number, number];
    scaleAnim?: [number, number];
    ip?: number;
    op?: number;
  }
) {
  const pos = opts?.pos || [128, 128];
  const r = opts?.rotAnim
    ? {
        a: 1,
        k: [
          { t: 0, s: [opts.rotAnim[0]], e: [opts.rotAnim[1]] },
          { t: 90, s: [opts.rotAnim[1]] },
        ],
      }
    : { a: 0, k: 0 };

  const s = opts?.scaleAnim
    ? {
        a: 1,
        k: [
          { t: 0, s: [opts.scaleAnim[0], opts.scaleAnim[0], 100], e: [opts.scaleAnim[1], opts.scaleAnim[1], 100] },
          { t: 45, s: [opts.scaleAnim[1], opts.scaleAnim[1], 100], e: [opts.scaleAnim[0], opts.scaleAnim[0], 100] },
          { t: 90, s: [opts.scaleAnim[0], opts.scaleAnim[0], 100] },
        ],
      }
    : { a: 0, k: [100, 100, 100] };

  return {
    ddd: 0,
    ind,
    ty: 4,
    nm,
    sr: 1,
    ks: {
      o: { a: 0, k: 100 },
      r,
      p: { a: 0, k: [pos[0], pos[1], 0] },
      a: { a: 0, k: [0, 0, 0] },
      s,
    },
    ao: 0,
    shapes,
    ip: opts?.ip ?? 0,
    op: opts?.op ?? 90,
    st: 0,
    bm: 0,
  };
}

/**
 * Generates a real Bodymovin/Lottie JSON animation customized with the project's accent color.
 */
export function buildLottieJsonForPreset(presetId: string, accentHex = '#10b981', inkHex = '#f8fafc'): Record<string, unknown> {
  const accent = hexToLottieRgba(accentHex, 1);
  const accentSoft = hexToLottieRgba(accentHex, 0.22);
  const ink = hexToLottieRgba(inkHex, 0.92);

  switch (presetId) {
    case 'monument-dome': {
      // Samarkand / Bukhara style ribbed dome + pointed arch + twin minarets + glowing crescent
      const dome = makeShapeLayer(1, 'Dome', [
        {
          ty: 'gr',
          it: [
            makePathShape(
              [[-56, 12], [-52, -32], [0, -72], [52, -32], [56, 12]],
              [[0, 0], [0, -24], [-22, 0], [0, -24], [0, 0]],
              [[0, -24], [18, -28], [22, 0], [0, 24], [0, 0]],
              false
            ),
            makeTrim(0, 42),
            makeStroke(accent, 6),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
        {
          ty: 'gr',
          it: [
            makePathShape(
              [[-74, 58], [-74, 12], [74, 12], [74, 58]],
              [[0, 0], [0, 0], [0, 0], [0, 0]],
              [[0, 0], [0, 0], [0, 0], [0, 0]],
              true
            ),
            makeTrim(12, 52),
            makeStroke(ink, 5),
            makeFill(accentSoft),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
        {
          ty: 'gr',
          it: [
            makePathShape(
              [[-24, 58], [-24, 28], [0, 14], [24, 28], [24, 58]],
              [[0, 0], [0, -10], [-10, 0], [0, -10], [0, 0]],
              [[0, -10], [8, -12], [10, 0], [0, 10], [0, 0]],
              false
            ),
            makeTrim(22, 58),
            makeStroke(accent, 5),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
      ]);
      const spire = makeShapeLayer(
        2,
        'Spire',
        [
          {
            ty: 'gr',
            it: [
              { ty: 'el', p: { a: 0, k: [0, -86] }, s: { a: 0, k: [16, 16] } },
              makeStroke(accent, 4),
              makeFill(accentSoft),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { scaleAnim: [92, 114] }
      );
      return makeBaseLottie([spire, dome]);
    }

    case 'globe-route': {
      const orbit = makeShapeLayer(
        1,
        'Orbit',
        [
          {
            ty: 'gr',
            it: [
              { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [158, 72] } },
              makeStroke(accent, 5),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: -24 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { rotAnim: [0, 360] }
      );
      const globe = makeShapeLayer(2, 'Globe', [
        {
          ty: 'gr',
          it: [
            { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [116, 116] } },
            makeTrim(0, 40),
            makeStroke(ink, 5),
            makeFill(accentSoft),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
        {
          ty: 'gr',
          it: [
            { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [56, 116] } },
            makeTrim(10, 50),
            makeStroke(accent, 4),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
      ]);
      return makeBaseLottie([orbit, globe]);
    }

    case 'growth-chart': {
      const bars = [-44, 0, 44].map((bx, i) => {
        const h = 44 + i * 28;
        return makeShapeLayer(
          i + 1,
          `Bar${i}`,
          [
            {
              ty: 'gr',
              it: [
                { ty: 'rc', p: { a: 0, k: [bx, 56 - h / 2] }, s: { a: 0, k: [26, h] }, r: { a: 0, k: 6 } },
                makeFill(i === 2 ? accent : accentSoft),
                makeStroke(accent, 3),
                { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
              ],
            },
          ],
          { scaleAnim: [90, 108] }
        );
      });
      const trend = makeShapeLayer(4, 'TrendLine', [
        {
          ty: 'gr',
          it: [
            makePathShape(
              [[-54, 10], [-6, -18], [46, -56]],
              [[0, 0], [0, 0], [0, 0]],
              [[0, 0], [0, 0], [0, 0]],
              false
            ),
            makeTrim(0, 45),
            makeStroke(ink, 6),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
      ]);
      return makeBaseLottie([trend, ...bars]);
    }

    case 'rocket-launch': {
      const body = makeShapeLayer(
        1,
        'Rocket',
        [
          {
            ty: 'gr',
            it: [
              makePathShape(
                [[0, -68], [28, -10], [20, 42], [-20, 42], [-28, -10]],
                [[-14, 16], [0, -24], [0, 0], [0, 0], [0, -24]],
                [[14, 16], [0, 18], [0, 0], [0, 0], [0, 18]],
                true
              ),
              makeTrim(0, 38),
              makeStroke(accent, 6),
              makeFill(accentSoft),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
          {
            ty: 'gr',
            it: [
              { ty: 'el', p: { a: 0, k: [0, -14] }, s: { a: 0, k: [24, 24] } },
              makeStroke(ink, 4),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { scaleAnim: [94, 106] }
      );
      const flame = makeShapeLayer(
        2,
        'Flame',
        [
          {
            ty: 'gr',
            it: [
              { ty: 'sr', sy: 1, pt: { a: 0, k: 4 }, p: { a: 0, k: [0, 62] }, r: { a: 0, k: 0 }, or: { a: 0, k: 22 }, ir: { a: 0, k: 9 }, is: { a: 0, k: 0 }, os: { a: 0, k: 0 } },
              makeFill(accent),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { scaleAnim: [82, 118] }
      );
      return makeBaseLottie([flame, body]);
    }

    case 'trophy-star': {
      const star = makeShapeLayer(
        1,
        'Star',
        [
          {
            ty: 'gr',
            it: [
              { ty: 'sr', sy: 1, pt: { a: 0, k: 5 }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 0 }, or: { a: 0, k: 66 }, ir: { a: 0, k: 30 }, is: { a: 0, k: 0 }, os: { a: 0, k: 0 } },
              makeTrim(0, 44),
              makeStroke(accent, 6),
              makeFill(accentSoft),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { rotAnim: [-12, 12], scaleAnim: [92, 108] }
      );
      const ring = makeShapeLayer(
        2,
        'Halo',
        [
          {
            ty: 'gr',
            it: [
              { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [164, 164] } },
              makeStroke(ink, 3),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { rotAnim: [0, 360] }
      );
      return makeBaseLottie([ring, star]);
    }

    case 'shield-pulse': {
      const shield = makeShapeLayer(
        1,
        'Shield',
        [
          {
            ty: 'gr',
            it: [
              makePathShape(
                [[0, -68], [56, -42], [46, 24], [0, 68], [-46, 24], [-56, -42]],
                [[0, 0], [0, 0], [0, -16], [0, 0], [0, 16], [0, 0]],
                [[0, 0], [0, 0], [0, 24], [0, 0], [0, -24], [0, 0]],
                true
              ),
              makeTrim(0, 42),
              makeStroke(accent, 6),
              makeFill(accentSoft),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
          {
            ty: 'gr',
            it: [
              makePathShape(
                [[-20, 2], [-4, 18], [26, -16]],
                [[0, 0], [0, 0], [0, 0]],
                [[0, 0], [0, 0], [0, 0]],
                false
              ),
              makeTrim(18, 52),
              makeStroke(ink, 7),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { scaleAnim: [95, 105] }
      );
      return makeBaseLottie([shield]);
    }

    case 'artisan-cup': {
      const cup = makeShapeLayer(1, 'Cup', [
        {
          ty: 'gr',
          it: [
            makePathShape(
              [[-46, -6], [46, -6], [34, 52], [-34, 52]],
              [[0, 0], [0, 0], [0, 0], [0, 0]],
              [[0, 0], [0, 0], [0, 0], [0, 0]],
              true
            ),
            makeTrim(0, 38),
            makeStroke(accent, 6),
            makeFill(accentSoft),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
        {
          ty: 'gr',
          it: [
            makePathShape(
              [[-18, -22], [-10, -44], [-18, -66]],
              [[0, 0], [0, 0], [0, 0]],
              [[0, 0], [0, 0], [0, 0]],
              false
            ),
            makeTrim(14, 54),
            makeStroke(ink, 4),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
        {
          ty: 'gr',
          it: [
            makePathShape(
              [[14, -22], [22, -44], [14, -66]],
              [[0, 0], [0, 0], [0, 0]],
              [[0, 0], [0, 0], [0, 0]],
              false
            ),
            makeTrim(20, 60),
            makeStroke(ink, 4),
            { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
          ],
        },
      ]);
      return makeBaseLottie([cup]);
    }

    case 'ai-neural':
    default: {
      const outer = makeShapeLayer(
        1,
        'OuterPoly',
        [
          {
            ty: 'gr',
            it: [
              { ty: 'sr', sy: 2, pt: { a: 0, k: 6 }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 0 }, or: { a: 0, k: 68 }, os: { a: 0, k: 0 } },
              makeTrim(0, 42),
              makeStroke(accent, 5),
              makeFill(accentSoft),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { rotAnim: [0, 180] }
      );
      const core = makeShapeLayer(
        2,
        'Core',
        [
          {
            ty: 'gr',
            it: [
              { ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [48, 48] } },
              makeStroke(ink, 5),
              { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } },
            ],
          },
        ],
        { scaleAnim: [88, 114] }
      );
      return makeBaseLottie([outer, core]);
    }
  }
}

export function pickLottiePresetForBeat(
  prompt: string,
  beatText: string,
  beatIdx: number
): string {
  const combined = `${prompt} ${beatText}`.toLowerCase();
  let bestId = '';
  let bestScore = 0;

  for (const preset of LOTTIE_PRESETS) {
    let score = 0;
    for (const kw of preset.keywords) {
      if (combined.includes(kw)) score += kw.length >= 5 ? 3 : 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = preset.id;
    }
  }

  if (bestId && bestScore > 0) {
    // Rotate among top related presets on subsequent beats so each scene draws something fresh!
    if (bestId === 'monument-dome' && beatIdx % 3 === 1) return 'globe-route';
    if (bestId === 'monument-dome' && beatIdx % 3 === 2) return 'trophy-star';
    return bestId;
  }

  const pool = LOTTIE_PRESETS.map((p) => p.id);
  const hash = Array.from(combined).reduce((s, c) => s + c.charCodeAt(0), 0);
  return pool[(hash + beatIdx) % pool.length];
}
