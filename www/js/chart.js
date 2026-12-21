/*
  Генератор нот (чарт) под BPM трека и уровень сложности 1–10 звёзд.
  Ноты бывают: tap (нажал) и hold (зажать от начала до конца).
  Только 2 дорожки: 0 — левая, 1 — правая.
*/
const NPS   = [0.9, 1.2, 1.5, 1.8, 2.1, 2.5, 2.9, 3.4, 4.0, 4.7]; // нот в секунду
const HOLD  = [0, 0, 0.06, 0.09, 0.11, 0.14, 0.18, 0.22, 0.26, 0.3]; // шанс длинной ноты
const CHORD = [0, 0, 0, 0, 0, 0, 0.05, 0.1, 0.15, 0.2];              // шанс одновременных нот

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildChart(song, stars, dur) {
  const rng = mulberry32((hashStr(song.id) ^ Math.imul(stars, 2654435761)) >>> 0);
  const beat = 60 / song.bpm;
  const off = song.offset || 0;
  const subdiv = stars <= 2 ? 1 : stars <= 5 ? 2 : 4;   // сетка: доли / восьмые / шестнадцатые
  const grid = beat / subdiv;
  const pBase = Math.min(0.92, NPS[stars - 1] * grid);
  const holdChance = HOLD[stars - 1];
  const chordChance = CHORD[stars - 1];
  const endT = dur - 2.0;
  const first = Math.max(0, Math.ceil((2.0 - off) / grid));
  const free = [-9, -9];   // когда дорожка освободится
  const GAP = 0.06;
  const notes = [];
  let last = -1;

  for (let k = first; ; k++) {
    const t = off + k * grid;
    if (t > endT) break;
    const onBeat = k % subdiv === 0;
    if (rng() > pBase * (onBeat ? 1.3 : 0.8)) continue;

    let lane = last < 0 ? (rng() < 0.5 ? 0 : 1) : (rng() < 0.7 ? 1 - last : last);
    if (t < free[lane] + GAP) {
      lane = 1 - lane;
      if (t < free[lane] + GAP) continue;
    }

    let note;
    if (stars >= 3 && rng() < holdChance) {
      const lens = [beat * 0.5, beat, beat * 1.5, beat * 2];
      let len = lens[Math.floor(rng() * lens.length)];
      len = Math.max(grid, Math.round(len / grid) * grid);
      const end = t + len;
      if (end <= endT) {
        note = { t, lane, end, type: 'hold' };
        free[lane] = end;
      }
    }
    if (!note) {
      note = { t, lane, end: t, type: 'tap' };
      free[lane] = t;
    }
    notes.push(note);
    last = lane;

    if (stars >= 7 && rng() < chordChance) {
      const o = 1 - lane;
      if (t >= free[o] + GAP) {
        notes.push({ t, lane: o, end: t, type: 'tap' });
        free[o] = t;
      }
    }
  }

  notes.sort((a, b) => a.t - b.t);
  return { notes, count: notes.length };
}
