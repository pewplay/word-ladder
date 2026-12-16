// ================================================================
//  WORD LADDER — PewPlay
//  Lewis Carroll's word ladder: turn one word into another by
//  changing a single letter at a time, and every rung has to be
//  a real word. Tap the letter to change, then pick the new one.
//  Puzzles are always solvable through common words, and the
//  game knows the fewest steps possible (par).
//  Zero-bar HUD: mode top-left, start/steps/goal big top-centre,
//  red fullscreen + pause/sound top-right (also in the menu).
//  Single player, so no ping.
//  Word list: dict.js, the PewPlay word list (tools/pezzi).
// ================================================================
(function () {
  'use strict';
  const GAME_ID = 'word-ladder';
  const D = window.DICT;
  const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  // Parole da non proporre mai come inizio/arrivo né nei percorsi
  // suggeriti (restano comunque accettate se il giocatore le scrive
  // e sono nel dizionario: qui contano solo generazione e hint).
  const BAN = new Set(['fart', 'farts', 'turd', 'turds', 'piss', 'poop', 'butt', 'butts', 'boob', 'tits', 'sexy', 'nude', 'drug', 'drugs', 'kill', 'kills', 'dead', 'gore', 'slay', 'stab', 'stabs']);
  const $ = id => document.getElementById(id);
  const els = {
    start: $('start'), play: $('play'), overlay: $('overlay'),
    sbStart: $('sb-start'), sbGoal: $('sb-goal'), sbSteps: $('sb-steps'), stepsLine: $('steps-line'),
    hudMode: $('hud-mode'), hudModeName: $('hud-mode-name'), scoreboard: $('scoreboard'),
    ladder: $('ladder'),
    msg: $('msg'), kb: $('kb'), kbHint: $('kb-hint'),
    btnUndo: $('btn-undo'), btnHint: $('btn-hint'), btnSound: $('btn-sound'),
    record: $('record'), ovTitle: $('ov-title'), ovText: $('ov-text'),
    ovPrimary: $('ov-primary'), ovExtra: $('ov-extra'), ovSecondary: $('ov-secondary'),
  };

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(GAME_ID + ':' + key); return v === null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(GAME_ID + ':' + key, JSON.stringify(value)); } catch (e) { /* storage pieno o bloccato */ } },
  };

  // ── Suoni da codice (WebAudio, parte solo dopo un gesto) ───────
  let ac = null, muted = store.get('muted', false);
  function tone(freq, dur, type, vol, delay) {
    if (muted) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime + (delay || 0);
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ac.destination);
      o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { /* niente audio */ }
  }
  const sfx = {
    pick: () => tone(620, 0.05, 'triangle', 0.04),
    step: n => { tone(440 + n * 40, 0.09, 'triangle', 0.09); tone(660 + n * 40, 0.07, 'sine', 0.05, 0.04); },
    bad: () => tone(170, 0.16, 'sawtooth', 0.05),
    undo: () => tone(300, 0.06, 'triangle', 0.05),
    hint: () => tone(700, 0.09, 'triangle', 0.06),
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.32, 'triangle', 0.11, i * 0.09)),
  };
  function paintSound() {
    els.btnSound.setAttribute('aria-pressed', String(!muted));
    els.btnSound.setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
  }

  // ── Grafo delle parole (una lettera di differenza) ─────────────
  const graphs = {};
  function graph(n, common) {
    const key = n + (common ? 'c' : '');
    if (graphs[key]) return graphs[key];
    const words = (common ? D.common : D.core)
      .filter(w => w.length === n && /^[a-z]+$/.test(w) && !BAN.has(w));
    const buckets = new Map();
    for (const w of words) for (let i = 0; i < n; i++) {
      const k = w.slice(0, i) + '_' + w.slice(i + 1);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(w);
    }
    const nb = w => {
      const out = [];
      for (let i = 0; i < n; i++)
        for (const v of buckets.get(w.slice(0, i) + '_' + w.slice(i + 1)) || [])
          if (v !== w) out.push(v);
      return out;
    };
    return (graphs[key] = { words, nb });
  }
  // BFS da una parola: distanze e predecessori entro maxD passi.
  function bfsAll(g, a, maxD) {
    const prev = new Map([[a, null]]), dist = new Map([[a, 0]]);
    let fr = [a];
    for (let d = 0; d < maxD && fr.length; d++) {
      const nx = [];
      for (const w of fr) for (const v of g.nb(w)) if (!prev.has(v)) {
        prev.set(v, w); dist.set(v, d + 1); nx.push(v);
      }
      fr = nx;
    }
    return { prev, dist };
  }
  function pathTo(prev, b) {
    const p = [b]; let x = prev.get(b);
    while (x) { p.push(x); x = prev.get(x); }
    return p.reverse();
  }
  function shortest(n, common, a, b) {
    const { prev, dist } = bfsAll(graph(n, common), a, 12);
    return dist.has(b) ? pathTo(prev, b) : null;
  }

  // Puzzle: partenza e arrivo sono parole comuni, collegate da un
  // percorso di sole parole comuni di 4-6 passi (4 lettere) o 4-7
  // (5 lettere), senza lettere già al posto giusto. Si parte da una
  // parola comune a caso e si sceglie l'arrivo tra quelli a distanza
  // giusta nella BFS: con la lista PewPlay il grafo comune da 5
  // lettere è spezzato (componente più grande ~1/3 delle parole) e
  // scegliere due parole a caso falliva spesso; così invece quasi
  // ogni tentativo riesce. Il par è il minimo sul dizionario intero.
  function makePuzzle(n) {
    const gc = graph(n, true), lo = 4, hi = n === 4 ? 6 : 7;
    for (let phase = 0; phase < 3; phase++) {
      for (let k = 0; k < 80; k++) {
        const a = gc.words[Math.floor(Math.random() * gc.words.length)];
        const { prev, dist } = bfsAll(gc, a, hi);
        const cands = [...dist]
          .filter(([b, d]) => d >= lo && (phase > 0 || ![...a].some((ch, i) => ch === b[i])))
          .map(([b]) => b);
        if (!cands.length) continue;
        const b = cands[Math.floor(Math.random() * cands.length)];
        const nice = pathTo(prev, b);
        const pc = bfsAll(graph(n, false), a, hi);
        return { a, b, nice, par: pc.dist.has(b) ? pc.dist.get(b) : nice.length - 1 };
      }
    }
    return null; // non dovrebbe succedere: il chiamante riprova
  }

  let lenIdx = store.get('len', 0) === 1 ? 1 : 0;
  let G = null, playing = false, overlayKind = null;
  const cur = () => G.steps[G.steps.length - 1];

  function newGame() {
    const n = lenIdx === 1 ? 5 : 4;
    let P = null;
    while (!P) P = makePuzzle(n);
    G = { n, ...P, steps: [P.a], pick: -1, hints: 0, done: false, newIdx: -1, hintCh: '', hintPos: -1 };
  }

  // ── Disegno (DOM) ──────────────────────────────────────────────
  let msgTimer = null, hintTimer = null;
  function say(t) {
    els.msg.textContent = t;
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => { els.msg.textContent = ''; }, 2600);
  }
  function tileEl(ch, kind, i) {
    const t = document.createElement(kind === 'current' && !G.done ? 'button' : 'div');
    t.className = 'tile' + (kind === 'goal' ? ' goal' : '');
    t.dataset.letter = ch;
    t.textContent = ch;
    if (kind === 'current') {
      t.type = 'button';
      t.dataset.pos = i;
      if (G.pick === i) { t.classList.add('picked'); t.setAttribute('aria-pressed', 'true'); }
      if (G.newIdx === i) t.classList.add('new');
      t.setAttribute('aria-label', 'Letter ' + ch.toUpperCase() + ', position ' + (i + 1) + ' of ' + G.n + (G.done ? '' : ', tap to change'));
      t.addEventListener('click', () => { pick(i); t.blur(); });
    }
    if (kind === 'goal' && cur()[i] === ch) {
      const dot = document.createElement('span');
      dot.className = 'dot'; dot.setAttribute('aria-hidden', 'true');
      t.appendChild(dot);
    }
    return t;
  }
  function rungEl(word, kind) {
    const r = document.createElement('div');
    r.className = 'rung' + (kind === 'current' ? ' current' : kind === 'goal' ? ' goal' : ' past');
    r.setAttribute('aria-label', (kind === 'goal' ? 'Goal word ' : kind === 'current' ? 'Current word ' : 'Step ') + word.toUpperCase());
    [...word].forEach((ch, i) => r.appendChild(tileEl(ch, kind, i)));
    return r;
  }
  function paintLadder() {
    els.ladder.innerHTML = '';
    const inner = document.createElement('div');
    inner.id = 'ladder-inner';
    els.ladder.appendChild(inner);
    // misura la tessera vera per decidere quanti gradini stanno
    const probe = document.createElement('div');
    probe.className = 'tile'; probe.style.visibility = 'hidden'; probe.style.position = 'absolute';
    inner.appendChild(probe);
    const tileH = probe.offsetHeight || 56;
    probe.remove();
    const rowH = tileH + 10;
    const avail = els.ladder.clientHeight - 16 - 20 - rowH; // earlier + connettore + obiettivo
    const maxRows = Math.max(2, Math.floor(avail / rowH));
    const vis = G.steps.slice(-maxRows), first = G.steps.length - vis.length;
    const earlier = document.createElement('div');
    earlier.id = 'earlier';
    earlier.textContent = first > 0 ? '… ' + first + ' earlier step' + (first > 1 ? 's' : '') : '';
    inner.appendChild(earlier);
    vis.forEach((w, k) => {
      const isCur = first + k === G.steps.length - 1;
      inner.appendChild(rungEl(w, isCur ? 'current' : 'past'));
    });
    if (!G.done) {
      const conn = document.createElement('div');
      conn.id = 'connector'; conn.setAttribute('aria-hidden', 'true');
      inner.appendChild(conn);
      inner.appendChild(rungEl(G.b, 'goal'));
    }
  }
  function paintHead() {
    els.sbStart.textContent = G.a.toUpperCase();
    els.sbGoal.textContent = G.b.toUpperCase();
    els.sbSteps.textContent = G.steps.length - 1;
    els.stepsLine.textContent = 'steps · fewest ' + G.par
      + (G.hints ? ' · hints ' + G.hints : '');
    els.hudModeName.textContent = G.n + ' letters';
    els.btnUndo.disabled = G.steps.length < 2 || G.done;
    els.btnHint.disabled = G.done;
  }
  function paintKb() {
    const show = playing && !G.done && G.pick >= 0;
    els.kb.classList.toggle('hidden', !show);
    els.kbHint.classList.toggle('hidden', show || G.done);
    if (!show) return;
    els.kb.querySelectorAll('.key').forEach(k => {
      k.classList.toggle('same', cur()[G.pick] === k.dataset.letter);
      k.classList.toggle('hintkey', G.hintPos === G.pick && G.hintCh === k.dataset.letter);
    });
  }
  function paintAll() { paintHead(); paintLadder(); paintKb(); }

  // ── Gioco ──────────────────────────────────────────────────────
  function pick(i) {
    if (!playing || G.done || overlayKind) return;
    G.pick = G.pick === i ? -1 : i;
    sfx.pick();
    paintLadder(); paintKb();
  }
  function shake() {
    const r = els.ladder.querySelector('.rung.current');
    if (r) { r.classList.remove('shake'); void r.offsetWidth; r.classList.add('shake'); }
  }
  function change(i, ch) {
    if (!playing || G.done || overlayKind || i < 0) return;
    const w = cur();
    if (w[i] === ch) { G.pick = -1; paintLadder(); paintKb(); return; }
    const nw = w.slice(0, i) + ch + w.slice(i + 1);
    if (!D.has(nw)) { say(nw.toUpperCase() + ' is not a word'); shake(); sfx.bad(); return; }
    if (G.steps.includes(nw)) { say('Already on the ladder'); shake(); sfx.bad(); return; }
    G.steps.push(nw);
    G.pick = -1; G.newIdx = i; G.hintCh = ''; G.hintPos = -1;
    sfx.step(G.steps.length);
    if (nw === G.b) { win(); return; }
    paintAll();
  }
  function undo() {
    if (!playing || G.done || overlayKind || G.steps.length < 2) return;
    G.steps.pop(); G.pick = -1; G.newIdx = -1; G.hintCh = ''; G.hintPos = -1;
    sfx.undo(); paintAll();
  }
  function hint() {
    if (!playing || G.done || overlayKind) return;
    const p = shortest(G.n, true, cur(), G.b) || shortest(G.n, false, cur(), G.b);
    if (!p || p.length < 2) { say('Dead end: undo a step'); shake(); sfx.bad(); return; }
    const nx = p[1];
    G.hints++;
    for (let i = 0; i < G.n; i++) if (nx[i] !== cur()[i]) { G.pick = i; G.hintPos = i; G.hintCh = nx[i]; }
    sfx.hint();
    paintAll();
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { G.hintCh = ''; G.hintPos = -1; paintKb(); }, 3000);
  }
  function win() {
    G.done = true;
    const moves = G.steps.length - 1;
    const stars = moves <= G.par ? 3 : moves <= G.par + 2 ? 2 : 1;
    store.set('solved', store.get('solved', 0) + 1);
    if (stars === 3) store.set('perfect', store.get('perfect', 0) + 1);
    sfx.win();
    paintAll();
    setTimeout(() => {
      if (!playing || overlayKind) return;
      openPanel('win', stars === 3 ? 'Perfect ladder!' : 'You made it!',
        '★'.repeat(stars) + '☆'.repeat(3 - stars) + ' · ' + moves + ' steps · fewest possible ' + G.par
        + ' · hints ' + G.hints
        + '\nOne short route: ' + G.nice.map(w => w.toUpperCase()).join(' → '),
        'New ladder', () => startGame(lenIdx), null, null);
    }, 1000);
  }
  function startGame(idx) {
    lenIdx = idx;
    store.set('len', lenIdx);
    newGame();
    playing = true; overlayKind = null;
    store.set('played', store.get('played', 0) + 1);
    els.start.classList.add('hidden');
    els.play.classList.remove('hidden');
    els.hudMode.classList.remove('hidden');
    els.scoreboard.classList.remove('hidden');
    els.overlay.classList.add('hidden');
    els.msg.textContent = '';
    paintAll();
  }
  function showMenu() {
    playing = false; overlayKind = null;
    els.overlay.classList.add('hidden');
    els.play.classList.add('hidden');
    els.hudMode.classList.add('hidden');
    els.scoreboard.classList.add('hidden');
    els.start.classList.remove('hidden');
    const solved = store.get('solved', 0), perfect = store.get('perfect', 0), played = store.get('played', 0);
    els.record.textContent = played
      ? 'Ladders solved: ' + solved + (perfect ? ' · Perfect: ' + perfect : '') + ' · Played: ' + played
      : '';
  }

  // ── Pannello pausa / fine ──────────────────────────────────────
  function openPanel(kindName, eyebrow, text, primaryLabel, onPrimary, extraLabel, onExtra) {
    overlayKind = kindName;
    els.ovTitle.textContent = eyebrow;
    els.ovText.textContent = text;
    els.ovPrimary.textContent = primaryLabel;
    els.ovPrimary.onclick = () => { onPrimary(); };
    if (extraLabel) {
      els.ovExtra.textContent = extraLabel;
      els.ovExtra.classList.remove('hidden');
      els.ovExtra.onclick = () => { onExtra(); };
    } else els.ovExtra.classList.add('hidden');
    els.ovSecondary.textContent = 'Main menu';
    els.ovSecondary.onclick = showMenu;
    els.overlay.classList.remove('hidden');
    els.ovPrimary.focus();
  }
  function closePanel() { overlayKind = null; els.overlay.classList.add('hidden'); }
  function pause() {
    if (!playing || overlayKind || G.done) return;
    openPanel('pause', 'Paused',
      G.a.toUpperCase() + ' → ' + G.b.toUpperCase() + ' · steps ' + (G.steps.length - 1)
      + ' · fewest possible ' + G.par,
      'Resume', closePanel, 'New ladder', () => startGame(lenIdx));
  }

  // ── Tastiera a schermo ─────────────────────────────────────────
  for (const row of KEYS) {
    const r = document.createElement('div');
    r.className = 'kb-row';
    for (const ch of row) {
      const k = document.createElement('button');
      k.type = 'button';
      k.className = 'key';
      k.dataset.letter = ch;
      k.textContent = ch;
      k.setAttribute('aria-label', 'Letter ' + ch.toUpperCase());
      k.addEventListener('click', () => { change(G.pick, ch); k.blur(); });
      r.appendChild(k);
    }
    els.kb.appendChild(r);
  }

  // ── Input ──────────────────────────────────────────────────────
  const blurAfter = (id, fn) => $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
  blurAfter('btn-4', () => startGame(0));
  blurAfter('btn-5', () => startGame(1));
  blurAfter('btn-undo', undo);
  blurAfter('btn-hint', hint);
  blurAfter('btn-pause', pause);
  $('btn-sound').addEventListener('click', e => {
    muted = !muted; store.set('muted', muted); paintSound();
    if (!muted) sfx.hint();
    e.currentTarget.blur();
  });

  document.addEventListener('keydown', e => {
    if (e.code === 'Escape') {
      if (fsElement()) return; // Esc esce dal fullscreen, niente pausa
      if (overlayKind === 'pause') closePanel();
      else if (playing && G && G.pick >= 0 && !overlayKind) { G.pick = -1; paintLadder(); paintKb(); }
      else pause();
      return;
    }
    if (!playing || overlayKind || !G || G.done) return;
    if (e.code === 'ArrowLeft') { e.preventDefault(); G.pick = Math.max(0, (G.pick < 0 ? 0 : G.pick) - 1); paintLadder(); paintKb(); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); G.pick = Math.min(G.n - 1, G.pick + 1); paintLadder(); paintKb(); }
    else if (/^Digit[1-5]$/.test(e.code)) { G.pick = Math.min(G.n - 1, +e.code.slice(5) - 1); paintLadder(); paintKb(); }
    else if (/^Key[A-Z]$/.test(e.code) && G.pick >= 0) { e.preventDefault(); change(G.pick, e.code.slice(3).toLowerCase()); }
    else if (e.code === 'Backspace') { e.preventDefault(); undo(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (playing && G) paintLadder(); }, 120);
  });

  // ── fullscreen: pulsante rosso dentro il gioco, anche in menu ──
  // Safari iPhone non ha il fullscreen degli elementi: pulsante nascosto.
  // Se la richiesta viene rifiutata (iframe senza allowfullscreen) si nasconde.
  const btnFs = $('btn-fullscreen');
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    const el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btnFs.addEventListener('click', e => {
    e.currentTarget.blur();
    try {
      let pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        const el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(() => btnFs.classList.add('hidden'));
    } catch (err) { btnFs.classList.add('hidden'); }
  });

  paintSound();
  showMenu();
})();
