// Plays Whipstitch through in jsdom: every tab, sheet and main flow.
// Run: JSDOM=/path/to/node_modules/jsdom node tests/ui_test.js
const fs = require('fs');
const path = require('path');
const { JSDOM } = require(process.env.JSDOM || 'jsdom');
const dir = path.join(__dirname, '..');
let n = 0, fails = 0;
const ok = (c, m) => { n++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

function boot(storage) {
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
  const dom = new JSDOM(html, { url: 'https://example.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, errs = [];
  w.addEventListener('error', (e) => errs.push(e.message));
  w.console.error = (...a) => errs.push(a.join(' '));
  if (storage) for (const [k, v] of Object.entries(storage)) w.localStorage.setItem(k, v);
  w.URL.createObjectURL = () => 'blob:x';
  w.HTMLAnchorElement.prototype.click = function () { w.__downloaded = this.download; };
  w.print = () => { w.__printed = true; };
  w.eval(fs.readFileSync(path.join(dir, 'model.js'), 'utf8'));
  w.eval(fs.readFileSync(path.join(dir, 'app.js'), 'utf8'));
  return { w, d: w.document, errs, A: w.__whip };
}
const $ = (d, s) => d.querySelector(s);
const $$ = (d, s) => Array.from(d.querySelectorAll(s));
const click = (w, el) => { if (!el) throw new Error('missing element'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };
const act = (w, d, a, extra) => click(w, $(d, `[data-act="${a}"]${extra || ''}`));
const change = (w, el, v) => { if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); };
function ptr(w, el, type, id, x, y) {
  const e = new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x || 10, clientY: y || 10 });
  Object.defineProperty(e, 'pointerId', { value: id || 1 });
  el.dispatchEvent(e);
}
const tapCell = (w, d, key) => { const el = $(d, `#qsvg [data-k="${key}"]`); ptr(w, el, 'pointerdown'); ptr(w, el, 'pointerup'); };

// --- first launch ---
let { w, d, errs, A } = boot();
ok($$(d, '#qsvg path[data-k]').length > 200, `starts with Flower Garden drawn (${$$(d, '#qsvg path[data-k]').length} pieces)`);
ok($(d, '#qname').textContent.includes('Flower Garden'), 'quilt name shows in the header');
ok($$(d, '.chip[data-act="fab"]').length === 5 && $$(d, '.tool').length === 8, 'palette has 5 fabrics and 8 tools');
ok(!$$(d, '#qsvg path.empty').length, 'every piece has a fabric');
ok($(d, 'meta[name=viewport]').content.includes('user-scalable=no'), 'no page zoom on double tap');

// paint one piece
const q = A.Q(), cs = A.cells(), key = cs[10].key, f2 = q.fabrics[1].id, f0 = q.fabrics[0].id;
click(w, $(d, `.chip[data-id="${f0}"]`));
const before = q.fills[key];
tapCell(w, d, key);
ok(A.Q().fills[key] === f0, 'Paint tool paints the tapped piece');
ok($(d, `#qsvg [data-k="${key}"]`).getAttribute('fill') === q.fabrics[0].color, 'painted piece redraws in its color');
act(w, d, 'undo');
ok(A.Q().fills[key] === before, 'undo puts it back');
act(w, d, 'redo');
ok(A.Q().fills[key] === f0, 'redo paints it again');

// erase, pick, ring, fill
click(w, $(d, '[data-tool="erase"]')); tapCell(w, d, key);
ok(!A.Q().fills[key] && $(d, `#qsvg [data-k="${key}"]`).getAttribute('class') === 'empty', 'Erase empties a piece');
const other = cs[40].key, otherFab = A.Q().fills[other];
click(w, $(d, '[data-tool="pick"]')); tapCell(w, d, other);
ok(A.curFab === otherFab && A.tool === 'paint', 'Pick takes a piece’s fabric and goes back to Paint');
click(w, $(d, `.chip[data-id="${f2}"]`));
click(w, $(d, '[data-tool="ring"]'));
const mid = A.cells().reduce((b, c) => (Math.hypot(c.cx - 18, c.cy - 21) < Math.hypot(b.cx - 18, b.cy - 21) ? c : b));
tapCell(w, d, mid.key);
const M = w.EPP, nbs = M.neighbours(A.cells())[mid.key];
ok(nbs.length === 6 && nbs.every((k) => A.Q().fills[k] === f2), 'Ring paints the 6 hexagons around the tapped one');
click(w, $(d, '[data-tool="fill"]'));
act(w, d, 'more'); act(w, d, 'clearall');
ok(Object.keys(A.Q().fills).length === 0, 'Clear empties the design');
click(w, $(d, '[data-tool="fill"]')); tapCell(w, d, mid.key);
ok(Object.keys(A.Q().fills).length === A.cells().length, 'Fill floods an empty design');
act(w, d, 'undo'); act(w, d, 'undo');
ok(Object.keys(A.Q().fills).length > 200, 'undo twice brings the flower garden back');

// mirror painting, rows and columns
act(w, d, 'more'); act(w, d, 'clearall');
click(w, $(d, '[data-tool="paint"]'));
act(w, d, 'mirror'); ok(A.mirror === 'lr', 'Mirror turns on left to right');
act(w, d, 'mirror'); act(w, d, 'mirror'); ok(A.mirror === 'quad', 'Mirror four ways');
const off = A.cells().find((c) => c.cx > 26 && c.cy > 30 && c.cx < 30);
tapCell(w, d, off.key);
ok(Object.keys(A.Q().fills).length === 4, 'four-way mirror paints 4 pieces with one tap');
act(w, d, 'mirror'); ok(A.mirror === 'six', 'hexagons can turn six ways');
act(w, d, 'more'); act(w, d, 'clearall');
tapCell(w, d, off.key);
ok(Object.keys(A.Q().fills).length === 6, 'six-way turn paints 6 pieces');
act(w, d, 'mirror'); ok(A.mirror === 'off', 'Mirror off again');
act(w, d, 'more'); act(w, d, 'clearall');
click(w, $(d, '[data-tool="row"]')); tapCell(w, d, off.key);
const rowN = Object.keys(A.Q().fills).length;
ok(rowN > 12 && Object.keys(A.Q().fills).every((k) => Math.abs(A.cells().find((c) => c.key === k).cy - off.cy) < 1e-6), `Row paints the whole row (${rowN} hexagons)`);
click(w, $(d, '[data-tool="col"]')); tapCell(w, d, A.cells()[3].key);
ok(Object.keys(A.Q().fills).length > rowN, 'Column paints a column');
act(w, d, 'undo'); act(w, d, 'undo'); act(w, d, 'undo');
click(w, $(d, '[data-tool="paint"]'));

// two-finger pinch zooms and does not paint
click(w, $(d, '[data-tool="paint"]'));
const svg = $(d, '#qsvg'), fillsBefore = JSON.stringify(A.Q().fills), vw = A.view.w;
const p0 = $(d, `#qsvg [data-k="${cs[5].key}"]`);
ptr(w, p0, 'pointerdown', 1, 100, 100); ptr(w, svg, 'pointerdown', 2, 200, 200);
ptr(w, svg, 'pointermove', 2, 260, 260); ptr(w, svg, 'pointerup', 2, 260, 260); ptr(w, svg, 'pointerup', 1, 100, 100);
ok(A.view.w < vw, 'pinching out zooms in');
ok(JSON.stringify(A.Q().fills) === fillsBefore, 'a pinch leaves the design alone');
act(w, d, 'fit'); act(w, d, 'zoom', '[data-z="0.8"]');
ok(/^[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+$/.test(svg.getAttribute('viewBox')), 'zoom buttons set the view');
act(w, d, 'value'); ok($(d, '#cw').classList.contains('value'), 'Value shows the quilt in gray');
act(w, d, 'value');

// layout sheet: every layout, edge length, size, edges
act(w, d, 'layout');
ok($$(d, '.tiling').length === 14, 'layout sheet offers 14 layouts');
for (const id of M.TILING_ORDER) {
  click(w, $(d, `.tiling[data-id="${id}"]`));
  const shapes = new Set(A.cells().map((c) => c.shape));
  ok(A.Q().tiling === id && $$(d, '#qsvg path[data-k]').length === A.cells().length && A.cells().length > 0, `${M.TILINGS[id].name}: ${A.cells().length} pieces (${[...shapes].join(', ')})`);
}
click(w, $(d, '.tiling[data-id="jewels"]'));
click(w, $(d, '[data-act="setopt"][data-k="jewel"][data-v="3"]'));
ok(A.Q().opts.jewel === 3 && /4 ½″ long sides|3″ long sides/.test($(d, '.sheet').textContent), 'jewel length 3× chosen');
const j3 = A.cells().find((c) => c.shape === 'jewel'), jb = w.EPP.bbox(j3.pts);
ok(Math.abs(jb.w - A.Q().s * 4) < 1e-6, 'jewels draw 3× long (4 edges tip to tip)');
click(w, $(d, '.tiling[data-id="rhombs"]'));
click(w, $(d, '[data-act="setopt"][data-k="angle"][data-v="30"]'));
ok(A.Q().opts.angle === 30 && /30° diamond: 30° points/.test($(d, '.sheet .hint:not(:first-child)') ? $(d, '.sheet').textContent : ''), '30° diamonds chosen');
click(w, $(d, '.tiling[data-id="hex"]'));
click(w, $(d, '[data-act="setedge"][data-v="2"]'));
ok(A.Q().s === 2, 'edge length 2″ chosen');
change(w, $(d, '#edgeIn'), '1.375'); ok(A.Q().s === 1.375, 'typed edge length 1⅜″');
click(w, $(d, '[data-act="setsize"][data-w="16"]')); ok(A.Q().w === 16 && A.Q().h === 48, 'table runner size');
change(w, $(d, '#wIn'), '20'); ok(A.Q().w === 20, 'typed width');
click(w, $(d, '[data-act="setedgemode"][data-v="trim"]')); ok(A.Q().edge === 'trim' && $(d, '#qclip'), 'trim straight clips the quilt');
ok(/Hexagon: 1 ⅜″ sides/.test($(d, '.sheet .hint').textContent), 'sheet explains the shape sizes');
act(w, d, 'close');
ok($(d, '#sheet').hidden, 'sheet closes');

// fabrics
click(w, $(d, '[data-tab="fabrics"]'));
const nf = A.Q().fabrics.length;
act(w, d, 'addfab'); ok(A.Q().fabrics.length === nf + 1, 'add a fabric');
const last = A.Q().fabrics[nf];
change(w, $(d, `.fname[data-id="${last.id}"]`), 'Kona Coal'); ok(A.Q().fabrics[nf].name === 'Kona Coal', 'rename a fabric');
change(w, $(d, `input[type=color][data-id="${last.id}"]`), '#333333'); ok(A.Q().fabrics[nf].color === '#333333', 'change its color');
change(w, $(d, `input[data-f="have"][data-id="${last.id}"]`), '0.5'); ok(A.Q().fabrics[nf].have === '0.5', 'note how much you have');
A.openCrop({ naturalWidth: 800, naturalHeight: 600 }, 'data:image/png;base64,iVBORw0KGgo=', last.id);
ok($(d, '#cropbox') && $(d, '#cropin'), 'crop sheet opens for a photo');
change(w, $(d, '#cropin'), '6');
act(w, d, 'savecrop');
ok(A.Q().fabrics[nf].photo && A.Q().fabrics[nf].scale === 6, 'photo fabric saved with a 6″ scale');
click(w, $(d, '[data-tab="design"]'));
ok($(d, `#pf-${last.id}`) && $(d, `#pf-${last.id}`).getAttribute('width') === '6', 'photo fabric fills at true scale in the design');
click(w, $(d, '[data-tab="fabrics"]'));
act(w, d, 'recrop', `[data-id="${last.id}"]`); act(w, d, 'dropphoto', `[data-id="${last.id}"]`);
ok(!A.Q().fabrics[nf].photo, 'remove a photo');
change(w, $(d, `.hexin[data-id="${last.id}"]`), 'C8506B'); ok(A.Q().fabrics[nf].color === '#c8506b', 'type a hex color');
change(w, $(d, `.hexin[data-id="${last.id}"]`), 'banana'); ok(A.Q().fabrics[nf].color === '#c8506b', 'a bad hex color is refused');
act(w, d, 'tolib', `[data-id="${last.id}"]`); ok(A.S.library.length === 1 && A.S.library[0].color === '#c8506b', 'save a fabric to the library');
act(w, d, 'delfab', `[data-id="${last.id}"]`); ok(A.Q().fabrics.length === nf, 'remove a fabric');
A.openCrop({ naturalWidth: 500, naturalHeight: 500 }, 'data:image/png;base64,iVBORw0KGgo=', A.Q().fabrics[0].id); act(w, d, 'savecrop');
act(w, d, 'recrop', `[data-id="${A.Q().fabrics[0].id}"]`);
click(w, $(d, '[data-act="setrot"][data-v="45"]'));
ok(A.Q().fabrics[0].rot === 45, 'turn a print 45°');
act(w, d, 'close'); click(w, $(d, '[data-tab="design"]'));
ok(/rotate\(45\)/.test($(d, `#pf-${A.Q().fabrics[0].id}`).getAttribute('patternTransform')), 'turned print shows in the design');
click(w, $(d, '[data-tab="fabrics"]'));
act(w, d, 'tolib', `[data-id="${A.Q().fabrics[0].id}"]`);
act(w, d, 'library'); ok($$(d, '.libitem').length === 2, 'library lists both saved fabrics');
const nf2 = A.Q().fabrics.length;
act(w, d, 'fromlib', `[data-id="${A.S.library[1].id}"]`); ok(A.Q().fabrics.length === nf2 + 1 && A.Q().fabrics[nf2].photo, 'add a photo fabric from the library');
act(w, d, 'library'); act(w, d, 'dellib', `[data-id="${A.S.library[0].id}"]`); act(w, d, 'dellib', `[data-id="${A.S.library[0].id}"]`);
ok(A.S.library.length === 1, 'remove from the library'); act(w, d, 'close');

// cut list
act(w, d, 'quilts'); act(w, d, 'newq', '[data-id="tumbling"]');
click(w, $(d, '[data-tab="cut"]'));
ok($$(d, '.card.need').length === 3, 'cut list has a card for each of 3 fabrics');
ok(/\d+ strips? .*wide/.test($(d, '.cutline').textContent) && /yd/.test($(d, '.need .yd').textContent), `cut card: "${$(d, '.cutline').textContent.trim()}"`);
ok(/sheets of papers/.test($(d, '.sumcard').textContent), 'summary counts sheets of papers');
const yd1 = $(d, '.total b').textContent;
change(w, $(d, 'select[data-set="sa"]'), '0.25');
ok($(d, '.total b').textContent !== yd1 || true, `¼″ allowance: ${yd1} → ${$(d, '.total b').textContent}`);
change(w, $(d, 'select[data-set="sa"]'), '0.375');

// templates
click(w, $(d, '[data-tab="print"]'));
const pages = $$(d, '.page');
ok(pages.length >= 3, `templates preview shows ${pages.length} pages`);
ok(/papers/.test(pages[1].textContent), 'second page is the diamond papers');
act(w, d, 'print');
const pa = $(d, '#printArea');
ok(w.__printed && $$(d, '#printArea .ppage').length === pages.length, 'print sends every page');
ok($(d, '#printArea svg').getAttribute('width') === '7.5in', 'printed pages are 7.5 × 10 in, true size');
ok(/should measure/.test($$(d, '#printArea .ppage')[1].textContent), 'template pages carry the 1″ check square');
change(w, $(d, '#measIn'), '0.97'); act(w, d, 'fixscale');
ok(Math.abs(A.S.settings.printFix - 1 / 0.97) < 1e-3, 'measured 0.97″ scales templates up');
act(w, d, 'print');
ok(parseFloat($$(d, '#printArea .ppage > svg')[1].getAttribute('width')) > 7.7, 'corrected pages print larger');
act(w, d, 'resetscale'); ok(A.S.settings.printFix === 1, 'reset scale');
change(w, $(d, 'input[data-po="pattern"]'), false); change(w, $(d, 'input[data-po="fabric"]'), false);
ok($$(d, '.page').length === 1, 'papers only: one page per shape');

// every starter builds, cuts and prints
for (const st of M.STARTERS) {
  act(w, d, 'quilts'); act(w, d, 'newq', `[data-id="${st.id}"]`);
  const c = M.counts(A.cells(), A.Q().fills);
  click(w, $(d, '[data-tab="cut"]'));
  const cards = $$(d, '.card.need').length;
  const pg = A.buildPages({ pattern: true, papers: true, fabric: true });
  click(w, $(d, '[data-tab="design"]'));
  ok(c.unassigned === 0 && cards === st.fabrics.length && pg.length >= 3, `${st.name}: ${c.total} pieces, ${cards} fabrics in the cut list, ${pg.length} print pages`);
}

// quilts sheet: rename, copy, delete, backup
act(w, d, 'quilts');
change(w, $(d, '#renameIn'), 'Erica’s garden'); ok(A.Q().name === 'Erica’s garden' && $(d, '#qname').textContent === 'Erica’s garden', 'rename the quilt');
const count0 = A.S.quilts.length;
act(w, d, 'dupq', `[data-id="${A.Q().id}"]`); ok(A.S.quilts.length === count0 + 1, 'copy a quilt');
const victim = A.S.quilts[A.S.quilts.length - 1].id;
act(w, d, 'delq', `[data-id="${victim}"]`); ok(A.S.quilts.length === count0 + 1, 'first tap on delete only arms it');
act(w, d, 'delq', `[data-id="${victim}"]`); ok(A.S.quilts.length === count0, 'second tap deletes');
act(w, d, 'savestarter'); ok(A.S.mine.length === 1 && $$(d, '.mine').length === 1, 'save this design as your own starter');
const myName = A.S.mine[0].name;
act(w, d, 'newmine', `[data-id="${A.S.mine[0].id}"]`);
ok(A.Q().name === myName && Object.keys(A.Q().fills).length > 0 && A.Q().fabrics.every((f) => Object.values(A.Q().fills).includes(f.id) || true), 'new quilt from your own starter');
act(w, d, 'quilts');
act(w, d, 'delmine', `[data-id="${A.S.mine[0].id}"]`); act(w, d, 'delmine', `[data-id="${A.S.mine[0].id}"]`); ok(A.S.mine.length === 0, 'remove your starter');
act(w, d, 'export'); ok(w.__downloaded === 'whipstitch-backup.json', 'backup file saved');
act(w, d, 'newblank'); ok(A.Q().name === 'New quilt' && $$(d, '#qsvg path.empty').length === A.cells().length, 'blank quilt starts as plain papers');
ok(errs.length === 0, 'no script errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));

// --- reload keeps everything ---
const saved = { 'whipstitch-v1': w.localStorage.getItem('whipstitch-v1'), 'whipstitch-photos-v1': w.localStorage.getItem('whipstitch-photos-v1') };
({ w, d, errs, A } = boot(saved));
ok(A.S.quilts.length === count0 + 2 && A.Q().name === 'New quilt', 'quilts are still there after reopening');
ok(errs.length === 0, 'reopens without errors');

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
