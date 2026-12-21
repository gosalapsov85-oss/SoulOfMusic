(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const canvas = $('#game');
  const ctx = canvas.getContext('2d');
  const audio = new Audio();
  audio.preload = 'auto';

  // Окна попадания (сек.)
  const WIN = { perfect: 0.045, great: 0.09, good: 0.14 };
  const RANK = { perfect: 0, great: 1, good: 2, miss: 3 };
  const WEIGHT = { perfect: 1, great: 0.7, good: 0.4, miss: 0 };
  const POINTS = { perfect: 300, great: 200, good: 100 };
  const JCOL = { perfect: '#ffe66d', great: '#7df9ff', good: '#b5ff8a', miss: '#ff5c7a' };
  const JTXT = { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', miss: 'MISS' };
  const LANE = [
    { a: '#3ef0ff', b: '#7b6bff', rgb: '62,240,255' },   // левая — холодная
    { a: '#ff5fd2', b: '#ffb35c', rgb: '255,95,210' },   // правая — тёплая
  ];
  const KEYS = { KeyA: 0, ArrowLeft: 0, KeyF: 0, KeyD: 1, ArrowRight: 1, KeyJ: 1, KeyK: 1 };
  const LEVEL_NAMES = ['Новичок', 'Легко', 'Нормально', 'Нормально+', 'Средне',
    'Средне+', 'Сложно', 'Очень сложно', 'Экстрим', 'Безумие'];

  const prefs = { offset: Number(localStorage.getItem('som_offset')) || 0 };
  const L = { cx: [0, 0], laneW: 0, judgeY: 0, pxPerSec: 0 };
  let W = 0, H = 0, DPR = 1;

  const S = {
    state: 'menu',            // menu | loading | play | pause | results
    song: null, stars: 5,
    selected: 0, selStars: 5,
    chart: null, dur: 0, lead: 1.2, cursor: 0,
    score: 0, scoreFrac: 0, combo: 0, maxCombo: 0,
    ptrs: new Map(),          // id касания/клавиши -> зажатая длинная нота
    parts: [], pops: [], press: [0, 0], comboPulse: 0,
    orbs: [],
  };
  for (let i = 0; i < 36; i++) {
    S.orbs.push({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 3,
      s: 0.3 + Math.random(), h: Math.random() * 80 - 40, a: Math.random() * 0.25 });
  }

  const clock = () => audio.currentTime - prefs.offset / 1000;
  const judge = (d) => (d <= WIN.perfect ? 'perfect' : d <= WIN.great ? 'great' : d <= WIN.good ? 'good' : null);
  const worse = (a, b) => (!a ? b : RANK[a] >= RANK[b] ? a : b);
  const mult = () => Math.min(4, 1 + Math.floor(S.combo / 10) * 0.5);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (n) => Math.round(n).toLocaleString('ru-RU');
  const rr = (x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function setState(st) {
    S.state = st;
    document.body.dataset.state = st;
  }

  function showOverlay(id) {
    document.querySelectorAll('.overlay').forEach((o) => o.classList.toggle('show', o.id === id));
  }

  function setScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
    setState('menu');
    showOverlay(null);
    if (id === 'songs') renderSongs();
    if (id === 'settings') renderSettings();
  }

  // ---------- Раскладка ----------
  function layout() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    L.laneW = Math.min(W * 0.34, 200);
    L.cx = W >= 900 ? [W / 2 - 220, W / 2 + 220] : [W * 0.27, W * 0.73];
    L.judgeY = H * 0.8;
    L.pxPerSec = (L.judgeY + 60) / S.lead;
  }

  // ---------- Загрузка и старт ----------
  const urlCache = {};
  function songURL(song) {
    if (song.file) return song.file;
    if (!urlCache[song.id]) {
      const wav = synthWav(song.bpm, song.duration || 90);
      urlCache[song.id] = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
    }
    return urlCache[song.id];
  }

  function loadAudio(src) {
    return new Promise((resolve, reject) => {
      audio.pause();
      const ok = () => { cleanup(); resolve(); };
      const bad = () => { cleanup(); reject(new Error('Не удалось загрузить музыку. Проверь файл трека.')); };
      function cleanup() {
        audio.removeEventListener('canplay', ok);
        audio.removeEventListener('error', bad);
        clearTimeout(timer);
      }
      const timer = setTimeout(bad, 10000);
      audio.addEventListener('canplay', ok);
      audio.addEventListener('error', bad);
      audio.src = src;
      audio.load();
    });
  }

  async function startSong(song, stars) {
    setState('loading');
    showOverlay('loading');
    try {
      await loadAudio(songURL(song));
    } catch (e) {
      setState('menu');
      showOverlay(null);
      toast(e.message);
      return;
    }
    S.song = song;
    S.stars = stars;
    S.dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (song.duration || 90);
    S.chart = buildChart(song, stars, S.dur);
    S.lead = 1.6 - 0.065 * (stars - 1);
    S.cursor = 0; S.score = 0; S.scoreFrac = 0; S.combo = 0; S.maxCombo = 0;
    S.parts = []; S.pops = []; S.ptrs.clear(); S.comboPulse = 0;
    layout();
    showOverlay(null);
    setState('play');
    audio.currentTime = 0;
    audio.play().catch(() => {
      pauseGame();
      toast('Нажми «Продолжить», чтобы включить музыку');
    });
  }

  function pauseGame() {
    if (S.state !== 'play') return;
    for (const [id, n] of [...S.ptrs]) {
      S.ptrs.delete(id);
      releaseNote(n, clock());
    }
    audio.pause();
    setState('pause');
    showOverlay('pause');
  }

  function resumeGame() {
    if (S.state !== 'pause') return;
    setState('play');
    showOverlay(null);
    audio.play().catch(() => {});
  }

  function togglePause() {
    if (S.state === 'play') pauseGame();
    else if (S.state === 'pause') resumeGame();
  }

  function quitToSongs() {
    audio.pause();
    S.ptrs.clear();
    setScreen('songs');
  }

  // ---------- Эффекты ----------
  function popup(text, color, lane) {
    S.pops.push({ text, color, x: L.cx[lane], y: L.judgeY - 70, life: 0.7, max: 0.7 });
  }

  function burst(lane, n) {
    for (let i = 0; i < n; i++) {
      S.parts.push({
        x: L.cx[lane] + (Math.random() - 0.5) * L.laneW * 0.6,
        y: L.judgeY,
        vx: (Math.random() - 0.5) * 280,
        vy: -(120 + Math.random() * 260),
        life: 0.5 + Math.random() * 0.5,
        col: LANE[lane].a,
        s: 2 + Math.random() * 3,
      });
    }
  }

  // ---------- Комбо и очки ----------
  function addJudge(grade, lane) {
    if (grade === 'miss') {
      S.combo = 0;
    } else {
      S.combo++;
      S.maxCombo = Math.max(S.maxCombo, S.combo);
      S.comboPulse = 1;
      S.score += Math.round(POINTS[grade] * mult());
      burst(lane, grade === 'perfect' ? 18 : 10);
    }
    popup(JTXT[grade], JCOL[grade], lane);
  }

  // ---------- Ввод ----------
  function pressLane(lane, id) {
    const t = clock();
    S.press[lane] = 1;
    const notes = S.chart.notes;
    let best = null, bd = Infinity;
    for (let i = S.cursor; i < notes.length; i++) {
      const n = notes[i];
      if (n.t > t + WIN.good) break;
      if (n.resolved || n.state !== 0 || n.lane !== lane) continue;
      const d = Math.abs(n.t - t);
      if (d < bd) { bd = d; best = n; }
    }
    if (!best || bd > WIN.good) return;   // промах мимо — без штрафа

    const g = judge(bd);
    best.grade = g;
    if (best.type === 'hold') {
      best.state = 1;
      S.ptrs.set(id, best);
    } else {
      best.state = 2;
      best.resolved = true;
    }
    addJudge(g, lane);
  }

  function releaseNote(n, t) {
    if (n.resolved) return;
    n.resolved = true;
    n.state = 2;
    const dt = t - n.end;
    if (dt < -WIN.good) {
      n.grade = worse(n.grade, 'miss');
      S.combo = 0;
      popup(JTXT.miss, JCOL.miss, n.lane);
    } else {
      const g = judge(Math.abs(dt)) || 'good';
      n.grade = worse(n.grade, g);
      S.score += Math.round(POINTS[g] * 0.5 * mult());
      burst(n.lane, 8);
    }
  }

  function releasePtr(id) {
    const n = S.ptrs.get(id);
    if (!n) return;
    S.ptrs.delete(id);
    releaseNote(n, clock());
  }

  window.addEventListener('pointerdown', (e) => {
    if (S.state !== 'play') return;
    if (e.target.closest && e.target.closest('button')) return;
    e.preventDefault();
    const lane = e.clientX < W / 2 ? 0 : 1;
    pressLane(lane, 'p' + e.pointerId);
  }, { passive: false });
  window.addEventListener('pointerup', (e) => releasePtr('p' + e.pointerId));
  window.addEventListener('pointercancel', (e) => releasePtr('p' + e.pointerId));

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') { togglePause(); return; }
    if (S.state !== 'play' || !(e.code in KEYS) || e.repeat) return;
    e.preventDefault();
    pressLane(KEYS[e.code], 'k' + e.code);
  });
  window.addEventListener('keyup', (e) => {
    if (e.code in KEYS) releasePtr('k' + e.code);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

  // ---------- Обновление ----------
  function update(t, dt) {
    // зажатые длинные ноты: очки за удержание и авто-завершение на конце
    for (const [id, n] of S.ptrs) {
      if (t >= n.end) {
        n.resolved = true;
        n.state = 2;
        S.ptrs.delete(id);
        S.score += Math.round(POINTS.perfect * 0.5 * mult());
        burst(n.lane, 10);
      } else {
        S.scoreFrac += dt * 60 * mult();
      }
    }
    if (S.scoreFrac >= 1) {
      const k = Math.floor(S.scoreFrac);
      S.score += k;
      S.scoreFrac -= k;
    }

    // пропущенные ноты
    const notes = S.chart.notes;
    while (S.cursor < notes.length && notes[S.cursor].resolved) S.cursor++;
    for (let j = S.cursor; j < notes.length; j++) {
      const n = notes[j];
      if (n.t > t - WIN.good) break;
      if (!n.resolved && n.state === 0) {
        n.resolved = true;
        n.state = 2;
        n.grade = 'miss';
        addJudge('miss', n.lane);
      }
    }

    for (const p of S.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; }
    S.parts = S.parts.filter((p) => p.life > 0);
    for (const p of S.pops) { p.life -= dt; p.y -= 38 * dt; }
    S.pops = S.pops.filter((p) => p.life > 0);
    S.press[0] = Math.max(0, S.press[0] - dt * 5);
    S.press[1] = Math.max(0, S.press[1] - dt * 5);
    S.comboPulse = Math.max(0, S.comboPulse - dt * 3.5);

    if (t >= S.dur - 0.05 || audio.ended) finish();
  }

  function finish() {
    if (S.state !== 'play' && S.state !== 'pause') return;
    audio.pause();
    S.ptrs.clear();
    for (const n of S.chart.notes) {
      if (!n.resolved) { n.resolved = true; n.grade = 'miss'; }
    }
    const counts = { perfect: 0, great: 0, good: 0, miss: 0 };
    let w = 0;
    for (const n of S.chart.notes) {
      const g = n.grade || 'miss';
      counts[g]++;
      w += WEIGHT[g];
    }
    const total = S.chart.notes.length || 1;
    const acc = (w / total) * 100;
    const letter = acc >= 97 ? 'S' : acc >= 90 ? 'A' : acc >= 80 ? 'B' : acc >= 65 ? 'C' : 'D';
    const key = `som_best_${S.song.id}_${S.stars}`;
    const prev = Number(localStorage.getItem(key)) || 0;
    const record = S.score > prev;
    if (record) localStorage.setItem(key, String(S.score));

    $('#resultsCard').innerHTML = `
      <div class="res-title">${esc(S.song.title)} · ${'★'.repeat(S.stars)}</div>
      <div class="grade">${letter}</div>
      <div class="res-score">${fmt(S.score)}</div>
      ${record ? '<div class="record">НОВЫЙ РЕКОРД!</div>' : ''}
      <div class="stats">
        <div><b>${fmt(S.maxCombo)}</b>макс. комбо</div>
        <div><b>${acc.toFixed(1)}%</b>точность</div>
        <div><b style="color:${JCOL.perfect}">${counts.perfect}</b>PERFECT</div>
        <div><b style="color:${JCOL.great}">${counts.great}</b>GREAT</div>
        <div><b style="color:${JCOL.good}">${counts.good}</b>GOOD</div>
        <div><b style="color:${JCOL.miss}">${counts.miss}</b>MISS</div>
      </div>
      <button class="btn big" data-act="restart">ЕЩЁ РАЗ</button>
      <button class="btn ghost" data-act="songs">К ТРЕКАМ</button>`;
    setState('results');
    showOverlay('results');
  }

  // ---------- Отрисовка ----------
  const yAt = (t, time) => L.judgeY - (t - time) * L.pxPerSec;

  function drawBg(time, inGame) {
    const hue = S.song ? S.song.hue : 275;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `hsl(${hue},55%,7%)`);
    g.addColorStop(1, `hsl(${hue + 50},70%,15%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    let pulse = 0;
    if (inGame && S.song) {
      const beat = 60 / S.song.bpm;
      const ph = ((((time - (S.song.offset || 0)) / beat) % 1) + 1) % 1;
      pulse = Math.exp(-ph * 5);
    }
    const rg = ctx.createRadialGradient(W / 2, H * 0.55, 0, W / 2, H * 0.55, Math.max(W, H) * 0.6);
    rg.addColorStop(0, `hsla(${hue + 30},100%,65%,${0.1 + 0.2 * pulse})`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    const now = performance.now() / 1000;
    for (const o of S.orbs) {
      const x = (((o.x + now * o.s * 0.02) % 1) + 1) % 1 * W;
      const y = (((o.y - now * o.s * 0.03) % 1) + 1) % 1 * H;
      ctx.fillStyle = `hsla(${hue + o.h},90%,70%,${0.12 + o.a})`;
      ctx.beginPath();
      ctx.arc(x, y, o.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawLanes() {
    for (let i = 0; i < 2; i++) {
      const c = LANE[i];
      const x = L.cx[i] - L.laneW / 2;
      const p = S.press[i];
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(255,255,255,0.01)');
      g.addColorStop(1, `rgba(${c.rgb},${0.1 + 0.25 * p})`);
      ctx.fillStyle = g;
      rr(x, 0, L.laneW, H, 18);
      ctx.fill();
      ctx.strokeStyle = `rgba(${c.rgb},${0.22 + 0.4 * p})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawNote(n, time) {
    const c = LANE[n.lane];
    const cx = L.cx[n.lane];
    const w = L.laneW * 0.8;
    if (n.type === 'tap') {
      const y = yAt(n.t, time);
      if (y < -40 || y > H + 40) return;
      drawCap(cx, y, w, c, 22, 1);
      return;
    }
    const held = n.state === 1;
    const yHead = held ? L.judgeY : yAt(n.t, time);
    const yTail = yAt(n.end, time);
    if (yTail > H + 40 || yHead < -40) return;
    const bw = w * 0.6;
    const g = ctx.createLinearGradient(0, yTail, 0, yHead);
    g.addColorStop(0, `rgba(${c.rgb},0.25)`);
    g.addColorStop(1, `rgba(${c.rgb},${held ? 0.75 : 0.5})`);
    ctx.fillStyle = g;
    rr(cx - bw / 2, yTail, bw, Math.max(0, yHead - yTail), 10);
    ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${held ? 0.7 : 0.4})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawCap(cx, yTail, w * 0.7, c, 12, 0.7);
    drawCap(cx, yHead, w, c, 22, held ? 1 : 1);
  }

  function drawCap(cx, y, w, c, h, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    g.addColorStop(0, c.a);
    g.addColorStop(1, c.b);
    ctx.fillStyle = g;
    ctx.shadowColor = `rgba(${c.rgb},0.9)`;
    ctx.shadowBlur = 16;
    rr(cx - w / 2, y - h / 2, w, h, h / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    rr(cx - w / 2 + 8, y - h / 2 + 3, w - 16, Math.max(2, h * 0.18), 3);
    ctx.fill();
    ctx.restore();
  }

  function drawNotes(time) {
    const notes = S.chart.notes;
    const lim = time + S.lead + 0.3;
    for (let i = S.cursor; i < notes.length; i++) {
      const n = notes[i];
      if (n.t > lim) break;
      if (n.resolved) continue;
      drawNote(n, time);
    }
  }

  function drawJudge(time) {
    const y = L.judgeY;
    const g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(62,240,255,0)');
    g.addColorStop(0.25, 'rgba(62,240,255,0.9)');
    g.addColorStop(0.75, 'rgba(255,95,210,0.9)');
    g.addColorStop(1, 'rgba(255,95,210,0)');
    ctx.save();
    ctx.strokeStyle = g;
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(255,255,255,0.8)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < 2; i++) {
      const c = LANE[i];
      const p = S.press[i];
      const r = L.laneW * 0.42;
      ctx.save();
      ctx.strokeStyle = `rgba(${c.rgb},${0.55 + 0.45 * p})`;
      ctx.lineWidth = 3 + 3 * p;
      ctx.shadowColor = `rgba(${c.rgb},1)`;
      ctx.shadowBlur = 14 + 20 * p;
      ctx.beginPath();
      ctx.arc(L.cx[i], y, r * (1 + 0.08 * p), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawFx() {
    for (const p of S.parts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of S.pops) {
      const k = p.life / p.max;
      const size = Math.round(Math.min(34, W * 0.055) * (1 + (1 - k) * 0.25));
      ctx.globalAlpha = Math.min(1, k * 2.2);
      ctx.font = `900 ${size}px system-ui, sans-serif`;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 14;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  function drawHUD(time) {
    // прогресс песни
    const prog = Math.max(0, Math.min(1, time / S.dur));
    const pg = ctx.createLinearGradient(0, 0, W, 0);
    pg.addColorStop(0, '#3ef0ff');
    pg.addColorStop(1, '#ff5fd2');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, W * prog, 4);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText(S.song.title + ' — ' + S.song.artist, 16, 26);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd76a';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText('★'.repeat(S.stars), W - 64, 26);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(Math.min(38, W * 0.075))}px system-ui, sans-serif`;
    ctx.shadowColor = 'rgba(123,107,255,0.9)';
    ctx.shadowBlur = 16;
    ctx.fillText(fmt(S.score), W / 2, 58);
    ctx.shadowBlur = 0;

    if (S.combo >= 2) {
      const size = Math.round(Math.min(64, W * 0.12) + S.comboPulse * 14);
      const cy = H * 0.34;
      const g = ctx.createLinearGradient(0, cy - size / 2, 0, cy + size / 2);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#ff9ff0');
      ctx.fillStyle = g;
      ctx.shadowColor = 'rgba(255,95,210,0.9)';
      ctx.shadowBlur = 24;
      ctx.font = `900 ${size}px system-ui, sans-serif`;
      ctx.fillText(String(S.combo), W / 2, cy);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.font = '800 14px system-ui, sans-serif';
      const m = mult();
      ctx.fillText('COMBO' + (m > 1 ? '  ×' + m.toFixed(1) : ''), W / 2, cy + size / 2 + 12);
    }
  }

  // ---------- Главный цикл ----------
  let lastNow = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    const inGame = S.state === 'play' || S.state === 'pause' || S.state === 'results';
    const time = inGame && S.chart ? clock() : 0;
    if (S.state === 'play' && S.chart) update(time, dt);

    ctx.clearRect(0, 0, W, H);
    drawBg(time, inGame && !!S.chart);
    if (inGame && S.chart) {
      drawLanes();
      drawNotes(time);
      drawJudge(time);
      drawFx();
      drawHUD(time);
    }
    requestAnimationFrame(frame);
  }

  // ---------- Меню ----------
  function renderSongs() {
    $('#songList').innerHTML = SONGS.map((s, i) => `
      <button class="card${i === S.selected ? ' sel' : ''}" data-i="${i}">
        <span class="dot" style="background:hsl(${s.hue},95%,65%);color:hsl(${s.hue},95%,65%)"></span>
        <span class="meta"><b>${esc(s.title)}</b><small>${esc(s.artist)}</small></span>
        <span class="tag2">${s.file ? '' : 'ДЕМО · '}${s.bpm} BPM</span>
      </button>`).join('');
    renderPicker();
  }

  function renderPicker() {
    const s = SONGS[S.selected];
    document.querySelectorAll('.lvl').forEach((b) => b.classList.toggle('on', Number(b.dataset.lv) === S.selStars));
    $('#lvlName').innerHTML = `${'★'.repeat(S.selStars)} <span style="opacity:.7">${LEVEL_NAMES[S.selStars - 1]}</span>`;
    const best = Number(localStorage.getItem(`som_best_${s.id}_${S.selStars}`)) || 0;
    $('#best').textContent = best ? `Рекорд: ${fmt(best)}` : 'Рекорда пока нет';
  }

  function renderSettings() {
    const r = $('#offset');
    r.value = prefs.offset;
    $('#offsetVal').textContent = `${prefs.offset} мс`;
  }

  function buildLevels() {
    const box = $('#levels');
    for (let n = 1; n <= 10; n++) {
      const b = document.createElement('button');
      b.className = 'lvl';
      b.dataset.lv = n;
      b.innerHTML = `${n}<small>★</small>`;
      box.appendChild(b);
    }
  }

  function handleAct(a) {
    switch (a) {
      case 'pause': pauseGame(); break;
      case 'resume': resumeGame(); break;
      case 'restart': if (S.song) startSong(S.song, S.stars); break;
      case 'songs': quitToSongs(); break;
    }
  }

  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) { setScreen(go.dataset.go); return; }
    const act = e.target.closest('[data-act]');
    if (act) { handleAct(act.dataset.act); }
  });

  function init() {
    buildLevels();
    $('#songList').addEventListener('click', (e) => {
      const c = e.target.closest('.card');
      if (!c) return;
      S.selected = Number(c.dataset.i);
      renderSongs();
    });
    $('#levels').addEventListener('click', (e) => {
      const b = e.target.closest('.lvl');
      if (!b) return;
      S.selStars = Number(b.dataset.lv);
      renderPicker();
    });
    $('#startBtn').addEventListener('click', () => startSong(SONGS[S.selected], S.selStars));
    $('#offset').addEventListener('input', (e) => {
      prefs.offset = Number(e.target.value);
      localStorage.setItem('som_offset', String(prefs.offset));
      renderSettings();
    });
    window.addEventListener('resize', layout);
    layout();
    renderSongs();
    requestAnimationFrame(frame);
  }

  init();
})();
