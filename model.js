/* Whipstitch: the geometry and math for English paper piecing quilts.
   All lengths are in inches. Shapes are built at a finished edge length s. */
(function (root) {
  'use strict';
  const R3 = Math.sqrt(3);
  const H = R3 / 2;

  // ---------- polygon helpers ----------
  const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
  const absArea = (p) => Math.abs(area(p));
  function centroid(p) {
    let cx = 0, cy = 0, a = 0;
    for (let i = 0; i < p.length; i++) {
      const q = p[i], r = p[(i + 1) % p.length], f = q[0] * r[1] - r[0] * q[1];
      a += f; cx += (q[0] + r[0]) * f; cy += (q[1] + r[1]) * f;
    }
    return [cx / (3 * a), cy / (3 * a)];
  }
  const translate = (p, dx, dy) => p.map(([x, y]) => [x + dx, y + dy]);
  const scale = (p, k) => p.map(([x, y]) => [x * k, y * k]);
  const rotate = (p, t, c) => {
    const [ox, oy] = c || [0, 0], cs = Math.cos(t), sn = Math.sin(t);
    return p.map(([x, y]) => [ox + (x - ox) * cs - (y - oy) * sn, oy + (x - ox) * sn + (y - oy) * cs]);
  };
  const bbox = (p) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, y] of p) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
    return { x0: a, y0: b, x1: c, y1: d, w: c - a, h: d - b };
  };
  const edges = (p) => p.map((q, i) => [q, p[(i + 1) % p.length]]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const polar = (deg, r) => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];

  // Grow a convex polygon outward by d with mitred (sharp) corners, the way cutting templates are drawn.
  function offset(p, d) {
    const ccw = area(p) > 0 ? 1 : -1, n = p.length, lines = [];
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey);
      // outward normal
      const nx = ccw * ey / L, ny = -ccw * ex / L;
      lines.push([[a[0] + nx * d, a[1] + ny * d], [ex, ey]]);
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const [p1, d1] = lines[(i + n - 1) % n], [p2, d2] = lines[i];
      const den = d1[0] * d2[1] - d1[1] * d2[0];
      const t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den;
      out.push([p1[0] + d1[0] * t, p1[1] + d1[1] * t]);
    }
    return out;
  }

  // Clip a polygon to an axis-aligned rectangle (Sutherland-Hodgman).
  function clipRect(p, x0, y0, x1, y1) {
    const sides = [
      (q) => q[0] >= x0, (q) => q[0] <= x1, (q) => q[1] >= y0, (q) => q[1] <= y1];
    const cut = [
      (a, b) => { const t = (x0 - a[0]) / (b[0] - a[0]); return [x0, a[1] + t * (b[1] - a[1])]; },
      (a, b) => { const t = (x1 - a[0]) / (b[0] - a[0]); return [x1, a[1] + t * (b[1] - a[1])]; },
      (a, b) => { const t = (y0 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), y0]; },
      (a, b) => { const t = (y1 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), y1]; }];
    let out = p;
    for (let s = 0; s < 4 && out.length; s++) {
      const inp = out; out = [];
      for (let i = 0; i < inp.length; i++) {
        const a = inp[(i + inp.length - 1) % inp.length], b = inp[i], ia = sides[s](a), ib = sides[s](b);
        if (ib) { if (!ia) out.push(cut[s](a, b)); out.push(b); } else if (ia) out.push(cut[s](a, b));
      }
    }
    return out;
  }

  // ---------- shapes (finished size, edge 1, centered) ----------
  const hexPts = (start) => [0, 1, 2, 3, 4, 5].map((k) => polar(start + 60 * k, 1));
  const JEWEL_A = 2; // a jewel's long sides are twice its short ones
  const SHAPES = {
    hex: { name: 'Hexagon', plural: 'hexagons', unit: () => hexPts(30), about: 'All six sides are the edge length.' },
    diamond: { name: '60° diamond', plural: 'diamonds', unit: () => [[-H, 0], [0, -0.5], [H, 0], [0, 0.5]], about: 'Four equal sides with 60° and 120° corners.' },
    tri: { name: 'Triangle', plural: 'triangles', unit: () => [[-0.5, H / 3], [0.5, H / 3], [0, -2 * H / 3]], about: 'Equilateral: all three sides are the edge length.' },
    halfhex: { name: 'Half hexagon', plural: 'half hexagons', unit: () => [[-1, H / 2], [1, H / 2], [0.5, -H / 2], [-0.5, -H / 2]], about: 'The long side is twice the edge length.' },
    jewel: { name: 'Jewel', plural: 'jewels', unit: () => { const a = JEWEL_A / 2; return [[-a - 0.5, 0], [-a, -H], [a, -H], [a + 0.5, 0], [a, H], [-a, H]]; }, about: 'A long hexagon: the top and bottom are twice the edge length.' },
  };
  const SHAPE_ORDER = ['hex', 'diamond', 'tri', 'halfhex', 'jewel'];

  // ---------- tilings: two lattice vectors and a motif, all at edge 1 ----------
  function hexSplit(start, parts) {
    const P = hexPts(start);
    if (parts === 3) return [0, 1, 2].map((k) => [[0, 0], P[2 * k], P[2 * k + 1], P[(2 * k + 2) % 6]]);
    return [0, 1, 2, 3, 4, 5].map((k) => [[0, 0], P[k], P[(k + 1) % 6]]);
  }
  function starMotif() {
    const m = [];
    for (let k = 0; k < 6; k++) {
      const t = 60 * k;
      m.push({ shape: 'diamond', tag: 'star' + k, pts: [[0, 0], polar(t - 30, 1), polar(t, R3), polar(t + 30, 1)] });
    }
    m.push({ shape: 'hex', tag: 'up', pts: translate(hexPts(30), R3, 1) });
    m.push({ shape: 'hex', tag: 'down', pts: translate(hexPts(30), R3, -1) });
    return m;
  }
  const TILINGS = {
    hex: {
      name: 'Hexagons', blurb: 'Grandmother’s Flower Garden, rosettes, mosaics',
      v1: [R3, 0], v2: [R3 / 2, 1.5], motif: [{ shape: 'hex', tag: 'h', pts: hexPts(30) }],
    },
    diamonds: {
      name: 'Diamonds', blurb: 'Tumbling blocks and baby blocks',
      v1: [R3, 0], v2: [R3 / 2, 1.5], motif: hexSplit(30, 3).map((pts, k) => ({ shape: 'diamond', tag: 'd' + k, pts })),
    },
    triangles: {
      name: 'Triangles', blurb: 'Pinwheel hexagons and triangle mosaics',
      v1: [R3, 0], v2: [R3 / 2, 1.5], motif: hexSplit(30, 6).map((pts, k) => ({ shape: 'tri', tag: 't' + k, pts })),
    },
    halfhex: {
      name: 'Half hexagons', blurb: 'Zigzag ribbons and stripes',
      v1: [1.5, H], v2: [0, R3], motif: [
        { shape: 'halfhex', tag: 'top', pts: [[-1, 0], [-0.5, -H], [0.5, -H], [1, 0]] },
        { shape: 'halfhex', tag: 'bot', pts: [[-1, 0], [1, 0], [0.5, H], [-0.5, H]] }],
    },
    hextri: {
      name: 'Hexagons + triangles', blurb: 'Six-point stars and hexagon lace',
      v1: [2, 0], v2: [1, R3], motif: [
        { shape: 'hex', tag: 'h', pts: hexPts(0) },
        { shape: 'tri', tag: 'tdown', pts: [[1, 0], [1.5, H], [0.5, H]] },
        { shape: 'tri', tag: 'tup', pts: [[-0.5, H], [0.5, H], [0, 2 * H]] }],
    },
    stars: {
      name: 'Hexagons + diamonds', blurb: 'Six-point diamond stars set with hexagons',
      v1: [2 * R3, 0], v2: [R3, 3], motif: starMotif(),
    },
    jewels: {
      name: 'Jewels', blurb: 'Long hexagons in rows or columns',
      v1: [JEWEL_A + 0.5, H], v2: [0, R3], motif: [{ shape: 'jewel', tag: 'j', pts: SHAPES.jewel.unit() }],
    },
  };
  const TILING_ORDER = ['hex', 'diamonds', 'triangles', 'halfhex', 'hextri', 'stars', 'jewels'];
  // The single-shape tiling used to lay paper templates edge to edge on a page.
  const PAPER_TILING = { hex: 'hex', diamond: 'diamonds', tri: 'triangles', halfhex: 'halfhex', jewel: 'jewels' };

  // Build every piece that belongs in a W x H quilt.
  // edge: 'whole' keeps whole shapes whose center is inside (a jagged edge, trimmed later or appliquéd),
  //       'trim' keeps every shape that reaches inside, to be trimmed straight,
  //       'inside' keeps only shapes that sit fully inside (used for template pages).
  function generate(tilingId, s, W, Hh, edge, origin) {
    const T = TILINGS[tilingId];
    if (!T) throw new Error('Unknown layout ' + tilingId);
    const [ox, oy] = origin || [W / 2, Hh / 2];
    const v1 = [T.v1[0] * s, T.v1[1] * s], v2 = [T.v2[0] * s, T.v2[1] * s];
    const det = v1[0] * v2[1] - v1[1] * v2[0];
    let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
    for (const [x, y] of [[0, 0], [W, 0], [0, Hh], [W, Hh]]) {
      const dx = x - ox, dy = y - oy;
      const a = (dx * v2[1] - dy * v2[0]) / det, b = (v1[0] * dy - v1[1] * dx) / det;
      amin = Math.min(amin, a); amax = Math.max(amax, a); bmin = Math.min(bmin, b); bmax = Math.max(bmax, b);
    }
    const cells = [], eps = 1e-7;
    for (let j = Math.floor(bmin) - 2; j <= Math.ceil(bmax) + 2; j++) {
      for (let i = Math.floor(amin) - 2; i <= Math.ceil(amax) + 2; i++) {
        const tx = ox + i * v1[0] + j * v2[0], ty = oy + i * v1[1] + j * v2[1];
        T.motif.forEach((m, k) => {
          const pts = m.pts.map(([x, y]) => [tx + x * s, ty + y * s]);
          const c = centroid(pts);
          let keep, partial = false;
          if (edge === 'inside') keep = pts.every(([x, y]) => x >= -eps && y >= -eps && x <= W + eps && y <= Hh + eps);
          else if (edge === 'trim') {
            const b = bbox(pts);
            keep = b.x1 > eps && b.y1 > eps && b.x0 < W - eps && b.y0 < Hh - eps;
            if (keep) {
              const full = absArea(pts), inside = absArea(clipRect(pts, 0, 0, W, Hh));
              keep = inside > full * 0.02;
              partial = inside < full * 0.999;
            }
          } else keep = c[0] >= -eps && c[1] >= -eps && c[0] < W - eps && c[1] < Hh - eps;
          if (keep) cells.push({ key: i + ',' + j + ',' + k, i, j, k, shape: m.shape, tag: m.tag, pts, cx: c[0], cy: c[1], partial });
        });
      }
    }
    return cells;
  }

  // Pieces that share a full edge are neighbours.
  function neighbours(cells) {
    const byEdge = new Map(), out = {};
    const r = (v) => Math.round(v * 1000);
    for (const c of cells) {
      out[c.key] = [];
      for (const [a, b] of edges(c.pts)) {
        const id = r((a[0] + b[0]) / 2) + ':' + r((a[1] + b[1]) / 2);
        if (!byEdge.has(id)) byEdge.set(id, []);
        byEdge.get(id).push(c.key);
      }
    }
    for (const ks of byEdge.values()) if (ks.length === 2) { out[ks[0]].push(ks[1]); out[ks[1]].push(ks[0]); }
    return out;
  }

  // Connected pieces with the same fill as the start piece.
  function floodRegion(cells, fills, startKey, nb) {
    nb = nb || neighbours(cells);
    const want = fills[startKey] || null, seen = new Set([startKey]), stack = [startKey];
    while (stack.length) {
      const k = stack.pop();
      for (const n of nb[k] || []) if (!seen.has(n) && (fills[n] || null) === want) { seen.add(n); stack.push(n); }
    }
    return [...seen];
  }

  // Count the pieces by fabric and by shape.
  function counts(cells, fills) {
    const byFabric = {}, byShape = {};
    let total = 0, unassigned = 0, partial = 0;
    for (const c of cells) {
      total++;
      if (c.partial) partial++;
      byShape[c.shape] = (byShape[c.shape] || 0) + 1;
      const f = fills[c.key];
      if (!f) { unassigned++; continue; }
      byFabric[f] = byFabric[f] || {};
      byFabric[f][c.shape] = (byFabric[f][c.shape] || 0) + 1;
    }
    return { byFabric, byShape, total, unassigned, partial };
  }

  // ---------- templates ----------
  const finished = (shape, s) => scale(SHAPES[shape].unit(), s);
  const cutting = (shape, s, sa) => offset(finished(shape, s), sa);
  function edgeLengths(shape, s) {
    const L = edges(finished(shape, s)).map(([a, b]) => dist(a, b));
    return { short: Math.min(...L), long: Math.max(...L) };
  }

  // ---------- cutting and yardage ----------
  // Width of a convex polygon along a horizontal line at height y: [left, right] or null.
  function span(p, y) {
    let lo = Infinity, hi = -Infinity;
    for (const [a, b] of edges(p)) {
      const ya = a[1], yb = b[1];
      if ((y < Math.min(ya, yb) - 1e-9) || (y > Math.max(ya, yb) + 1e-9)) continue;
      if (Math.abs(yb - ya) < 1e-12) { lo = Math.min(lo, a[0], b[0]); hi = Math.max(hi, a[0], b[0]); continue; }
      const x = a[0] + (y - ya) / (yb - ya) * (b[0] - a[0]);
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    return lo <= hi ? [lo, hi] : null;
  }
  // How far right B must sit so it doesn't overlap A (both sit in the same strip).
  function gap(A, B) {
    const ys = new Set();
    const h = bbox(A).y1;
    for (let i = 0; i <= 240; i++) ys.add(h * i / 240);
    for (const [, y] of A) ys.add(y); for (const [, y] of B) ys.add(y);
    let g = -Infinity;
    for (const y of ys) {
      const a = span(A, y), b = span(B, y);
      if (a && b) g = Math.max(g, a[1] - b[0]);
    }
    return g;
  }
  const norm = (p) => { const b = bbox(p); return translate(p, -b.x0, -b.y0); };

  // Best way to cut a shape from strips: pieces sit side by side in a strip, flipping every other one when that nests tighter.
  function stripPlan(poly, width) {
    let best = null;
    const seen = new Set();
    for (const [a, b] of edges(poly)) {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const key = Math.round(((ang % Math.PI) + Math.PI) % Math.PI * 1e4);
      if (seen.has(key)) continue; seen.add(key);
      const R = norm(rotate(poly, -ang));
      const bb = bbox(R);
      const Q = norm(rotate(R, Math.PI, [bb.w / 2, bb.h / 2]));
      const wR = bb.w, wQ = bbox(Q).w;
      if (wR > width + 1e-9) continue;
      // same way up every time
      const p1 = gap(R, R);
      const nSame = Math.floor((width - wR) / p1 + 1e-9) + 1;
      // alternate up and down
      const d1 = gap(R, Q), d2 = gap(Q, R);
      let nAlt = 1, x = 0;
      for (let k = 1; k < 10000; k++) {
        x += k % 2 ? d1 : d2;
        const w = k % 2 ? wQ : wR;
        if (x + w > width + 1e-9) break;
        nAlt = k + 1;
      }
      const per = Math.max(nSame, nAlt);
      const cand = { stripH: bb.h, perStrip: per, flip: nAlt > nSame, angle: ang, lenPer: bb.h / per };
      if (!best || cand.lenPer < best.lenPer - 1e-9 || (Math.abs(cand.lenPer - best.lenPer) < 1e-9 && cand.stripH < best.stripH)) best = cand;
    }
    return best;
  }

  const eighth = (yd) => Math.ceil(yd * 8 - 1e-9) / 8;
  // Fabric for n pieces of one shape.
  function yardage(shape, s, n, opts) {
    const o = Object.assign({ sa: 0.375, usable: 40, cushion: 0.1 }, opts || {});
    const poly = cutting(shape, s, o.sa);
    const plan = stripPlan(poly, o.usable);
    if (!plan || !n) return { pieces: n, strips: 0, inches: 0, yards: 0, plan, fq: n ? null : 0 };
    const strips = Math.ceil(n / plan.perStrip);
    const inches = strips * plan.stripH;
    const yards = eighth(inches * (1 + o.cushion) / 36);
    // fat quarter: about 18 x 21 in, call it 17.5 x 20 usable
    const fqPlan = stripPlan(poly, 20);
    let fq = null;
    if (fqPlan) {
      const perFq = Math.floor(17.5 / fqPlan.stripH) * fqPlan.perStrip;
      if (perFq > 0) fq = Math.ceil(n * (1 + o.cushion) / perFq);
    }
    return { pieces: n, strips, inches, yards, plan, fq };
  }

  // Yardage for every fabric, adding up its shapes.
  function fabricNeeds(cells, fills, s, opts) {
    const c = counts(cells, fills), out = {};
    const o = Object.assign({ sa: 0.375, usable: 40, cushion: 0.1 }, opts || {});
    for (const [fid, shapes] of Object.entries(c.byFabric)) {
      let inches = 0, fqs = 0, fqOk = true, pieces = 0;
      const parts = [];
      for (const sh of SHAPE_ORDER) {
        if (!shapes[sh]) continue;
        const y = yardage(sh, s, shapes[sh], o);
        inches += y.inches; pieces += shapes[sh];
        if (y.fq == null) fqOk = false; else fqs += y.fq;
        parts.push(Object.assign({ shape: sh }, y));
      }
      out[fid] = { pieces, parts, inches, yards: eighth(inches * (1 + o.cushion) / 36), fq: fqOk ? fqs : null };
    }
    return out;
  }

  // ---------- template pages ----------
  // Paper templates laid edge to edge on a page area (finished size, no seam allowance).
  function paperSheet(shape, s, w, h) {
    // Slide the grid around the page and keep the placement that fits the most papers.
    const T = TILINGS[PAPER_TILING[shape]];
    let best = [];
    for (const turn of [false, true]) {
      const W = turn ? h : w, Hh = turn ? w : h;
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
        const ox = W / 2 + (a / 8 * T.v1[0] + b / 8 * T.v2[0]) * s, oy = Hh / 2 + (a / 8 * T.v1[1] + b / 8 * T.v2[1]) * s;
        let cells = generate(PAPER_TILING[shape], s, W, Hh, 'inside', [ox, oy]).filter((c) => c.shape === shape);
        // a turned page is mirrored across the diagonal; every shape here is symmetric, so the papers are the same
        if (turn) cells = cells.map((c) => Object.assign({}, c, { pts: c.pts.map(([x, y]) => [y, x]), cx: c.cy, cy: c.cx }));
        if (cells.length > best.length) best = cells;
      }
    }
    return best;
  }

  // ---------- formatting ----------
  const FRAC = { 0: '', 1: '⅛', 2: '¼', 3: '⅜', 4: '½', 5: '⅝', 6: '¾', 7: '⅞' };
  function inch(x, unit) {
    const e = Math.round(x * 8), w = Math.floor(e / 8), f = e % 8;
    const txt = (w ? String(w) : (f ? '' : '0')) + (w && f ? ' ' : '') + FRAC[f];
    return txt + (unit === false ? '' : '″');
  }
  // Round up to the next 1/8 inch (for cutting sizes, so pieces are never short).
  const inchUp = (x) => inch(Math.ceil(x * 8 - 1e-6) / 8);
  function yards(y) {
    if (!y) return '0 yd';
    const e = Math.round(y * 8), w = Math.floor(e / 8), f = e % 8;
    return (w ? String(w) : '') + (w && f ? ' ' : '') + (FRAC[f] || '') + ' yd';
  }
  const plural = (n, shape) => n + ' ' + (n === 1 ? SHAPES[shape].name.toLowerCase().replace('60° ', '') : SHAPES[shape].plural);

  // ---------- starter designs ----------
  // Hex distance between two lattice points in the hexagon layout (axial coordinates).
  const hexDist = (i, j) => (Math.abs(i) + Math.abs(j) + Math.abs(i + j)) / 2;
  // Nearest point of a super lattice (generators g1, g2 in axial coordinates) to (i, j).
  function nearestSuper(i, j, g1, g2) {
    const det = g1[0] * g2[1] - g1[1] * g2[0];
    const a = (i * g2[1] - j * g2[0]) / det, b = (g1[0] * j - g1[1] * i) / det;
    let best = null;
    for (let da = -1; da <= 2; da++) for (let db = -1; db <= 2; db++) {
      const A = Math.floor(a) + da, B = Math.floor(b) + db;
      const ci = A * g1[0] + B * g2[0], cj = A * g1[1] + B * g2[1];
      const d = hexDist(i - ci, j - cj);
      if (!best || d < best.d) best = { d, A, B };
    }
    return best;
  }
  const mod = (a, n) => ((a % n) + n) % n;

  const STARTERS = [
    {
      id: 'gfg', name: 'Grandmother’s Flower Garden', tiling: 'hex', s: 1, w: 36, h: 42, edge: 'whole',
      fabrics: [['Center gold', '#e2b13c'], ['Rose print', '#c8506b'], ['Lilac print', '#8c6fb1'], ['Sky print', '#5d93c4'], ['Garden path', '#8fae6a']],
      fill: (cells, F) => {
        const out = {};
        for (const c of cells) {
          const n = nearestSuper(c.i, c.j, [3, 1], [-1, 4]);
          out[c.key] = n.d === 0 ? F[0] : n.d === 1 ? F[1 + mod(n.A - n.B, 3)] : F[4];
        }
        return out;
      },
    },
    {
      id: 'tumbling', name: 'Tumbling blocks', tiling: 'diamonds', s: 1.5, w: 36, h: 36, edge: 'trim',
      fabrics: [['Light', '#efe2c4'], ['Medium', '#d2884a'], ['Dark', '#4a2b4f']],
      fill: (cells, F) => Object.fromEntries(cells.map((c) => [c.key, F[c.k]])),
    },
    {
      id: 'diamondstars', name: 'Diamond stars', tiling: 'stars', s: 1.25, w: 40, h: 40, edge: 'trim',
      fabrics: [['Star ruby', '#b23a48'], ['Star teal', '#2f7f7a'], ['Star gold', '#d9a032'], ['Cream ground', '#f1e8d6']],
      fill: (cells, F) => Object.fromEntries(cells.map((c) => [c.key, c.shape === 'hex' ? F[3] : F[mod(c.i - c.j, 3)]])),
    },
    {
      id: 'hexlace', name: 'Star lace', tiling: 'hextri', s: 1, w: 36, h: 36, edge: 'trim',
      fabrics: [['Navy ground', '#2b3a67'], ['Sand centers', '#f2cc8f'], ['Coral points', '#e07a5f'], ['Teal points', '#3d9a8b']],
      // a third of the hexagons are star centers; every triangle touches exactly one of them
      fill: (cells, F) => Object.fromEntries(cells.map((c) => {
        if (c.shape === 'hex') return [c.key, mod(c.i - c.j, 3) === 0 ? F[1] : F[0]];
        const touch = c.tag === 'tdown' ? [[c.i, c.j], [c.i + 1, c.j], [c.i, c.j + 1]] : [[c.i, c.j], [c.i - 1, c.j + 1], [c.i, c.j + 1]];
        const [si, sj] = touch.find(([a, b]) => mod(a - b, 3) === 0);
        return [c.key, mod(si + sj, 2) ? F[2] : F[3]];
      })),
    },
    {
      id: 'pinwheel', name: 'Pinwheel hexagons', tiling: 'triangles', s: 2, w: 40, h: 40, edge: 'trim',
      fabrics: [['Plum', '#6d3b6e'], ['Pink', '#e8a0b4'], ['Teal', '#2e7d84'], ['Mint', '#9fd3c7']],
      fill: (cells, F) => {
        const pairs = [[F[0], F[1]], [F[2], F[2]], [F[3], F[3]]]; // pinwheels set among solid teal and mint hexagons
        return Object.fromEntries(cells.map((c) => [c.key, pairs[mod(c.i - c.j, 3)][c.k % 2]]));
      },
    },
    {
      id: 'ribbons', name: 'Zigzag ribbons', tiling: 'halfhex', s: 1.5, w: 36, h: 45, edge: 'trim',
      fabrics: [['Mustard', '#d6a63b'], ['Ink', '#2d2a3e'], ['Stone', '#cfc6b8']],
      fill: (cells, F) => Object.fromEntries(cells.map((c) => [c.key, F[mod(c.j * 2 + (c.k ? 1 : 0) - c.i, 3)]])),
    },
    {
      id: 'jewelrows', name: 'Jewel rows', tiling: 'jewels', s: 1, w: 40, h: 48, edge: 'trim',
      fabrics: [['Emerald', '#2f7a5a'], ['Garnet', '#8e2f43'], ['Topaz', '#e0a84a'], ['Pearl', '#efe9de']],
      fill: (cells, F) => Object.fromEntries(cells.map((c) => [c.key, F[mod(c.j * 2 + c.i, 4)]])),
    },
  ];

  const SIZES = [
    ['Mini', 18, 18], ['Table runner', 16, 48], ['Baby', 36, 42], ['Lap', 50, 60], ['Throw', 54, 68], ['Twin', 66, 88], ['Queen', 88, 96],
  ];

  const api = {
    R3, SHAPES, SHAPE_ORDER, TILINGS, TILING_ORDER, PAPER_TILING, STARTERS, SIZES,
    area, absArea, centroid, translate, scale, rotate, bbox, offset, clipRect, edges, dist,
    generate, neighbours, floodRegion, counts, finished, cutting, edgeLengths, stripPlan, yardage, fabricNeeds, paperSheet,
    inch, inchUp, yards, plural, hexDist, nearestSuper,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EPP = api;
})(typeof window !== 'undefined' ? window : this);
