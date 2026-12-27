'use strict';
// Carty G (Cartography & Geography). Data tables live in data.js; map outlines in world110.json (fast) and world50.json (detailed).
const $ = id => document.getElementById(id);
const LIVE_URL = 'https://dipkilla.github.io/globe-tap-trainer/';
const KM = 6371;
const VERSION = '8';                  // bump with every release; also in the script tags of index.html, so phones never mix old and new files
const LAND = ['#ecdcae', '#e3c99a', '#f1d3b8', '#d9d3c1', '#cdbf9f'];
const COL = {good: '#22b565', warn: '#f59e0b', bad: '#ef4d4d', accent: '#ff8a3d'};
const VIEW = {AF: [[20, 3], 1.4], AS: [[90, 30], 1.3], EU: [[15, 52], 2.4], NA: [[-98, 40], 1.4], SA: [[-60, -18], 1.5], OC: [[145, -25], 1.6]};
const SIDE = ['#ff8a3d', '#38bdf8', '#c084fc', '#facc15'];
const CATS = {country: 'Countries', capital: 'Capitals', city: 'Cities', place: 'Landmarks', mix: 'Mix'};

// ---------- Saved state (this browser only) ----------
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let hist = load('gtt-hist', {}); if (!hist || typeof hist !== 'object') hist = {};   // key -> [times seen, total points]
const set = Object.assign({topo: false, confirm: true, hard: false, miles: false, tiny: true, cat: 'country', region: 'ALL', rounds: 10}, load('gtt-set', {}));
const saveSet = () => save('gtt-set', set);

// ---------- Study items ----------
const countries = [], cities = [], places = [], infoByAtlas = {};
COUNTRY_ROWS.trim().split('\n').forEach(r => {
  const [atlas, disp, reg, cap, lat, lon, tiny] = r.split('|');
  const c = {k: 'c:' + atlas, type: 'country', atlas, name: disp || atlas, region: reg, cap, ll: [+lon, +lat], tiny: !!tiny};
  countries.push(c); infoByAtlas[atlas] = c;
  if (cap) cities.push({k: 't:' + cap, type: 'city', name: cap, sub: c.name, region: reg, ll: [+lon, +lat], capital: true});
});
CITY_ROWS.trim().split('\n').forEach(r => {
  const [name, country, reg, lat, lon] = r.split('|');
  cities.push({k: 't:' + name, type: 'city', name, sub: country, region: reg, ll: [+lon, +lat]});
});
PLACE_ROWS.trim().split('\n').forEach(r => {
  const [name, country, reg, lat, lon, fact] = r.split('|');
  places.push({k: 'l:' + name, type: 'place', name, sub: country, region: reg, ll: [+lon, +lat], fact});
});
const avg = it => { const h = hist[it.k]; return h ? h[1] / h[0] : null; };

// ---------- Globe state ----------
const cv = $('map'), ctx = cv.getContext('2d');
let W = 0, H = 0, dpr = 1, stars = null, homeH = 0;
let lo = null, hi = null;                       // light and detailed map layers
let rot = [20, -15, 0], zoom = 1;
let flyS = null, inert = null, reveal = null;
let screen = 'home', S = null, ex = null;
const ptrs = new Map();
const proj = d3.geoOrthographic().clipAngle(90).precision(0.5);
const path = d3.geoPath(proj, ctx);
const grat = d3.geoGraticule10();
const reduce = matchMedia('(prefers-reduced-motion:reduce)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = d => ((d + 180) % 360 + 360) % 360 - 180;

function prep(world) {
  const o = world.objects.countries, feats = topojson.feature(world, o).features, by = {};
  feats.forEach(f => {                // centre and angular radius, used to skip countries that are off screen
    by[f.properties.name] = f; f._c = d3.geoCentroid(f); let m = 0;
    const g = f.geometry;
    (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach(poly => { const rg = poly[0], st = Math.max(1, rg.length >> 5); for (let i = 0; i < rg.length; i += st) m = Math.max(m, d3.geoDistance(f._c, rg[i])); });
    f._r = m + 0.03;
  });
  return {feats, by};
}
const featOf = c => (hi && hi.by[c.atlas]) || (lo && lo.by[c.atlas]) || null;
function view() {
  const vh = screen === 'home' ? Math.max(140, H - homeH) : H;
  return {cx: W / 2, cy: vh / 2, r: Math.max(50, Math.min(W, vh) / 2 - (screen === 'home' ? 20 : 12))};
}
function resize() {
  const r = $('stage').getBoundingClientRect();
  W = r.width; H = r.height; dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = glc.width = Math.round(W * dpr); cv.height = glc.height = Math.round(H * dpr);
  stars = document.createElement('canvas'); stars.width = cv.width; stars.height = cv.height;
  const s = stars.getContext('2d'); let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 170; i++) {
    s.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.6})`;
    s.beginPath(); s.arc(rnd() * stars.width, rnd() * stars.height, (0.4 + rnd() * 0.9) * dpr, 0, 7); s.fill();
  }
  invalidate();
}

// ---------- Terrain layer: a WebGL globe under the 2D canvas, seen through the land ----------
const glc = $('gl'); let gl = null, glU = null, glReady = false;
function initTerrain() {
  if (gl !== null) return;
  try { gl = glc.getContext('webgl', {antialias: false, preserveDrawingBuffer: true}) || false; } catch (e) { gl = false; }
  const fail = () => { gl = false; glReady = false; set.topo = false; saveSet(); syncTopo(); toast('Terrain is not available on this device.'); invalidate(); };
  if (!gl) return fail();
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 c; uniform float r; uniform vec2 rot; uniform sampler2D t;
void main(){
  vec2 q=(gl_FragCoord.xy-c)/r; float d=dot(q,q);
  if(d>1.0){gl_FragColor=vec4(0.0);return;}
  float z=sqrt(1.0-d),l=rot.x,p=rot.y;
  vec3 P=q.x*vec3(-sin(l),cos(l),0.0)+q.y*vec3(-sin(p)*cos(l),-sin(p)*sin(l),cos(p))+z*vec3(cos(p)*cos(l),cos(p)*sin(l),sin(p));
  gl_FragColor=vec4(texture2D(t,vec2(atan(P.y,P.x)/6.2831853+0.5,0.5-asin(clamp(P.z,-1.0,1.0))/3.14159265)).rgb,1.0);
}`));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return fail();
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  glU = {c: gl.getUniformLocation(prog, 'c'), r: gl.getUniformLocation(prog, 'r'), rot: gl.getUniformLocation(prog, 'rot')};
  const img = new Image();
  img.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    glReady = true; invalidate();
  };
  img.onerror = fail; img.src = 'terrain.jpg?v=' + VERSION;
  glc.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; glReady = false; invalidate(); });
}
function drawTerrain(cx, cy, sc) {
  gl.viewport(0, 0, glc.width, glc.height);
  gl.uniform2f(glU.c, cx * dpr, (H - cy) * dpr); gl.uniform1f(glU.r, sc * dpr);
  gl.uniform2f(glU.rot, -rot[0] * Math.PI / 180, -rot[1] * Math.PI / 180);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function syncTopo() { $('topoBtn').setAttribute('aria-pressed', !!set.topo); $('tTopo').checked = !!set.topo; }
function setTopo(on) { set.topo = on; saveSet(); syncTopo(); if (on) { if (gl === null) initTerrain(); if (!glReady && gl) toast('Loading terrain…', 1500); } invalidate(); }

// ---------- Frame loop: camera flight, spin inertia, reveal animation ----------
let loopOn = false, needs = false, settleT = 0, lastLow = false;
function invalidate() { needs = true; if (!loopOn) { loopOn = true; requestAnimationFrame(frame); } }
function frame(now) {
  clearTimeout(settleT);
  let active = false;
  if (flyS) {
    const f = flyS, t = Math.min(1, (now - f.t0) / f.dur), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    rot = [f.r0[0] + f.dl * e, f.r0[1] + f.dp * e, 0]; zoom = f.z0 + (f.z1 - f.z0) * e;
    if (t < 1) active = true; else flyS = null;
  }
  if (inert && !ptrs.size) {
    rot = [rot[0] + inert[0], clamp(rot[1] + inert[1], -90, 90), 0]; inert[0] *= .93; inert[1] *= .93;
    if (Math.hypot(inert[0], inert[1]) > .03) active = true; else inert = null;
  }
  if (screen === 'home' && lo && !ptrs.size && !flyS && !inert && !reduce.matches) { rot = [rot[0] + .06, rot[1], 0]; active = true; }
  if (reveal && now - reveal.t0 < reveal.dur) active = true;
  if (needs || active) { render(now, active || ptrs.size > 0); needs = false; }
  if (active) requestAnimationFrame(frame);
  else {
    loopOn = false;
    if (lastLow) settleT = setTimeout(() => { if (!loopOn && !ptrs.size) render(performance.now(), false); }, 150);
  }
}
function fly(ll, z, dur) {
  inert = null;
  const dl = wrap(-ll[0] - rot[0]), dp = -ll[1] - rot[1], z1 = clamp(z || zoom, 1, 14);
  if (reduce.matches) { rot = [rot[0] + dl, rot[1] + dp, 0]; zoom = z1; flyS = null; }
  else flyS = {r0: rot.slice(), dl, dp, z0: zoom, z1, t0: performance.now(), dur: dur || 750};
  invalidate();
}
function setZoom(z) { flyS = null; zoom = clamp(z, 1, 14); invalidate(); }

// ---------- Drawing ----------
const vis = ll => d3.geoDistance(ll, [-rot[0], -rot[1]]) < Math.PI / 2 - 0.03;
function drawPin(p, color) {
  ctx.save(); ctx.translate(p[0], p[1]);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-3, -9, -10, -12, -10, -20); ctx.arc(0, -20, 10, Math.PI, 0); ctx.bezierCurveTo(10, -12, 3, -9, 0, 0); ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2; ctx.fillStyle = color; ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -20, 3.6, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.restore();
}
function label(p, text, off) {
  ctx.font = '700 13.5px system-ui,-apple-system,sans-serif';
  const w = ctx.measureText(text).width + 16, h = 24;
  let x = clamp(p[0] - w / 2, 6, W - w - 6), y = p[1] + (off == null ? 12 : off);
  if (y + h > H - 6) y = p[1] - h - 36;
  ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, 12); else ctx.rect(x, y, w, h);
  ctx.fillStyle = 'rgba(10,16,26,.9)'; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + 8, y + h / 2 + 0.5);
}
function ring(ll, color) {
  if (!vis(ll)) return;
  const p = proj(ll);
  ctx.beginPath(); ctx.arc(p[0], p[1], 13, 0, 7); ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.beginPath(); ctx.arc(p[0], p[1], 13, 0, 7); ctx.lineWidth = 1.6; ctx.strokeStyle = color; ctx.stroke();
}
function render(now, moving) {
  if (!W || !lo) return;
  const L = (!moving && hi && zoom >= 1.5) ? hi : lo;
  lastLow = !!hi && L === lo;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (stars) ctx.drawImage(stars, 0, 0, W, H);
  const {cx, cy, r} = view(), sc = r * zoom;
  proj.scale(sc).translate([cx, cy]).rotate(rot).precision(L === hi ? 0 : 0.5);

  // atmosphere, ocean, grid
  let g = ctx.createRadialGradient(cx, cy, sc * 0.97, cx, cy, sc * 1.17);
  g.addColorStop(0, 'rgba(120,185,255,.42)'); g.addColorStop(1, 'rgba(120,185,255,0)');
  ctx.beginPath(); ctx.arc(cx, cy, sc * 1.17, 0, 7); ctx.fillStyle = g; ctx.fill();
  g = ctx.createRadialGradient(cx - sc * .35, cy - sc * .4, sc * .05, cx, cy, sc);
  g.addColorStop(0, '#2f7cb0'); g.addColorStop(1, '#113758');
  ctx.beginPath(); ctx.arc(cx, cy, sc, 0, 7); ctx.fillStyle = g; ctx.fill();
  ctx.beginPath(); path(grat); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.stroke();

  // land
  const hl = {};
  if (S && S.cur && S.cur.type === 'country') {
    if (S.phase === 'reveal') { hl[S.cur.atlas] = COL.good; if (S.hitName && S.hitName !== S.cur.atlas) hl[S.hitName] = COL.bad; }
    else if (S.kind === 'name') hl[S.cur.atlas] = COL.accent;
  }
  if (ex && ex.atlas) hl[ex.atlas] = COL.accent;
  const topo = set.topo && glReady;
  glc.hidden = !topo; if (topo) drawTerrain(cx, cy, sc);
  const marked = [], centre = [-rot[0], -rot[1]], D = Math.hypot(W, H) / 2, seen = D >= sc ? Math.PI / 2 : Math.asin(D / sc);
  ctx.lineWidth = 0.7; ctx.lineJoin = 'round';
  for (const f of L.feats) {
    if (d3.geoDistance(f._c, centre) > seen + f._r) continue;
    const n = f.properties.name, c = hl[n], fill = c || (set.hard ? '#dccfa6' : LAND[f.properties.c]);
    ctx.beginPath(); path(f);
    if (topo) {                        // cut the land out of the ocean so the terrain shows through
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = ctx.strokeStyle = '#000'; ctx.fill(); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      if (c) { ctx.globalAlpha = .6; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; }
      if (!set.hard) { ctx.strokeStyle = 'rgba(40,28,16,.7)'; ctx.stroke(); }
    } else {
      ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = set.hard ? fill : 'rgba(58,48,34,.6)'; ctx.stroke();
    }
    if (c) marked.push(f);
  }
  for (const f of marked) { ctx.beginPath(); path(f); ctx.lineWidth = 1.6; ctx.strokeStyle = '#fff'; ctx.stroke(); }

  // sphere shading
  g = ctx.createRadialGradient(cx - sc * .3, cy - sc * .35, sc * .15, cx, cy, sc);
  g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(2,8,26,.45)');
  ctx.beginPath(); ctx.arc(cx, cy, sc, 0, 7); ctx.fillStyle = g; ctx.fill();

  if (screen === 'explore') drawExplore();
  if (S && S.cur) drawRound(now);
}
function drawExplore() {
  for (const c of cities) {
    if (!vis(c.ll) || (!c.capital && zoom < 1.8)) continue;
    const p = proj(c.ll);
    ctx.beginPath(); ctx.arc(p[0], p[1], c.capital ? 3 : 2.4, 0, 7);
    ctx.fillStyle = c.capital ? '#fff' : '#ffd7a3'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(10,20,30,.8)'; ctx.stroke();
  }
  if (zoom >= 1.3) for (const c of places) {
    if (!vis(c.ll)) continue;
    const p = proj(c.ll);
    ctx.beginPath(); ctx.moveTo(p[0], p[1] - 5); ctx.lineTo(p[0] + 5, p[1]); ctx.lineTo(p[0], p[1] + 5); ctx.lineTo(p[0] - 5, p[1]); ctx.closePath();
    ctx.fillStyle = COL.accent; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke();
  }
  if (ex && ex.item && vis(ex.item.ll)) {
    const it = ex.item, p = proj(it.ll);
    if (it.type === 'country') { if (it.tiny) ring(it.ll, COL.accent); if (it.cap) label(p, it.cap); }
    else { drawPin(p, COL.accent); label(p, it.name); }
  }
}
function drawRound(now) {
  const it = S.cur;
  if (S.phase === 'ask') {
    if (S.kind === 'name' && it.tiny) ring(it.ll, COL.accent);
    if (S.tap && vis(S.tap)) drawPin(proj(S.tap), S.sides ? S.sides[S.turn].color : COL.accent);
    return;
  }
  if (S.phase !== 'reveal') return;
  const p = reveal ? clamp((now - reveal.t0) / reveal.dur, 0, 1) : 1, e = 1 - Math.pow(1 - p, 3);
  const shown = S.sides ? S.taps.map((r, i) => ({ll: r.ll, near: r.near, km: r.km, color: S.sides[i].color})) : S.tap ? [{ll: S.tap, near: S.near, km: S.km, color: COL.accent}] : [];
  for (const T of shown) {
    const target = T.near || it.ll;
    if (T.km > 0) {
      const ip = d3.geoInterpolate(T.ll, target), n = 28, k = Math.max(1, Math.round(n * e)), pts = [];
      for (let i = 0; i <= k; i++) pts.push(ip(i / n));
      ctx.beginPath(); path({type: 'LineString', coordinates: pts});
      ctx.setLineDash([7, 5]); ctx.lineWidth = 2.2; ctx.strokeStyle = S.sides ? T.color : 'rgba(255,255,255,.95)'; ctx.stroke(); ctx.setLineDash([]);
    }
    if (T === shown[0] && p < 1 && vis(it.ll)) {
      const q = proj(it.ll);
      for (let j = 0; j < 2; j++) { const u = (p + j * .5) % 1; ctx.beginPath(); ctx.arc(q[0], q[1], 8 + u * 34, 0, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = `rgba(34,181,101,${1 - u})`; ctx.stroke(); }
    }
    if (vis(T.ll)) drawPin(proj(T.ll), T.color);
  }
  if (vis(it.ll)) {
    const q = proj(it.ll);
    if (it.type === 'country') { if (it.tiny) ring(it.ll, COL.good); label(q, it.name, it.tiny ? 18 : 12); }
    else { drawPin(q, COL.good); label(q, it.name); }
  }
}

// ---------- Pointer input: drag with inertia, pinch, tap ----------
let moved = 0, pinch = 0, multi = false, downAt = 0, lastMove = 0, vel = [0, 0];
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  flyS = null; inert = null;
  if (ptrs.size === 1) { moved = 0; multi = false; downAt = performance.now(); vel = [0, 0]; }
  else { multi = true; const p = [...ptrs.values()]; pinch = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); }
});
cv.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1];
  ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) {
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved < 6) return;
    const k = 57.3 / (view().r * zoom);
    rot = [rot[0] + dx * k, clamp(rot[1] - dy * k, -90, 90), 0];
    vel = [vel[0] * .5 + dx * k * .5, vel[1] * .5 - dy * k * .5]; lastMove = performance.now();
    invalidate();
  } else if (ptrs.size === 2) {
    const q = [...ptrs.values()], d = Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]);
    if (pinch > 0 && screen !== 'home') { zoom = clamp(zoom * d / pinch, 1, 14); invalidate(); }
    pinch = d;
  }
});
function pointerEnd(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (e.type === 'pointerup' && !multi) {
    if (moved < 10 && performance.now() - downAt < 600) { const r = cv.getBoundingClientRect(); tapAt(e.clientX - r.left, e.clientY - r.top); }
    else if (performance.now() - lastMove < 80 && Math.hypot(vel[0], vel[1]) > .15 && !reduce.matches) inert = vel.slice();
  }
  invalidate();
}
cv.addEventListener('pointerup', pointerEnd); cv.addEventListener('pointercancel', pointerEnd);
cv.addEventListener('wheel', e => { e.preventDefault(); if (screen !== 'home') setZoom(zoom * Math.exp(-e.deltaY * 0.0015)); }, {passive: false});
$('topoBtn').onclick = () => setTopo(!set.topo);
$('zin').onclick = () => fly([-rot[0], -rot[1]], zoom * 1.7, 250);
$('zout').onclick = () => fly([-rot[0], -rot[1]], zoom / 1.7, 250);

// ---------- Geometry ----------
function inBox(ll, b) {
  if (ll[1] < b[0][1] - .01 || ll[1] > b[1][1] + .01) return false;
  return b[0][0] <= b[1][0] ? ll[0] >= b[0][0] && ll[0] <= b[1][0] : ll[0] >= b[0][0] || ll[0] <= b[1][0];
}
function countryAt(ll) {
  for (const f of (hi || lo).feats) { const b = f._b || (f._b = d3.geoBounds(f)); if (inBox(ll, b) && d3.geoContains(f, ll)) return f; }
  return null;
}
function nearestOn(f, ll) {            // closest outline point of a country
  let best = Infinity, pt = null;
  const g = f.geometry;
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach(poly => poly.forEach(rg => { for (const c of rg) { const d = d3.geoDistance(c, ll); if (d < best) { best = d; pt = c; } } }));
  return {km: best * KM, pt};
}
function fitZoom(c) {                  // zoom that frames a country's main landmass
  if (c._z) return c._z;
  const f = featOf(c); if (!f) return 3;
  let shape = f; const g = f.geometry;
  if (g.type === 'MultiPolygon') { let ba = -1; for (const p of g.coordinates) { const poly = {type: 'Polygon', coordinates: p}, a = d3.geoArea(poly); if (a > ba) { ba = a; shape = poly; } } }
  const b = d3.geoBounds(shape); let dx = b[1][0] - b[0][0]; if (dx < 0) dx += 360;
  const span = Math.max(dx * Math.cos((b[0][1] + b[1][1]) / 2 * Math.PI / 180), b[1][1] - b[0][1], 1);
  return c._z = clamp(45 / span, 1, 7);
}
function compass(from, to) {           // 8-point direction of `to` as seen from `from`
  const R = Math.PI / 180, p1 = from[1] * R, p2 = to[1] * R, dl = (to[0] - from[0]) * R;
  const b = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / R;
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((b + 360) % 360) / 45) % 8];
}
const FULL_MISS = 5000;                // km at which a pin scores zero
const scoreFor = km => Math.round(100 * Math.max(0, 1 - km / FULL_MISS));   // even drop-off: every 50 km costs one point
function fmt(km) { const v = set.miles ? km * 0.621371 : km, u = set.miles ? 'mi' : 'km'; return v < 10 ? `under 10 ${u}` : Math.round(v).toLocaleString() + ' ' + u; }

// ---------- Picking what to ask ----------
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
function countryPool() { return countries.filter(c => c.tiny ? set.tiny && hi && hi.by[c.atlas] : true); }
function pool(cat, region) {
  const src = cat === 'country' ? countryPool() : cat === 'capital' ? cities.filter(c => c.capital) : cat === 'city' ? cities : cat === 'place' ? places : countryPool().concat(cities, places);
  return src.filter(x => region === 'ALL' || x.region === region);
}
function pick(items, n) {              // weighted toward unseen and low-scoring items
  const bag = items.map(it => { const a = avg(it); return {it, w: a == null ? 3 : 1 + (100 - a) / 20}; }), out = [];
  while (out.length < n && bag.length) {
    let r = Math.random() * bag.reduce((s, b) => s + b.w, 0), i = 0;
    while (i < bag.length - 1 && (r -= bag[i].w) > 0) i++;
    out.push(bag.splice(i, 1)[0].it);
  }
  return out;
}
function dailyItems() {                // same five for everyone on a given date
  let h = 2166136261; for (const ch of today()) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = () => { h |= 0; h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const p = a => a[Math.floor(r() * a.length)];
  const big = countries.filter(c => !c.tiny), caps = cities.filter(c => c.capital), maj = cities.filter(c => !c.capital);
  const out = [p(big), p(caps), p(maj), p(places)];
  let last; do last = p(maj.concat(places)); while (out.includes(last));
  out.push(last); return out;
}
const weakItems = () => countries.concat(cities, places).filter(it => { const a = avg(it); return a != null && a < 75; }).sort((a, b) => avg(a) - avg(b));

// ---------- Screens ----------
function setScreen(s) {
  screen = s; document.body.className = s === 'home' ? 'home' : '';
  $('sum').hidden = true; reveal = null;
  if (s === 'home') { S = null; ex = null; renderHome(); fly([-rot[0], Math.max(-25, Math.min(25, -rot[1]))], 1, 500); }
  resize();
}
let toastT = 0;
function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.classList.remove('off'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('off'), ms || 2600); }
function show(...which) { for (const id of ['idle', 'placed', 'pass', 'mres', 'opts', 'res', 'exp']) $(id).hidden = !which.includes(id); }

function startSession(kind, items, label, daily) {
  if (!items.length) return toast('Nothing to study with those settings yet.');
  ex = null; S = {kind, queue: items, i: 0, total: 0, log: [], label, daily: !!daily, t0: Date.now()};
  setScreen('game');
  if (!load('gtt-seen', 0)) { toast('Drag to spin · pinch to zoom · tap to drop a pin', 4200); save('gtt-seen', 1); }
  ask();
}
function hudMeta() {
  $('round').textContent = (S.sides ? `${S.sides[S.turn].name}'s turn` : S.label) + ` · ${S.i + 1} of ${S.queue.length}`;
  $('score').textContent = S.sides ? S.sides.map(x => x.total).join(' – ') : `${S.total} pts`;
}
function ask() {
  const it = S.cur = S.queue[S.i];
  S.phase = 'ask'; S.tap = S.hitName = S.near = null; S.km = 0; S.hint = false; reveal = null;
  S.turn = 0; S.taps = []; hudMeta();
  $('bar').firstElementChild.style.width = (S.i / S.queue.length * 100) + '%';
  if (S.kind === 'name') {
    $('ask').textContent = 'Which country is this?';
    const same = countryPool().filter(c => c !== it && c.region === it.region && (it.tiny || !c.tiny));
    const o = [it, ...pick(same, 3)].sort(() => Math.random() - .5);
    $('opts').innerHTML = '';
    o.forEach(c => { const b = document.createElement('button'); b.textContent = c.name; b.onclick = () => answerName(c, b); $('opts').appendChild(b); });
    show('opts'); fly(it.ll, fitZoom(it));
  } else {
    $('ask').innerHTML = 'Tap on <em></em> <small></small>';
    $('ask').querySelector('em').textContent = it.name;
    if (it.type === 'city') $('ask').querySelector('small').textContent = it.sub;
    $('idleText').textContent = it.type === 'country' ? 'Spin the globe and tap the country.' : 'Spin the globe and tap as close as you can.';
    $('hintBtn').disabled = false; $('hintBtn').hidden = !!(S.sides || S.ch); show('idle');
    const v = VIEW[set.region]; if (S.regionView && v) fly(v[0], v[1]); else fly([-rot[0], -rot[1]], 1);
  }
}
function tapAt(x, y) {
  const {cx, cy, r} = view();
  if (screen === 'home' || Math.hypot(x - cx, y - cy) > r * zoom) return;
  const ll = proj.invert([x, y]); if (!ll || isNaN(ll[0])) return;
  if (screen === 'explore') return exploreTap(x, y, ll);
  if (!S || S.phase !== 'ask' || S.kind !== 'tap') return;
  S.tap = ll;
  if (set.confirm || S.sides) { show('placed'); invalidate(); } else lockIn();
}
function evalTap(it, ll) {
  let km, near = null, hitName = null;
  if (it.type === 'country') {
    const hit = countryAt(ll); hitName = hit ? hit.properties.name : null;
    if (hitName === it.atlas) km = 0;
    else { const n = nearestOn(featOf(it), ll); km = n.km < 25 ? 0 : n.km; near = km ? n.pt : null; }
  } else { km = d3.geoDistance(ll, it.ll) * KM; if (km < 20) km = 0; }
  return {ll, km, near, hitName, pts: scoreFor(km)};
}
function lockIn() {
  if (!S || S.phase !== 'ask' || !S.tap) return;
  const r = evalTap(S.cur, S.tap);
  if (S.sides) {
    S.taps.push(r); S.tap = null;
    if (S.turn < S.sides.length - 1) { S.turn++; S.phase = 'pass'; $('passT').textContent = 'Pass to ' + S.sides[S.turn].name; show('pass'); invalidate(); }
    else finishMulti();
    return;
  }
  S.hitName = r.hitName; S.near = r.near;
  finish(S.hint ? Math.round(r.pts * .75) : r.pts, r.km);
}
function finishMulti() {
  const it = S.cur;
  S.phase = 'reveal'; S.taps.forEach((r, i) => S.sides[i].total += r.pts); S.log.push({it, taps: S.taps});
  hudMeta(); $('bar').firstElementChild.style.width = ((S.i + 1) / S.queue.length * 100) + '%';
  const best = Math.max(...S.taps.map(r => r.pts)), win = S.taps.filter(r => r.pts === best);
  $('mresT').textContent = win.length > 1 ? 'Round tied' : S.sides[S.taps.indexOf(win[0])].name + ' takes it';
  const L = $('mresL'); L.innerHTML = '';
  S.taps.forEach((r, i) => {
    const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span'), dot = document.createElement('i');
    dot.style.background = S.sides[i].color; a.append(dot, S.sides[i].name + (r.km ? ` · ${fmt(r.km)}` : ' · bullseye')); b.textContent = '+' + r.pts;
    li.append(a, b); L.appendChild(li);
  });
  $('mnext').textContent = S.i + 1 < S.queue.length ? 'Next' : 'Results';
  show('mres');
  reveal = {t0: performance.now() + (reduce.matches ? -9999 : 350), dur: 1100};
  const far = Math.max(...S.taps.map(r => r.km)), zt = it.type === 'country' ? clamp(fitZoom(it), 1.6, 5) : 4;
  fly(it.ll, far > 0 ? clamp(42 / (far / 111.19), 1, zt) : zt);
}
$('readyBtn').onclick = () => { if (!S || S.phase !== 'pass') return; S.phase = 'ask'; hudMeta(); show('idle'); toast(S.sides[S.turn].name + ', your turn', 1800); fly([-rot[0], -rot[1]], 1); };
function answerName(c, btn) {
  if (S.phase !== 'ask') return;
  [...$('opts').children].forEach(b => { b.disabled = true; if (b.textContent === S.cur.name) b.classList.add('ok'); });
  if (c !== S.cur) btn.classList.add('no');
  finish(c === S.cur ? 100 : 0, 0);
}
function finish(pts, km) {
  const it = S.cur;
  S.phase = 'reveal'; S.pts = pts; S.km = km; S.total += pts; S.log.push({it, pts, km});
  const h = hist[it.k] || (hist[it.k] = [0, 0]); h[0]++; h[1] += pts; save('gtt-hist', hist);
  $('score').textContent = `${S.total} pts`;
  $('bar').firstElementChild.style.width = ((S.i + 1) / S.queue.length * 100) + '%';
  const P = $('pts'); P.className = pts >= 75 ? 'g' : pts >= 40 ? 'm' : 'b';
  const t0 = performance.now();
  (function count(now) { const t = reduce.matches ? 1 : Math.min(1, (now - t0) / 500); P.textContent = Math.round(pts * t); if (t < 1) requestAnimationFrame(count); })(t0);
  let title, sub, fact = '';
  if (S.kind === 'name') {
    title = pts ? 'Correct' : 'It was ' + it.name;
    sub = (it.cap ? `Capital: ${it.cap} · ` : '') + REGION[it.region];
  } else {
    title = km === 0 ? 'Bullseye' : fmt(km) + ' off';
    const dir = km > 0 ? `Your pin was ${compass(S.near || it.ll, S.tap)} of it.` : '';
    if (it.type === 'country') {
      const other = S.hitName && S.hitName !== it.atlas ? (infoByAtlas[S.hitName] ? infoByAtlas[S.hitName].name : S.hitName) : '';
      sub = other ? `You tapped ${other}.` : km ? 'You landed in open water.' : it.cap ? `Capital: ${it.cap}` : REGION[it.region];
      if (km && it.cap) fact = `${it.name}: capital ${it.cap}. ${dir}`;
    } else if (it.type === 'city') { sub = `${it.name}, ${it.sub}`; fact = dir; }
    else { sub = it.sub; fact = it.fact + (dir ? ' ' + dir : ''); }
    if (S.hint) fact = (fact ? fact + ' ' : '') + 'Hint used: 75% of the points.';
  }
  $('resT').textContent = title; $('resS').textContent = sub;
  $('fact').textContent = fact; $('fact').hidden = !fact;
  $('next').textContent = S.i + 1 < S.queue.length ? 'Next' : 'Results';
  if (S.kind === 'name') { show('opts', 'res'); invalidate(); return; }
  show('res');
  reveal = {t0: performance.now() + (reduce.matches ? -9999 : 350), dur: 1100};
  const zt = it.type === 'country' ? clamp(fitZoom(it), 1.6, 5) : 4;
  fly(it.ll, km > 0 ? clamp(42 / (km / 111.19), 1, zt) : zt);
}
function nextRound() { if (!S || S.phase !== 'reveal') return; if (++S.i < S.queue.length) ask(); else summary(); }
$('next').onclick = $('mnext').onclick = nextRound;
$('lockBtn').onclick = lockIn;
$('hintBtn').onclick = () => {
  if (!S || S.phase !== 'ask') return;
  S.hint = true; $('hintBtn').disabled = true;
  toast(`It's in ${REGION[S.cur.region]}. Points are capped at 75%.`, 3500);
  const v = VIEW[S.cur.region]; fly(v[0], v[1]);
};

// ---------- Results ----------
function shareText(d) {
  const sq = d.pts.map(p => p >= 90 ? '🟩' : p >= 70 ? '🟨' : p >= 40 ? '🟧' : '🟥').join('');
  return `Carty G Daily ${d.date}\n${d.total}/500 ${sq}\n${LIVE_URL}`;
}
function copyResult(d, btn) {
  const text = shareText(d), fallback = () => { toast(`${d.total}/500 today. Copying is blocked here.`); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => { btn.textContent = 'Copied'; }, fallback); else fallback();
}
function setShare(text) {              // shows an editable text draft and wires the Text and Copy buttons
  const o = $('shareOut'), sms = SMS;
  $('draft').hidden = $('shareBtn').hidden = $('textBtn').hidden = !text; $('shareBtn').textContent = 'Copy';
  if (!text) return;
  o.value = text;
  const link = () => { $('textBtn').href = sms + encodeURIComponent(o.value); };
  o.oninput = link; link();
  $('shareBtn').onclick = () => {
    const fallback = () => { o.focus(); o.select(); toast('Select and copy the draft.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(o.value).then(() => { $('shareBtn').textContent = 'Copied'; }, fallback); else fallback();
  };
}
function boardRows(el, rows) {
  el.innerHTML = '';
  rows.forEach((r, i) => {
    const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
    if (r.color) { const dot = document.createElement('i'); dot.style.background = r.color; a.append(dot); }
    a.append(`${i + 1}. ${r.name}`); b.textContent = r.total; li.append(a, b); el.appendChild(li);
  });
}
function summaryMulti(max) {
  const rank = [...S.sides].sort((a, b) => b.total - a.total), tie = rank[0].total === rank[1].total, s = S;
  $('sumTitle').textContent = `Pass & play · ${S.label}`;
  $('big').textContent = tie ? 'Tie game' : rank[0].name + ' wins';
  $('verdict').textContent = tie ? `Level at ${rank[0].total} of ${max}.` : `By ${rank[0].total - rank[1].total} points over ${S.queue.length} rounds.`;
  boardRows($('board'), rank); $('board').hidden = false;
  const L = $('list'); L.innerHTML = '';
  S.log.forEach(r => { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span'); a.textContent = r.it.name; b.textContent = r.taps.map(t => t.pts).join(' – '); li.append(a, b); L.appendChild(li); });
  $('retry').hidden = true; $('again').hidden = false; $('again').textContent = 'Rematch';
  setShare(`Carty G, ${S.label}: ${rank.map(r => `${r.name} ${r.total}`).join(', ')}. Play: ${LIVE_URL}`);
  $('sum').hidden = false;
}
function summaryChallenge(max) {
  const c = S.ch, me = set.name || (c.mine ? 'Challenger' : 'Friend'), mine = {name: me, pts: S.log.map(r => r.pts), total: S.total};
  const others = c.board.filter(b => b.name !== me), board = others.concat(mine).sort((a, b) => b.total - a.total);
  const link = chLink({seed: c.seed, cat: c.cat, reg: c.reg, n: c.n, board});
  const keys = Object.keys(chRes); if (keys.length > 30) delete chRes[keys[0]];
  chRes[chKey(c)] = {name: me, pts: mine.pts}; save('gtt-chres', chRes); save('gtt-pending', null);
  boardRows($('board'), board); $('board').hidden = false;
  let line, text;
  if (others.length) {
    const top = [...others].sort((a, b) => b.total - a.total)[0], d = S.total - top.total;
    line = d > 0 ? `You beat ${top.name} by ${d}.` : d < 0 ? `${top.name} still leads by ${-d}.` : `Dead level with ${top.name}.`;
    text = `Carty G (${S.label}): ${board.map(b => `${b.name} ${b.total}`).join(', ')}. ${d > 0 ? 'Your move' : 'Rematch?'} ${link}`;
  } else {
    line = c.mine ? 'Text your score so they know what to beat.' : 'Text your score back.';
    text = `I scored ${S.total}/${max} on ${c.mine ? 'our' : 'your'} Carty G challenge (${S.label}). Same ${c.n} places, beat me: ${link}`;
  }
  S.chLine = line; incoming = {seed: c.seed, cat: c.cat, reg: c.reg, n: c.n, board, mine: c.mine}; setShare(text);
}
function summary() {
  S.phase = 'done';
  const max = S.queue.length * 100, pct = S.total / max, secs = Math.round((Date.now() - S.t0) / 1000);
  $('board').hidden = true; setShare(null);
  if (S.sides) return summaryMulti(max);
  if (S.ch) summaryChallenge(max);
  $('sumTitle').textContent = `${S.ch ? 'Challenge · ' : ''}${S.label} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  $('big').innerHTML = `${S.total} <small>/ ${max}</small>`;
  $('again').textContent = 'Play again';
  $('verdict').textContent = S.chLine ? S.chLine : pct >= .9 ? 'Sharp. You know these cold.' : pct >= .7 ? 'Solid. A few spots to tighten up.' : pct >= .45 ? 'Getting there. Run the misses again.' : 'Tough round. Try Explore, then come back.';
  const L = $('list'); L.innerHTML = '';
  [...S.log].sort((a, b) => a.pts - b.pts).forEach(r => {
    const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
    a.textContent = r.it.name + (r.km ? ` · ${fmt(r.km)} off` : '');
    b.textContent = r.pts; b.className = r.pts >= 75 ? 'hi' : r.pts < 40 ? 'lo' : '';
    li.append(a, b); L.appendChild(li);
  });
  const miss = S.log.filter(r => r.pts < 75).map(r => r.it), s = S;
  $('retry').hidden = !miss.length || s.daily || !!s.ch; $('retry').onclick = () => startSession(s.kind, miss, 'Retry');
  $('again').hidden = s.daily || !!s.ch;
  if (s.daily) {
    let d = load('gtt-daily', null);
    if (!d || d.date !== today()) {
      d = {date: today(), pts: s.log.map(r => r.pts), total: s.total}; save('gtt-daily', d);
      const st = load('gtt-streak', {last: '', n: 0}), y = new Date(); y.setDate(y.getDate() - 1);
      const p = n => String(n).padStart(2, '0'), yest = `${y.getFullYear()}-${p(y.getMonth() + 1)}-${p(y.getDate())}`;
      save('gtt-streak', {last: today(), n: st.last === yest ? st.n + 1 : 1});
    }
    setShare(shareText(d));
  }
  $('sum').hidden = false;
}
$('again').onclick = () => { const s = S; $('sum').hidden = true; if (s.sides) startPP(s.sides.map(x => x.name)); else if (s.kind === 'name') startName(); else if (s.label === 'Retry' || s.label === 'Weak spots') startSession('tap', pick(s.queue, s.queue.length), s.label); else startPractice(); };
$('sumHome').onclick = $('homeBtn').onclick = () => setScreen('home');

// ---------- Home ----------
function startPractice() {
  const items = pick(pool(set.cat, set.region), set.rounds);
  startSession('tap', items, CATS[set.cat] + (set.region === 'ALL' ? '' : ' · ' + REGION[set.region]));
  if (S) { S.regionView = set.region !== 'ALL'; ask(); }
}
function startName() { startSession('name', pick(countryPool().filter(c => set.region === 'ALL' || c.region === set.region), set.rounds), 'Name it'); }
function renderHome() {
  const d = load('gtt-daily', null), st = load('gtt-streak', {last: '', n: 0}), done = d && d.date === today();
  $('dailyDate').textContent = 'Daily five · ' + new Date().toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'});
  $('dailyTitle').textContent = done ? `${d.total} / 500 today` : "Today's five places";
  $('dailyDesc').textContent = done ? 'New places tomorrow. Send your score to a friend.' : 'The same five for everyone, once a day.';
  $('dailyBtn').textContent = done ? 'Copy result' : 'Play';
  $('dailyBtn').onclick = done ? () => copyResult(d, $('dailyBtn')) : () => startSession('tap', dailyItems(), 'Daily', true);
  const y = new Date(); y.setDate(y.getDate() - 1); const p = n => String(n).padStart(2, '0');
  const live = st.n && (st.last === today() || st.last === `${y.getFullYear()}-${p(y.getMonth() + 1)}-${p(y.getDate())}`);
  $('streak').hidden = !live; if (live) $('streak').textContent = `${st.n}-day streak`;
  for (const [id, key] of [['cats', 'cat'], ['regs', 'region'], ['rnds', 'rounds']])
    $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v) === String(set[key])));
  const weak = weakItems();
  $('weakBtn').hidden = !weak.length; $('weakBtn').textContent = `Drill my weak spots (${weak.length})`;
  $('weakBtn').onclick = () => startSession('tap', weak.slice(0, set.rounds), 'Weak spots');
  const P = $('prog'); P.innerHTML = '';
  [['Countries', countryPool()], ['Capitals', cities.filter(c => c.capital)], ['Other cities', cities.filter(c => !c.capital)], ['Landmarks', places]].forEach(([name, items]) => {
    const got = items.filter(it => { const a = avg(it); return a != null && a >= 75; }).length;
    const row = document.createElement('div'); row.className = 'prow';
    row.innerHTML = `<span></span><div class="track"><i style="width:${items.length ? got / items.length * 100 : 0}%"></i></div><span>${got} / ${items.length}</span>`;
    row.firstChild.textContent = name; P.appendChild(row);
  });
  if (document.activeElement !== $('pname')) $('pname').value = set.name || '';
  renderIncoming(); prepChallenge();
  syncTopo();
  $('tConfirm').checked = set.confirm; $('tHard').checked = set.hard; $('tTiny').checked = set.tiny; $('tMiles').checked = set.miles;
}
for (const [id, key] of [['cats', 'cat'], ['regs', 'region'], ['rnds', 'rounds']])
  $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; set[key] = key === 'rounds' ? +b.dataset.v : b.dataset.v; saveSet(); renderHome(); });
$('tTopo').addEventListener('change', e => setTopo(e.target.checked));
for (const [id, key] of [['tConfirm', 'confirm'], ['tHard', 'hard'], ['tTiny', 'tiny'], ['tMiles', 'miles']])
  $(id).addEventListener('change', e => { set[key] = e.target.checked; saveSet(); renderHome(); invalidate(); });
$('startBtn').onclick = startPractice;
$('nameBtn').onclick = startName;

// ---------- Play with friends: text challenges and pass & play ----------
let incoming = null;
const cleanName = s => String(s).replace(/[~:|.]/g, ' ').trim().slice(0, 14);
const catLabel = (cat, reg) => CATS[cat] + (reg === 'ALL' ? '' : ' · ' + REGION[reg]);
function encodeCh(c) { return ['1', c.seed.toString(36), c.cat, c.reg, c.n].join('.') + c.board.map(b => '~' + b.name + ':' + b.pts.join('-')).join(''); }
function decodeCh(str) {
  try {
    const [head, ...rest] = str.split('~'), [v, seed, cat, reg, n] = head.split('.'), N = +n, sd = parseInt(seed, 36);
    if (v !== '1' || !CATS[cat] || !(reg === 'ALL' || REGION[reg]) || !(N >= 1 && N <= 20) || !(sd >= 0)) return null;
    return {seed: sd, cat, reg, n: N, board: rest.slice(0, 12).map(r => {
      const [name, p] = r.split(':'), pts = (p || '').split('-').map(Number).filter(x => x >= 0 && x <= 100).slice(0, N);
      return {name: cleanName(name) || 'Player', pts, total: pts.reduce((a, b) => a + b, 0)};
    })};
  } catch (e) { return null; }
}
function challengeItems(c) {           // same seed gives the same places on every phone
  let h = c.seed | 0;
  const r = () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const a = pool(c.cat, c.reg).filter(x => !x.tiny);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, c.n);
}
const SMS = /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'sms:&body=' : 'sms:?body=';
const chLink = c => LIVE_URL + '?c=' + encodeURIComponent(encodeCh(c));
const chKey = c => c.seed.toString(36);
let chRes = load('gtt-chres', {}); if (!chRes || typeof chRes !== 'object') chRes = {};   // my own result per challenge
function withMine(c) {                 // the link's scoreboard plus my own saved result for this challenge
  const r = chRes[chKey(c)], board = c.board.slice();
  if (r && !board.some(b => b.name === r.name)) board.push({name: r.name, pts: r.pts, total: r.pts.reduce((a, b) => a + b, 0)});
  return board.sort((a, b) => b.total - a.total);
}
let draftCh = null;
function prepChallenge() {             // keeps the Challenge by text link ready, so one tap opens the draft
  draftCh = {seed: Math.floor(Math.random() * 2147483647), cat: set.cat, reg: set.region, n: set.rounds, board: []};
  $('chBtn').href = SMS + encodeURIComponent(`Carty G challenge: ${catLabel(set.cat, set.region)}, ${set.rounds} rounds. Same places for both of us. Play here: ${chLink(draftCh)}`);
}
function startChallenge(c) {
  startSession('tap', challengeItems(c), catLabel(c.cat, c.reg));
  if (S) { S.ch = c; ask(); }
}
$('chBtn').addEventListener('click', () => {
  const c = Object.assign({mine: true}, draftCh);
  save('gtt-pending', c);              // saved right away, in case the phone reloads the page on the way back from Messages
  setTimeout(() => { incoming = c; renderHome(); $('home').scrollTop = 0; toast('Draft opened in Messages. Add your contact and send, then play your turn.', 5000); }, 500);
});
$('inX').onclick = () => { incoming = null; save('gtt-pending', null); renderHome(); };
$('pname').addEventListener('input', e => { set.name = cleanName(e.target.value); saveSet(); });
$('acceptBtn').onclick = () => { if (incoming) startChallenge(incoming); };
$('ppBtn').onclick = () => { const n = load('gtt-sides', ['Team 1', 'Team 2']); ['s1', 's2', 's3', 's4'].forEach((id, i) => $(id).value = n[i] || ''); $('pp').hidden = false; };
$('ppCancel').onclick = () => { $('pp').hidden = true; };
$('ppStart').onclick = () => {
  const names = ['s1', 's2', 's3', 's4'].map(id => cleanName($(id).value)).filter(Boolean);
  if (names.length < 2) return toast('Name at least two players or teams.');
  save('gtt-sides', names); $('pp').hidden = true; startPP(names);
};
function startPP(names) {
  startSession('tap', pick(pool(set.cat, set.region), set.rounds), catLabel(set.cat, set.region));
  if (S) { S.sides = names.map((name, i) => ({name, color: SIDE[i], total: 0})); S.noHist = true; ask(); toast(names[0] + ' goes first', 2200); }
}
function renderIncoming() {
  const c = incoming; $('incoming').hidden = !c; if (!c) return;
  const board = withMine(c), played = !!chRes[chKey(c)], label = catLabel(c.cat, c.reg);
  $('inEy').textContent = played ? 'Challenge scoreboard' : c.mine ? 'Your challenge is out' : "You've been challenged";
  $('inT').textContent = `${label} · ${c.n} rounds` + (played ? (board.length > 1 ? ` · ${board[0].name} leads` : ' · waiting for their score') : board.length ? ` · beat ${board[0].total}` : '');
  boardRows($('inBoard'), board);
  $('acceptBtn').hidden = played; $('acceptBtn').textContent = c.mine ? 'Play your turn' : 'Accept challenge';
  $('inText').hidden = !played;
  if (played) $('inText').href = SMS + encodeURIComponent(`Carty G (${label}): ${board.map(b => `${b.name} ${b.total}`).join(', ')}. ${chLink({seed: c.seed, cat: c.cat, reg: c.reg, n: c.n, board})}`);
}

// ---------- Explore ----------
$('exploreBtn').onclick = () => {
  S = null; ex = null; setScreen('explore'); show('exp');
  $('round').textContent = 'Explore'; $('score').textContent = ''; $('bar').firstElementChild.style.width = '0';
  $('ask').textContent = 'Tap anything'; $('expInfo').textContent = 'Tap a country, a city dot or a landmark diamond. Zoom in for more.';
  $('search').value = ''; $('results').innerHTML = '';
};
function selectItem(it, flyTo) {
  ex = it.type === 'country' ? {atlas: it.atlas, item: it} : {item: it};
  $('ask').textContent = it.name;
  $('expInfo').textContent = it.type === 'country' ? (it.cap ? `Capital: ${it.cap} · ` : '') + REGION[it.region]
    : it.type === 'city' ? `${it.capital ? 'Capital of' : 'City in'} ${it.sub} · ${REGION[it.region]}` : `${it.sub}. ${it.fact}`;
  if (flyTo) fly(it.ll, it.type === 'country' ? Math.max(1.5, fitZoom(it)) : Math.max(zoom, 3)); else invalidate();
}
function exploreTap(x, y, ll) {
  let best = 20, near = null;
  for (const c of cities.concat(zoom >= 1.3 ? places : [])) {
    if (!vis(c.ll) || (c.type === 'city' && !c.capital && zoom < 1.8)) continue;
    const p = proj(c.ll), d = Math.hypot(p[0] - x, p[1] - y);
    if (d < best) { best = d; near = c; }
  }
  if (near) return selectItem(near);
  const f = countryAt(ll);
  if (f && infoByAtlas[f.properties.name]) return selectItem(infoByAtlas[f.properties.name]);
  ex = f ? {atlas: f.properties.name} : null;
  $('ask').textContent = f ? f.properties.name : 'Tap anything';
  $('expInfo').textContent = f ? 'A territory or area outside the quiz set.' : 'Open water.';
  invalidate();
}
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
$('search').addEventListener('input', e => {
  const q = norm(e.target.value.trim()), R = $('results'); R.innerHTML = '';
  if (q.length < 2) return;
  const all = countries.concat(cities, places).filter(it => it.type !== 'country' || featOf(it));
  const hits = all.filter(it => norm(it.name).startsWith(q)).concat(all.filter(it => { const n = norm(it.name); return !n.startsWith(q) && n.includes(q); })).slice(0, 6);
  hits.forEach(it => { const b = document.createElement('button'); b.textContent = it.name; b.onclick = () => { selectItem(it, true); R.innerHTML = ''; $('search').blur(); }; R.appendChild(b); });
});

// ---------- Boot ----------
addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.target === $('search')) return;
  if (S && S.phase === 'reveal' && $('sum').hidden) nextRound(); else if (S && S.phase === 'ask' && S.tap) lockIn();
});
new ResizeObserver(resize).observe($('stage'));
new ResizeObserver(() => { homeH = $('home').getBoundingClientRect().height; invalidate(); }).observe($('home'));
function boot() {
  if ($('ver')) $('ver').textContent = 'Version ' + VERSION;
  if (set.topo) initTerrain();
  try { const q = new URLSearchParams(location.search).get('c'); if (q) incoming = decodeCh(q); } catch (e) {}
  if (!incoming) { const pd = load('gtt-pending', null); if (pd && pd.seed >= 0 && CATS[pd.cat]) incoming = pd; }
  renderHome();
  fetch('world110.json?v=' + VERSION).then(r => r.json()).then(w => {
    lo = prep(w); $('loading').hidden = true; resize();
    return fetch('world50.json?v=' + VERSION).then(r => r.json()).then(w2 => { hi = prep(w2); renderHome(); invalidate(); });
  }).catch(() => { if (!lo) $('loading').textContent = 'The map could not load. Try reopening the page.'; });
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({}));
if (hot && hot.ready) hot.ready(boot); else boot();
