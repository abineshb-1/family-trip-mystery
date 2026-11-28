/* Family Trip Mystery · "Where do we stay?"
   Game engine: plain JavaScript, no libraries, no build step.
   All game text lives in _private/story.source.mjs → js/story-data.js. */
(function () {
  'use strict';

  // ── Story (scrambled so "view source" doesn't spoil the answer) ───────────
  const KEY = 'urbania-kamat-5dec';
  function decodeStory(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) ^ KEY.charCodeAt(i % KEY.length);
    return JSON.parse(new TextDecoder('utf-8').decode(bytes));
  }

  const app = document.getElementById('app');
  const live = document.getElementById('live');
  const toastEl = document.getElementById('toast');

  let S;
  try {
    S = decodeStory(window.__STORY);
  } catch (e) {
    app.innerHTML = '<p class="oops">The game didn’t load. Refresh the page to try again.</p>';
    return;
  }

  const N = S.meta.totalSteps;
  const FINAL_NODE = S.order[S.order.length - 1];
  const TOTAL_TILES = S.nodes[FINAL_NODE].words.join('').length;
  const reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ── Saved progress (survives a refresh; one game per phone) ───────────────
  const STORE = 'ftm-where-we-stay';
  function freshState(name) {
    return {
      v: S.version, screen: 'intro', node: null, checkpoint: null, tiles: [], deadEnds: 0,
      hints: [], name: name || '', elapsed: 0, since: null, dead: null, arr: null, celebrated: false,
    };
  }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      if (s && s.v === S.version) return s;
    } catch (e) { /* private mode or blocked storage: play without saving */ }
    return null;
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(st)); } catch (e) { /* ignore */ }
  }
  let st = load() || freshState();

  // ── Clock: counts only while the page is open and visible ─────────────────
  const playing = () => st.screen === 'node' || st.screen === 'dead' || st.screen === 'reveal';
  function clockStart() { if (st.since == null) st.since = Date.now(); }
  function clockStop() { if (st.since != null) { st.elapsed += Date.now() - st.since; st.since = null; } }
  const elapsed = () => st.elapsed + (st.since != null ? Date.now() - st.since : 0);
  document.addEventListener('visibilitychange', () => {
    if (!playing()) return;
    if (document.hidden) clockStop(); else clockStart();
    save();
  });
  window.addEventListener('pagehide', () => { if (playing()) { clockStop(); save(); } });

  // ── Helpers ────────────────────────────────────────────────────────────────
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const photo = (key, w) => S.photoBase + S.photos[key] + '?im_w=' + (w || 1200);
  const plural = (n, word) => (n === 0 ? 'no ' + word + 's' : n === 1 ? '1 ' + word : n + ' ' + word + 's');
  function fmtTime(ms) {
    const s = Math.max(1, Math.round(ms / 1000));
    const m = Math.floor(s / 60);
    return m ? m + ' min ' + (s % 60) + ' sec' : s + ' sec';
  }
  function announce(msg) {
    live.textContent = '';
    setTimeout(() => { live.textContent = msg; }, 40);
  }
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2800);
  }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ } }

  const preloaded = new Set();
  function preload(url) {
    if (preloaded.has(url)) return;
    preloaded.add(url);
    const im = new Image();
    im.referrerPolicy = 'no-referrer';
    im.src = url;
  }
  // Fetch the next photos one clue ahead so reveals feel instant.
  function preloadAhead(id) {
    const F = S.final;
    const ahead = {
      s3: [photo('front', 1200)],
      s4: [photo('living', 2560)],
      s5: ['bed1', 'bed2', 'bed3', 'bed4'].map((p) => photo(p, 720)),
      s6: [photo('terrace', 1200)],
      s7: [photo(F.hero, 1440)].concat(F.gallery.map((g) => photo(g.photo, 960))),
    }[id];
    if (ahead) ahead.forEach(preload);
  }

  // A listing photo with a soft loading state and an offline fallback.
  function ph(url, alt, extraImgAttrs) {
    return '<div class="ph"><img class="ph__img" src="' + url + '" alt="' + esc(alt) + '" referrerpolicy="no-referrer"' +
      ' draggable="false" decoding="async"' + (extraImgAttrs || '') + '>' +
      '<span class="ph__err">📷 This photo needs internet</span></div>';
  }

  // ── Shared pieces ──────────────────────────────────────────────────────────
  function header() {
    return '<header class="top">' +
      '<img class="top__mark" src="assets/wordmark.webp" width="658" height="92" alt="Family Trip Mystery">' +
      '<img class="top__date" src="assets/datepill.webp" width="392" height="122" alt="5 December to 6 December">' +
      '</header>';
  }

  let lastF = null;
  function route(step) {
    const f = (step - 1) / (N - 1);
    let dots = '';
    for (let i = 1; i <= N; i++) {
      dots += '<span class="route__dot' + (i < step ? ' is-done' : i === step ? ' is-now' : '') + '"></span>';
    }
    return '<div class="route" role="img" aria-label="Clue ' + step + ' of ' + N + '">' +
      '<span class="route__line"></span><span class="route__dots">' + dots + '</span>' +
      '<img class="route__van" src="assets/van.webp" width="100" height="68" alt="" data-f="' + f + '" style="--f:' + f + '">' +
      '<span class="route__end tile" aria-hidden="true">?</span></div>';
  }

  let shownTiles = st.tiles.length;
  function tray() {
    let t = '';
    for (let i = 0; i < TOTAL_TILES; i++) {
      const L = st.tiles[i];
      t += L
        ? '<span class="tile' + (i >= shownTiles ? ' is-new' : '') + '" style="--i:' + Math.max(0, i - shownTiles) + '">' + esc(L) + '</span>'
        : '<span class="tile tile--empty"></span>';
    }
    return '<footer class="tray" aria-label="Your letter tiles: ' + (st.tiles.join(' ') || 'none yet') + '">' +
      '<span class="tray__label">Your tiles</span><div class="tray__tiles">' + t + '</div></footer>';
  }
  function restartLink() {
    return '<p class="restart"><button class="linkish" data-act="restart">Start over</button></p>';
  }

  // ── Little hand-drawn houses for Clue 4 ────────────────────────────────────
  const INK = '#5B3A29';
  function houseSVG(h) {
    const body = { yellow: '#F6CF5E', blue: '#8FB5E0', cream: '#FFF8EC' }[h.body];
    const wall = { yellow: '#E0B246', blue: '#7299C6', cream: '#E9DBBE' }[h.body];
    const fl = { pink: ['#E4447C', '#F79CBD'], white: ['#FFFFFF', '#E9E2D4'], yellow: ['#F0B90F', '#FFE27A'] }[h.flowers];
    const left = h.side === 'left';
    const s = 'stroke="' + INK + '" stroke-linejoin="round" stroke-linecap="round"';
    const win = (x, y) => '<rect x="' + x + '" y="' + y + '" width="20" height="18" rx="2" fill="#6C4B3B" ' + s + ' stroke-width="2"/>' +
      '<path d="M' + (x + 10) + ' ' + y + 'v18M' + x + ' ' + (y + 9) + 'h20" stroke="#F3E2C0" stroke-width="1.6"/>';

    let house;
    if (h.floors === 2) {
      house = '<rect x="58" y="50" width="96" height="104" fill="' + body + '" ' + s + ' stroke-width="2.4"/>' +
        '<rect x="52" y="42" width="108" height="12" rx="2" fill="' + wall + '" ' + s + ' stroke-width="2.4"/>' +
        '<path d="M62 98 L82 82 L102 98 Z" fill="' + wall + '" ' + s + ' stroke-width="2"/>' +
        win(70, 62) + win(122, 62) + win(72, 102) + win(122, 102);
    } else {
      house = '<rect x="58" y="88" width="96" height="66" fill="' + body + '" ' + s + ' stroke-width="2.4"/>' +
        '<path d="M48 92 L106 54 L164 92 Z" fill="#C4562F" ' + s + ' stroke-width="2.4"/>' +
        '<path d="M66 82 H146 M82 71 H130" stroke="rgba(60,20,10,.35)" stroke-width="2"/>' +
        win(70, 100) + win(122, 100);
    }

    const wallAndGate =
      '<rect x="36" y="124" width="140" height="6" rx="2" fill="' + body + '" ' + s + ' stroke-width="2"/>' +
      '<rect x="38" y="130" width="136" height="26" fill="' + wall + '" ' + s + ' stroke-width="2.2"/>' +
      '<rect x="82" y="116" width="6" height="40" fill="' + wall + '" ' + s + ' stroke-width="2"/>' +
      '<rect x="124" y="116" width="6" height="40" fill="' + wall + '" ' + s + ' stroke-width="2"/>' +
      '<rect x="88" y="121" width="36" height="35" fill="#4B4652" ' + s + ' stroke-width="2"/>' +
      '<path d="M88 133 L100 121 M88 147 L114 121 M93 156 L124 125 M107 156 L124 139 M88 121 L124 156 M101 121 L124 143 M88 135 L109 156" stroke="#8F8A9B" stroke-width="1.5"/>';

    let tree;
    if (h.tree === 'pine') {
      const x = left ? 30 : 170;
      tree = '<rect x="' + (x - 4) + '" y="116" width="8" height="42" fill="#7A5232" ' + s + ' stroke-width="2"/>' +
        '<path d="M' + x + ' 64 L' + (x - 28) + ' 122 L' + (x + 28) + ' 122 Z" fill="#3E6E3C" ' + s + ' stroke-width="2.2"/>' +
        '<path d="M' + x + ' 42 L' + (x - 23) + ' 92 L' + (x + 23) + ' 92 Z" fill="#457A42" ' + s + ' stroke-width="2.2"/>' +
        '<path d="M' + x + ' 18 L' + (x - 17) + ' 62 L' + (x + 17) + ' 62 Z" fill="#4E8749" ' + s + ' stroke-width="2.2"/>';
    } else if (h.tree === 'coconut') {
      const x = left ? 32 : 166, tx = x + 4;
      const frond = (d) => '<path d="' + d + '" stroke="' + INK + '" stroke-width="9" fill="none" stroke-linecap="round"/>' +
        '<path d="' + d + '" stroke="#4E8A3E" stroke-width="5.5" fill="none" stroke-linecap="round"/>';
      tree = '<path d="M' + x + ' 158 C ' + (x - 8) + ' 128, ' + (x + 10) + ' 92, ' + tx + ' 46" stroke="' + INK + '" stroke-width="10" fill="none" stroke-linecap="round"/>' +
        '<path d="M' + x + ' 158 C ' + (x - 8) + ' 128, ' + (x + 10) + ' 92, ' + tx + ' 46" stroke="#A07E50" stroke-width="6.5" fill="none" stroke-linecap="round"/>' +
        frond('M' + tx + ' 46 Q ' + (tx - 20) + ' 30 ' + (tx - 30) + ' 52') +
        frond('M' + tx + ' 46 Q ' + (tx + 20) + ' 28 ' + (tx + 32) + ' 48') +
        frond('M' + tx + ' 46 Q ' + (tx - 8) + ' 24 ' + (tx - 22) + ' 18') +
        frond('M' + tx + ' 46 Q ' + (tx + 10) + ' 22 ' + (tx + 24) + ' 20') +
        frond('M' + tx + ' 46 Q ' + (tx - 18) + ' 52 ' + (tx - 22) + ' 70') +
        frond('M' + tx + ' 46 Q ' + (tx + 20) + ' 52 ' + (tx + 24) + ' 70') +
        '<circle cx="' + (tx - 4) + '" cy="52" r="4.5" fill="#7A4E2A" ' + s + ' stroke-width="1.6"/>' +
        '<circle cx="' + (tx + 5) + '" cy="53" r="4.5" fill="#7A4E2A" ' + s + ' stroke-width="1.6"/>';
    } else {
      const x = left ? 34 : 164;
      tree = '<rect x="' + (x - 5) + '" y="98" width="10" height="60" rx="3" fill="#86A548" ' + s + ' stroke-width="2"/>' +
        '<ellipse cx="' + (x - 17) + '" cy="88" rx="24" ry="10" transform="rotate(-38 ' + (x - 17) + ' 88)" fill="#78B04A" ' + s + ' stroke-width="2"/>' +
        '<ellipse cx="' + (x + 17) + '" cy="84" rx="24" ry="10" transform="rotate(38 ' + (x + 17) + ' 84)" fill="#6EA644" ' + s + ' stroke-width="2"/>' +
        '<ellipse cx="' + x + '" cy="70" rx="10" ry="28" fill="#82BA52" ' + s + ' stroke-width="2"/>' +
        '<path d="M' + x + ' 46 V96" stroke="#4C7A2E" stroke-width="1.6"/>';
    }

    const fx = left ? 66 : 146;
    const bloom = [[-15, 121], [-6, 113], [6, 115], [14, 123], [-10, 130], [2, 127], [12, 132], [-2, 120], [-17, 131]];
    const flowers =
      '<circle cx="' + (fx - 12) + '" cy="129" r="11" fill="#5C8C43" ' + s + ' stroke-width="1.8"/>' +
      '<circle cx="' + (fx + 11) + '" cy="129" r="10" fill="#5C8C43" ' + s + ' stroke-width="1.8"/>' +
      '<circle cx="' + fx + '" cy="120" r="12" fill="#649A49" ' + s + ' stroke-width="1.8"/>' +
      bloom.map((b) => '<circle cx="' + (fx + b[0]) + '" cy="' + b[1] + '" r="4.3" fill="' + fl[0] + '" stroke="' + INK + '" stroke-width="1"/>' +
        '<circle cx="' + (fx + b[0] - 1) + '" cy="' + (b[1] - 1) + '" r="1.5" fill="' + fl[1] + '"/>').join('');

    return '<svg viewBox="0 0 200 170" class="house" aria-hidden="true" focusable="false">' +
      '<rect x="0" y="0" width="200" height="170" rx="14" fill="#E3EFF4"/>' +
      '<ellipse cx="100" cy="160" rx="100" ry="13" fill="#C9D29C"/>' +
      house + wallAndGate + tree + flowers + '</svg>';
  }

  // ── Screens ────────────────────────────────────────────────────────────────
  function renderIntro() {
    const I = S.intro;
    app.innerHTML =
      '<section class="intro">' +
      '<img class="deco intro__leaves" src="assets/leaves_tl.webp" alt="" width="218" height="218">' +
      '<img class="deco intro__elephant" src="assets/elephant.webp" alt="" width="198" height="198">' +
      '<img class="intro__mark" src="assets/wordmark.webp" alt="Family Trip Mystery" width="658" height="92">' +
      '<h1 class="intro__title" tabindex="-1"><span>' + esc(I.heading) + '</span></h1>' +
      '<img class="intro__date" src="assets/datepill.webp" alt="5 December to 6 December" width="392" height="122">' +
      '<ul class="recap">' +
      I.solved.map((x) => '<li class="recap__row"><img class="recap__img" src="assets/' + x.img + '.webp" alt="">' +
        '<span class="recap__text">' + esc(x.text) + '</span><span class="stamp stamp--ok" role="img" aria-label="solved">✓</span></li>').join('') +
      '<li class="recap__row recap__row--open"><span class="recap__img recap__q"><span class="tile">?</span></span>' +
      '<span class="recap__text">' + esc(I.unsolved) + '</span><span class="stamp stamp--q" role="img" aria-label="not solved yet">?</span></li>' +
      '</ul>' +
      '<p class="intro__body">' + esc(I.body) + '</p>' +
      '<label class="field"><span class="field__label">' + esc(I.nameLabel) + '</span>' +
      '<input id="player-name" class="field__input" type="text" maxlength="24" autocomplete="given-name" enterkeyhint="go" value="' + esc(st.name) + '" placeholder="e.g. Anu">' +
      '<span class="field__help">' + esc(I.nameHelp) + '</span></label>' +
      '<button class="btn btn--primary btn--wide" data-act="start">' + esc(I.cta) + '</button>' +
      '<p class="intro__note">' + esc(I.note) + '</p>' +
      '<img class="deco intro__palace" src="assets/palace.webp" alt="" width="364" height="218">' +
      '</section>';
  }

  function optionHTML(node, o, i) {
    if (node.layout === 'houses') {
      return '<button class="opt opt--house" data-act="opt" data-i="' + i + '" aria-label="' + esc(o.label) + '">' + houseSVG(o.house) + '</button>';
    }
    if (node.layout === 'numbers') {
      return '<button class="opt opt--num" data-act="opt" data-i="' + i + '">' + esc(o.label) + '</button>';
    }
    return '<button class="opt" data-act="opt" data-i="' + i + '">' +
      (o.icon ? '<span class="opt__icon" aria-hidden="true">' + o.icon + '</span>' : '') +
      '<span class="opt__label">' + esc(o.label) + '</span></button>';
  }

  function zoomTransform(m) {
    return 'translate(' + ((0.5 - m.x * m.z) * 100).toFixed(3) + '%,' + ((0.5 - m.y * m.z) * 100).toFixed(3) + '%) scale(' + m.z + ')';
  }
  function zoomHTML(m, zoomed) {
    return '<div class="zoom">' +
      ph(photo(m.photo, m.w), 'A very close-up photo of something in our living room', ' style="transform:' + (zoomed ? zoomTransform(m) : 'none') + '"') +
      '</div>';
  }

  // Picture puzzle, e.g. 🍦 − AN = ?
  function rebusHTML(m) {
    return '<div class="rebus" role="img" aria-label="' + esc(m.label) + '">' + m.parts.map((p) => {
      if (p.emoji) {
        return '<span class="rebus__pic" aria-hidden="true"><span class="rebus__emoji">' + p.emoji + '</span>' +
          (p.note ? '<span class="rebus__note">' + esc(p.note) + '</span>' : '') + '</span>';
      }
      if (p.op) return '<span class="rebus__op" aria-hidden="true">' + esc(p.op) + '</span>';
      if (p.tiles) {
        return '<span class="rebus__tiles" aria-hidden="true">' +
          p.tiles.split('').map((L) => '<span class="tile">' + esc(L) + '</span>').join('') + '</span>';
      }
      if (p.q) return '<span class="tile rebus__q" aria-hidden="true">?</span>';
      return '';
    }).join('') + '</div>';
  }

  function hintHTML(node) {
    if (!node.hint) return '';
    return '<div class="hint">' + (st.hints.indexOf(st.node) > -1
      ? '<p class="hint__text"><span aria-hidden="true">💡</span> ' + esc(node.hint) + '</p>'
      : '<button class="hint__btn" data-act="hint"><span aria-hidden="true">💡</span> Show a hint</button>') + '</div>';
  }

  function renderNode() {
    const node = S.nodes[st.node];
    if (node.type === 'tiles') return renderTiles(node);
    app.innerHTML = header() + route(node.step) +
      '<section class="card">' +
      '<span class="tag">' + esc(node.tag) + '</span>' +
      '<h1 class="card__title" tabindex="-1">' + esc(node.title) + '</h1>' +
      '<p class="card__clue">' + esc(node.clue) + '</p>' +
      (node.media && node.media.type === 'zoom' ? zoomHTML(node.media, true) : '') +
      (node.media && node.media.type === 'rebus' ? rebusHTML(node.media) : '') +
      '<div class="opts opts--' + node.layout + '" role="group" aria-label="Answers">' +
      node.options.map((o, i) => optionHTML(node, o, i)).join('') + '</div>' +
      hintHTML(node) +
      '</section>' + restartLink() + tray();
    preloadAhead(st.node);
  }

  function nextLabel() {
    const i = S.order.indexOf(st.checkpoint);
    return S.order[i + 1] === FINAL_NODE ? 'Go to the last clue' : 'Go to the next clue';
  }

  function revealBlock(rv) {
    return '<div class="reveal"><h2 class="reveal__title" tabindex="-1">' + esc(rv.title) + '</h2>' +
      (rv.type === 'zoomout' ? '<p class="reveal__caption">' + esc(rv.caption) + '</p>' : '') +
      '<button class="btn btn--primary btn--wide" data-act="next">' + nextLabel() + '</button></div>';
  }

  function renderReveal() {
    const node = S.nodes[st.node];
    const rv = node.reward.reveal;
    let media = '';
    if (rv.type === 'photo') {
      media = '<figure class="postcard">' + ph(photo(rv.photo, 1200), rv.caption) + '<figcaption>' + esc(rv.caption) + '</figcaption></figure>';
    } else if (rv.type === 'grid') {
      media = '<figure class="postcard postcard--grid"><div class="grid4">' +
        rv.photos.map((p, i) => ph(photo(p, 720), 'Bedroom ' + (i + 1))).join('') +
        '</div><figcaption>' + esc(rv.caption) + '</figcaption></figure>';
    } else if (rv.type === 'zoomout') {
      media = zoomHTML(node.media, false);
    }
    app.innerHTML = header() + route(node.step) +
      '<section class="card card--reveal">' +
      '<span class="tag">' + esc(node.tag) + '</span>' +
      (rv.type === 'zoomout'
        ? '<h1 class="card__title" tabindex="-1">' + esc(node.title) + '</h1>' + media + revealBlock(rv)
        : '<h1 class="reveal__title" tabindex="-1">' + esc(rv.title) + '</h1>' + media +
          '<button class="btn btn--primary btn--wide" data-act="next">' + nextLabel() + '</button>') +
      '</section>' + restartLink() + tray();
  }

  function renderDead() {
    const node = S.nodes[st.checkpoint];
    const d = st.dead || {};
    const n = st.deadEnds;
    app.innerHTML = header() + route(node.step) +
      '<section class="dead">' +
      '<div class="sign" aria-hidden="true"><span class="sign__rope sign__rope--l"></span><span class="sign__rope sign__rope--r"></span>' +
      '<div class="sign__board"><span class="sign__nail sign__nail--l"></span><span class="sign__nail sign__nail--r"></span>DEAD END!</div></div>' +
      '<h1 class="sr-only" tabindex="-1">Dead end!</h1>' +
      '<div class="dead__icon" aria-hidden="true">' + (d.icon || '🚧') + '</div>' +
      '<p class="dead__text">' + esc(d.text || 'Wrong turn!') + '</p>' +
      '<p class="dead__count">' + (n === 1 ? 'That’s your first dead end.' : 'That’s dead end number ' + n + '.') + '</p>' +
      '<button class="btn btn--primary btn--wide" data-act="back">Back to ' + esc(node.tag) + '</button>' +
      '</section>' + restartLink() + tray();
  }

  function renderTiles(node) {
    if (!st.arr || st.arr.length !== TOTAL_TILES) { st.arr = new Array(TOTAL_TILES).fill(null); save(); }
    const pool = node.scramble;
    const used = st.arr.filter((v) => v !== null);
    let k = 0;
    const words = node.words.map((w) => {
      let s = '';
      for (let j = 0; j < w.length; j++, k++) {
        const pi = st.arr[k];
        s += pi === null
          ? '<span class="tile tile--slot"></span>'
          : '<button class="tile tile--btn" data-act="unplace" data-k="' + k + '" aria-label="Take back ' + pool[pi] + '">' + pool[pi] + '</button>';
      }
      return '<div class="word">' + s + '</div>';
    }).join('');
    const poolHTML = pool.map((L, i) => (used.indexOf(i) > -1
      ? '<span class="tile tile--ghost"></span>'
      : '<button class="tile tile--btn" data-act="place" data-i="' + i + '" aria-label="Place ' + L + '">' + L + '</button>')).join('');

    app.innerHTML = header() + route(node.step) +
      '<section class="card">' +
      '<span class="tag">' + esc(node.tag) + '</span>' +
      '<h1 class="card__title" tabindex="-1">' + esc(node.title) + '</h1>' +
      '<p class="card__clue">' + esc(node.clue) + '</p>' +
      '<div class="board"><div class="words" aria-label="Your answer">' + words + '</div>' +
      '<div class="pool" aria-label="Tiles to place">' + poolHTML + '</div>' +
      '<p class="board__msg" aria-live="polite"></p>' +
      (used.length ? '<button class="linkish board__clear" data-act="clear">Take all tiles back</button>' : '') +
      '</div>' + hintHTML(node) +
      '</section>' + restartLink();
  }

  function renderFinal() {
    const F = S.final;
    let idx = 0;
    const name = F.name.map((w) => '<div class="word word--big">' +
      w.split('').map((L) => '<span class="tile tile--big" style="--i:' + (idx++) + '">' + esc(L) + '</span>').join('') +
      '</div>').join('');
    const who = st.name ? esc(st.name) : 'You';
    app.innerHTML =
      '<section class="final">' +
      '<img class="deco final__peacock" src="assets/peacock.webp" alt="" width="300" height="350">' +
      '<img class="final__ribbon" src="assets/solved.webp" alt="Mystery solved!" width="792" height="137">' +
      '<h1 class="final__title" tabindex="-1">' + esc(F.heading) + '</h1>' +
      '<div class="final__name" role="img" aria-label="' + esc(F.name.join(' ')) + '">' + name + '</div>' +
      '<p class="final__place">' + esc(F.place) + '</p>' +
      '<img class="final__date" src="assets/datepill.webp" alt="5 December to 6 December" width="392" height="122">' +
      '<figure class="postcard postcard--hero">' + ph(photo(F.hero, 1440), 'Our villa, seen from the street') + '</figure>' +
      '<p class="final__tagline">' + F.tagline.split(/(?<=\.)\s+/).map((x) => '<span class="nobr">' + esc(x) + '</span>').join(' ') + '</p>' +
      '<ul class="facts">' + F.facts.map((f) => '<li><span class="facts__icon" aria-hidden="true">' + f.icon + '</span><span>' + esc(f.text) + '</span></li>').join('') + '</ul>' +
      '<div class="gallery" tabindex="0" role="region" aria-label="More photos of the villa. Swipe sideways.">' +
      F.gallery.map((g) => '<figure class="gallery__item">' + ph(photo(g.photo, 960), g.caption) + '<figcaption>' + esc(g.caption) + '</figcaption></figure>').join('') +
      '</div>' +
      '<p class="gallery__swipe" aria-hidden="true">Swipe for more photos</p>' +
      '<figure class="together"><img src="assets/family.webp" alt="Illustration of the whole family laughing together" width="900" height="249">' +
      '<figcaption>' + esc(F.together) + '</figcaption></figure>' +
      '<div class="score"><p class="score__line">' + who + ' found it in <b>' + fmtTime(elapsed()) + '</b>, with ' +
      plural(st.deadEnds, 'dead end') + ' and ' + plural(st.hints.length, 'hint') + '.</p></div>' +
      '<div class="final__actions"><button class="btn btn--primary" data-act="share">Share my result</button>' +
      '<button class="btn btn--ghost" data-act="again">Play again</button></div>' +
      '<img class="deco final__palace" src="assets/palace.webp" alt="" width="364" height="218">' +
      '</section>';
  }

  // ── Render + after-render touches ──────────────────────────────────────────
  function render(opts) {
    if (st.screen === 'intro') renderIntro();
    else if (st.screen === 'node') renderNode();
    else if (st.screen === 'dead') renderDead();
    else if (st.screen === 'reveal') renderReveal();
    else renderFinal();
    after(opts || {});
  }

  function after(opts) {
    // photos: show a soft placeholder until loaded, a friendly note if offline
    app.querySelectorAll('.ph__img').forEach((im) => {
      const box = im.parentNode;
      const ok = () => box.classList.add('is-loaded');
      const bad = () => box.classList.add('is-error');
      if (im.complete && im.naturalWidth) ok();
      else { im.addEventListener('load', ok, { once: true }); im.addEventListener('error', bad, { once: true }); }
    });
    // van drives to the current clue
    const van = app.querySelector('.route__van');
    if (van) {
      const f = parseFloat(van.dataset.f);
      if (lastF !== null && lastF !== f && !reduceMotion) {
        van.style.setProperty('--f', lastF);
        void van.offsetWidth;
        requestAnimationFrame(() => van.style.setProperty('--f', f));
      }
      lastF = f;
    }
    shownTiles = st.tiles.length;
    if (!opts.keepScroll) window.scrollTo(0, 0);
    const h = app.querySelector('[tabindex="-1"]');
    if (h && opts.focus !== false) { try { h.focus({ preventScroll: true }); } catch (e) { h.focus(); } }
  }

  // ── Game flow ──────────────────────────────────────────────────────────────
  function advance() {
    const i = S.order.indexOf(st.checkpoint);
    st.checkpoint = S.order[i + 1];
    st.node = st.checkpoint;
    st.screen = 'node';
    st.dead = null;
  }

  let busy = false;
  function choose(i, btn) {
    if (busy) return;
    const node = S.nodes[st.node];
    const o = node.options[i];
    if (!o) return;
    busy = true;
    app.querySelectorAll('.opt').forEach((b) => { if (b !== btn) b.classList.add('is-muted'); b.setAttribute('aria-disabled', 'true'); });

    if (o.correct) {
      btn.classList.add('is-right');
      announce('Correct!');
      vibrate(30);
      const r = node.reward || {};
      st.tiles = st.tiles.concat(r.tiles || []);
      if (r.reveal) {
        st.screen = 'reveal';
        save();
        setTimeout(() => {
          busy = false;
          if (r.reveal.type === 'zoomout' && app.querySelector('.zoom .ph__img')) zoomOut(node, r.reveal);
          else render();
        }, reduceMotion ? 150 : 650);
      } else {
        advance();
        save();
        setTimeout(() => { busy = false; render(); }, reduceMotion ? 150 : 750);
      }
      setTimeout(() => {
        const old = app.querySelector('.tray');
        if (old) old.outerHTML = tray();
        shownTiles = st.tiles.length;
      }, 120);
    } else if (o.next) {
      btn.classList.add('is-picked');
      setTimeout(() => { busy = false; st.node = o.next; save(); render(); }, reduceMotion ? 100 : 380);
    } else {
      btn.classList.add('is-wrong');
      vibrate([90, 50, 90]);
      setTimeout(() => {
        busy = false;
        st.deadEnds += 1;
        st.dead = o.dead || {};
        st.screen = 'dead';
        save();
        render();
        announce('Dead end!');
      }, reduceMotion ? 150 : 520);
    }
  }

  function zoomOut(node, rv) {
    const im = app.querySelector('.zoom .ph__img');
    const opts = app.querySelector('.opts');
    const hint = app.querySelector('.hint');
    const clue = app.querySelector('.card__clue');
    [opts, hint, clue].forEach((el) => el && el.classList.add('is-leaving'));
    requestAnimationFrame(() => { im.style.transform = 'none'; });
    setTimeout(() => {
      if (clue) clue.remove();
      if (hint) hint.remove();
      opts.outerHTML = revealBlock(rv);
      const t = app.querySelector('.reveal__title');
      if (t) { try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); } }
      announce(rv.title + ' ' + rv.caption);
    }, reduceMotion ? 0 : 1700);
  }

  function placeTile(i) {
    const node = S.nodes[st.node];
    const k = st.arr.indexOf(null);
    if (k === -1 || st.arr.indexOf(i) > -1) return;
    st.arr[k] = i;
    save();
    if (st.arr.indexOf(null) === -1) {
      const guess = st.arr.map((pi) => node.scramble[pi]).join('');
      if (guess === node.words.join('')) return solve();
      render({ keepScroll: true, focus: false });
      const w = app.querySelector('.words');
      const msg = app.querySelector('.board__msg');
      if (w) w.classList.add('is-wrong');
      if (msg) msg.textContent = node.wrong;
      vibrate([90, 50, 90]);
      return;
    }
    render({ keepScroll: true, focus: false });
  }

  function solve() {
    clockStop();
    st.screen = 'final';
    st.node = null;
    save();
    vibrate([40, 40, 40, 40, 120]);
    render();
    if (!st.celebrated) { st.celebrated = true; save(); confetti(); }
  }

  function startGame() {
    const input = document.getElementById('player-name');
    st = freshState(input ? input.value.trim().slice(0, 24) : st.name);
    st.screen = 'node';
    st.checkpoint = S.start;
    st.node = S.start;
    clockStart();
    shownTiles = 0;
    lastF = null;
    save();
    render();
  }

  let restartArmed = null;
  const actions = {
    start: startGame,
    opt: (b) => choose(+b.dataset.i, b),
    hint: () => {
      if (st.hints.indexOf(st.node) === -1) st.hints.push(st.node);
      save();
      const box = app.querySelector('.hint');
      const node = S.nodes[st.node];
      if (box) box.innerHTML = '<p class="hint__text"><span aria-hidden="true">💡</span> ' + esc(node.hint) + '</p>';
      announce(node.hint);
    },
    back: () => { st.node = st.checkpoint; st.screen = 'node'; st.dead = null; save(); render(); },
    next: () => { advance(); save(); render(); },
    place: (b) => placeTile(+b.dataset.i),
    unplace: (b) => {
      st.arr[+b.dataset.k] = null;
      save();
      render({ keepScroll: true, focus: false });
    },
    clear: () => { st.arr = new Array(TOTAL_TILES).fill(null); save(); render({ keepScroll: true, focus: false }); },
    share: shareResult,
    again: () => { st = freshState(st.name); save(); lastF = null; shownTiles = 0; render(); },
    restart: (b) => {
      if (restartArmed) {
        clearTimeout(restartArmed);
        restartArmed = null;
        st = freshState(st.name);
        save();
        lastF = null;
        shownTiles = 0;
        render();
        return;
      }
      b.textContent = 'Tap again to start over';
      b.classList.add('is-armed');
      restartArmed = setTimeout(() => {
        restartArmed = null;
        b.textContent = 'Start over';
        b.classList.remove('is-armed');
      }, 3000);
    },
  };

  app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !app.contains(b) || b.getAttribute('aria-disabled') === 'true' && b.dataset.act === 'opt') return;
    const fn = actions[b.dataset.act];
    if (fn) fn(b, e);
  });
  app.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.id === 'player-name') { e.preventDefault(); startGame(); }
  });

  async function shareResult() {
    const text = S.final.shareText + ' (' + fmtTime(elapsed()) + ', ' + plural(st.deadEnds, 'dead end') + ')';
    const url = /^https?:/.test(location.protocol) ? location.href.split('#')[0] : '';
    if (navigator.share) {
      try { await navigator.share(url ? { title: 'Family Trip Mystery', text: text, url: url } : { title: 'Family Trip Mystery', text: text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(url ? text + ' ' + url : text);
      toast('Copied! Paste it in the family group.');
    } catch (e) {
      toast('Take a screenshot and send it to the family group!');
    }
  }

  // ── Confetti for the big reveal ────────────────────────────────────────────
  function confetti() {
    if (reduceMotion) return;
    const c = document.createElement('canvas');
    c.className = 'confetti';
    c.setAttribute('aria-hidden', 'true');
    document.body.appendChild(c);
    const ctx = c.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = (c.width = innerWidth * dpr);
    const H = (c.height = innerHeight * dpr);
    const colors = ['#8E1A14', '#FDD056', '#E4447C', '#4E7A3A', '#F29B38', '#FFF6E0'];
    const P = Array.from({ length: 150 }, () => ({
      x: Math.random() * W, y: -Math.random() * H * 0.7,
      w: (6 + Math.random() * 6) * dpr, h: (9 + Math.random() * 8) * dpr,
      vy: (2.2 + Math.random() * 3.2) * dpr, vx: (Math.random() - 0.5) * 1.8 * dpr,
      r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.25,
      c: colors[(Math.random() * colors.length) | 0],
    }));
    const t0 = performance.now();
    (function frame(t) {
      ctx.clearRect(0, 0, W, H);
      for (const p of P) {
        p.x += p.vx + Math.sin((t + p.y) / 380) * 0.7 * dpr;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (t - t0 < 4500) requestAnimationFrame(frame);
      else c.remove();
    })(t0);
  }

  // ── Boot ───────────────────────────────────────────────────────────────────
  if (playing()) {
    st.since = null; // don't count the time the page was closed
    clockStart();
    save();
    render();
    if (st.screen === 'node' || st.screen === 'dead') toast('Welcome back! Carrying on where you left off.');
  } else {
    render({ focus: false });
  }
})();
