// ================================================================
//  WORD LADDER — PewPlay
//  @bg #2a1e14
//  @accent #e2a33c
//  @files art.js dict.js
//  Il gioco delle parole a scala di Lewis Carroll: da una parola si
//  arriva a un'altra cambiando una lettera alla volta, e ogni gradino
//  dev'essere una parola vera. Tocchi la lettera da cambiare e scegli
//  la nuova. Puzzle sempre risolvibili, con il minimo di passi.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store, lerp } = PP;
  const A = PP.art;
  const GAME_ID = 'word-ladder';
  const D = window.DICT;
  const LENS = [4, 5];
  const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

  let lenIdx = 0, frozen = false;
  let G = null, geo = {}, graphs = {};

  function graph(n, common) {
    const key = n + (common ? 'c' : '');
    if (graphs[key]) return graphs[key];
    const BAN = new Set(['fart', 'farts', 'turd', 'turds', 'piss', 'poop', 'butt', 'butts', 'boob', 'tits', 'sexy', 'nude', 'drug', 'drugs', 'kill', 'kills', 'dead', 'gore', 'slay', 'stab', 'stabs']);
    const words = (common ? D.common : D.core).filter(w => w.length === n && /^[a-z]+$/.test(w) && !BAN.has(w));
    const set = new Set(words), buckets = new Map();
    for (const w of words) for (let i = 0; i < n; i++) { const k = w.slice(0, i) + '_' + w.slice(i + 1); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(w); }
    const nb = w => { const out = []; for (let i = 0; i < n; i++) for (const v of buckets.get(w.slice(0, i) + '_' + w.slice(i + 1)) || []) if (v !== w) out.push(v); return out; };
    return (graphs[key] = { words, set, nb });
  }
  function bfs(g, a, b, maxD = 12) {
    const prev = new Map([[a, null]]); let fr = [a];
    for (let d = 0; d < maxD && fr.length; d++) {
      const nx = [];
      for (const w of fr) for (const v of g.nb(w)) if (!prev.has(v)) { prev.set(v, w); if (v === b) { const p = [v]; let x = w; while (x) { p.push(x); x = prev.get(x); } return p.reverse(); } nx.push(v); }
      fr = nx;
    }
    return null;
  }
  function makePuzzle(n) {
    const gc = graph(n, true), lo = 4, hi = n === 4 ? 6 : 7;
    for (let k = 0; k < 400; k++) {
      const a = PP.pick(gc.words), b = PP.pick(gc.words); if (a === b) continue;
      if ([...a].some((ch, i) => ch === b[i])) continue; // nessuna lettera già al suo posto: più interessante
      const p = bfs(gc, a, b, hi);
      if (p && p.length - 1 >= lo && p.length - 1 <= hi) { const pc = bfs(graph(n, false), a, b, hi); return { a, b, nice: p, par: pc ? pc.length - 1 : p.length - 1 }; }
    }
    return null;
  }
  function newGame() {
    const n = LENS[lenIdx]; let P = null; while (!P) P = makePuzzle(n);
    G = { n, ...P, steps: [P.a], pick: -1, msg: '', msgT: 0, hints: 0, done: false, shake: 0, newIdx: -1, newT: 0, time: 0 };
  }
  function prep() { newGame(); }
  function start() { prep(); store.set('played', store.get('played', 0) + 1); }
  function say(t, c = '#fff', d = 1.3) { G.msg = t; G.msgT = d; G.msgCol = c; }
  const cur = () => G.steps[G.steps.length - 1];

  function change(i, ch) {
    const w = cur(); if (w[i] === ch) { G.pick = -1; return; }
    const nw = w.slice(0, i) + ch + w.slice(i + 1);
    if (!D.has(nw)) { say(`${nw.toUpperCase()} is not a word`, '#ffb0a0'); G.shake = 0.35; sfx.tone(170, 0.15, 'sawtooth', 0.06); return; }
    if (G.steps.includes(nw)) { say('Already on the ladder', '#ffd0a0'); G.shake = 0.3; return; }
    G.steps.push(nw); G.pick = -1; G.newIdx = i; G.newT = 0;
    sfx.noise(0.05, 0.08, 1800); sfx.tone(440 + G.steps.length * 40, 0.07, 'triangle', 0.1);
    if (nw === G.b) win();
  }
  function undo() { if (G.steps.length > 1 && !G.done) { G.steps.pop(); G.pick = -1; sfx.tone(300, 0.05, 'triangle', 0.05); } }
  function hint() {
    if (G.done) return;
    const p = bfs(graph(G.n, true), cur(), G.b) || bfs(graph(G.n, false), cur(), G.b);
    if (!p) { say('Dead end: undo a step', '#ffd0a0'); return; }
    const nx = p[1]; G.hints++;
    for (let i = 0; i < G.n; i++) if (nx[i] !== cur()[i]) { G.pick = i; G.hintCh = nx[i]; G.hintT = 2.5; }
    sfx.tone(700, 0.08, 'triangle', 0.06);
  }
  function win() {
    G.done = true; sfx.win();
    const moves = G.steps.length - 1, stars = moves <= G.par ? 3 : moves <= G.par + 2 ? 2 : 1;
    store.set('solved', store.get('solved', 0) + 1); if (stars === 3) store.set('perfect', store.get('perfect', 0) + 1);
    PP.burst(PP.W / 2, PP.H * 0.4, ['#e2a33c', '#fff3d0', '#9ad06a'], 40, 300, 4, 1, 300);
    PP.game.overDelay = 1200;
    PP.result({ title: stars === 3 ? 'Perfect ladder!' : 'You made it!', score: moves, label: 'steps', record: false,
      stats: [{ label: 'Fewest possible', value: G.par }, { label: 'Stars', value: '★'.repeat(stars) + '☆'.repeat(3 - stars) }, { label: 'Hints', value: G.hints }],
      text: `One short route: ${G.nice.map(w => w.toUpperCase()).join(' → ')}`, buttons: [{ label: 'New ladder', onClick: () => { PP.hideMenu(); PP.state = 'playing'; newGame(); } }] });
  }
  function update(dt) {
    if (!G) return;
    G.msgT -= dt; G.shake = Math.max(0, G.shake - dt); G.newT += dt; if (G.hintT > 0) G.hintT -= dt;
    if (!frozen && !G.done) G.time += dt;
  }

  // ── DISEGNO ─────────────────────────────────────
  function layout() {
    const W = PP.W, H = PP.H, land = W > H * 1.1;
    const kbH = land ? 0 : Math.min(190, H * 0.28), areaW = land ? W * 0.55 : W;
    const ts = Math.min((areaW - 80) / G.n - 8, 64, (H - kbH - (W < 560 ? 164 : 130)) / 8.5);
    const narrow = W < 560;
    geo = { W, H, land, ts, kbH, narrow, cx: land ? areaW / 2 + 10 : W / 2, top: narrow ? 104 : 70, kb: land ? { x: areaW + 10, y: H / 2 - 90, w: W - areaW - 24, h: 180 } : { x: 8, y: H - kbH - 8, w: W - 16, h: kbH } };
    geo.rowH = ts * 1.32;
  }
  function tileSprite(ch, S, kind) {
    return A.sprite(`wl_${ch}_${S}_${kind}`, S, S, (c) => {
      const base = kind === 'target' ? '#c8b89a' : kind === 'new' ? '#f2c46a' : '#e6c48c';
      c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.roundRect(S * 0.04, S * 0.08, S * 0.92, S * 0.9, S * 0.12); c.fill();
      c.save(); c.beginPath(); c.roundRect(S * 0.02, S * 0.02, S * 0.92, S * 0.9, S * 0.12); c.clip();
      c.fillStyle = base; c.fillRect(0, 0, S, S);
      c.fillStyle = A.pat(c, 'wood', { color: base, scale: 0.35, rings: 0.1, warp: 0.5, seed: ch.charCodeAt(0) }); c.globalAlpha = 0.8; c.fillRect(0, 0, S, S); c.globalAlpha = 1;
      const g = c.createLinearGradient(0, 0, 0, S); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(0.15, 'rgba(255,255,255,0)'); g.addColorStop(0.85, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,30,0,.35)'); c.fillStyle = g; c.fillRect(0, 0, S, S);
      c.restore();
      c.font = `800 ${S * 0.54}px Georgia, 'Times New Roman', serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(255,240,210,.6)'; c.fillText(ch.toUpperCase(), S * 0.48 + 1, S * 0.5 + 1.5); c.fillStyle = kind === 'target' ? '#5a4a34' : '#3a2210'; c.fillText(ch.toUpperCase(), S * 0.48, S * 0.5);
    });
  }
  function rung(ctx, y, w, word, kind, pickIdx, newIdx) {
    const { ts, cx } = geo, gap = 8, tot = G.n * (ts + gap) - gap, x0 = cx - tot / 2;
    // piolo di legno della scala dietro le lettere
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x0 - 26, y + ts * 0.34 + 4, tot + 52, ts * 0.26);
    ctx.fillStyle = A.pat(ctx, 'wood', { color: '#8a5a30', scale: 0.5 }); ctx.fillRect(x0 - 28, y + ts * 0.3, tot + 56, ts * 0.26);
    const rects = [];
    [...word].forEach((ch, i) => {
      const x = x0 + i * (ts + gap), S = Math.round(ts), lift = pickIdx === i ? 6 : 0, pop = newIdx === i ? clamp(1 - G.newT * 3, 0, 1) : 0;
      ctx.save(); ctx.translate(x + S / 2, y + S / 2 - lift); ctx.scale(1 + pop * 0.2, 1 + pop * 0.2);
      ctx.drawImage(tileSprite(ch, S, newIdx === i && kind === 'cur' ? 'new' : kind), -S / 2, -S / 2, S, S); ctx.restore();
      if (pickIdx === i) { ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x - 2, y - lift - 2, S + 2, S, S * 0.14); ctx.stroke(); }
      if (kind === 'target' && G.steps.length && cur()[i] === ch) { ctx.fillStyle = 'rgba(90,200,110,.85)'; ctx.beginPath(); ctx.arc(x + S - 8, y + 8, 5, 0, 7); ctx.fill(); }
      rects.push({ x, y, w: S, h: S, i });
    });
    return rects;
  }
  function draw(ctx, W, H) {
    if (!G) prep();
    layout();
    // muro di mattoni con luce calda
    A.drawSprite(ctx, 'wlwall', 0, 0, W, H, (c, w, h) => {
      c.fillStyle = '#5a2e1e'; c.fillRect(0, 0, w, h);
      const r = A.rng(4), bw = 64, bh = 26;
      for (let y = 0, row = 0; y < h; y += bh, row++) for (let x = (row % 2) * -bw / 2; x < w; x += bw) { const t = r(); c.fillStyle = `rgb(${120 + t * 40},${58 + t * 20},${38 + t * 12})`; c.fillRect(x + 2, y + 2, bw - 4, bh - 4); c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(x + 2, y + bh - 6, bw - 4, 4); }
      c.fillStyle = A.pat(c, 'stone', { color: '#8a4a30', scale: 0.5 }); c.globalAlpha = 0.25; c.fillRect(0, 0, w, h); c.globalAlpha = 1;
      const g = c.createRadialGradient(w * 0.45, h * 0.3, 0, w / 2, h / 2, Math.max(w, h) * 0.8); g.addColorStop(0, 'rgba(255,210,150,.18)'); g.addColorStop(1, 'rgba(20,8,0,.6)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    const { ts, cx, rowH } = geo, tot = G.n * (ts + 8) - 8;
    // montanti della scala
    const railTop = geo.top - 10, railBot = geo.land ? H - 20 : geo.kb.y - 10;
    for (const s of [-1, 1]) { const x = cx + s * (tot / 2 + 22); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x - 7 + 4, railTop, 14, railBot - railTop); ctx.fillStyle = A.pat(ctx, 'wood', { color: '#7a4a24', scale: 0.5 }); ctx.fillRect(x - 7, railTop, 14, railBot - railTop); ctx.fillStyle = 'rgba(255,220,170,.2)'; ctx.fillRect(x - 6, railTop, 3, railBot - railTop); }
    // pioli: prima le ultime parole, poi l'obiettivo in fondo
    const maxRows = Math.max(2, Math.floor((railBot - geo.top - rowH * 1.3) / rowH));
    const vis = G.steps.slice(-maxRows), first = G.steps.length - vis.length;
    let y = geo.top;
    if (first > 0) { PP.text(`… ${first} earlier step${first > 1 ? 's' : ''}`, cx, y - 2, 11, 'rgba(255,230,200,.7)', 'center', 750); y += 12; }
    G.rects = [];
    vis.forEach((w, k) => {
      const isCur = first + k === G.steps.length - 1, sh = isCur && G.shake > 0 ? Math.sin(G.shake * 60) * 6 * G.shake : 0;
      ctx.save(); ctx.translate(sh, 0);
      const r = rung(ctx, y, 0, w, isCur && !G.done ? 'cur' : 'past', isCur ? G.pick : -1, isCur ? G.newIdx : -1);
      ctx.restore();
      if (isCur) G.rects = r;
      y += rowH;
    });
    if (!G.done) { ctx.strokeStyle = 'rgba(255,230,190,.35)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, y - 4); ctx.lineTo(cx, railBot - rowH - 6); ctx.stroke(); ctx.setLineDash([]); rung(ctx, railBot - rowH, 0, G.b, 'target', -1, -1); if (cx - tot / 2 - 50 > 30) PP.text('GOAL', cx - tot / 2 - 50, railBot - rowH + ts / 2, 11, '#ffe8b0', 'right', 900); }
    // tastiera di lettere
    const kb = geo.kb; G.keys = [];
    if (G.pick >= 0 && !G.done) {
      A.panel(ctx, kb.x, kb.y, kb.w, kb.h, 14, '#2a1a10', { depth: 3 });
      const kw = (kb.w - 16) / 10, kh = (kb.h - 24) / 3;
      KEYS.forEach((row, r) => [...row].forEach((ch, i) => {
        const x = kb.x + 8 + (10 - row.length) * kw / 2 + i * kw, y2 = kb.y + 12 + r * kh, cand = cur().slice(0, G.pick) + ch + cur().slice(G.pick + 1);
        const isHint = G.hintT > 0 && G.hintCh === ch, same = cur()[G.pick] === ch;
        const col = isHint ? '#9ad06a' : same ? '#6a5a48' : '#e6d2a8';
        ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.roundRect(x + 2, y2 + 4, kw - 4, kh - 6, 6); ctx.fill();
        ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x + 2, y2 + 1, kw - 4, kh - 6, 6); ctx.fill();
        PP.text(ch.toUpperCase(), x + kw / 2, y2 + kh / 2 - 2, Math.min(20, kh * 0.45), '#2a1a0c', 'center', 900);
        G.keys.push({ x: x + 2, y: y2, w: kw - 4, h: kh, ch }); void cand;
      }));
    } else if (!G.done) PP.text('Tap a letter to change it', geo.land ? kb.x + kb.w / 2 : W / 2, geo.land ? H / 2 : kb.y + kb.h / 2, 15, 'rgba(255,230,200,.85)', 'center', 850);
    // barra in alto
    PP.text(`${G.a.toUpperCase()} → ${G.b.toUpperCase()}`, 14, 26, 16, '#ffe8b0', 'left', 900);
    PP.text(`Steps ${G.steps.length - 1} · best ${G.par}`, 14, 44, 11, 'rgba(255,230,200,.7)', 'left', 750);
    const bx = geo.narrow ? 14 : W / 2 - 110, by = geo.narrow ? 56 : 12;
    G.btns = [{ ...A.button(ctx, bx, by, 100, 34, '↶ Undo', { size: 12, disabled: G.steps.length < 2 }), a: 'undo' }, { ...A.button(ctx, bx + 108, by, 100, 34, 'Hint', { size: 12 }), a: 'hint' }];
    if (G.msgT > 0) { ctx.globalAlpha = clamp(G.msgT * 2, 0, 1); A.panel(ctx, cx - 150, H * 0.5 - 24, 300, 48, 12, '#2a1a10', { depth: 3 }); PP.text(G.msg, cx, H * 0.5, 16, G.msgCol, 'center', 900); ctx.globalAlpha = 1; }
  }

  // ── INPUT ───────────────────────────────────────
  function pointerDown(p) {
    if (!G || G.done || frozen) return;
    for (const b of G.btns || []) if (A.hit(p, b)) return b.a === 'undo' ? undo() : hint();
    for (const k of G.keys || []) if (A.hit(p, k)) return change(G.pick, k.ch);
    for (const r of G.rects || []) if (A.hit(p, r)) { G.pick = G.pick === r.i ? -1 : r.i; sfx.noise(0.03, 0.05, 2500); return; }
    G.pick = -1;
  }
  function keyDown(code) {
    if (!G || G.done) return;
    if (code === 'ArrowLeft') G.pick = Math.max(0, (G.pick < 0 ? 0 : G.pick) - 1);
    if (code === 'ArrowRight') G.pick = Math.min(G.n - 1, G.pick + 1);
    if (/^Digit[1-5]$/.test(code)) G.pick = Math.min(G.n - 1, +code.slice(5) - 1);
    if (/^Key[A-Z]$/.test(code) && G.pick >= 0) change(G.pick, code.slice(3).toLowerCase());
    if (code === 'Backspace') undo();
    if (code === 'Escape') G.pick = -1;
  }

  function demo(n) {
    lenIdx = n === 2 ? 1 : 0; start(); frozen = true;
    const cut = [0, 2, 3, 1][n];
    G.steps = G.nice.slice(0, Math.min(cut + 1, G.nice.length - 1));
    if (n === 1) { const nx = G.nice[G.steps.length]; for (let i = 0; i < G.n; i++) if (nx[i] !== cur()[i]) G.pick = i; G.newIdx = -1; }
    if (n === 3) { G.pick = 1; G.hintT = 99; G.hintCh = 'a'; }
  }
  function icon(c, S) {
    c.fillStyle = '#6a3424'; c.fillRect(0, 0, S, S);
    const ts = Math.round(S * 0.2);
    ['cold', 'cord', 'card', 'ward'].forEach((w, r) => { c.fillStyle = '#8a5a30'; c.fillRect(S * 0.05, S * 0.08 + r * S * 0.23 + ts * 0.3, S * 0.9, ts * 0.25); [...w].forEach((ch, i) => c.drawImage(tileSprite(ch, ts, r === 3 ? 'target' : 'cur'), S * 0.08 + i * (ts + S * 0.02), S * 0.06 + r * S * 0.23, ts, ts)); });
  }

  PP.run({
    id: GAME_ID,
    title: 'Word Ladder',
    intro: 'Climb from the top word to the goal by changing one letter at a time.\nEvery rung of the ladder has to be a real word.',
    stats: () => [{ label: 'Ladders', value: store.get('solved', 0), hi: true }, { label: 'Perfect', value: store.get('perfect', 0) }],
    choices: () => [{ label: 'Words', style: 'cards', value: lenIdx, onChange: i => { lenIdx = i; PP.showMain(); }, options: [{ label: '4 letters', desc: 'COLD → WARM in a few steps' }, { label: '5 letters', desc: 'Longer words, longer ladders' }] }],
    playLabel: 'New ladder',
    pauseText: () => `${G.a.toUpperCase()} → ${G.b.toUpperCase()}`,
    init() { lenIdx = store.get('len', 0); },
    start() { frozen = false; store.set('len', lenIdx); start(); },
    update, draw, pointerDown, keyDown, demo, icon,
  });
})();
