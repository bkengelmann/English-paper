/* Whipstitch: screens and touch handling. The quilt math lives in model.js (window.EPP). */
(function () {
  'use strict';
  const M = window.EPP;
  const KEY = 'whipstitch-v1', PKEY = 'whipstitch-photos-v1';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 9);
  const r3 = (v) => Math.round(v * 1000) / 1000;

  // ---------- state ----------
  let S, photos = {};
  const undoStack = [], redoStack = [];
  let tab = 'design', tool = 'paint', curFab = null, valueView = false;
  let view = null; // {x, y, w, h} in inches
  let cellCache = { sig: '', cells: [], nb: null, byKey: {} };

  function load() {
    try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
    try { photos = JSON.parse(localStorage.getItem(PKEY)) || {}; } catch (e) { photos = {}; }
    if (!S || !Array.isArray(S.quilts) || !S.quilts.length) {
      S = { quilts: [], cur: null, settings: { sa: 0.375, usable: 40, cushion: 0.1, printFix: 1 } };
      const q = fromStarter(M.STARTERS[0]);
      S.quilts.push(q); S.cur = q.id;
    }
    S.settings = Object.assign({ sa: 0.375, usable: 40, cushion: 0.1, printFix: 1 }, S.settings || {});
    if (!S.quilts.find((q) => q.id === S.cur)) S.cur = S.quilts[0].id;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: the phone’s storage for this app is full.'); }
  }
  function savePhotos() {
    try { localStorage.setItem(PKEY, JSON.stringify(photos)); return true; } catch (e) { toast('Storage is full, so that photo can’t be kept. Remove a fabric photo and try again.'); return false; }
  }
  const Q = () => S.quilts.find((q) => q.id === S.cur);

  function fromStarter(st) {
    const fabrics = st.fabrics.map(([name, color]) => ({ id: 'f' + uid(), name, color, photo: false, scale: 4, have: '' }));
    const q = { id: 'q' + uid(), name: st.name, tiling: st.tiling, s: st.s, w: st.w, h: st.h, edge: st.edge, opts: Object.assign({}, M.DEF_OPTS, st.opts || {}), fabrics, fills: {} };
    const cells = M.generate(q.tiling, q.s, q.w, q.h, q.edge, null, q.opts);
    q.fills = st.fill(cells, fabrics.map((f) => f.id));
    return q;
  }
  function blankQuilt() {
    const colors = [['Honey', '#e0a63a'], ['Plum', '#6b3a6d'], ['Cream', '#f2e9d8'], ['Sage', '#8faa7c']];
    return { id: 'q' + uid(), name: 'New quilt', tiling: 'hex', s: 1, w: 36, h: 42, edge: 'whole', opts: Object.assign({}, M.DEF_OPTS), fabrics: colors.map(([name, color]) => ({ id: 'f' + uid(), name, color, photo: false, scale: 4, have: '' })), fills: {} };
  }

  // Undo keeps whole copies of the current quilt.
  function checkpoint() {
    undoStack.push(JSON.stringify(Q())); if (undoStack.length > 60) undoStack.shift();
    redoStack.length = 0; histBtns();
  }
  function restore(json) {
    const q = JSON.parse(json), i = S.quilts.findIndex((x) => x.id === q.id);
    if (i >= 0) S.quilts[i] = q; else S.quilts.push(q);
    S.cur = q.id;
  }
  function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(Q())); restore(undoStack.pop()); save(); render(); }
  function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(Q())); restore(redoStack.pop()); save(); render(); }
  function histBtns() { $('#undoBtn').disabled = !undoStack.length; $('#redoBtn').disabled = !redoStack.length; }

  function cells() {
    const q = Q(), sig = [q.tiling, q.s, q.w, q.h, q.edge, JSON.stringify(qo(q))].join('|');
    if (cellCache.sig !== sig) {
      const cs = M.generate(q.tiling, q.s, q.w, q.h, q.edge, null, qo(q));
      cellCache = { sig, cells: cs, nb: null, byKey: Object.fromEntries(cs.map((c) => [c.key, c])) };
    }
    return cellCache.cells;
  }
  const qo = (q) => Object.assign({}, M.DEF_OPTS, (q || Q()).opts || {});
  const calcOpts = (q) => Object.assign({}, S.settings, qo(q));
  const sName = (sh, q) => M.shapeName(sh, qo(q));
  const nb = () => { cells(); if (!cellCache.nb) cellCache.nb = M.neighbours(cellCache.cells); return cellCache.nb; };
  const fab = (id) => Q().fabrics.find((f) => f.id === id);

  // ---------- small UI helpers ----------
  let toastT;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
  }
  function openSheet(html, cls) {
    const sh = $('#sheet'); sh.className = 'sheet ' + (cls || ''); sh.innerHTML = '<div class="grab"></div>' + html; sh.hidden = false; $('#sheetBack').hidden = false;
  }
  function closeSheet() { $('#sheet').hidden = true; $('#sheetBack').hidden = true; $('#sheet').innerHTML = ''; }

  function fillOf(f) { return !f ? null : (f.photo && photos[f.id] ? 'url(#pf-' + f.id + ')' : f.color); }
  function swatch(f, size, extra) {
    const st = f.photo && photos[f.id] ? `background-image:url(${photos[f.id]});background-size:cover` : `background:${f.color}`;
    return `<span class="sw" style="${st};width:${size || 28}px;height:${size || 28}px${extra ? ';' + extra : ''}"></span>`;
  }
  const pathD = (pts) => 'M' + pts.map(([x, y]) => r3(x) + ' ' + r3(y)).join('L') + 'Z';
  function patternDefs(q, scaleFix) {
    return q.fabrics.filter((f) => f.photo && photos[f.id]).map((f) => {
      const s = (f.scale || 4) * (scaleFix || 1);
      return `<pattern id="pf-${f.id}" patternUnits="userSpaceOnUse" width="${s}" height="${s}"${f.rot ? ` patternTransform="rotate(${f.rot})"` : ''}><image href="${photos[f.id]}" width="${s}" height="${s}" preserveAspectRatio="none"/></pattern>`;
    }).join('');
  }
  // The whole quilt as SVG (used on the design screen and on the printed pattern).
  function quiltSVG(q, cs, attrs, forPrint) {
    const line = forPrint ? ` stroke="#2a1730" stroke-opacity=".6" stroke-width="${r3(Math.max(q.w, q.h) / 900)}" stroke-linejoin="round"` : '';
    const parts = cs.map((c) => {
      const f = fab(q.fills[c.key]), fill = fillOf(f);
      return `<path data-k="${c.key}" d="${pathD(c.pts)}"${fill ? ` fill="${fill}"` : (forPrint ? ' fill="#f4ecdf"' : ' class="empty"')}${line}/>`;
    }).join('');
    const clip = q.edge === 'trim' ? `<clipPath id="qclip"><rect x="0" y="0" width="${q.w}" height="${q.h}"/></clipPath>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" ${attrs || ''}><defs>${patternDefs(q)}${clip}</defs>` +
      `<rect class="qbed" x="0" y="0" width="${q.w}" height="${q.h}" fill="none"/>` +
      `<g class="cells"${q.edge === 'trim' ? ' clip-path="url(#qclip)"' : ''}>${parts}</g>` +
      (forPrint ? '' : `<rect class="qedge" x="0" y="0" width="${q.w}" height="${q.h}" fill="none"/>`) + '</svg>';
  }

  // ---------- render ----------
  function render() {
    const q = Q();
    $('#qname').textContent = q.name;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    histBtns();
    if (!q.fabrics.find((f) => f.id === curFab)) curFab = q.fabrics[0] ? q.fabrics[0].id : null;
    const v = $('#view'); v.className = 'view-' + tab;
    if (tab === 'design') renderDesign(v);
    else if (tab === 'fabrics') renderFabrics(v);
    else if (tab === 'cut') renderCut(v);
    else renderPrint(v);
  }

  // ----- design -----
  const TOOLS = [
    ['paint', 'Paint', '<path d="M4 20c2 0 3-1 3-3a3 3 0 0 1 3-3l7-9 2 2-9 7a3 3 0 0 1-3 3c0 2-1 3-3 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'],
    ['ring', 'Ring', '<path d="M12 9.5l2.2 1.25v2.5L12 14.5l-2.2-1.25v-2.5z" fill="currentColor"/><path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2"/>'],
    ['row', 'Row', '<path d="M3 12h18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M3 7h18M3 17h18" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 2.5" opacity=".6"/>'],
    ['col', 'Column', '<path d="M12 3v18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 3v18M17 3v18" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 2.5" opacity=".6"/>'],
    ['fill', 'Fill', '<path d="M5 11l7-7 7 7-7 7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 11h14l-7 7z" fill="currentColor"/><path d="M20 15s2 2.5 2 3.5a2 2 0 0 1-4 0c0-1 2-3.5 2-3.5z" fill="currentColor"/>'],
    ['pick', 'Pick', '<path d="M14 4l6 6-2 2-1-1-7 7H7v-3l7-7-1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'],
    ['erase', 'Erase', '<path d="M3 17l9-9 6 6-5 5H7zM8 13l5 5M14 20h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'],
    ['move', 'Move', '<path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'],
  ];
  // Mirror painting: every stroke is repeated across the middle of the quilt.
  const MIRROR_LABEL = { off: 'Mirror', lr: 'Mirror ↔', tb: 'Mirror ↕', quad: 'Mirror ✚', six: 'Turn ✳' };
  const SIX_FOLD = { hex: 1, diamonds: 1, triangles: 1, hextri: 1, stars: 1, kites: 1 };
  let mirror = 'off';
  function nextMirror() {
    const order = ['off', 'lr', 'tb', 'quad'].concat(SIX_FOLD[Q().tiling] ? ['six'] : []);
    mirror = order[(order.indexOf(mirror) + 1) % order.length];
  }
  function findCell(x, y, shape) {
    const q = Q(), g = q.s;
    if (!cellCache.grid) {
      cellCache.grid = new Map();
      for (const c of cells()) { const id = Math.floor(c.cx / g) + ',' + Math.floor(c.cy / g); if (!cellCache.grid.has(id)) cellCache.grid.set(id, []); cellCache.grid.get(id).push(c); }
    }
    const gx = Math.floor(x / g), gy = Math.floor(y / g);
    let best = null, bd = 0.2 * g;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const c of cellCache.grid.get((gx + a) + ',' + (gy + b)) || []) {
      const d = Math.hypot(c.cx - x, c.cy - y);
      if (c.shape === shape && d < bd) { bd = d; best = c; }
    }
    return best ? best.key : null;
  }
  function mirrorKeys(k) {
    const c = cellCache.byKey[k];
    if (mirror === 'off' || !c) return [k];
    const q = Q(), ox = q.w / 2, oy = q.h / 2, dx = c.cx - ox, dy = c.cy - oy, pts = [];
    if (mirror === 'lr' || mirror === 'quad') pts.push([-dx, dy]);
    if (mirror === 'tb' || mirror === 'quad') pts.push([dx, -dy]);
    if (mirror === 'quad') pts.push([-dx, -dy]);
    if (mirror === 'six') for (let a = 1; a < 6; a++) { const t = a * Math.PI / 3; pts.push([dx * Math.cos(t) - dy * Math.sin(t), dx * Math.sin(t) + dy * Math.cos(t)]); }
    const out = new Set([k]);
    for (const [x, y] of pts) { const m = findCell(ox + x, oy + y, c.shape); if (m) out.add(m); }
    return [...out];
  }
  function lineKeys(k, axis) {
    const c = cellCache.byKey[k], tol = 0.03 * Q().s;
    return c ? cells().filter((d) => Math.abs((axis === 'row' ? d.cy - c.cy : d.cx - c.cx)) < tol).map((d) => d.key) : [];
  }
  function renderDesign(v) {
    const q = Q(), cs = cells(), cnt = M.counts(cs, q.fills);
    const shapeLine = Object.keys(cnt.byShape).map((sh) => M.plural(cnt.byShape[sh], sh)).join(' + ');
    v.innerHTML = `
      <div class="canvas-wrap${valueView ? ' value' : ''}" id="cw">
        ${quiltSVG(q, cs, 'id="qsvg"')}
        <div class="zoom">
          <button class="ibtn" data-act="zoom" data-z="0.8" aria-label="Zoom in">+</button>
          <button class="ibtn" data-act="zoom" data-z="1.25" aria-label="Zoom out">−</button>
          <button class="ibtn" data-act="fit" aria-label="Fit"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
        </div>
        <div class="info" id="info">${infoText(q, cnt, shapeLine)}</div>
      </div>
      <div class="palette" id="palette">${q.fabrics.map((f) => `<button class="chip${f.id === curFab ? ' on' : ''}" data-act="fab" data-id="${f.id}" aria-label="${esc(f.name)}">${swatch(f, 30)}</button>`).join('')}
        <button class="chip add" data-act="addfab" aria-label="Add fabric">+</button></div>
      <div class="tools">${TOOLS.map(([id, label, ic]) => `<button class="tool${tool === id ? ' on' : ''}" data-act="tool" data-tool="${id}"><svg viewBox="0 0 24 24">${ic}</svg><span>${label}</span></button>`).join('')}</div>
      <div class="tools tools2">
        <button data-act="layout">Layout</button>
        <button data-act="mirror" class="${mirror !== 'off' ? 'on' : ''}">${MIRROR_LABEL[mirror]}</button>
        <button data-act="value" class="${valueView ? 'on' : ''}">Value</button>
        <button data-act="more">More</button>
      </div>`;
    setupCanvas();
  }
  function infoText(q, cnt, shapeLine) {
    return `${q.w}″ × ${q.h}″ · ${M.inch(q.s)} edge · ${esc(shapeLine)}${cnt.unassigned ? ` · <b>${cnt.unassigned} empty</b>` : ''}`;
  }
  function updateInfo() {
    const q = Q(), cnt = M.counts(cells(), q.fills), el = $('#info');
    if (el) el.innerHTML = infoText(q, cnt, Object.keys(cnt.byShape).map((sh) => M.plural(cnt.byShape[sh], sh)).join(' + '));
  }

  function fitView() {
    const q = Q(), cw = $('#cw');
    let b = { x0: 0, y0: 0, x1: q.w, y1: q.h };
    if (q.edge !== 'trim') for (const c of cells()) for (const [x, y] of c.pts) { b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y); }
    const pad = Math.max(q.w, q.h) * 0.04;
    const w = b.x1 - b.x0 + pad * 2, h = b.y1 - b.y0 + pad * 2;
    const r = cw ? cw.getBoundingClientRect() : { width: 360, height: 420 };
    const aspect = (r.width || 360) / (r.height || 420);
    let vw = w, vh = h;
    if (vw / vh < aspect) vw = vh * aspect; else vh = vw / aspect;
    view = { x: (b.x0 + b.x1) / 2 - vw / 2, y: (b.y0 + b.y1) / 2 - vh / 2, w: vw, h: vh, sig: cellCache.sig, aspect };
  }
  function applyView() {
    const s = $('#qsvg'); if (s) s.setAttribute('viewBox', `${r3(view.x)} ${r3(view.y)} ${r3(view.w)} ${r3(view.h)}`);
  }
  function zoomAt(k, px, py) {
    // px, py: point in inches that stays put
    const nw = Math.min(Math.max(view.w * k, 2), 400);
    const kk = nw / view.w;
    view.x = px - (px - view.x) * kk; view.y = py - (py - view.y) * kk; view.w = nw; view.h = view.h * kk;
    applyView();
  }

  // Touch: one finger paints (or pans with Move), two fingers pinch and pan.
  function setupCanvas() {
    const svg = $('#qsvg'), cw = $('#cw');
    const r = cw.getBoundingClientRect(), aspect = (r.width || 360) / (r.height || 420);
    if (!view || view.sig !== cellCache.sig || Math.abs(view.aspect - aspect) > 0.01) fitView();
    applyView();
    const ptrs = new Map();
    let stroke = null, pinch = null, panStart = null, moved = false, startPt = null, downKey = null;
    const toIn = (cx, cy) => {
      const rr = svg.getBoundingClientRect(), w = rr.width || 360, h = rr.height || 420;
      return [view.x + (cx - (rr.left || 0)) / w * view.w, view.y + (cy - (rr.top || 0)) / h * view.h];
    };
    const cellAt = (e, useTarget) => {
      let el = null;
      if (!useTarget && document.elementFromPoint) el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || !el.closest) el = e.target;
      const p = el && el.closest ? el.closest('[data-k]') : null;
      return p ? p.getAttribute('data-k') : null;
    };
    const down = (e) => {
      e.preventDefault();
      if (svg.setPointerCapture && e.pointerId != null) { try { svg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
      ptrs.set(e.pointerId == null ? 1 : e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 1) {
        moved = false; startPt = [e.clientX, e.clientY]; downKey = cellAt(e, true);
        if (tool === 'paint' || tool === 'erase') {
          stroke = { before: JSON.stringify(Q()), changed: false };
          const k = cellAt(e, true); if (k) paintCell(k, stroke);
        } else if (tool === 'move') panStart = { pt: [e.clientX, e.clientY], v: Object.assign({}, view) };
      } else if (ptrs.size === 2) {
        if (stroke && stroke.changed) { restore(stroke.before); refreshFills(); }
        stroke = null; panStart = null;
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v: Object.assign({}, view) };
      }
    };
    const move = (e) => {
      const id = e.pointerId == null ? 1 : e.pointerId;
      if (!ptrs.has(id)) return;
      ptrs.set(id, [e.clientX, e.clientY]);
      if (startPt && Math.hypot(e.clientX - startPt[0], e.clientY - startPt[1]) > 6) moved = true;
      if (pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const rr = svg.getBoundingClientRect(), w = rr.width || 360;
        const k = pinch.d / d, pv = pinch.v;
        const nw = Math.min(Math.max(pv.w * k, 2), 400), kk = nw / pv.w;
        // keep the point under the starting midpoint under the fingers
        const fx = pv.x + (pinch.mid[0] - (rr.left || 0)) / w * pv.w, fy = pv.y + (pinch.mid[1] - (rr.top || 0)) / (rr.height || 420) * pv.h;
        view.w = nw; view.h = pv.h * kk;
        view.x = fx - (mid[0] - (rr.left || 0)) / w * view.w; view.y = fy - (mid[1] - (rr.top || 0)) / (rr.height || 420) * view.h;
        applyView(); return;
      }
      if (stroke) { const k = cellAt(e); if (k) paintCell(k, stroke); }
      else if (panStart) {
        const rr = svg.getBoundingClientRect(), w = rr.width || 360;
        view.x = panStart.v.x - (e.clientX - panStart.pt[0]) / w * view.w;
        view.y = panStart.v.y - (e.clientY - panStart.pt[1]) / w * view.w;
        applyView();
      }
    };
    const up = (e) => {
      const id = e.pointerId == null ? 1 : e.pointerId;
      const wasSingle = ptrs.size === 1 && !pinch;
      ptrs.delete(id);
      if (ptrs.size < 2) pinch = null;
      if (ptrs.size) return;
      if (stroke) {
        if (stroke.changed) { undoStack.push(stroke.before); if (undoStack.length > 60) undoStack.shift(); redoStack.length = 0; save(); updateInfo(); histBtns(); }
        stroke = null;
      } else if (wasSingle && !moved && e.type !== 'pointercancel') {
        // the pointer is captured, so the piece comes from where the finger went down
        if (downKey) tapTool(downKey);
      }
      panStart = null;
    };
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = toIn(e.clientX, e.clientY); zoomAt(e.deltaY > 0 ? 1.1 : 0.9, x, y); }, { passive: false });
  }

  function setFillEl(k) {
    const el = document.querySelector(`#qsvg [data-k="${k}"]`); if (!el) return;
    const fill = fillOf(fab(Q().fills[k]));
    if (fill) { el.setAttribute('fill', fill); el.removeAttribute('class'); } else { el.removeAttribute('fill'); el.setAttribute('class', 'empty'); }
  }
  function refreshFills() { cells().forEach((c) => setFillEl(c.key)); updateInfo(); }
  function paintCell(k0, stroke) {
    const q = Q();
    for (const k of mirrorKeys(k0)) {
      if (tool === 'erase') { if (!q.fills[k]) continue; delete q.fills[k]; }
      else { if (!curFab || q.fills[k] === curFab) continue; q.fills[k] = curFab; }
      stroke.changed = true; setFillEl(k);
    }
  }
  function tapTool(k) {
    const q = Q();
    if (tool === 'pick') {
      if (q.fills[k]) { curFab = q.fills[k]; tool = 'paint'; render(); toast('Picked ' + fab(curFab).name); } else toast('That piece is empty.');
      return;
    }
    if (!curFab) { toast('Add a fabric first.'); return; }
    const set = new Set();
    for (const mk of mirrorKeys(k)) {
      let ks = [];
      if (tool === 'ring') ks = nb()[mk] || [];
      else if (tool === 'fill') ks = M.floodRegion(cells(), q.fills, mk, nb());
      else if (tool === 'row' || tool === 'col') ks = lineKeys(mk, tool);
      ks.forEach((x) => set.add(x));
    }
    const keys = [...set].filter((x) => q.fills[x] !== curFab);
    if (!keys.length) return;
    checkpoint();
    keys.forEach((x) => { q.fills[x] = curFab; setFillEl(x); });
    save(); updateInfo();
  }

  // ----- layout sheet -----
  const EDGE_CHOICES = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
  function tilingPreview(id) {
    const k = { stars8: 0.32, octsq: 0.5, clamshells: 0.9, applecores: 0.75, squares: 0.6, kites: 0.55 }[id] || 0.62;
    const cs = M.generate(id, k, 4.4, 2.6, 'trim', null, id === 'rhombs' ? { angle: 45 } : null);
    const pal = ['#e0a63a', '#c8506b', '#f2e9d8', '#6b3a6d', '#8faa7c', '#5d93c4'];
    const m2 = (a) => ((a % 2) + 2) % 2, m3 = (a) => ((a % 3) + 3) % 3;
    const colorFor = (c) => {
      if (id === 'squares') return pal[m2(c.i + c.j) ? 2 : 1];
      if (id === 'octsq') return c.shape === 'square' ? pal[3] : pal[m2(c.i + c.j) ? 0 : 2];
      if (id === 'stars8') return c.shape === 'square' ? pal[2] : c.shape === 'octagon' ? pal[4] : c.tag.startsWith('link') ? pal[3] : pal[c.k % 2];
      if (id === 'rhombs') return pal[m3(c.i)];
      if (id === 'kites') return m3(c.i - c.j) === 0 ? pal[c.k % 2] : pal[2];
      if (id === 'clamshells') return pal[[0, 1, 2, 1][((c.j % 4) + 4) % 4]];
      if (id === 'applecores') return c.k ? pal[3] : pal[2];
      if (id === 'hex' || id === 'jewels') return pal[((c.i - c.j) % 3 + 3) % 3];
      if (id === 'stars') return c.shape === 'hex' ? pal[2] : pal[((c.i - c.j) % 2 + 2) % 2];
      if (id === 'hextri') return c.shape === 'hex' ? pal[3] : pal[c.tag === 'tup' ? 0 : 2];
      if (id === 'halfhex') return pal[c.k ? 3 : 0];
      return pal[c.k % 3];
    };
    return `<svg viewBox="0 0 4.4 2.6"><defs><clipPath id="tp-${id}"><rect width="4.4" height="2.6" rx=".2"/></clipPath></defs><g clip-path="url(#tp-${id})">${cs.map((c) => { const col = colorFor(c); return `<path d="${pathD(c.pts)}" fill="${col}" stroke="${col}" stroke-width=".025"/>`; }).join('')}</g></svg>`;
  }
  // A small window onto a starter design in its own colors.
  function starterPreview(st) {
    const k = st.tiling === 'hex' ? 0.42 : 0.62, W = 4.4 / k, Hh = 2.6 / k;
    const cs = M.generate(st.tiling, 1, W, Hh, 'trim', null, st.opts);
    const fills = st.fill(cs, st.fabrics.map((f) => f[1]));
    return `<svg viewBox="0 0 ${r3(W)} ${r3(Hh)}"><defs><clipPath id="sp-${st.id}"><rect width="${r3(W)}" height="${r3(Hh)}" rx="${r3(0.2 / k)}"/></clipPath></defs><g clip-path="url(#sp-${st.id})">${cs.map((c) => `<path d="${pathD(c.pts)}" fill="${fills[c.key]}" stroke="rgba(30,15,35,.45)" stroke-width="${r3(0.03 / k)}"/>`).join('')}</g></svg>`;
  }
  function openLayout() {
    const q = Q(), n = cells().length;
    openSheet(`
      <h3>Layout &amp; size</h3>
      <div class="tilings">${M.TILING_ORDER.map((id) => `<button class="tiling${q.tiling === id ? ' on' : ''}" data-act="settiling" data-id="${id}">${tilingPreview(id)}<b>${esc(M.TILINGS[id].name)}</b><small>${esc(M.TILINGS[id].blurb)}</small></button>`).join('')}</div>
      ${layoutOpts(q)}
      <h4>Size (finished edge)</h4>
      <div class="chips">${EDGE_CHOICES.map((e) => `<button class="${Math.abs(q.s - e) < 1e-9 ? 'on' : ''}" data-act="setedge" data-v="${e}">${M.inch(e)}</button>`).join('')}</div>
      <label class="row">Other size <input type="number" inputmode="decimal" step="0.125" min="0.25" max="6" id="edgeIn" value="${q.s}"> in</label>
      <p class="hint">${esc(edgeHint(q))}</p>
      <h4>Quilt size</h4>
      <div class="chips">${M.SIZES.map(([nm, w, h]) => `<button class="${q.w === w && q.h === h ? 'on' : ''}" data-act="setsize" data-w="${w}" data-h="${h}">${nm}<small>${w}×${h}</small></button>`).join('')}</div>
      <div class="row2"><label>Width <input type="number" inputmode="decimal" id="wIn" min="4" max="130" value="${q.w}"></label><label>Height <input type="number" inputmode="decimal" id="hIn" min="4" max="130" value="${q.h}"></label></div>
      <h4>Edges</h4>
      <div class="seg"><button class="${q.edge === 'whole' ? 'on' : ''}" data-act="setedgemode" data-v="whole">Whole shapes</button><button class="${q.edge === 'trim' ? 'on' : ''}" data-act="setedgemode" data-v="trim">Trim straight</button></div>
      <p class="hint">${q.edge === 'trim' ? 'Pieces that cross the edge are made whole, sewn in, then trimmed straight with the quilt.' : 'Only shapes whose middle falls inside are kept, for a scalloped edge you can appliqué or bind around.'}</p>
      <p class="count">${n.toLocaleString()} pieces${n > 6000 ? ' · that’s a lot to draw, so the phone may slow down' : ''}</p>
      <button class="wide primary" data-act="close">Done</button>`);
  }
  function layoutOpts(q) {
    const uses = M.TILINGS[q.tiling].uses || [], o = qo(q);
    let h = '';
    if (uses.includes('jewel')) h += `<h4>Jewel length</h4><div class="chips">${[1.5, 2, 2.5, 3, 4].map((v) => `<button class="${o.jewel === v ? 'on' : ''}" data-act="setopt" data-k="jewel" data-v="${v}">${v}×</button>`).join('')}</div><p class="hint">How many times longer the top and bottom are than the short sides.</p>`;
    if (uses.includes('angle')) h += `<h4>Diamond point</h4><div class="chips">${[30, 36, 45, 60, 72].map((v) => `<button class="${o.angle === v ? 'on' : ''}" data-act="setopt" data-k="angle" data-v="${v}">${v}°</button>`).join('')}</div><p class="hint">Narrow points (30°, 36°) make long diamonds; 60° matches tumbling-block diamonds.</p>`;
    return h;
  }
  function edgeHint(q) {
    return M.shapesIn(q.tiling, qo(q)).map((sh) => `${sName(sh, q)}: ${M.SHAPES[sh].size(q.s, qo(q))}`).join('. ') + '.';
  }
  function changeLayout(fn, keepFills) {
    checkpoint();
    const q = Q(); fn(q);
    if (!keepFills) q.fills = {};
    const top = $('#sheet').scrollTop;
    save(); view = null; openLayout(); $('#sheet').scrollTop = top; render();
  }

  // ----- more sheet -----
  function openMore() {
    openSheet(`
      <h3>More</h3>
      <button class="wide" data-act="fillempty">Paint every empty piece with the current fabric</button>
      <button class="wide" data-act="shuffle">Scrappy: scatter all fabrics at random</button>
      <button class="wide danger" data-act="clearall">Clear the design</button>
      <button class="wide" data-act="close">Close</button>`);
  }

  // ----- fabrics -----
  function renderFabrics(v) {
    const q = Q(), cnt = M.counts(cells(), q.fills);
    const needs = M.fabricNeeds(cells(), q.fills, q.s, calcOpts(q));
    v.innerHTML = `
      <div class="pane">
        <h2>Fabrics</h2>
        <p class="hint">Take a photo of a fabric to see it in the quilt at its real scale, or pick a color.</p>
        ${q.fabrics.map((f) => {
          const n = cnt.byFabric[f.id] ? Object.values(cnt.byFabric[f.id]).reduce((a, b) => a + b, 0) : 0;
          const need = needs[f.id];
          const haveN = parseFloat(f.have), short = need && haveN > 0 && haveN < need.yards;
          return `<div class="card fabric">
            <button class="bigsw" data-act="curfab" data-id="${f.id}">${swatch(f, 64)}</button>
            <div class="fbody">
              <input class="fname" data-f="name" data-id="${f.id}" value="${esc(f.name)}" aria-label="Fabric name">
              <div class="frow">
                <label class="colorbtn"><input type="color" data-f="color" data-id="${f.id}" value="${f.color}" aria-label="Color"></label>
                <input class="hexin" data-f="hex" data-id="${f.id}" value="${esc(f.color)}" maxlength="7" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Hex color">
                <button data-act="photo" data-id="${f.id}">${f.photo && photos[f.id] ? 'New photo' : 'Photo'}</button>
                ${f.photo && photos[f.id] ? `<button data-act="recrop" data-id="${f.id}">Print</button>` : ''}
                <button class="lib" data-act="tolib" data-id="${f.id}" aria-label="Save to fabric library">☆ Save</button>
              </div>
              <div class="frow small"><span>${n} pieces${need ? ` · needs ${M.yards(need.yards)}` : ''}</span>
                <label>Have <input type="number" inputmode="decimal" step="0.125" min="0" data-f="have" data-id="${f.id}" value="${esc(f.have)}" placeholder="yd"></label></div>
              ${short ? `<div class="warn">Short by ${M.yards(Math.ceil((need.yards - haveN) * 8) / 8)}</div>` : ''}
            </div>
            <button class="ibtn del" data-act="delfab" data-id="${f.id}" aria-label="Remove fabric">×</button>
          </div>`;
        }).join('')}
        <button class="wide" data-act="addfab">Add a fabric</button>
        <button class="wide" data-act="addphoto">Add a fabric from a photo</button>
        <button class="wide" data-act="library">Add from your fabric library${(S.library || []).length ? ` (${S.library.length})` : ''}</button>
      </div>`;
  }
  function addFabric(color, name) {
    const q = Q();
    const pal = ['#e0a63a', '#c8506b', '#5d93c4', '#8faa7c', '#6b3a6d', '#f2e9d8', '#2b3a67', '#d2884a', '#2f7a5a', '#b23a48'];
    const f = { id: 'f' + uid(), name: name || 'Fabric ' + (q.fabrics.length + 1), color: color || pal[q.fabrics.length % pal.length], photo: false, scale: 4, have: '' };
    checkpoint(); q.fabrics.push(f); curFab = f.id; save();
    return f;
  }

  // Photo crop: drag to move, slider to zoom, and say how many inches the square covers.
  let photoFor = null, crop = null;
  function startPhoto(fid) { photoFor = fid; const inp = $('#photoInput'); inp.value = ''; inp.click(); }
  function onPhotoFile(file) {
    if (!file) return;
    const rd = new FileReader();
    rd.onload = () => { const img = new Image(); img.onload = () => openCrop(img, rd.result); img.onerror = () => toast('That photo couldn’t be opened.'); img.src = rd.result; };
    rd.readAsDataURL(file);
  }
  function openCrop(img, src) {
    const f = fab(photoFor);
    crop = { img, src, zoom: 1, x: 0, y: 0 };
    openSheet(`
      <h3>Crop the fabric</h3>
      <p class="hint">Drag the photo so the square holds the print, then set how many inches of fabric the square covers. Measure the fabric with a ruler for a true scale.</p>
      <div class="cropbox" id="cropbox"><img id="cropimg" src="${src}" alt=""><div class="cropframe"></div></div>
      <label class="row">Zoom <input type="range" id="cropzoom" min="1" max="5" step="0.05" value="1"></label>
      <label class="row">Square covers <input type="number" inputmode="decimal" step="0.25" min="0.5" max="40" id="cropin" value="${f ? f.scale || 4 : 4}"> in</label>
      <button class="wide primary" data-act="savecrop">Use this fabric</button>
      <button class="wide" data-act="close">Cancel</button>`, 'tall');
    layoutCrop();
    const box = $('#cropbox'); let drag = null;
    box.addEventListener('pointerdown', (e) => { e.preventDefault(); drag = { x: e.clientX, y: e.clientY, ox: crop.x, oy: crop.y }; });
    box.addEventListener('pointermove', (e) => { if (!drag) return; crop.x = drag.ox + (e.clientX - drag.x); crop.y = drag.oy + (e.clientY - drag.y); layoutCrop(); });
    const end = () => { drag = null; };
    box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
    $('#cropzoom').addEventListener('input', (e) => { crop.zoom = parseFloat(e.target.value) || 1; layoutCrop(); });
  }
  const CROP_BOX = 260;
  function cropGeom() {
    const { img, zoom } = crop, iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
    const base = CROP_BOX / Math.min(iw, ih), sc = base * zoom, w = iw * sc, h = ih * sc;
    // keep the square covered
    crop.x = Math.min(Math.max(crop.x, -(w - CROP_BOX) / 2), (w - CROP_BOX) / 2);
    crop.y = Math.min(Math.max(crop.y, -(h - CROP_BOX) / 2), (h - CROP_BOX) / 2);
    return { sc, w, h, left: (CROP_BOX - w) / 2 + crop.x, top: (CROP_BOX - h) / 2 + crop.y };
  }
  function layoutCrop() {
    const g = cropGeom(), im = $('#cropimg');
    if (im) { im.style.width = g.w + 'px'; im.style.height = g.h + 'px'; im.style.left = g.left + 'px'; im.style.top = g.top + 'px'; }
  }
  function saveCrop() {
    const f = fab(photoFor); if (!f || !crop) return closeSheet();
    const g = cropGeom(), out = 360;
    const cv = document.createElement('canvas'); cv.width = out; cv.height = out;
    const cx = cv.getContext && cv.getContext('2d');
    let data = crop.src, avg = f.color;
    if (cx) {
      try {
        cx.drawImage(crop.img, -g.left / g.sc, -g.top / g.sc, CROP_BOX / g.sc, CROP_BOX / g.sc, 0, 0, out, out);
        data = cv.toDataURL('image/jpeg', 0.82);
        const px = cx.getImageData(0, 0, out, out).data; let r = 0, gg = 0, b = 0, c = 0;
        for (let i = 0; i < px.length; i += 4 * 37) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; c++; }
        if (c) avg = '#' + [r, gg, b].map((v) => Math.round(v / c).toString(16).padStart(2, '0')).join('');
      } catch (e) { /* keep the original */ }
    }
    checkpoint();
    const old = photos[f.id];
    photos[f.id] = data;
    if (!savePhotos()) { if (old) photos[f.id] = old; else delete photos[f.id]; return; }
    f.photo = true; f.color = avg; f.scale = Math.max(0.5, parseFloat($('#cropin').value) || 4);
    save(); closeSheet(); render(); toast('Fabric photo added');
  }
  function openScale(fid) {
    const f = fab(fid);
    openSheet(`<h3>Fabric print</h3><div class="printprev">${swatch(f, 120, `transform:rotate(${f.rot || 0}deg)`)}</div>
      <label class="row">The photo covers <input type="number" inputmode="decimal" step="0.25" min="0.5" max="40" id="scaleIn" value="${f.scale || 4}"> in of fabric</label>
      <h4>Turn the print</h4>
      <div class="chips">${[0, 45, 90, 135].map((r) => `<button class="${(f.rot || 0) === r ? 'on' : ''}" data-act="setrot" data-id="${fid}" data-v="${r}">${r}°</button>`).join('')}</div>
      <p class="hint">Turns the print inside every piece, for stripes on the bias or a directional print.</p>
      <button class="wide primary" data-act="savescale" data-id="${fid}">Save</button>
      <button class="wide danger" data-act="dropphoto" data-id="${fid}">Remove the photo</button>
      <button class="wide" data-act="close">Cancel</button>`);
  }

  // ----- fabric library (shared by every quilt) -----
  function toLibrary(f) {
    S.library = S.library || [];
    const id = 'L' + uid(), e = { id, name: f.name, color: f.color, photo: !!(f.photo && photos[f.id]), scale: f.scale || 4, rot: f.rot || 0 };
    if (e.photo) { photos[id] = photos[f.id]; if (!savePhotos()) { delete photos[id]; e.photo = false; } }
    S.library.push(e); save();
  }
  let libArm = null;
  function openLibrary() {
    const lib = S.library || [];
    openSheet(`<h3>Fabric library</h3>
      <p class="hint">Fabrics you save here can go into any quilt. Tap ☆ Save on a fabric to add it.</p>
      ${lib.length ? `<div class="libgrid">${lib.map((e) => `<div class="libitem"><button data-act="fromlib" data-id="${e.id}">${swatch({ id: e.id, photo: e.photo, color: e.color }, 54)}<span>${esc(e.name)}</span></button><button class="ibtn danger" data-act="dellib" data-id="${e.id}" aria-label="Remove from library">${libArm === e.id ? '✓' : '×'}</button></div>`).join('')}</div>` : '<p class="hint">Your library is empty for now.</p>'}
      <button class="wide primary" data-act="close">Done</button>`, 'tall');
  }
  function copyFabric(src, keepId) {
    const id = keepId || 'f' + uid();
    if (src.photo && photos[src.id]) photos[id] = photos[src.id];
    return { id, name: src.name, color: src.color, photo: !!(src.photo && photos[id]), scale: src.scale || 4, rot: src.rot || 0, have: '' };
  }

  // ----- your own starters -----
  function saveStarter() {
    const q = Q(), snap = JSON.parse(JSON.stringify(q)), map = {};
    snap.fabrics = snap.fabrics.map((f) => { const nf = copyFabric(f); map[f.id] = nf.id; return nf; });
    for (const k of Object.keys(snap.fills)) snap.fills[k] = map[snap.fills[k]];
    delete snap.id;
    if (!savePhotos()) return;
    S.mine = S.mine || [];
    S.mine.push({ id: 'm' + uid(), name: q.name, snap }); save();
  }
  function fromMine(m) {
    const q = JSON.parse(JSON.stringify(m.snap)), map = {};
    q.id = 'q' + uid();
    q.fabrics = q.fabrics.map((f) => { const nf = copyFabric(f); map[f.id] = nf.id; return nf; });
    for (const k of Object.keys(q.fills)) q.fills[k] = map[q.fills[k]];
    savePhotos();
    return q;
  }
  function minePreview(m) {
    const q = m.snap, W = 4.4, Hh = 2.6, k = Math.max(0.5, 7 * q.s / W);
    const cs = M.generate(q.tiling, q.s, W * k, Hh * k, 'trim', [W * k / 2, Hh * k / 2], q.opts);
    const col = (fid) => { const f = q.fabrics.find((x) => x.id === fid); return f ? f.color : '#f4ecdf'; };
    return `<svg viewBox="0 0 ${r3(W * k)} ${r3(Hh * k)}"><defs><clipPath id="mp-${m.id}"><rect width="${r3(W * k)}" height="${r3(Hh * k)}" rx="${r3(0.2 * k)}"/></clipPath></defs><g clip-path="url(#mp-${m.id})">${cs.map((c) => `<path d="${pathD(c.pts)}" fill="${col(q.fills[c.key])}" stroke="rgba(30,15,35,.45)" stroke-width="${r3(0.02 * k)}"/>`).join('')}</g></svg>`;
  }
  let mineArm = null;

  // ----- cut list -----
  function renderCut(v) {
    const q = Q(), cs = cells(), cnt = M.counts(cs, q.fills), st = S.settings;
    const needs = M.fabricNeeds(cs, q.fills, q.s, calcOpts(q));
    const sheets = Object.keys(cnt.byShape).map((sh) => {
      const per = M.paperSheet(sh, q.s * st.printFix, 7.5, 9, qo(q)).length || 1;
      return `<li><b>${cnt.byShape[sh].toLocaleString()}</b> ${sh === 'rhomb' ? esc(sName(sh, q)) + 's' : M.SHAPES[sh].plural} <span>· ${Math.ceil(cnt.byShape[sh] / per)} sheets of papers (${per} per sheet)</span></li>`;
    }).join('');
    let total = 0;
    const cards = q.fabrics.filter((f) => needs[f.id]).map((f) => {
      const nd = needs[f.id]; total += nd.yards;
      const haveN = parseFloat(f.have);
      return `<div class="card need">
        <div class="nh">${swatch(f, 36)}<div><b>${esc(f.name)}</b><small>${nd.parts.map((p) => M.plural(p.pieces, p.shape)).join(', ')}</small></div>
          <div class="yd">${M.yards(nd.yards)}${nd.fq ? `<small>or ${nd.fq} fat quarter${nd.fq > 1 ? 's' : ''}</small>` : ''}</div></div>
        ${nd.parts.map((p) => `<p class="cutline">Cut <b>${p.strips} strip${p.strips > 1 ? 's' : ''} ${M.inchUp(p.plan.stripH)}</b> wide, then ${p.plan.perStrip} ${M.SHAPES[p.shape].plural} from each strip${p.plan.flip ? ', flipping every other one' : ''}.</p>`).join('')}
        ${haveN > 0 && haveN < nd.yards ? `<div class="warn">You have ${M.yards(haveN)}, short by ${M.yards(Math.ceil((nd.yards - haveN) * 8) / 8)}</div>` : ''}
      </div>`;
    }).join('');
    v.innerHTML = `
      <div class="pane">
        <h2>Cut list</h2>
        <div class="card sumcard">
          <div class="big">${cnt.total.toLocaleString()}<small>pieces</small></div>
          <ul>${sheets}</ul>
          ${cnt.partial ? `<p class="hint">Includes ${cnt.partial} pieces along the edge that get trimmed.</p>` : ''}
          ${cnt.unassigned ? `<div class="warn">${cnt.unassigned} pieces don’t have a fabric yet.</div>` : ''}
        </div>
        <div class="settings">
          <label>Seam allowance <select data-set="sa">${[[0.25, '¼″'], [0.375, '⅜″'], [0.5, '½″']].map(([v2, t]) => `<option value="${v2}"${st.sa === v2 ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label>Usable width <select data-set="usable">${[38, 40, 42, 54, 58].map((v2) => `<option value="${v2}"${st.usable === v2 ? ' selected' : ''}>${v2}″</option>`).join('')}</select></label>
          <label>Extra <select data-set="cushion">${[[0, 'None'], [0.1, '10%'], [0.2, '20%']].map(([v2, t]) => `<option value="${v2}"${st.cushion === v2 ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        </div>
        ${cards || '<p class="hint">Paint the design to see how much fabric it takes.</p>'}
        ${cards ? `<div class="card total"><span>All fabrics</span><b>${M.yards(total)}</b></div>` : ''}
        <p class="hint">Strips run across the width of the fabric. Each shape is cut with ${M.inch(st.sa)} around it to fold over the paper; the Templates tab prints a cutting template for each shape.</p>
      </div>`;
  }

  // ----- templates and printing -----
  const PAGE_W = 7.5, PAGE_H = 10;
  function calib(x, y, fix) {
    return `<g class="calib"><rect x="${x}" y="${y}" width="1" height="1" fill="none" stroke="#000" stroke-width="0.012"/>` +
      `<text x="${x + 0.5}" y="${y + 0.56}" font-size="0.13" text-anchor="middle">1 inch</text>` +
      `<text x="${x - 0.08}" y="${y + 0.35}" font-size="0.1" text-anchor="end">Check: this square</text>` +
      `<text x="${x - 0.08}" y="${y + 0.5}" font-size="0.1" text-anchor="end">should measure</text>` +
      `<text x="${x - 0.08}" y="${y + 0.65}" font-size="0.1" text-anchor="end">exactly 1″ × 1″.</text></g>`;
  }
  const pageSVG = (inner, fix) => `<svg xmlns="http://www.w3.org/2000/svg" class="pagesvg" width="${r3(PAGE_W * fix)}in" height="${r3(PAGE_H * fix)}in" viewBox="0 0 ${PAGE_W} ${PAGE_H}" font-family="Avenir Next, Helvetica, Arial, sans-serif">${inner}</svg>`;

  function buildPages(opts) {
    const q = Q(), cs = cells(), cnt = M.counts(cs, q.fills), st = S.settings, fix = st.printFix || 1;
    const pages = [];
    const used = M.SHAPE_ORDER.filter((sh) => cnt.byShape[sh]);
    if (opts.pattern) {
      const b = { w: q.w, h: q.h };
      const k = Math.min(PAGE_W / b.w, 5.2 / b.h);
      const pic = quiltSVG(q, cs, `x="${(PAGE_W - b.w * k) / 2}" y="0.9" width="${b.w * k}" height="${b.h * k}" viewBox="${q.edge === 'trim' ? `0 0 ${q.w} ${q.h}` : boundsBox(cs, q)}"`, true);
      const needs = M.fabricNeeds(cs, q.fills, q.s, calcOpts(q));
      let y = 6.45;
      const rows = q.fabrics.filter((f) => needs[f.id]).map((f) => {
        const nd = needs[f.id];
        const line = `<rect x="0" y="${y - 0.15}" width="0.2" height="0.2" fill="${f.color}" stroke="#000" stroke-width="0.01"/>` +
          `<text x="0.3" y="${y}" font-size="0.15">${esc(f.name)}: ${nd.parts.map((p) => M.plural(p.pieces, p.shape)).join(', ')}</text>` +
          `<text x="${PAGE_W}" y="${y}" font-size="0.15" text-anchor="end" font-weight="bold">${M.yards(nd.yards)}</text>`;
        y += 0.3; return line;
      }).join('');
      const head = `<text x="0" y="0.3" font-size="0.3" font-weight="bold">${esc(q.name)}</text>` +
        `<text x="0" y="0.6" font-size="0.15">${q.w}″ × ${q.h}″ · ${esc(M.TILINGS[q.tiling].name)} · ${M.inch(q.s)} finished edge · ${cnt.total} pieces · ${M.inch(st.sa)} seam allowance</text>`;
      pages.push({ title: 'Quilt and fabrics', svg: pageSVG(head + pic + `<text x="0" y="6.1" font-size="0.18" font-weight="bold">Fabrics</text>` + rows, 1) });
    }
    if (opts.papers) {
      for (const sh of used) {
        const sheet = M.paperSheet(sh, q.s, PAGE_W, 9, qo(q));
        const copies = Math.ceil(cnt.byShape[sh] / Math.max(1, sheet.length));
        const body = sheet.map((c) => `<path d="${pathD(M.translate(c.pts, 0, 1))}" fill="none" stroke="#000" stroke-width="0.01"/>`).join('');
        const head = `<text x="0" y="0.3" font-size="0.22" font-weight="bold">${esc(sName(sh, q))} papers · ${esc(M.SHAPES[sh].size(q.s, qo(q)))}</text>` +
          `<text x="0" y="0.55" font-size="0.13">${sheet.length} per sheet. You need ${cnt.byShape[sh]}, so print ${copies} cop${copies === 1 ? 'y' : 'ies'} on card stock.</text>` +
          `<text x="0" y="0.75" font-size="0.13">Cut on the lines. These are finished size, with no seam allowance.</text>`;
        pages.push({ title: `${sName(sh, q)} papers`, svg: pageSVG(head + calib(PAGE_W - 1, 0, fix) + body, fix) });
      }
    }
    if (opts.fabric) {
      // Cutting templates with seam allowance; flow them across pages.
      const items = used.map((sh) => {
        const fin = M.finished(sh, q.s, qo(q)), cut = M.cutting(sh, q.s, st.sa, qo(q)), b = M.bbox(cut);
        return { sh, fin, cut, b };
      });
      let cur = [], x = 0, y = 1.25, rowH = 0;
      const flush = () => { if (cur.length) pages.push({ title: 'Cutting templates', svg: pageSVG(fabricHead(q, st) + calib(PAGE_W - 1, 0, fix) + cur.join(''), fix) }); cur = []; x = 0; y = 1.25; rowH = 0; };
      for (const it of items) {
        const w = it.b.w, h = it.b.h + 0.35;
        if (x + w > PAGE_W) { x = 0; y += rowH + 0.2; rowH = 0; }
        if (y + h > PAGE_H) { flush(); }
        const dx = x - it.b.x0, dy = y - it.b.y0;
        cur.push(`<path d="${pathD(M.translate(it.cut, dx, dy))}" fill="none" stroke="#000" stroke-width="0.014"/>` +
          `<path d="${pathD(M.translate(it.fin, dx, dy))}" fill="none" stroke="#000" stroke-width="0.01" stroke-dasharray="0.06 0.05"/>` +
          `<text x="${x + w / 2}" y="${y + it.b.h + 0.22}" font-size="0.12" text-anchor="middle">${esc(sName(it.sh, q))}, ${M.inch(q.s)} + ${M.inch(st.sa)}</text>`);
        x += w + 0.3; rowH = Math.max(rowH, h);
      }
      flush();
    }
    return pages;
  }
  const fabricHead = (q, st) => `<text x="0" y="0.3" font-size="0.22" font-weight="bold">Fabric cutting templates</text>` +
    `<text x="0" y="0.55" font-size="0.13">Solid line: cut. Dashed line: the paper’s edge. ${M.inch(st.sa)} seam allowance all round.</text>` +
    `<text x="0" y="0.75" font-size="0.13">Trace onto template plastic or card, or lay the paper on the fabric and cut ${M.inch(st.sa)} out.</text>`;
  function boundsBox(cs, q) {
    let x0 = 0, y0 = 0, x1 = q.w, y1 = q.h;
    for (const c of cs) for (const [x, y] of c.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return `${r3(x0)} ${r3(y0)} ${r3(x1 - x0)} ${r3(y1 - y0)}`;
  }
  let printOpts = { pattern: true, papers: true, fabric: true };
  function renderPrint(v) {
    const st = S.settings, pages = buildPages(printOpts);
    v.innerHTML = `
      <div class="pane">
        <h2>Templates</h2>
        <p class="hint">Print the papers at full size, baste fabric over them, and whipstitch the edges together.</p>
        <div class="card opts">
          <label class="check"><input type="checkbox" data-po="pattern"${printOpts.pattern ? ' checked' : ''}> Quilt picture and fabric list</label>
          <label class="check"><input type="checkbox" data-po="papers"${printOpts.papers ? ' checked' : ''}> Paper templates (finished size)</label>
          <label class="check"><input type="checkbox" data-po="fabric"${printOpts.fabric ? ' checked' : ''}> Fabric cutting templates (with ${M.inch(st.sa)} allowance)</label>
        </div>
        <button class="wide primary" data-act="print"${pages.length ? '' : ' disabled'}>Print or save as PDF</button>
        <div class="card scalecard">
          <b>Check the scale</b>
          <p class="hint">In the print settings choose 100% or Actual size, not Fit to page. Then measure the 1″ square at the top of a template page.</p>
          <label class="row">My square measured <input type="number" inputmode="decimal" step="0.01" min="0.5" max="1.5" id="measIn" value="1.00"> in</label>
          <div class="frow"><button data-act="fixscale">Correct the size</button>${st.printFix !== 1 ? `<button data-act="resetscale">Reset</button><span class="small">Scaled ${(st.printFix * 100).toFixed(1)}%</span>` : ''}</div>
        </div>
        <div class="pages">${pages.map((p, i) => `<figure class="page"><div class="paper">${p.svg.replace(/ width="[\d.]+in" height="[\d.]+in"/, '')}</div><figcaption>Page ${i + 1}: ${esc(p.title)}</figcaption></figure>`).join('')}</div>
      </div>`;
  }
  function doPrint() {
    const pages = buildPages(printOpts);
    $('#printArea').innerHTML = pages.map((p) => `<div class="ppage">${p.svg}</div>`).join('');
    window.print();
  }

  // ----- quilts sheet -----
  let delArm = null;
  function openQuilts() {
    const q = Q();
    openSheet(`
      <h3>Quilts</h3>
      <label class="row">Name <input id="renameIn" value="${esc(q.name)}" maxlength="60"></label>
      <div class="qlist">${S.quilts.map((x) => `<div class="qitem${x.id === q.id ? ' on' : ''}">
        <button class="qopen" data-act="openq" data-id="${x.id}"><b>${esc(x.name)}</b><small>${esc(M.TILINGS[x.tiling].name)} · ${x.w}″×${x.h}″ · ${M.inch(x.s)}</small></button>
        <button class="ibtn" data-act="dupq" data-id="${x.id}" aria-label="Copy">⧉</button>
        <button class="ibtn danger" data-act="delq" data-id="${x.id}" aria-label="Delete">${delArm === x.id ? '✓' : '×'}</button></div>`).join('')}</div>
      <button class="wide" data-act="savestarter">Save this design as a starter</button>
      ${(S.mine || []).length ? `<h4>Your starters</h4><div class="starters">${S.mine.map((m) => `<div class="mine"><button data-act="newmine" data-id="${m.id}">${minePreview(m)}<span>${esc(m.name)}</span></button><button class="mdel" data-act="delmine" data-id="${m.id}" aria-label="Remove starter">${mineArm === m.id ? '✓' : '×'}</button></div>`).join('')}</div>` : ''}
      <h4>Start a new quilt</h4>
      <div class="starters">${M.STARTERS.map((st) => `<button data-act="newq" data-id="${st.id}">${starterPreview(st)}<span>${esc(st.name)}</span></button>`).join('')}
        <button data-act="newblank"><svg viewBox="0 0 4.4 2.6"><rect width="4.4" height="2.6" rx=".2" fill="#f2e9d8"/></svg><span>Blank</span></button></div>
      <h4>Backup</h4>
      <div class="frow"><button data-act="export">Save a backup file</button><button data-act="import">Load a backup</button></div>
      <button class="wide primary" data-act="close">Done</button>`, 'tall');
  }
  function exportBackup() {
    const data = JSON.stringify({ app: 'whipstitch', v: 1, state: S, photos });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = 'whipstitch-backup.json'; a.click();
  }
  function importBackup(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const d = JSON.parse(rd.result);
        if (d.app !== 'whipstitch' || !d.state || !Array.isArray(d.state.quilts)) throw new Error('bad');
        const have = new Set(S.quilts.map((q) => q.id));
        for (const q of d.state.quilts) { if (have.has(q.id)) q.id = 'q' + uid(); S.quilts.push(q); }
        S.library = (S.library || []).concat((d.state.library || []).filter((e) => !(S.library || []).some((x) => x.id === e.id)));
        S.mine = (S.mine || []).concat((d.state.mine || []).filter((e) => !(S.mine || []).some((x) => x.id === e.id)));
        Object.assign(photos, d.photos || {}); savePhotos(); save(); closeSheet(); render();
        toast(`Loaded ${d.state.quilts.length} quilt${d.state.quilts.length > 1 ? 's' : ''}`);
      } catch (e) { toast('That file isn’t a Whipstitch backup.'); }
    };
    rd.readAsText(file);
  }

  // ---------- events ----------
  function onClick(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act, id = b.dataset.id, q = Q();
    switch (act) {
      case 'tab': tab = b.dataset.tab; closeSheet(); render(); break;
      case 'undo': undo(); break;
      case 'redo': redo(); break;
      case 'tool': tool = b.dataset.tool; document.querySelectorAll('.tool').forEach((t) => t.classList.toggle('on', t.dataset.tool === tool)); break;
      case 'fab': curFab = id; if (tool === 'pick' || tool === 'erase' || tool === 'move') tool = 'paint'; render(); break;
      case 'curfab': curFab = id; tab = 'design'; tool = 'paint'; render(); break;
      case 'addfab': addFabric(); render(); if (tab === 'design') toast('Fabric added. Tap Fabrics to name it or add a photo.'); break;
      case 'addphoto': { const f = addFabric(null, 'Photo fabric'); render(); startPhoto(f.id); break; }
      case 'photo': startPhoto(id); break;
      case 'recrop': openScale(id); break;
      case 'savescale': { const f = fab(id); checkpoint(); f.scale = Math.max(0.5, parseFloat($('#scaleIn').value) || f.scale); save(); closeSheet(); render(); break; }
      case 'dropphoto': { const f = fab(id); checkpoint(); f.photo = false; delete photos[id]; savePhotos(); save(); closeSheet(); render(); break; }
      case 'savecrop': saveCrop(); break;
      case 'setrot': { const f = fab(id); checkpoint(); f.rot = parseFloat(b.dataset.v) || 0; save(); openScale(id); render(); break; }
      case 'tolib': toLibrary(fab(id)); toast('Saved to your fabric library'); break;
      case 'library': libArm = null; openLibrary(); break;
      case 'fromlib': { const e = (S.library || []).find((x) => x.id === id); if (!e) break; checkpoint(); const nf = copyFabric(e); savePhotos(); q.fabrics.push(nf); curFab = nf.id; save(); closeSheet(); render(); toast(`Added ${e.name}`); break; }
      case 'dellib': {
        if (libArm !== id) { libArm = id; openLibrary(); toast('Tap ✓ to remove it from the library'); break; }
        S.library = S.library.filter((x) => x.id !== id); delete photos[id]; savePhotos(); libArm = null; save(); openLibrary(); break;
      }
      case 'savestarter': saveStarter(); openQuilts(); toast('Saved as a starter'); break;
      case 'newmine': { const m = (S.mine || []).find((x) => x.id === id); if (!m) break; const nq = fromMine(m); S.quilts.push(nq); S.cur = nq.id; undoStack.length = 0; redoStack.length = 0; view = null; save(); closeSheet(); tab = 'design'; render(); break; }
      case 'delmine': {
        if (mineArm !== id) { mineArm = id; openQuilts(); toast('Tap ✓ to remove that starter'); break; }
        const m = S.mine.find((x) => x.id === id); if (m) m.snap.fabrics.forEach((f) => delete photos[f.id]);
        S.mine = S.mine.filter((x) => x.id !== id); mineArm = null; savePhotos(); save(); openQuilts(); break;
      }
      case 'delfab': {
        if (q.fabrics.length <= 1) { toast('Keep at least one fabric.'); break; }
        checkpoint(); q.fabrics = q.fabrics.filter((f) => f.id !== id);
        for (const k of Object.keys(q.fills)) if (q.fills[k] === id) delete q.fills[k];
        save(); render(); toast('Fabric removed. Undo brings it back.'); break;
      }
      case 'zoom': { const k = parseFloat(b.dataset.z); zoomAt(k, view.x + view.w / 2, view.y + view.h / 2); break; }
      case 'fit': fitView(); applyView(); break;
      case 'value': valueView = !valueView; render(); break;
      case 'mirror': nextMirror(); render(); toast({ off: 'Mirror off', lr: 'Painting mirrors left to right', tb: 'Painting mirrors top to bottom', quad: 'Painting mirrors four ways', six: 'Painting turns six ways around the middle' }[mirror]); break;
      case 'setopt': changeLayout((x) => { x.opts = Object.assign({}, qo(x), { [b.dataset.k]: parseFloat(b.dataset.v) }); }, true); break;
      case 'layout': openLayout(); break;
      case 'more': openMore(); break;
      case 'settiling': if (q.tiling !== id) { changeLayout((x) => { x.tiling = id; }); toast('New layout. Undo brings back the old design.'); } break;
      case 'setedge': changeLayout((x) => { x.s = parseFloat(b.dataset.v); }); break;
      case 'setsize': changeLayout((x) => { x.w = +b.dataset.w; x.h = +b.dataset.h; }, true); break;
      case 'setedgemode': changeLayout((x) => { x.edge = b.dataset.v; }, true); break;
      case 'fillempty': { checkpoint(); for (const c of cells()) if (!q.fills[c.key] && curFab) q.fills[c.key] = curFab; save(); closeSheet(); render(); break; }
      case 'shuffle': { checkpoint(); const ids = q.fabrics.map((f) => f.id); for (const c of cells()) q.fills[c.key] = ids[Math.floor(Math.random() * ids.length)]; save(); closeSheet(); render(); break; }
      case 'clearall': checkpoint(); q.fills = {}; save(); closeSheet(); render(); toast('Cleared. Undo brings it back.'); break;
      case 'print': doPrint(); break;
      case 'fixscale': {
        const m = parseFloat($('#measIn').value);
        if (!(m > 0.5 && m < 1.5)) { toast('Enter what the 1″ square measured, like 0.97'); break; }
        S.settings.printFix = Math.round(S.settings.printFix / m * 10000) / 10000; save(); render();
        toast('Templates resized. Print a page and measure again.'); break;
      }
      case 'resetscale': S.settings.printFix = 1; save(); render(); break;
      case 'quilts': delArm = null; mineArm = null; openQuilts(); break;
      case 'openq': S.cur = id; undoStack.length = 0; redoStack.length = 0; view = null; save(); closeSheet(); render(); break;
      case 'dupq': { const src = S.quilts.find((x) => x.id === id); const c = JSON.parse(JSON.stringify(src)); c.id = 'q' + uid(); c.name = src.name + ' copy'; c.fabrics.forEach((f) => { const nid = 'f' + uid(); if (photos[f.id]) photos[nid] = photos[f.id]; for (const k of Object.keys(c.fills)) if (c.fills[k] === f.id) c.fills[k] = nid; f.id = nid; }); savePhotos(); S.quilts.push(c); save(); openQuilts(); break; }
      case 'delq': {
        if (S.quilts.length <= 1) { toast('Keep at least one quilt.'); break; }
        if (delArm !== id) { delArm = id; openQuilts(); toast('Tap ✓ to delete it'); break; }
        const gone = S.quilts.find((x) => x.id === id);
        gone.fabrics.forEach((f) => delete photos[f.id]); savePhotos();
        S.quilts = S.quilts.filter((x) => x.id !== id); if (S.cur === id) { S.cur = S.quilts[0].id; undoStack.length = 0; redoStack.length = 0; view = null; }
        delArm = null; save(); openQuilts(); render(); break;
      }
      case 'newq': { const st = M.STARTERS.find((x) => x.id === id); const nq = fromStarter(st); S.quilts.push(nq); S.cur = nq.id; undoStack.length = 0; redoStack.length = 0; view = null; save(); closeSheet(); tab = 'design'; render(); break; }
      case 'newblank': { const nq = blankQuilt(); S.quilts.push(nq); S.cur = nq.id; undoStack.length = 0; redoStack.length = 0; view = null; save(); closeSheet(); tab = 'design'; render(); break; }
      case 'export': exportBackup(); break;
      case 'import': { const inp = $('#importInput'); inp.value = ''; inp.click(); break; }
      case 'close': closeSheet(); break;
      default: break;
    }
  }
  function onChange(e) {
    const t = e.target, q = Q();
    if (t.dataset.f) {
      const f = fab(t.dataset.id); if (!f) return;
      checkpoint();
      if (t.dataset.f === 'name') f.name = t.value.trim().slice(0, 40) || f.name;
      else if (t.dataset.f === 'color') { f.color = t.value; f.photo = false; delete photos[f.id]; savePhotos(); }
      else if (t.dataset.f === 'hex') {
        const v = t.value.trim().replace(/^#?/, '#');
        if (!/^#[0-9a-f]{6}$/i.test(v)) { undoStack.pop(); toast('Use a hex color like #c8506b'); t.value = f.color; return; }
        f.color = v.toLowerCase(); f.photo = false; delete photos[f.id]; savePhotos();
      }
      else if (t.dataset.f === 'have') f.have = t.value;
      save(); if (t.dataset.f !== 'name') render(); return;
    }
    if (t.dataset.set) { S.settings[t.dataset.set] = parseFloat(t.value); save(); render(); return; }
    if (t.dataset.po) { printOpts[t.dataset.po] = t.checked; render(); return; }
    if (t.id === 'edgeIn') { const v = parseFloat(t.value); if (v >= 0.25 && v <= 6 && v !== q.s) changeLayout((x) => { x.s = Math.round(v * 16) / 16; }); return; }
    if (t.id === 'wIn' || t.id === 'hIn') {
      const v = Math.round(parseFloat(t.value) * 4) / 4;
      if (v >= 4 && v <= 130) changeLayout((x) => { if (t.id === 'wIn') x.w = v; else x.h = v; }, true);
      return;
    }
    if (t.id === 'renameIn') { checkpoint(); q.name = t.value.trim().slice(0, 60) || q.name; save(); render(); openQuilts(); return; }
    if (t.id === 'photoInput') { onPhotoFile(t.files && t.files[0]); return; }
    if (t.id === 'importInput') { if (t.files && t.files[0]) importBackup(t.files[0]); }
  }

  function init() {
    load();
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    $('#sheetBack').addEventListener('click', closeSheet);
    // no double-tap or pinch zoom of the page itself
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    let lastTouch = 0;
    document.addEventListener('touchend', (e) => { const now = Date.now(); if (now - lastTouch < 320 && !e.target.closest('button,input,select,textarea,label,a,[data-act],#qsvg,#cropbox')) e.preventDefault(); lastTouch = now; }, { passive: false });
    window.addEventListener('resize', () => { if (tab === 'design') { view = null; render(); } });
    render();
  }

  window.__whip = { get S() { return S; }, Q, cells, render, undo, redo, get tool() { return tool; }, get curFab() { return curFab; }, get view() { return view; }, buildPages, tapTool, setTool: (t) => { tool = t; }, get mirror() { return mirror; }, openCrop: (img, src, fid) => { photoFor = fid; openCrop(img, src); } };
  init();
})();
