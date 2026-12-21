'use strict';

/*
 * Trames sonores — a YouTube soundboard for a tablet.
 *
 * One track plays at a time, looping. Tapping another pad crossfades:
 * the new track rises over FADE_MS while everything else falls from
 * wherever it is. The fade starts only once the new video actually plays,
 * so a slow or broken video never leaves a gap of silence.
 *
 * Several hidden YouTube players ("decks") make the overlap possible.
 */
(function () {
  const FADE_MS = 5000;
  const MAX_PADS = 12;
  const DECK_COUNT = 3;
  const TICK_MS = 50;
  const STORE_KEY = 'soundboard.v1';
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

  // ---------- State ----------

  const state = loadState();
  let editing = false;
  let apiReady = false;
  let current = null; // the deck that is (or is about to be) the one playing
  const decks = [];

  // ---------- DOM ----------

  const $ = (id) => document.getElementById(id);
  const grid = $('grid');
  const stage = $('stage');
  const statusLabel = $('statusLabel');
  const nowTitle = $('nowTitle');
  const fadeFill = $('fadeFill');
  const editToggle = $('editToggle');
  const editLabel = $('editLabel');
  const volume = $('volume');
  const volumeValue = $('volumeValue');
  const dialog = $('padDialog');
  const form = $('padForm');
  const padName = $('padName');
  const padUrl = $('padUrl');
  const formError = $('formError');
  const dialogTitle = $('dialogTitle');
  const deleteBtn = $('deletePad');

  // ---------- Storage ----------

  function loadState() {
    try {
      const data = JSON.parse(localStorage.getItem(STORE_KEY));
      if (data && Array.isArray(data.pads)) {
        return {
          pads: data.pads
            .filter((p) => p && typeof p.title === 'string' && VIDEO_ID.test(p.videoId))
            .slice(0, MAX_PADS),
          volume: clampVolume(data.volume),
        };
      }
    } catch (e) { /* corrupted storage: start fresh */ }
    return { pads: [], volume: 70 };
  }

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ pads: state.pads, volume: state.volume }));
    } catch (e) { /* storage full or disabled: keep working in memory */ }
  }

  function clampVolume(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 70;
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // ---------- YouTube links ----------

  function parseVideoId(raw) {
    const text = (raw || '').trim();
    if (VIDEO_ID.test(text)) return text;
    let url;
    try {
      url = new URL(text.includes('://') ? text : 'https://' + text);
    } catch (e) {
      return null;
    }
    const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
    let id = null;
    if (host === 'youtu.be') {
      id = url.pathname.split('/')[1];
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (url.pathname === '/watch') {
        id = url.searchParams.get('v');
      } else {
        const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
        if (m) id = m[1];
      }
    }
    return id && VIDEO_ID.test(id) ? id : null;
  }

  // ---------- Players ----------

  window.onYouTubeIframeAPIReady = function () {
    for (let i = 0; i < DECK_COUNT; i++) {
      const holder = document.createElement('div');
      holder.id = 'deck-' + i;
      holder.className = 'deck';
      stage.appendChild(holder);
      const deck = { index: i, player: null, ready: false, padId: null, level: 0, target: 0, pending: false, fallback: null };
      deck.player = new YT.Player(holder.id, {
        width: '100%',
        height: '100%',
        playerVars: {
          playsinline: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          iv_load_policy: 3,
          origin: location.origin,
        },
        events: {
          onReady: () => onDeckReady(deck),
          onStateChange: (e) => onDeckState(deck, e.data),
          onError: (e) => onDeckError(deck, e.data),
        },
      });
      decks.push(deck);
    }
  };

  function onDeckReady(deck) {
    deck.ready = true;
    const iframe = deck.player.getIframe();
    iframe.classList.add('deck');
    iframe.setAttribute('tabindex', '-1');
    iframe.setAttribute('title', 'Lecteur YouTube');
    if (decks.every((d) => d.ready)) {
      apiReady = true;
      renderStatus();
    }
  }

  function onDeckState(deck, s) {
    if (!deck.padId) return;
    if (s === YT.PlayerState.ENDED) {
      // Loop forever.
      deck.player.seekTo(0, true);
      deck.player.playVideo();
    } else if (s === YT.PlayerState.PLAYING && deck.pending) {
      beginCrossfade(deck);
    }
  }

  function onDeckError(deck) {
    const pad = findPad(deck.padId);
    if (pad) {
      pad.broken = true;
      saveState();
    }
    const fallback = deck.fallback;
    const wasCurrent = current === deck;
    stopDeck(deck);
    if (wasCurrent && fallback && fallback.padId && fallback.target > 0) current = fallback;
    renderGrid();
    renderStatus();
  }

  function stopDeck(deck) {
    if (deck.player && deck.ready) deck.player.stopVideo();
    deck.padId = null;
    deck.level = 0;
    deck.target = 0;
    deck.pending = false;
    deck.fallback = null;
    if (current === deck) current = null;
  }

  function applyVolume(deck) {
    if (!deck.ready) return;
    // Equal-power curve: the overlap sounds steady instead of dipping.
    const gain = Math.sin((deck.level * Math.PI) / 2);
    deck.player.setVolume(Math.round(state.volume * gain));
  }

  // ---------- Playback ----------

  function pick(pad) {
    requestWakeLock();
    if (!apiReady) {
      flashStatus('Le lecteur YouTube se charge…');
      return;
    }
    if (pad.broken) return;

    // Tapping the lit pad fades to silence.
    if (current && current.padId === pad.id) {
      if (current.pending) stopDeck(current);
      else current.target = 0;
      current = null;
      startTicker();
      renderStatus();
      return;
    }

    // A pad still fading out comes back up from where it is.
    const fading = decks.find((d) => d.padId === pad.id && !d.pending);
    if (fading) {
      if (current && current.pending) stopDeck(current);
      current = fading;
      beginCrossfade(fading);
      renderLevels();
      return;
    }

    // A pad tapped earlier that has not started yet is dropped.
    let fallback = current;
    if (current && current.pending) {
      fallback = current.fallback;
      stopDeck(current);
    }

    const deck = decks.find((d) => !d.padId) ||
      decks.slice().sort((a, b) => a.level - b.level)[0];
    if (deck.padId) stopDeck(deck);

    deck.padId = pad.id;
    deck.level = 0;
    deck.target = 0;
    deck.pending = true;
    deck.fallback = fallback && fallback.padId ? fallback : null;
    deck.player.setVolume(0);
    deck.player.loadVideoById({ videoId: pad.videoId, startSeconds: 0 });
    current = deck;
    renderLevels();
    renderStatus();
  }

  function beginCrossfade(deck) {
    deck.pending = false;
    deck.fallback = null;
    if (current !== deck) {
      // Superseded while loading (should not happen, but stay safe).
      deck.target = 0;
    } else {
      deck.target = 1;
      decks.forEach((d) => { if (d !== deck && d.padId) d.target = 0; });
    }
    startTicker();
    renderStatus();
  }

  let ticker = null;
  let lastTick = 0;

  function startTicker() {
    if (ticker) return;
    lastTick = performance.now();
    ticker = setInterval(tick, TICK_MS);
  }

  function tick() {
    const now = performance.now();
    const step = (now - lastTick) / FADE_MS;
    lastTick = now;
    let moving = false;
    decks.forEach((d) => {
      if (!d.padId || d.pending) return;
      if (d.level < d.target) d.level = Math.min(d.target, d.level + step);
      else if (d.level > d.target) d.level = Math.max(d.target, d.level - step);
      applyVolume(d);
      if (d.level === 0 && d.target === 0) stopDeck(d);
      else if (d.level !== d.target) moving = true;
    });
    if (!moving) {
      clearInterval(ticker);
      ticker = null;
    }
    renderLevels();
    renderStatus();
  }

  function stopPad(padId) {
    decks.forEach((d) => { if (d.padId === padId) stopDeck(d); });
  }

  // ---------- Rendering ----------

  const padEls = new Map();

  function findPad(id) {
    return state.pads.find((p) => p.id === id);
  }

  function renderGrid() {
    grid.textContent = '';
    padEls.clear();
    grid.classList.toggle('is-editing', editing);

    state.pads.forEach((pad, i) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pad' + (pad.broken ? ' is-broken' : '');
      el.dataset.id = pad.id;

      const num = document.createElement('span');
      num.className = 'pad-num';
      num.textContent = String(i + 1).padStart(2, '0');

      const body = document.createElement('span');
      body.className = 'pad-body';
      const title = document.createElement('span');
      title.className = 'pad-title';
      title.textContent = pad.title;
      body.appendChild(title);
      if (pad.broken) {
        const err = document.createElement('span');
        err.className = 'pad-error';
        err.textContent = 'Vidéo indisponible';
        body.appendChild(err);
      }

      el.append(num, body);
      grid.appendChild(el);
      padEls.set(pad.id, el);
    });

    if ((editing || state.pads.length === 0) && state.pads.length < MAX_PADS) {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'pad-add';
      add.dataset.action = 'add';
      add.innerHTML = '<svg aria-hidden="true" width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>Ajouter un pad</span>';
      grid.appendChild(add);
    }

    if (state.pads.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Aucun pad pour l’instant. Ajoutez une trame sonore avec un lien YouTube.';
      grid.appendChild(empty);
    }

    renderLevels();
  }

  function renderLevels() {
    const levels = new Map();
    const loading = new Set();
    decks.forEach((d) => {
      if (!d.padId) return;
      if (d.pending) loading.add(d.padId);
      levels.set(d.padId, Math.max(levels.get(d.padId) || 0, d.level));
    });
    padEls.forEach((el, id) => {
      const level = levels.get(id) || 0;
      el.style.setProperty('--level', level.toFixed(3));
      el.classList.toggle('is-lit', level > 0);
      el.classList.toggle('is-bright', level > 0.5);
      el.classList.toggle('is-loading', loading.has(id));
      el.setAttribute('aria-pressed', current && current.padId === id ? 'true' : 'false');
    });

    let front = current && !current.pending ? current : null;
    if (!front) {
      decks.forEach((d) => { if (d.padId && !d.pending && (!front || d.level > front.level)) front = d; });
    }
    decks.forEach((d) => {
      const iframe = d.ready ? d.player.getIframe() : null;
      if (iframe) iframe.classList.toggle('is-front', d === front);
    });
    stage.classList.toggle('has-video', !!front);
  }

  let flashUntil = 0;

  function flashStatus(text) {
    statusLabel.textContent = text;
    flashUntil = performance.now() + 2000;
    setTimeout(renderStatus, 2100);
  }

  function renderStatus() {
    const remaining = decks.reduce((m, d) => (d.padId && !d.pending ? Math.max(m, Math.abs(d.target - d.level)) : m), 0);
    const pad = current ? findPad(current.padId) : null;
    let label;
    let fill;

    if (editing) {
      label = 'Mode édition · touchez un pad pour le modifier';
      fill = 0;
    } else if (current && current.pending) {
      label = 'Chargement…';
      fill = 0;
    } else if (remaining > 0.001) {
      const seconds = Math.ceil(remaining * FADE_MS / 100) / 10;
      label = 'Fondu enchaîné · ' + seconds.toFixed(1).replace('.', ',') + ' s';
      fill = 1 - remaining;
    } else if (current) {
      label = 'En lecture · en boucle';
      fill = 1;
    } else {
      label = apiReady ? 'Touchez un pad' : 'Chargement du lecteur…';
      fill = 0;
    }

    if (performance.now() >= flashUntil) statusLabel.textContent = label;
    nowTitle.textContent = pad ? pad.title : 'Silence';
    fadeFill.style.width = Math.round(fill * 100) + '%';
  }

  // ---------- Edit mode ----------

  let editingPadId = null;

  function setEditing(on) {
    editing = on;
    editToggle.setAttribute('aria-pressed', String(on));
    editLabel.textContent = on ? 'Terminer' : 'Modifier les pads';
    renderGrid();
    renderStatus();
  }

  function openDialog(pad) {
    editingPadId = pad ? pad.id : null;
    dialogTitle.textContent = pad ? 'Modifier le pad' : 'Nouveau pad';
    padName.value = pad ? pad.title : '';
    padUrl.value = pad ? 'https://www.youtube.com/watch?v=' + pad.videoId : '';
    formError.textContent = '';
    deleteBtn.hidden = !pad;
    dialog.showModal();
    padName.focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = padName.value.trim();
    const videoId = parseVideoId(padUrl.value);
    if (!title) {
      formError.textContent = 'Donnez un nom au pad.';
      padName.focus();
      return;
    }
    if (!videoId) {
      formError.textContent = 'Ce lien YouTube n’est pas reconnu.';
      padUrl.focus();
      return;
    }
    const pad = editingPadId && findPad(editingPadId);
    if (pad) {
      if (pad.videoId !== videoId) {
        stopPad(pad.id);
        pad.videoId = videoId;
        delete pad.broken;
      }
      pad.title = title;
    } else if (state.pads.length < MAX_PADS) {
      state.pads.push({ id: newId(), title, videoId });
    }
    saveState();
    dialog.close();
    renderGrid();
    renderStatus();
  });

  $('cancelPad').addEventListener('click', () => dialog.close());

  deleteBtn.addEventListener('click', () => {
    const pad = editingPadId && findPad(editingPadId);
    if (!pad) return;
    if (!window.confirm('Supprimer le pad « ' + pad.title + ' » ?')) return;
    stopPad(pad.id);
    state.pads = state.pads.filter((p) => p.id !== pad.id);
    saveState();
    dialog.close();
    renderGrid();
    renderStatus();
  });

  editToggle.addEventListener('click', () => setEditing(!editing));

  // ---------- Pad taps and drag-to-reorder ----------

  let drag = null;
  let suppressClick = false;

  grid.addEventListener('click', (e) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    if (e.target.closest('[data-action="add"]')) {
      openDialog(null);
      return;
    }
    const el = e.target.closest('.pad');
    if (!el) return;
    const pad = findPad(el.dataset.id);
    if (!pad) return;
    if (editing) openDialog(pad);
    else pick(pad);
  });

  grid.addEventListener('pointerdown', (e) => {
    requestWakeLock();
    if (!editing) return;
    const el = e.target.closest('.pad');
    if (!el) return;
    drag = { el, id: el.dataset.id, x: e.clientX, y: e.clientY, active: false, over: null };
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 10) return;
      drag.active = true;
      drag.el.classList.add('is-dragging');
    }
    e.preventDefault();
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const over = hit && hit.closest('.pad');
    const target = over && over !== drag.el ? over : null;
    if (drag.over && drag.over !== target) drag.over.classList.remove('is-drop-target');
    if (target) target.classList.add('is-drop-target');
    drag.over = target;
  });

  function endDrag() {
    if (!drag) return;
    if (drag.active) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      if (drag.over) {
        const from = state.pads.findIndex((p) => p.id === drag.id);
        const to = state.pads.findIndex((p) => p.id === drag.over.dataset.id);
        if (from >= 0 && to >= 0) {
          const [moved] = state.pads.splice(from, 1);
          state.pads.splice(to, 0, moved);
          saveState();
        }
      }
      renderGrid();
    }
    drag = null;
  }

  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', () => {
    if (drag && drag.active) renderGrid();
    drag = null;
  });

  // ---------- Volume ----------

  volume.value = state.volume;
  volumeValue.textContent = state.volume;
  volume.addEventListener('input', () => {
    state.volume = clampVolume(volume.value);
    volumeValue.textContent = state.volume;
    decks.forEach((d) => { if (d.padId && !d.pending) applyVolume(d); });
    saveState();
  });

  // ---------- Keep the screen on ----------

  let wakeLock = null;

  async function requestWakeLock() {
    if (wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (e) { /* refused (battery saver, insecure origin): carry on */ }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestWakeLock();
  });

  // ---------- Start ----------

  renderGrid();
  renderStatus();
  requestWakeLock();

  // Tell the user if YouTube never loads (offline, blocked).
  setTimeout(() => {
    if (!apiReady) flashStatus('YouTube ne répond pas · vérifiez la connexion');
  }, 10000);
})();
