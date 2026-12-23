'use strict';

/*
 * Trames sonores — a YouTube soundboard for a tablet.
 *
 * Two channels play side by side: "mood" and "sfx" (sound effects).
 * Within a channel one track plays at a time, looping. Tapping another
 * pad of that channel crossfades: the new track rises over FADE_MS while
 * the channel's other tracks fall from wherever they are. The fade starts
 * only once the new video actually plays, so a slow or broken video never
 * leaves a gap of silence.
 *
 * Each channel owns a few YouTube players ("decks") so tracks can overlap.
 */
(function () {
  const FADE_MS = 5000;
  const MAX_PER_CHANNEL = 8;
  const DECKS_PER_CHANNEL = 3;
  const TICK_MS = 50;
  const STORE_KEY = 'soundboard.v1';
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  const MAX_LINKS = 50;
  const CHANNEL_KEYS = ['mood', 'sfx'];

  const $ = (id) => document.getElementById(id);

  // ---------- State ----------

  const state = loadState();
  let editing = false;
  let apiReady = false;

  const channels = {};
  CHANNEL_KEYS.forEach((key) => {
    channels[key] = {
      key,
      decks: [],
      current: null, // the deck that is (or is about to be) the one playing
      stage: $('stage-' + key),
      grid: $('grid-' + key),
      now: $('now-' + key),
      status: $('status-' + key),
      fade: $('fade-' + key),
      fader: $('volume-' + key),
      faderValue: $('volumeValue-' + key),
      flashUntil: 0,
    };
  });
  const allDecks = () => CHANNEL_KEYS.flatMap((k) => channels[k].decks);

  // ---------- DOM ----------

  const sections = $('sections');
  const editToggle = $('editToggle');
  const editLabel = $('editLabel');
  const dialog = $('padDialog');
  const form = $('padForm');
  const padName = $('padName');
  const padUrl = $('padUrl');
  const formError = $('formError');
  const dialogTitle = $('dialogTitle');
  const deleteBtn = $('deletePad');

  // ---------- Storage ----------

  function loadState() {
    const fresh = { pads: [], volumes: { mood: 70, sfx: 70 } };
    try {
      const data = JSON.parse(localStorage.getItem(STORE_KEY));
      if (!data || !Array.isArray(data.pads)) return fresh;
      const count = { mood: 0, sfx: 0 };
      const pads = [];
      data.pads.forEach((p) => {
        if (!p || typeof p.title !== 'string') return;
        // Pads saved with a single link get a list of one.
        const ids = Array.isArray(p.videoIds) ? p.videoIds : [p.videoId];
        const videoIds = ids.filter((id) => VIDEO_ID.test(id)).slice(0, MAX_LINKS);
        if (!videoIds.length) return;
        // Pads saved before channels existed become mood pads.
        const category = p.category === 'sfx' ? 'sfx' : 'mood';
        if (count[category] >= MAX_PER_CHANNEL) return;
        count[category]++;
        const pad = { ...p, videoIds, category };
        delete pad.videoId;
        pads.push(pad);
      });
      const v = data.volumes || {};
      return {
        pads,
        volumes: {
          mood: clampVolume(v.mood !== undefined ? v.mood : data.volume),
          sfx: clampVolume(v.sfx),
        },
      };
    } catch (e) {
      return fresh; // corrupted storage: start fresh
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ pads: state.pads, volumes: state.volumes }));
    } catch (e) { /* storage full or disabled: keep working in memory */ }
  }

  function clampVolume(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 70;
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function padsOf(key) {
    return state.pads.filter((p) => p.category === key);
  }

  function findPad(id) {
    return state.pads.find((p) => p.id === id);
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
    CHANNEL_KEYS.forEach((key) => {
      const ch = channels[key];
      for (let i = 0; i < DECKS_PER_CHANNEL; i++) {
        const holder = document.createElement('div');
        holder.id = 'deck-' + key + '-' + i;
        holder.className = 'deck';
        ch.stage.appendChild(holder);
        const deck = { channel: ch, player: null, ready: false, padId: null, level: 0, target: 0, pending: false, fallback: null };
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
            onError: () => onDeckError(deck),
          },
        });
        ch.decks.push(deck);
      }
    });
  };

  function onDeckReady(deck) {
    deck.ready = true;
    const iframe = deck.player.getIframe();
    iframe.classList.add('deck');
    iframe.setAttribute('tabindex', '-1');
    iframe.setAttribute('title', 'Lecteur YouTube');
    if (allDecks().every((d) => d.ready)) {
      apiReady = true;
      renderStatus();
    }
  }

  function onDeckState(deck, s) {
    if (!deck.padId) return;
    if (s === YT.PlayerState.ENDED) {
      const pad = findPad(deck.padId);
      if (pad && pad.videoIds.length > 1) {
        // Play the pad's next track, wrapping around: an endless playlist.
        playTrack(deck, nextTrack(pad, deck, deck.track));
        renderStatus();
      } else {
        // A single track loops forever.
        deck.player.seekTo(0, true);
        deck.player.playVideo();
      }
    } else if (s === YT.PlayerState.PLAYING && deck.pending) {
      beginCrossfade(deck);
    }
  }

  function onDeckError(deck) {
    const ch = deck.channel;
    const pad = findPad(deck.padId);
    // One bad link in a list: skip to the next track that has not failed.
    if (pad && deck.failed) {
      deck.failed.add(deck.track);
      if (deck.failed.size < pad.videoIds.length) {
        playTrack(deck, nextTrack(pad, deck, deck.track));
        renderStatus();
        return;
      }
    }
    if (pad) {
      pad.broken = true;
      saveState();
    }
    const fallback = deck.fallback;
    const wasCurrent = ch.current === deck;
    stopDeck(deck);
    if (wasCurrent && fallback && fallback.padId && fallback.target > 0) ch.current = fallback;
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
    deck.track = 0;
    deck.failed = null;
    if (deck.channel.current === deck) deck.channel.current = null;
  }

  // The index after `from` in the pad's list, skipping links that failed.
  function nextTrack(pad, deck, from) {
    const n = pad.videoIds.length;
    for (let step = 1; step <= n; step++) {
      const i = (from + step) % n;
      if (!deck.failed || !deck.failed.has(i)) return i;
    }
    return from;
  }

  function playTrack(deck, index) {
    const pad = findPad(deck.padId);
    if (!pad) return;
    deck.track = index;
    deck.player.loadVideoById({ videoId: pad.videoIds[index], startSeconds: 0 });
  }

  function applyVolume(deck) {
    if (!deck.ready) return;
    // Equal-power curve: the overlap sounds steady instead of dipping.
    const gain = Math.sin((deck.level * Math.PI) / 2);
    deck.player.setVolume(Math.round(state.volumes[deck.channel.key] * gain));
  }

  // ---------- Playback ----------

  function pick(pad) {
    requestWakeLock();
    const ch = channels[pad.category];
    if (!apiReady) {
      flashStatus(ch, 'Le lecteur YouTube se charge…');
      return;
    }
    if (pad.broken) return;

    // Tapping the lit pad fades its channel to silence.
    if (ch.current && ch.current.padId === pad.id) {
      if (ch.current.pending) stopDeck(ch.current);
      else ch.current.target = 0;
      ch.current = null;
      startTicker();
      renderLevels();
      renderStatus();
      return;
    }

    // A pad still fading out comes back up from where it is.
    const fading = ch.decks.find((d) => d.padId === pad.id && !d.pending);
    if (fading) {
      if (ch.current && ch.current.pending) stopDeck(ch.current);
      ch.current = fading;
      beginCrossfade(fading);
      renderLevels();
      return;
    }

    // A pad tapped earlier that has not started yet is dropped.
    let fallback = ch.current;
    if (ch.current && ch.current.pending) {
      fallback = ch.current.fallback;
      stopDeck(ch.current);
    }

    const deck = ch.decks.find((d) => !d.padId) ||
      ch.decks.slice().sort((a, b) => a.level - b.level)[0];
    if (deck.padId) stopDeck(deck);

    deck.padId = pad.id;
    deck.level = 0;
    deck.target = 0;
    deck.pending = true;
    deck.fallback = fallback && fallback.padId ? fallback : null;
    deck.failed = new Set();
    deck.player.setVolume(0);
    // Start on a random track; the following ones play in order after it.
    playTrack(deck, Math.floor(Math.random() * pad.videoIds.length));
    ch.current = deck;
    renderLevels();
    renderStatus();
  }

  function beginCrossfade(deck) {
    const ch = deck.channel;
    deck.pending = false;
    deck.fallback = null;
    if (ch.current !== deck) {
      deck.target = 0; // superseded while loading
    } else {
      deck.target = 1;
      ch.decks.forEach((d) => { if (d !== deck && d.padId) d.target = 0; });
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
    allDecks().forEach((d) => {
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
    allDecks().forEach((d) => { if (d.padId === padId) stopDeck(d); });
  }

  // ---------- Rendering ----------

  const padEls = new Map();

  function renderGrid() {
    padEls.clear();
    sections.classList.toggle('is-editing', editing);

    CHANNEL_KEYS.forEach((key) => {
      const grid = channels[key].grid;
      grid.textContent = '';
      const pads = padsOf(key);

      pads.forEach((pad, i) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'pad' + (pad.broken ? ' is-broken' : '');
        el.dataset.id = pad.id;

        const num = document.createElement('span');
        num.className = 'pad-num';
        num.textContent = String(i + 1).padStart(2, '0');
        if (pad.videoIds.length > 1) {
          const count = document.createElement('span');
          count.className = 'pad-count';
          count.textContent = pad.videoIds.length + ' morceaux';
          num.appendChild(count);
        }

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

      if ((editing || pads.length === 0) && pads.length < MAX_PER_CHANNEL) {
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'pad-add';
        add.dataset.action = 'add';
        add.dataset.channel = key;
        add.innerHTML = '<svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>Ajouter un pad</span>';
        grid.appendChild(add);
      }
    });

    renderLevels();
  }

  function renderLevels() {
    const levels = new Map();
    const loading = new Set();
    const lit = new Set();
    allDecks().forEach((d) => {
      if (!d.padId) return;
      if (d.pending) loading.add(d.padId);
      levels.set(d.padId, Math.max(levels.get(d.padId) || 0, d.level));
    });
    CHANNEL_KEYS.forEach((k) => { const c = channels[k].current; if (c) lit.add(c.padId); });

    padEls.forEach((el, id) => {
      const level = levels.get(id) || 0;
      el.style.setProperty('--level', level.toFixed(3));
      el.classList.toggle('is-lit', level > 0);
      el.classList.toggle('is-bright', level > 0.5);
      el.classList.toggle('is-loading', loading.has(id));
      el.setAttribute('aria-pressed', lit.has(id) ? 'true' : 'false');
    });

    CHANNEL_KEYS.forEach((key) => {
      const ch = channels[key];
      let front = ch.current && !ch.current.pending ? ch.current : null;
      if (!front) {
        ch.decks.forEach((d) => { if (d.padId && !d.pending && (!front || d.level > front.level)) front = d; });
      }
      ch.decks.forEach((d) => {
        const iframe = d.ready ? d.player.getIframe() : null;
        if (iframe) iframe.classList.toggle('is-front', d === front);
      });
      ch.stage.classList.toggle('has-video', !!front);
    });
  }

  function flashStatus(ch, text) {
    ch.status.textContent = text;
    ch.flashUntil = performance.now() + 2000;
    setTimeout(renderStatus, 2100);
  }

  function renderStatus() {
    CHANNEL_KEYS.forEach((key) => {
      const ch = channels[key];
      const remaining = ch.decks.reduce((m, d) => (d.padId && !d.pending ? Math.max(m, Math.abs(d.target - d.level)) : m), 0);
      const pad = ch.current ? findPad(ch.current.padId) : null;
      let label;
      let fill;

      if (editing) {
        label = 'Mode édition';
        fill = 0;
      } else if (ch.current && ch.current.pending) {
        label = 'Chargement…';
        fill = 0;
      } else if (remaining > 0.001) {
        const seconds = Math.ceil(remaining * FADE_MS / 100) / 10;
        label = 'Fondu · ' + seconds.toFixed(1).replace('.', ',') + ' s';
        fill = 1 - remaining;
      } else if (ch.current && pad && pad.videoIds.length > 1) {
        label = 'Morceau ' + (ch.current.track + 1) + '/' + pad.videoIds.length + ' · enchaînement';
        fill = 1;
      } else if (ch.current) {
        label = 'En boucle';
        fill = 1;
      } else {
        label = apiReady ? '' : 'Chargement du lecteur…';
        fill = 0;
      }

      if (performance.now() >= ch.flashUntil) ch.status.textContent = label;
      ch.now.textContent = pad ? pad.title : 'Silence';
      ch.fade.style.width = Math.round(fill * 100) + '%';
    });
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

  function setCategoryChoice(key) {
    form.elements.category.value = key;
  }

  function openDialog(pad, category) {
    editingPadId = pad ? pad.id : null;
    dialogTitle.textContent = pad ? 'Modifier le pad' : 'Nouveau pad';
    setCategoryChoice(pad ? pad.category : category || 'mood');
    padName.value = pad ? pad.title : '';
    padUrl.value = pad ? pad.videoIds.map((id) => 'https://www.youtube.com/watch?v=' + id).join('\n') : '';
    formError.textContent = '';
    deleteBtn.hidden = !pad;
    dialog.showModal();
    padName.focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = padName.value.trim();
    const lines = padUrl.value.split(/[\n,]+/).map((l) => l.trim()).filter(Boolean);
    const videoIds = [];
    const bad = [];
    lines.forEach((line) => {
      const id = parseVideoId(line);
      if (!id) bad.push(line);
      else if (!videoIds.includes(id)) videoIds.push(id);
    });
    const category = form.elements.category.value === 'sfx' ? 'sfx' : 'mood';
    const pad = editingPadId && findPad(editingPadId);

    if (!title) {
      formError.textContent = 'Donnez un nom au pad.';
      padName.focus();
      return;
    }
    if (bad.length) {
      formError.textContent = (bad.length > 1 ? 'Liens non reconnus : ' : 'Lien non reconnu : ') + bad.slice(0, 2).join(', ') + (bad.length > 2 ? '…' : '');
      padUrl.focus();
      return;
    }
    if (!videoIds.length) {
      formError.textContent = 'Ajoutez au moins un lien YouTube.';
      padUrl.focus();
      return;
    }
    if (videoIds.length > MAX_LINKS) {
      formError.textContent = 'Un pad peut contenir ' + MAX_LINKS + ' liens au maximum.';
      padUrl.focus();
      return;
    }
    if ((!pad || pad.category !== category) && padsOf(category).length >= MAX_PER_CHANNEL) {
      formError.textContent = 'Cette catégorie est pleine (' + MAX_PER_CHANNEL + ' pads au maximum).';
      return;
    }

    if (pad) {
      const linksChanged = pad.videoIds.join() !== videoIds.join();
      if (linksChanged || pad.category !== category) stopPad(pad.id);
      if (linksChanged) {
        pad.videoIds = videoIds;
        delete pad.broken;
      }
      if (pad.category !== category) {
        // Moving to another channel puts the pad at the end of it.
        state.pads = state.pads.filter((p) => p !== pad);
        pad.category = category;
        state.pads.push(pad);
      }
      pad.title = title;
    } else {
      state.pads.push({ id: newId(), title, videoIds, category });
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

  sections.addEventListener('click', (e) => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const add = e.target.closest('[data-action="add"]');
    if (add) {
      openDialog(null, add.dataset.channel);
      return;
    }
    const el = e.target.closest('.pad');
    if (!el) return;
    const pad = findPad(el.dataset.id);
    if (!pad) return;
    if (editing) openDialog(pad);
    else pick(pad);
  });

  sections.addEventListener('pointerdown', (e) => {
    requestWakeLock();
    if (!editing) return;
    const el = e.target.closest('.pad');
    if (!el) return;
    drag = { el, id: el.dataset.id, grid: el.parentElement, x: e.clientX, y: e.clientY, active: false, over: null };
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
    // Pads only move within their own section.
    const target = over && over !== drag.el && over.parentElement === drag.grid ? over : null;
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

  CHANNEL_KEYS.forEach((key) => {
    const ch = channels[key];
    ch.fader.value = state.volumes[key];
    ch.faderValue.textContent = state.volumes[key];
    ch.fader.addEventListener('input', () => {
      state.volumes[key] = clampVolume(ch.fader.value);
      ch.faderValue.textContent = state.volumes[key];
      ch.decks.forEach((d) => { if (d.padId && !d.pending) applyVolume(d); });
      saveState();
    });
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
    if (!apiReady) CHANNEL_KEYS.forEach((k) => flashStatus(channels[k], 'YouTube ne répond pas'));
  }, 10000);
})();
