// Checks the geometry, counts and yardage in model.js.  Run: node tests/model_test.js
const M = require('../model.js');
let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL ' + m); } else console.log('ok   ' + m); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

// 1. Every layout fills the plane: the motif's area equals the lattice cell, and every side is 1 or 2 long.
for (const id of M.TILING_ORDER) {
  const T = M.TILINGS[id];
  const det = Math.abs(T.v1[0] * T.v2[1] - T.v1[1] * T.v2[0]);
  const a = T.motif.reduce((s, m) => s + M.absArea(m.pts), 0);
  ok(near(a, det), `${id}: motif area ${a.toFixed(4)} = cell ${det.toFixed(4)}`);
  const lens = T.motif.flatMap((m) => M.edges(m.pts).map(([p, q]) => M.dist(p, q)));
  ok(lens.every((L) => near(L, 1) || near(L, 2)), `${id}: every side is 1 or 2 edge lengths`);
  for (const m of T.motif) {
    const u = M.SHAPES[m.shape].unit();
    const eu = M.edges(u).map(([p, q]) => M.dist(p, q)).sort(), em = M.edges(m.pts).map(([p, q]) => M.dist(p, q)).sort();
    ok(near(M.absArea(u), M.absArea(m.pts)) && eu.length === em.length && eu.every((v, i) => near(v, em[i])), `${id}/${m.tag}: piece matches its ${m.shape} template`);
  }
}

// 2. Trimmed quilts are covered exactly once: clipped areas add up to W x H.
for (const id of M.TILING_ORDER) {
  for (const s of [0.75, 1.5]) {
    const W = 23, Hh = 31;
    const cells = M.generate(id, s, W, Hh, 'trim');
    const a = cells.reduce((t, c) => t + M.absArea(M.clipRect(c.pts, 0, 0, W, Hh)), 0);
    ok(near(a, W * Hh, 0.02 * s), `${id} @ ${s}″: trimmed pieces cover ${a.toFixed(3)} of ${W * Hh} sq in`);
    const keys = new Set(cells.map((c) => c.key));
    ok(keys.size === cells.length, `${id} @ ${s}″: piece keys are unique`);
  }
}

// 3. Whole-shape quilts come close to the size asked for, and 'inside' never pokes out.
for (const id of M.TILING_ORDER) {
  const cells = M.generate(id, 1, 30, 40, 'whole');
  const a = cells.reduce((t, c) => t + M.absArea(c.pts), 0);
  ok(Math.abs(a - 1200) / 1200 < 0.08, `${id}: whole shapes total ${a.toFixed(0)} sq in for a 30×40 quilt`);
  const ins = M.generate(id, 1, 7.5, 10, 'inside');
  ok(ins.length > 0 && ins.every((c) => c.pts.every(([x, y]) => x > -1e-6 && y > -1e-6 && x < 7.5 + 1e-6 && y < 10 + 1e-6)), `${id}: template page shapes stay on the page`);
}

// 4. Neighbours: an inner hexagon has 6, a diamond 4, a triangle 3.
const pick = (cells) => cells.reduce((b, c) => (Math.hypot(c.cx - 15, c.cy - 15) < Math.hypot(b.cx - 15, b.cy - 15) ? c : b));
for (const [id, want] of [['hex', 6], ['diamonds', 4], ['triangles', 3], ['halfhex', 4], ['jewels', 6]]) {
  const cells = M.generate(id, 1, 30, 30, 'trim'); const nb = M.neighbours(cells);
  ok(nb[pick(cells).key].length === want, `${id}: middle piece has ${want} neighbours`);
}
{
  const cells = M.generate('stars', 1, 30, 30, 'trim'), nb = M.neighbours(cells);
  const hex = cells.filter((c) => c.shape === 'hex').reduce((b, c) => (Math.hypot(c.cx - 15, c.cy - 15) < Math.hypot(b.cx - 15, b.cy - 15) ? c : b));
  ok(nb[hex.key].length === 6 && nb[hex.key].every((k) => cells.find((c) => c.key === k).shape === 'diamond'), 'stars: a hexagon is ringed by 6 diamonds');
  const cnt = M.counts(cells, {});
  ok(Math.abs(cnt.byShape.diamond / cnt.byShape.hex - 3) < 0.25, 'stars: 3 diamonds for every hexagon');
}

// 5. Flood fill and counts.
{
  const cells = M.generate('hex', 1, 20, 20, 'whole');
  const fills = {}; cells.forEach((c) => { fills[c.key] = c.cx < 10 ? 'a' : 'b'; });
  const left = cells.find((c) => c.cx < 3);
  const region = M.floodRegion(cells, fills, left.key);
  ok(region.length === cells.filter((c) => c.cx < 10).length, 'flood fill takes the whole connected half');
  const cnt = M.counts(cells, fills);
  ok(cnt.byFabric.a.hex + cnt.byFabric.b.hex === cells.length && cnt.unassigned === 0, 'counts add up by fabric');
}

// 6. Seam allowance: a hexagon grows evenly, so its inradius goes up by exactly the allowance.
{
  const f = M.finished('hex', 1), c = M.cutting('hex', 1, 0.375);
  const inr = (p) => { const [a, b] = M.edges(p)[0]; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; return Math.hypot(mx, my); };
  ok(near(inr(c) - inr(f), 0.375), 'hexagon template grows by the ⅜″ allowance');
  const e = M.edges(c).map(([a, b]) => M.dist(a, b));
  ok(e.every((L) => near(L, 1 + 2 * 0.375 / Math.sqrt(3))), 'cut hexagon is still regular');
  const ct = M.cutting('tri', 2, 0.25), et = M.edges(ct).map(([a, b]) => M.dist(a, b));
  ok(et.every((L) => near(L, 2 + 2 * Math.sqrt(3) * 0.25)), 'cut triangle side = edge + 2√3 × allowance');
}

// 7. Strip plans.
{
  const tri = M.stripPlan(M.cutting('tri', 2, 0.375), 40);
  const side = 2 + 2 * Math.sqrt(3) * 0.375;
  ok(tri.flip && near(tri.stripH, side * Math.sqrt(3) / 2, 1e-6), 'triangles nest point up, point down in a strip');
  ok(tri.perStrip === Math.floor((40 - side / 2) / (side / 2) + 1e-9), `triangles per 40″ strip: ${tri.perStrip}`);
  const dia = M.stripPlan(M.cutting('diamond', 1.5, 0.375), 40);
  const h = 1.5 * Math.sqrt(3) / 2 + 0.75, sd = h / (Math.sqrt(3) / 2);
  ok(near(dia.stripH, h, 1e-6) && dia.perStrip === Math.floor((40 - sd * 1.5) / sd + 1e-9) + 1, `diamonds lean in a strip: ${dia.perStrip} per strip, strip ${M.inch(dia.stripH)}`);
  const hex = M.stripPlan(M.cutting('hex', 1, 0.375), 40);
  ok(hex.perStrip >= 13 && hex.stripH < 3, `1″ hexagons: ${hex.perStrip} per ${M.inch(hex.stripH)} strip`);
}

// 8. Yardage is sensible: 100 one-inch hexagons with ⅜″ allowance.
{
  const y = M.yardage('hex', 1, 100, { sa: 0.375, usable: 40, cushion: 0.1 });
  ok(y.strips === Math.ceil(100 / y.plan.perStrip) && y.yards >= 0.25 && y.yards <= 0.625, `100 hexagons need ${M.yards(y.yards)} (${y.strips} strips), or ${y.fq} fat quarters`);
  ok(y.yards * 8 === Math.round(y.yards * 8), 'yardage rounds to eighths');
  const z = M.yardage('hex', 1, 0); ok(z.yards === 0, 'no pieces, no fabric');
}

// 9. Starters fill every piece with one of their own fabrics, and Flower Garden comes out 1 : 6 : 6.
for (const st of M.STARTERS) {
  const cells = M.generate(st.tiling, st.s, st.w, st.h, st.edge);
  const F = st.fabrics.map((_, i) => 'f' + i);
  const fills = st.fill(cells, F);
  ok(cells.every((c) => F.includes(fills[c.key])), `${st.name}: every piece filled`);
  const used = new Set(Object.values(fills));
  ok(used.size === F.length, `${st.name}: uses all ${F.length} fabrics`);
}
{
  const cells = M.generate('hex', 1, 200, 200, 'whole');
  let c0 = 0, c1 = 0, c2 = 0;
  for (const c of cells) { const d = M.nearestSuper(c.i, c.j, [3, 1], [-1, 4]).d; if (d === 0) c0++; else if (d === 1) c1++; else if (d === 2) c2++; }
  ok(c0 + c1 + c2 === cells.length && Math.abs(c1 / c0 - 6) < 0.15 && Math.abs(c2 / c0 - 6) < 0.15, `flower garden: centres ${c0}, petals ${c1}, path ${c2}`);
}

// 10. Paper template sheet and formatting.
{
  const sheet = M.paperSheet('hex', 1, 7.5, 9);
  ok(sheet.length >= 18 && sheet.length <= 26 && sheet.every((c) => c.pts.every(([x, y]) => x > -1e-6 && y > -1e-6 && x < 7.5 + 1e-6 && y < 9 + 1e-6)), `1″ hexagon papers per sheet: ${sheet.length}`);
  ok(M.inch(1.375) === '1 ⅜″' && M.inch(0.5) === '½″' && M.inch(2) === '2″' && M.inchUp(2.11) === '2 ⅛″', 'inch fractions');
  ok(M.yards(1.625) === '1 ⅝ yd' && M.yards(0.25) === '¼ yd', 'yard fractions');
  ok(M.plural(1, 'diamond') === '1 diamond' && M.plural(3, 'halfhex') === '3 half hexagons', 'piece names');
}

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
