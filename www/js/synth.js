/*
  Генератор простого демо-бита (для треков без аудиофайла).
  Считается один цикл из 16 долей (период аккордов), затем он повторяется.
  Результат — WAV-файл в памяти, который играет через обычный <audio>.
*/
function synthWav(bpm, seconds) {
  const sr = 22050;
  const beat = 60 / bpm;
  const loopN = Math.round(sr * beat * 16);
  const loop = new Float32Array(loopN);
  const chords = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]]; // Am F C G
  const mf = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let seed = 12345;
  const noise = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed / 0x7fffffff) * 2 - 1;
  };

  const padInc = chords.map((ch) => ch.map((m) => mf(m + 12) / sr));
  const padPh = [0, 0, 0];
  let bassEighth = -1, bassInc = 0;
  const half = beat / 2;

  for (let i = 0; i < loopN; i++) {
    const t = i / sr;
    const bi = Math.floor(t / beat);
    const bp = t - bi * beat;
    let v = 0;

    // бочка на каждую долю
    if (bp < 0.35) {
      const ph = 2 * Math.PI * (40 * bp + (80 * (1 - Math.exp(-25 * bp))) / 25);
      v += Math.sin(ph) * Math.exp(-bp * 11) * 0.9;
    }

    // хэт на офбитах
    const ob = (((t - beat / 2) % beat) + beat) % beat;
    if (ob < 0.12) v += noise() * Math.exp(-ob * 45) * 0.18;

    // бас восьмыми
    const chIdx = Math.floor(bi / 4) % 4;
    const ch = chords[chIdx];
    const e = Math.floor(t / half);
    const ep = t - e * half;
    if (e !== bassEighth) {
      bassEighth = e;
      bassInc = mf(ch[e % 3] - 24) / sr;
    }
    const saw = ((i * bassInc) % 1) * 2 - 1;
    v += saw * Math.exp(-ep * 7) * 0.22;

    // пэд аккордом
    let pad = 0;
    for (let k = 0; k < 3; k++) {
      pad += Math.sin(2 * Math.PI * padPh[k]);
      padPh[k] = (padPh[k] + padInc[chIdx][k]) % 1;
    }
    v += pad * 0.035;

    loop[i] = Math.max(-1, Math.min(1, v * 0.9));
  }

  // итоговая дорожка нужной длины: повтор цикла + затухание в конце
  const n = Math.floor(sr * seconds);
  const data = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const fade = Math.min(1, (seconds - t) / 1.5);
    data[i] = loop[i % loopN] * fade * 32767;
  }

  // WAV заголовок
  const buf = new ArrayBuffer(44 + n * 2);
  const dv = new DataView(buf);
  const str = (o, s) => { for (let k = 0; k < s.length; k++) dv.setUint8(o + k, s.charCodeAt(k)); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  str(36, 'data'); dv.setUint32(40, n * 2, true);
  new Int16Array(buf, 44).set(data);
  return buf;
}
