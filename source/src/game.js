// Carty G game engine: study data, the globe (2D canvas plus a WebGL terrain layer), scoring and session logic.
// The React interface reads the shared `ui` object from store.js and calls the functions exported here.
import * as d3 from 'd3-geo';
import * as topojson from 'topojson-client';
import { COUNTRY_ROWS, CITY_ROWS, PLACE_ROWS, EVENT_ROWS, REGION } from './data.js';
import { ui, emit } from './store.js';
import world110Url from './assets/world110.json?url';
import world50Url from './assets/world50.json?url';
import world10Url from './assets/world10.json?url';
import statesUrl from './assets/states.json?url';
import lakes50Url from './assets/lakes50.json?url';
import lakes10Url from './assets/lakes10.json?url';
import photosUrl from './assets/photos.json?url';
import earthUrl from './assets/earth.jpg';
import reliefUrl from './assets/relief.jpg';
// Carty G (Cartography & Geography). Data tables live in data.js; map outlines in world110.json (fast) and world50.json (detailed).
const LIVE_URL = 'https://dipkilla.github.io/globe-tap-trainer/';
const KM = 6371;
const VERSION = '16';
const LAND = ['#ecdcae', '#e3c99a', '#f1d3b8', '#d9d3c1', '#cdbf9f'];
const COL = {good: '#22b565', warn: '#f59e0b', bad: '#ef4d4d', accent: '#ff8a3d'};
const VIEW = {AF: [[20, 3], 1.4], AS: [[90, 30], 1.3], EU: [[15, 52], 2.4], NA: [[-98, 40], 1.4], SA: [[-60, -18], 1.5], OC: [[145, -25], 1.6]};
const SIDE = ['#ff8a3d', '#38bdf8', '#c084fc', '#facc15'];
const CATS = {country: 'Countries', capital: 'Capitals', state: 'States', scap: 'State capitals', city: 'Cities', place: 'Landmarks', mix: 'Mix'};
const COUNTRY_SETS = {US: 'United States', CA: 'Canada', MX: 'Mexico', BR: 'Brazil', AR: 'Argentina', AU: 'Australia', IN: 'India', CN: 'China', JP: 'Japan', DE: 'Germany'};
const UNIT = {US: 'state', CA: 'province', MX: 'state', BR: 'state', AR: 'province', AU: 'state', IN: 'state', CN: 'province', JP: 'prefecture', DE: 'state'};
const CC_VIEW = {US: [[-97, 38.5], 3.4], CA: [[-96, 60], 2.4], MX: [[-102, 23.5], 4.4], BR: [[-53, -14], 2.7], AR: [[-64, -38], 2.6], AU: [[134, -27], 2.9], IN: [[80, 22], 3.6], CN: [[104, 35.5], 2.6], JP: [[137.5, 37], 4.2], DE: [[10.4, 51.2], 8.5]};
// km at which a pin scores zero in a states session: smaller countries are judged on a tighter scale
const CC_SCALE = {US: 1500, CA: 1800, MX: 900, BR: 1300, AR: 1100, AU: 1400, IN: 1000, CN: 1500, JP: 600, DE: 350};
const isStateCat = c => c === 'state' || c === 'scap';

// ---------- Saved state (this browser only) ----------
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let hist = load('gtt-hist', {}); if (!hist || typeof hist !== 'object') hist = {};   // key -> [times seen, total points]
const set = Object.assign({topo: true, confirm: true, hard: false, miles: false, tiny: true, cat: 'country', region: 'ALL', cc: 'US', tone: 'friendly', rounds: 10, photos: true}, load('gtt-set', {}));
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
const events = EVENT_ROWS.trim().split('\n').map(r => {
  const [title, place, reg, lat, lon, year, when, clue, punch] = r.split('|');
  return {k: 'h:' + title, type: 'event', name: place, title, region: reg, ll: [+lon, +lat], year: +year, when, clue, punch};
});
const avg = it => { const h = hist[it.k]; return h ? h[1] / h[0] : null; };

// ---------- Globe state ----------
let cv = null, ctx = null, glc = null, stageEl = null;   // set when the React globe mounts
let W = 0, H = 0, dpr = 1, stars = null;
let lo = null, hi = null, fine = null, fineAsked = false;   // light, detailed and close-up map layers
let rot = [20, -15, 0], zoom = 1;
let flyS = null, inert = null, reveal = null;
let screen = 'home', S = null, ex = null;
const ptrs = new Map();
const proj = d3.geoOrthographic().clipAngle(90).precision(0.5);
let path = null;
const grat = d3.geoGraticule10();
const reduce = matchMedia('(prefers-reduced-motion:reduce)');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = d => ((d + 180) % 360 + 360) % 360 - 180;

let lakeLo = null, lakeHi = null;        // inland water: country outlines cover lakes, so they are drawn on top
function prepLakes(t) {
  const out = [];
  for (const f of topojson.feature(t, t.objects.l).features) {
    if (!f.geometry) continue;
    if (d3.geoArea(f) > 2 * Math.PI) {   // ring order the wrong way round would flood the globe
      const g = f.geometry; (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach(p => p.forEach(r => r.reverse()));
    }
    f._c = d3.geoCentroid(f); let m = 0;
    const g = f.geometry;
    (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).forEach(p => { for (const q of p[0]) m = Math.max(m, d3.geoDistance(f._c, q)); });
    f._r = m + 0.002; out.push(f);
  }
  return out;
}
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
function view() {                      // on the home screen the globe sits right of the title
  const home = screen === 'home';
  return {cx: home ? W * 0.64 : W / 2, cy: home ? H * 0.5 - 6 : H / 2, r: Math.max(40, Math.min(W, H) / 2 - (home ? 16 : 12))};
}
function resize() {
  if (!cv) return;
  const r = stageEl.getBoundingClientRect();
  W = r.width; H = r.height; dpr = Math.min(window.devicePixelRatio || 1, 3);
  cv.width = glc.width = Math.round(W * dpr); cv.height = glc.height = Math.round(H * dpr);
  stars = document.createElement('canvas'); stars.width = cv.width; stars.height = cv.height;
  const s = stars.getContext('2d'); let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 170; i++) {
    s.fillStyle = `rgba(255,255,255,${0.15 + rnd() * 0.6})`;
    s.beginPath(); s.arc(rnd() * stars.width, rnd() * stars.height, (0.4 + rnd() * 0.9) * dpr, 0, 7); s.fill();
  }
  render(performance.now(), true); invalidate();   // draw at once so a resize never shows an empty frame
}

// ---------- Terrain layer: a WebGL globe under the 2D canvas, seen through the land ----------
// Land colour comes from NASA Blue Marble imagery; relief is lit per pixel from a slope map, with fine
// procedural grain added when zoomed in so mountains stay crisp instead of blurring.
let gl = null, glU = null, glReady = false;
const FRAG = `
#ifdef DERIV
#extension GL_OES_standard_derivatives : enable
#endif
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 c; uniform float r; uniform vec2 rot; uniform sampler2D t; uniform sampler2D n;
uniform sampler2D dt; uniform vec4 dr; uniform float dOn;   // close-up imagery for the area on screen
float hash(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
void main(){
  vec2 q=(gl_FragCoord.xy-c)/r; float d=dot(q,q);
  if(d>1.0){gl_FragColor=vec4(0.0);return;}
  float z=sqrt(1.0-d),l=rot.x,p=rot.y;
  vec3 P=q.x*vec3(-sin(l),cos(l),0.0)+q.y*vec3(-sin(p)*cos(l),-sin(p)*sin(l),cos(p))+z*vec3(cos(p)*cos(l),cos(p)*sin(l),sin(p));
  float u=atan(P.y,P.x)/6.2831853+0.5;
#ifdef DERIV
  if(fwidth(u)>0.25) u=fract(u+0.5)-0.5;                      // only at the date line, where u jumps from 1 to 0
#endif
  vec2 uv=vec2(u,0.5-asin(clamp(P.z,-1.0,1.0))/3.14159265);
  vec3 col=texture2D(t,uv).rgb, rel=texture2D(n,uv).rgb;
  vec2 g=(rel.xy-0.5)*2.0;
  float shade=1.0+(g.x+g.y)*1.25;                              // light from the north-west
  float rough=clamp(rel.z*3.0+length(g)*2.5,0.0,1.0);
  // grain is only added once each speck covers several screen pixels, so it never sparkles
  float w1=smoothstep(900.0,2200.0,r), w2=smoothstep(2000.0,4600.0,r), w3=smoothstep(4200.0,9500.0,r);
  if(w1>0.0){
    float fb=(noise(P*140.0)-0.5)*w1*0.5+(noise(P*300.0)-0.5)*w2*0.32+(noise(P*650.0)-0.5)*w3*0.22;
    shade+=fb*(0.07+0.40*rough);
  }
  if(dOn>0.5){
    vec2 k=(vec2(fract(uv.x),uv.y)-dr.xy)/dr.zw;
    if(k.x>0.0&&k.x<1.0&&k.y>0.0&&k.y<1.0){
      vec4 dc=texture2D(dt,k); vec2 e=min(k,1.0-k);
      float da=dc.a*smoothstep(0.0,0.02,min(e.x,e.y));
      col=mix(col,dc.rgb,da); shade=mix(shade,1.0+(shade-1.0)*0.3,da);   // real detail replaces the synthetic relief
    }
  }
  col=pow(col,vec3(0.82))*1.13;
  gl_FragColor=vec4(col*clamp(shade,0.5,1.45),1.0);
}`;
function initTerrain() {
  if (gl !== null) return;
  try { gl = glc.getContext('webgl', {antialias: false, preserveDrawingBuffer: true}) || false; } catch (e) { gl = false; }
  const fail = () => { gl = false; glReady = false; set.topo = false; saveSet(); syncTopo(); toast('Terrain is not available on this device.'); invalidate(); };
  if (!gl) return fail();
  const deriv = !!gl.getExtension('OES_standard_derivatives'), aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, (deriv ? '#define DERIV\n' : '') + FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return fail();
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  glU = {c: gl.getUniformLocation(prog, 'c'), r: gl.getUniformLocation(prog, 'r'), rot: gl.getUniformLocation(prog, 'rot'), dr: gl.getUniformLocation(prog, 'dr'), dOn: gl.getUniformLocation(prog, 'dOn')};
  gl.uniform1i(gl.getUniformLocation(prog, 't'), 0); gl.uniform1i(gl.getUniformLocation(prog, 'n'), 1); gl.uniform1i(gl.getUniformLocation(prog, 'dt'), 2);
  detTex = null; detShown = null; detKey = '';
  let left = 2;
  const tex = (unit, url) => {
    const img = new Image();
    img.onload = () => {
      if (!gl) return;
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      if (deriv) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); }
      else { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      if (--left === 0) { glReady = true; emit(); invalidate(); }
    };
    img.onerror = fail; img.src = url;
  };
  tex(0, earthUrl); tex(1, reliefUrl);
  glc.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; glReady = false; invalidate(); });
}
function drawTerrain(cx, cy, sc) {
  gl.viewport(0, 0, glc.width, glc.height);
  gl.uniform2f(glU.c, cx * dpr, (H - cy) * dpr); gl.uniform1f(glU.r, sc * dpr);
  gl.uniform2f(glU.rot, -rot[0] * Math.PI / 180, -rot[1] * Math.PI / 180);
  const d = detShown && zoom >= 2.2 ? detShown : null;
  gl.uniform1f(glU.dOn, d ? 1 : 0); if (d) gl.uniform4f(glU.dr, d[0], d[1], d[2], d[3]);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

// ---------- Close-up imagery ----------
// When zoomed in, satellite tiles for just the area on screen are fetched from NASA's open GIBS service
// (Blue Marble, about 500 m per pixel), stitched into one texture and laid over the base globe.
// If the tiles cannot be reached the base imagery simply stays.
const TILE_URL = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/BlueMarble_ShadedRelief_Bathymetry/default/2004-08-01/500m/';
const tiles = new Map();
let failAt = 0, tileFails = 0, detKey = '', detPlan = null, detTex = null, detShown = null, detCanvas = null, detTimer = 0;
function planDetail(sc) {
  if (!glReady || zoom < 2.4) return;
  if (tileFails > 8) { if (tileFails > 90 || performance.now() - failAt < 15000) return; tileFails = 0; detKey = ''; }   // a patchy connection gets another go
  const deg = 180 / Math.PI, latC = clamp(-rot[1], -89, 89), lonC = wrap(-rot[0]);
  const latHalf = Math.asin(Math.min(1, (H / 2 + 40) / sc)) * deg, latN = Math.min(89.9, latC + latHalf), latS = Math.max(-89.9, latC - latHalf);
  const lonHalf = Math.min(175, Math.asin(Math.min(1, (W / 2 + 40) / sc)) * deg / Math.max(0.15, Math.cos(Math.max(Math.abs(latN), Math.abs(latS)) / deg)));
  let z = clamp(Math.ceil(Math.log2(sc * dpr / deg * 0.9 / (512 / 288))), 2, 7), plan = null;
  for (; z >= 2; z--) {                // tile size is 288 degrees at level 0 and halves with each level
    const span = 288 / 2 ** z, maxC = Math.ceil(360 / span) - 1, maxR = Math.ceil(180 / span) - 1;
    const c0 = clamp(Math.floor((lonC - lonHalf + 180) / span), 0, maxC), c1 = clamp(Math.floor((lonC + lonHalf + 180) / span), 0, maxC);
    const r0 = clamp(Math.floor((90 - latN) / span), 0, maxR), r1 = clamp(Math.floor((90 - latS) / span), 0, maxR);
    plan = {z, span, c0, r0, nc: c1 - c0 + 1, nr: r1 - r0 + 1};
    if (plan.nc <= 6 && plan.nr <= 7 && plan.nc * plan.nr <= 30) break;
  }
  const key = [plan.z, plan.c0, plan.r0, plan.nc, plan.nr].join('.');
  if (key === detKey) return;
  detKey = key; detPlan = plan;
  for (let r = plan.r0; r < plan.r0 + plan.nr; r++) for (let c = plan.c0; c < plan.c0 + plan.nc; c++) {
    const id = `${plan.z}/${r}/${c}`;
    if (tiles.has(id)) continue;
    const img = new Image(), t = {img, ok: false}; tiles.set(id, t);
    img.crossOrigin = 'anonymous';
    img.onload = () => { t.ok = true; tileFails = 0; queueStitch(); };
    img.onerror = () => { tiles.delete(id); tileFails++; failAt = performance.now(); detKey = ''; };
    img.src = TILE_URL + id + '.jpeg';
  }
  if (tiles.size > 72) {               // forget tiles that are no longer on screen
    for (const id of [...tiles.keys()]) { if (tiles.size <= 48) break; const [tz, tr, tc] = id.split('/').map(Number); if (tz !== plan.z || tr < plan.r0 || tr >= plan.r0 + plan.nr || tc < plan.c0 || tc >= plan.c0 + plan.nc) { tiles.get(id).img.src = ''; tiles.delete(id); } }
  }
  queueStitch();
}
function queueStitch() { clearTimeout(detTimer); detTimer = setTimeout(stitch, 120); }
function stitch() {
  const p = detPlan; if (!p || !gl || !glReady) return;
  if (!detCanvas) detCanvas = document.createElement('canvas');
  const cw = p.nc * 512, ch = p.nr * 512;
  if (detCanvas.width !== cw || detCanvas.height !== ch) { detCanvas.width = cw; detCanvas.height = ch; }
  const g = detCanvas.getContext('2d'); g.clearRect(0, 0, cw, ch);
  let n = 0;
  for (let r = 0; r < p.nr; r++) for (let c = 0; c < p.nc; c++) { const t = tiles.get(`${p.z}/${p.r0 + r}/${p.c0 + c}`); if (t && t.ok) { g.drawImage(t.img, c * 512, r * 512, 512, 512); n++; } }
  if (!n) return;
  try {
    gl.activeTexture(gl.TEXTURE2);
    if (!detTex) { detTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, detTex); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
    else gl.bindTexture(gl.TEXTURE_2D, detTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, detCanvas);
  } catch (e) { tileFails = 99; return; }   // a browser that refuses the cross-site image: keep the base imagery
  detShown = [p.c0 * p.span / 360, p.r0 * p.span / 180, p.nc * p.span / 360, p.nr * p.span / 180, n];
  invalidate();
}
function syncTopo() { emit(); }
function setTopo(on) { set.topo = on; saveSet(); syncTopo(); if (on) { if (gl === null) initTerrain(); if (!glReady && gl) toast('Loading terrain…', 1500); } invalidate(); }

// ---------- Frame loop: camera flight, spin inertia, reveal animation ----------
let loopOn = false, needs = false, settleT = 0, lastLow = false;
function invalidate() { needs = true; if (!loopOn) { loopOn = true; requestAnimationFrame(frame); } }
function frame(now) {
  clearTimeout(settleT);
  let active = false;
  if (flyS) {
    const f = flyS, t = Math.min(1, (now - f.t0) / f.dur), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    rot = [f.r0[0] + f.dl * e, f.r0[1] + f.dp * e, 0]; zoom = f.z0 * Math.pow(f.z1 / f.z0, e);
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
const ZMAX = 32;
let photos = null;                      // item key -> up to five [caption, Wikimedia Commons file name]
function photosFor(it) {                // sights to show after a round; history rounds keep their story instead
  if (!set.photos || !photos || !it || it.type === 'event') return null;
  const p = photos[it.k]; if (!p || !p.length) return null;
  return {place: it.name, list: p.map(([label, file]) => ({label, src: 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(file) + '?width=960', page: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replace(/ /g, '_'))}))};
}
let closeT = null;
function cancelClose() { clearTimeout(closeT); closeT = null; }
function closeUp(it, wait) {           // second half of a reveal: a slow push in to a detailed view of the answer
  cancelClose();
  closeT = setTimeout(() => {
    closeT = null;
    if (!S || S.cur !== it || S.phase !== 'reveal' || screen !== 'game' || ui.summary || ptrs.size) return;
    let ll = it.ll, z = it.type === 'place' ? 22 : it.type === 'event' ? 12 : 16;
    if (it.type === 'country' || it.type === 'state') { fitZoom(it); ll = it._lab || it.ll; z = clamp(80 / (it._span || 10), 2.6, 26); }
    closeAt = z;
    if (z > zoom * 1.04 || d3.geoDistance(ll, [-rot[0], -rot[1]]) > 0.002) fly(ll, Math.max(z, zoom), 2600);
  }, wait);
}
let closeAt = 0;
function fly(ll, z, dur) {
  inert = null;
  const dl = wrap(-ll[0] - rot[0]), dp = -ll[1] - rot[1], z1 = clamp(z || zoom, 1, ZMAX);
  if (reduce.matches) { rot = [rot[0] + dl, rot[1] + dp, 0]; zoom = z1; flyS = null; }
  else flyS = {r0: rot.slice(), dl, dp, z0: zoom, z1, t0: performance.now(), dur: dur || 750};
  invalidate();
}
function setZoom(z) { flyS = null; cancelClose(); zoom = clamp(z, 1, ZMAX); invalidate(); }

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
  ctx.font = '800 13.5px "Nunito Variable", system-ui, -apple-system, sans-serif';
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
  if (!W || !lo || !ctx) return;
  if (zoom >= 2.6 && hi && !fineAsked) loadFine();
  // level of detail: close-up outlines once zoomed in and still, lighter ones while the globe is moving
  const best = (fine && zoom >= 2.6) ? fine : (hi && zoom >= 1.5) ? hi : lo;
  const L = moving ? (hi && zoom >= 2.6 ? hi : lo) : best;
  lastLow = L !== best;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (stars) ctx.drawImage(stars, 0, 0, W, H);
  const {cx, cy, r} = view(), sc = r * zoom;
  proj.scale(sc).translate([cx, cy]).rotate(rot).precision(L === lo ? 0.5 : 0).clipExtent([[-60, -60], [W + 60, H + 60]]);

  // atmosphere, ocean, grid
  let g = ctx.createRadialGradient(cx, cy, sc * 0.97, cx, cy, sc * 1.17);
  g.addColorStop(0, 'rgba(120,185,255,.42)'); g.addColorStop(1, 'rgba(120,185,255,0)');
  ctx.beginPath(); ctx.arc(cx, cy, sc * 1.17, 0, 7); ctx.fillStyle = g; ctx.fill();
  g = ctx.createRadialGradient(cx - sc * .35, cy - sc * .4, sc * .05, cx, cy, sc);
  g.addColorStop(0, '#2f7cb0'); g.addColorStop(1, '#113758');
  const water = g;
  ctx.beginPath(); ctx.arc(cx, cy, sc, 0, 7); ctx.fillStyle = g; ctx.fill();
  ctx.beginPath(); path(grat); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.stroke();

  // land
  const hl = {};
  if (S && S.cur && S.cur.type === 'country') {
    if (S.phase === 'reveal') { hl[S.cur.atlas] = COL.good; if (S.hitName && S.hitName !== S.cur.atlas) hl[S.hitName] = COL.bad; }
    else if (S.kind === 'name') hl[S.cur.atlas] = COL.accent;
  }
  if (S && S.kind === 'mystery') for (const g of S.guesses) hl[g.c.atlas] = g.color;
  if (S && S.kind === 'run') {
    hl[S.cur.atlas] = S.phase === 'reveal' && S.chain.includes(S.cur) ? COL.good : COL.accent;
    S.chain.forEach((c, i) => { if (c !== S.cur) hl[c.atlas] = i === 0 ? '#38bdf8' : '#8fd6f7'; });
    if (S.path) S.path.forEach(a => { hl[a] = COL.good; });
  }
  if (ex && ex.atlas) hl[ex.atlas] = COL.accent;
  const topo = set.topo && glReady;
  glc.hidden = !topo; if (topo) { if (!moving) planDetail(sc); drawTerrain(cx, cy, sc); }
  const marked = [], centre = [-rot[0], -rot[1]], D = Math.hypot(W, H) / 2, seen = D >= sc ? Math.PI / 2 : Math.asin(D / sc);
  const shown = L.feats.filter(f => d3.geoDistance(f._c, centre) <= seen + f._r), edge = zoom >= 4 ? 1.1 : zoom >= 2 ? 0.9 : 0.7;
  ctx.lineJoin = 'round';
  if (!moving) {                       // soft shallow-water halo along the coasts
    ctx.beginPath(); for (const f of shown) path(f);
    ctx.strokeStyle = 'rgba(150,210,255,.10)'; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = 'rgba(170,225,255,.16)'; ctx.lineWidth = 4; ctx.stroke();
  }
  ctx.lineWidth = edge;
  for (const f of shown) {
    const n = f.properties.name, c = hl[n], fill = c || (set.hard ? '#dccfa6' : LAND[f.properties.c]);
    ctx.beginPath(); path(f);
    if (topo) {                        // cut the land out of the ocean so the terrain shows through
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = ctx.strokeStyle = '#000'; ctx.fill(); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      if (c) { ctx.globalAlpha = .6; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; }
      if (!set.hard) {                 // a dark under-line and a light line read on both forest and desert
        ctx.lineWidth = edge + 1.4; ctx.strokeStyle = 'rgba(10,16,26,.38)'; ctx.stroke();
        ctx.lineWidth = edge; ctx.strokeStyle = 'rgba(255,255,255,.78)'; ctx.stroke();
      }
    } else {
      ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = set.hard ? fill : 'rgba(58,48,34,.6)'; ctx.stroke();
    }
    if (c) marked.push(f);
  }
  for (const f of marked) { ctx.beginPath(); path(f); ctx.lineWidth = 1.8; ctx.strokeStyle = '#fff'; ctx.stroke(); }
  if (S && S.cc && st && screen === 'game') drawStates(S.cc, topo, edge);
  const LK = (lakeHi && zoom >= 2.6 && !moving) ? lakeHi : lakeLo;
  lakesShown = 0;
  if (LK) {                            // lakes and inland seas
    ctx.beginPath();
    for (const f of LK) if (f._r * sc > 1.3 && d3.geoDistance(f._c, centre) <= seen + f._r) { path(f); lakesShown++; }
    ctx.fillStyle = water; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(170,225,255,.32)'; ctx.stroke();
  }

  // sphere shading
  g = ctx.createRadialGradient(cx - sc * .3, cy - sc * .35, sc * .15, cx, cy, sc);
  g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(2,8,26,.45)');
  ctx.beginPath(); ctx.arc(cx, cy, sc, 0, 7); ctx.fillStyle = g; ctx.fill();

  if (screen === 'explore') drawExplore(sc, topo);
  if (S && S.cur) drawRound(now);
}
let labelOrder = null, lakesShown = 0;
function drawLabels(sc, topo) {        // country and city names, only in Explore, so quizzes never give answers away
  const boxes = [];
  const fits = (x, y, w, h) => { for (const b of boxes) if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]) return false; boxes.push([x, y, w, h]); return true; };
  if (!labelOrder && hi) { countries.forEach(c => { if (featOf(c)) fitZoom(c); }); labelOrder = countries.filter(c => c._lab).sort((a, b) => b._span - a._span); }
  ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const halo = topo ? 'rgba(10,16,26,.8)' : 'rgba(255,250,235,.75)', ink = topo ? '#fff' : 'rgba(52,40,26,.92)';
  if (zoom >= 1.8 && labelOrder) {
    ctx.textAlign = 'center'; if ('letterSpacing' in ctx) ctx.letterSpacing = '1px';
    for (const c of labelOrder) {
      const px = c._span * Math.PI / 180 * sc; if (px < 46) break;
      if (!vis(c._lab) || (ex && ex.item === c)) continue;
      const p = proj(c._lab), size = clamp(px / 9, 10, 16), text = c.name.toUpperCase();
      ctx.font = `800 ${size}px "Nunito Variable", system-ui, sans-serif`;
      const w = ctx.measureText(text).width; if (w > px * 1.15 || !fits(p[0] - w / 2 - 2, p[1] - size / 2 - 2, w + 4, size + 4)) continue;
      ctx.lineWidth = 3; ctx.strokeStyle = halo; ctx.strokeText(text, p[0], p[1]); ctx.fillStyle = ink; ctx.fillText(text, p[0], p[1]);
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
  if (zoom >= 3.5) {
    ctx.textAlign = 'left'; ctx.font = '600 11.5px "Nunito Variable", system-ui, sans-serif';
    for (const c of cities.concat(places)) {
      if (!vis(c.ll) || (ex && ex.item === c)) continue;
      const p = proj(c.ll); if (p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue;
      const w = ctx.measureText(c.name).width; if (!fits(p[0] + 6, p[1] - 8, w + 4, 16)) continue;
      ctx.lineWidth = 3; ctx.strokeStyle = halo; ctx.strokeText(c.name, p[0] + 8, p[1]); ctx.fillStyle = ink; ctx.fillText(c.name, p[0] + 8, p[1]);
    }
  }
  ctx.textAlign = 'left';
}
function drawExplore(sc, topo) {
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
  drawLabels(sc, topo);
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
    if (S.kind === 'run') for (const c of [S.from, it]) if (vis(c.ll)) label(proj(c.ll), (c === it ? 'Goal: ' : 'Start: ') + c.name);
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
  const at = it.type === 'state' && it._lab ? it._lab : it.ll;
  if (vis(at)) {
    const q = proj(at);
    if (it.type === 'country' || it.type === 'state') { if (it.tiny) ring(it.ll, COL.good); label(q, it.name, it.tiny ? 18 : 12); }
    else { drawPin(q, COL.good); label(q, it.name); }
  }
}

// ---------- Pointer input: drag with inertia, pinch, tap ----------
let moved = 0, pinch = 0, multi = false, downAt = 0, lastMove = 0, vel = [0, 0];
function bindPointer() {
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  flyS = null; inert = null; cancelClose();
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
    if (pinch > 0 && screen !== 'home') { zoom = clamp(zoom * d / pinch, 1, ZMAX); invalidate(); }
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
}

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
  const f = c.f || featOf(c); if (!f) return 3;
  let shape = f; const g = f.geometry;
  if (g.type === 'MultiPolygon') { let ba = -1; for (const p of g.coordinates) { const poly = {type: 'Polygon', coordinates: p}, a = d3.geoArea(poly); if (a > ba) { ba = a; shape = poly; } } }
  const b = d3.geoBounds(shape); let dx = b[1][0] - b[0][0]; if (dx < 0) dx += 360;
  const span = Math.max(dx * Math.cos((b[0][1] + b[1][1]) / 2 * Math.PI / 180), b[1][1] - b[0][1], 1);
  c._span = span; c._lab = d3.geoCentroid(shape);
  return c._z = clamp(45 / span, 1, c.f ? 14 : 7);
}
function compass(from, to) {           // 8-point direction of `to` as seen from `from`
  const R = Math.PI / 180, p1 = from[1] * R, p2 = to[1] * R, dl = (to[0] - from[0]) * R;
  const b = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / R;
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((b + 360) % 360) / 45) % 8];
}
const FULL_MISS = 5000;                // km at which a pin scores zero
const scoreFor = (km, scale) => Math.round(100 * Math.max(0, 1 - km / (scale || FULL_MISS)));   // even drop-off: every 50 km costs one point
function fmt(km) { const v = set.miles ? km * 0.621371 : km, u = set.miles ? 'mi' : 'km'; return v < 10 ? `under 10 ${u}` : Math.round(v).toLocaleString() + ' ' + u; }

// ---------- Picking what to ask ----------
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
function countryPool() { return countries.filter(c => c.tiny ? set.tiny && hi && hi.by[c.atlas] : true); }
function pool(cat, region) {
  if (isStateCat(cat)) return st && st[region] ? (cat === 'state' ? st[region].states : st[region].caps) : [];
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

// ---------- Challenge links ----------
let incoming = null;
const cleanName = s => String(s).replace(/[~:|.]/g, ' ').trim().slice(0, 14);
const catLabel = (cat, reg) => CATS[cat] + (reg === 'ALL' ? '' : ' · ' + (isStateCat(cat) ? COUNTRY_SETS[reg] : REGION[reg]));
// Link format 2: 2.<seed>.<category>.<region or country>.<rounds> then ~<name>.<total> per player. Only characters that need no escaping.
function encodeCh(c) { return ['2', c.seed.toString(36), c.cat, c.reg, c.n].join('.') + c.board.map(b => '~' + b.name + '.' + b.total.toString(36)).join(''); }
function decodeCh(str) {
  try {
    const [head, ...rest] = str.split('~'), [v, seed, cat, reg, n] = head.split('.'), N = +n, sd = parseInt(seed, 36);
    const regOk = isStateCat(cat) ? !!COUNTRY_SETS[reg] : (reg === 'ALL' || !!REGION[reg]);
    if ((v !== '1' && v !== '2') || !CATS[cat] || !regOk || !(N >= 1 && N <= 20) || !(sd >= 0)) return null;
    return {seed: sd, cat, reg, n: N, board: rest.slice(0, 12).map(r => {
      if (v === '1') {                 // older links listed every round's points
        const [name, p] = r.split(':'), pts = (p || '').split('-').map(Number).filter(x => x >= 0 && x <= 100).slice(0, N);
        return {name: cleanName(name) || 'Player', pts, total: pts.reduce((a, b) => a + b, 0)};
      }
      const i = r.lastIndexOf('.'), total = clamp(parseInt(r.slice(i + 1), 36) || 0, 0, N * 100);
      return {name: cleanName(r.slice(0, i)) || 'Player', pts: [], total};
    })};
  } catch (e) { return null; }
}
const newSeed = () => Math.floor(Math.random() * 1679616);
const TONES = {friendly: 'Friendly', trash: 'Trash talk', cynical: 'Cynical'};
function inviteText(label, n, link) {
  return set.tone === 'trash' ? `I'm about to embarrass you at geography. ${label}, ${n} rounds, same places for both of us: ${link}`
    : set.tone === 'cynical' ? `A geography quiz neither of us will ace. ${label}, ${n} rounds, same places. Lower your expectations and play here: ${link}`
    : `Carty G challenge: ${label}, ${n} rounds. Same places for both of us. Play here: ${link}`;
}
function scoreText(total, max, label, n, link, mine) {
  return set.tone === 'trash' ? `${total}/${max} on Carty G (${label}). Your turn. Try not to pin Australia in the Atlantic: ${link}`
    : set.tone === 'cynical' ? `${total}/${max} on Carty G (${label}). Not great, and still probably better than you. Same ${n} places: ${link}`
    : `I scored ${total}/${max} on ${mine ? 'our' : 'your'} Carty G challenge (${label}). Same ${n} places, beat me: ${link}`;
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

// ---------- Screen state shared with the React interface ----------
function setScreen(s) {
  screen = s; ui.screen = s; ui.summary = null; reveal = null; cancelClose();
  if (s === 'home') { S = null; ex = null; fly([-rot[0], Math.max(-25, Math.min(25, -rot[1]))], 1, 500); }
  emit(); invalidate();
}
let toastT = 0;
export function toast(msg, ms) {
  ui.toast = {msg, on: true}; emit();
  clearTimeout(toastT); toastT = setTimeout(() => { ui.toast = {msg, on: false}; emit(); }, ms || 2600);
}
const show = (...which) => { ui.sheet = which; };
const tierOf = pts => pts >= 75 ? 'good' : pts >= 40 ? 'warn' : 'bad';

function startSession(kind, items, label, extra) {
  if (!items.length) return toast('Nothing to study with those settings yet.');
  ex = null; S = Object.assign({kind, queue: items, i: 0, total: 0, log: [], label, t0: Date.now()}, extra || {});
  setScreen('game');
  if (!load('gtt-seen', 0)) { toast('Drag to spin · pinch to zoom · tap to drop a pin', 4200); save('gtt-seen', 1); }
  ask();
}
function hudMeta() {
  ui.hud = {
    label: S.mini ? S.label : (S.sides ? `${S.sides[S.turn].name}'s turn` : S.label) + ` · ${S.i + 1} of ${S.queue.length}`,
    score: S.kind === 'mystery' ? `${S.guesses.length} guess${S.guesses.length === 1 ? '' : 'es'}` : S.kind === 'run' ? `${S.chain.length - 1} tap${S.chain.length === 2 ? '' : 's'}` : S.sides ? S.sides.map(x => x.total).join(' – ') : `${S.total} pts`,
    progress: (S.i + (S.phase === 'reveal' ? 1 : 0)) / S.queue.length,
    turnColor: S.sides ? S.sides[S.turn].color : null,
  };
}
function ask() {
  const q = S.queue[S.i], it = S.cur = S.kind === 'first' ? q.first : q;
  S.phase = 'ask'; S.tap = S.hitName = S.near = null; S.km = 0; S.hint = false; reveal = null; cancelClose();
  S.turn = 0; S.taps = []; hudMeta();
  if (S.kind === 'mystery') {
    ui.ask = {pre: 'Find the mystery country', name: '', sub: ''};
    ui.mini = {kind: 'mystery', title: 'Tap any country to guess', note: 'Each guess is shaded by how close it is: darker red means closer.', hintUsed: false};
    show('mini'); fly([-rot[0], -rot[1]], 1);
  } else if (S.kind === 'run') {
    ui.ask = {pre: `${S.from.name} → ${it.name}`, name: '', sub: ''};
    ui.mini = {kind: 'run', title: `Start: ${S.from.name}`, note: `Tap a country that borders it, and work your way to ${it.name}. The shortest route is ${S.best} taps.`, canUndo: false};
    show('mini'); fly(S.from.ll, 2);
  } else if (S.kind === 'name') {
    const capQ = S.quiz === 'capital', isSt = it.type === 'state';
    ui.ask = {pre: capQ ? `Capital of ${it.name}?` : `Which ${isSt ? UNIT[it.cc] : 'country'} is this?`, name: '', sub: ''};
    const same = (isSt ? st[it.cc].states : countryPool().filter(c => c.region === it.region && (it.tiny || !c.tiny))).filter(c => c !== it && (!capQ || (c.cap && c.cap !== it.cap)));
    S.options = [it, ...pick(same, 3)].sort(() => Math.random() - .5);
    ui.opts = S.options.map(c => ({name: capQ ? c.cap : c.name, cls: '', disabled: false}));
    const z = fitZoom(it);
    ui.optsWide = false; show('opts'); fly(isSt ? (it._lab || it.ll) : it.ll, isSt ? Math.min(z * 0.75, 12) : z);
  } else if (S.kind === 'first') {
    ui.ask = {pre: 'Which came first?', name: '', sub: ''};
    S.options = q.pair;
    ui.opts = S.options.map(o => ({name: o.title, cls: '', disabled: false, note: ''}));
    ui.optsWide = true; show('opts'); fly([-rot[0], -rot[1]], 1);
  } else {
    ui.clue = it.type === 'event';
    ui.ask = ui.clue ? {pre: 'Where did this go wrong?', name: '', sub: ''} : {pre: 'Tap on', name: it.name, sub: it.type === 'city' ? it.sub : ''};
    ui.idleText = ui.clue ? it.clue : it.type === 'country' ? 'Spin the globe and tap the country.' : it.type === 'state' ? `Find the ${UNIT[it.cc]} and tap it.` : 'Spin the globe and tap as close as you can.';
    ui.hintDisabled = false; ui.hintHidden = !!(S.sides || S.ch || S.cc); show('idle');
    const v = VIEW[set.region];
    if (S.cc) fly(CC_VIEW[S.cc][0], CC_VIEW[S.cc][1]); else if (S.regionView && v) fly(v[0], v[1]); else fly([-rot[0], -rot[1]], 1);
  }
  emit();
}
function tapAt(x, y) {
  const {cx, cy, r} = view();
  if (screen === 'home' || Math.hypot(x - cx, y - cy) > r * zoom) return;
  const ll = proj.invert([x, y]); if (!ll || isNaN(ll[0])) return;
  if (screen === 'explore') return exploreTap(x, y, ll);
  if (S && S.phase === 'ask' && S.kind === 'mystery') return mysteryTap(ll);
  if (S && S.phase === 'ask' && S.kind === 'run') return runTap(ll);
  if (!S || S.phase !== 'ask' || S.kind !== 'tap') return;
  S.tap = ll;
  if (set.confirm || S.sides) { show('placed'); emit(); invalidate(); } else lockIn();
}
function evalTap(it, ll) {
  let km, near = null, hitName = null;
  if (it.type === 'country') {
    const hit = countryAt(ll); hitName = hit ? hit.properties.name : null;
    if (hitName === it.atlas) km = 0;
    else { const n = nearestOn(featOf(it), ll); km = n.km < 25 ? 0 : n.km; near = km ? n.pt : null; }
  } else if (it.type === 'state') {
    const hit = stateAt(it.cc, ll); hitName = hit ? hit.properties.n : null;
    if (hitName === it.name) km = 0;
    else { const n = nearestOn(it.f, ll); km = n.km < 12 ? 0 : n.km; near = km ? n.pt : null; }
  } else { km = d3.geoDistance(ll, it.ll) * KM; if (km < (it.type === 'event' ? 60 : S.cc ? 12 : 20)) km = 0; }
  return {ll, km, near, hitName, pts: scoreFor(km, S.scale)};
}
export function lockIn() {
  if (!S || S.phase !== 'ask' || !S.tap) return;
  const r = evalTap(S.cur, S.tap);
  if (S.sides) {
    S.taps.push(r); S.tap = null;
    if (S.turn < S.sides.length - 1) { S.turn++; S.phase = 'pass'; ui.passTo = S.sides[S.turn].name; show('pass'); emit(); invalidate(); }
    else finishMulti();
    return;
  }
  S.hitName = r.hitName; S.near = r.near;
  finish(S.hint ? Math.round(r.pts * .75) : r.pts, r.km);
}
function revealFly(it, far) {
  reveal = {t0: performance.now() + (reduce.matches ? -9999 : 350), dur: 1100};
  const base = S.cc ? CC_VIEW[S.cc][1] : 1;
  const zt = it.type === 'country' ? clamp(fitZoom(it), 1.6, 5) : it.type === 'state' ? clamp(fitZoom(it) * 0.7, base, 12) : S.cc ? base * 1.8 : 4;
  fly(it.type === 'state' && it._lab ? it._lab : it.ll, far > 0 ? clamp(42 / (far / 111.19), base * 0.8, zt) : zt);
  closeUp(it, reduce.matches ? 900 : 1900);
}
function finishMulti() {
  const it = S.cur;
  S.phase = 'reveal'; S.taps.forEach((r, i) => S.sides[i].total += r.pts); S.log.push({it, taps: S.taps});
  hudMeta();
  const best = Math.max(...S.taps.map(r => r.pts)), win = S.taps.filter(r => r.pts === best);
  ui.mres = {
    title: win.length > 1 ? 'Round tied' : S.sides[S.taps.indexOf(win[0])].name + ' takes it',
    rows: S.taps.map((r, i) => ({color: S.sides[i].color, name: S.sides[i].name, detail: r.km ? fmt(r.km) : 'bullseye', pts: r.pts})),
    next: S.i + 1 < S.queue.length ? 'Next' : 'Results',
  };
  show('mres'); emit();
  revealFly(it, Math.max(...S.taps.map(r => r.km)));
}
export function ready() {
  if (!S || S.phase !== 'pass') return;
  S.phase = 'ask'; hudMeta(); show('idle'); toast(S.sides[S.turn].name + ', your turn', 1800); fly([-rot[0], -rot[1]], 1);
}
export function answerName(i) {
  if (!S || S.phase !== 'ask' || (S.kind !== 'name' && S.kind !== 'first')) return;
  const c = S.options[i], first = S.kind === 'first';
  ui.opts = S.options.map((o, j) => ({name: first ? o.title : S.quiz === 'capital' ? o.cap : o.name, note: first ? o.when : '', disabled: true, cls: o === S.cur ? 'ok' : (j === i ? 'no' : '')}));
  finish(c === S.cur ? 100 : 0, 0);
}
function finish(pts, km) {
  const it = S.cur;
  S.phase = 'reveal'; S.pts = pts; S.km = km; S.total += pts; S.log.push({it, pts, km});
  if (S.kind !== 'first') { const h = hist[it.k] || (hist[it.k] = [0, 0]); h[0]++; h[1] += pts; save('gtt-hist', hist); }
  hudMeta();
  let title, sub, fact = '', cheer;
  if (S.kind === 'first') {
    title = pts ? 'Correct!' : 'Not quite';
    cheer = pts ? 'History degree not wasted.' : 'Time is confusing. So were they.';
    sub = `${it.title} · ${it.when}`; fact = it.punch;
  } else if (S.kind === 'name') {
    const where = it.region ? REGION[it.region] : COUNTRY_SETS[it.cc];
    title = pts ? 'Correct!' : S.quiz === 'capital' ? 'It is ' + it.cap : 'It was ' + it.name;
    cheer = pts ? 'Nice eye.' : 'It will stick next time.';
    sub = S.quiz === 'capital' ? `${it.cap} is the capital of ${it.name}` : (it.cap ? `Capital: ${it.cap} · ` : '') + where;
  } else {
    title = km === 0 ? 'Bullseye!' : fmt(km) + ' off';
    cheer = pts >= 95 ? 'Perfect pin.' : pts >= 80 ? 'So close.' : pts >= 50 ? 'Right neighbourhood.' : pts >= 20 ? 'A bit of a trek.' : 'Now you know where it is.';
    const dir = km > 0 ? `Your pin was ${compass(S.near || it.ll, S.tap)} of it.` : '';
    if (it.type === 'country') {
      const other = S.hitName && S.hitName !== it.atlas ? (infoByAtlas[S.hitName] ? infoByAtlas[S.hitName].name : S.hitName) : '';
      sub = other ? `You tapped ${other}.` : km ? 'You landed in open water.' : it.cap ? `Capital: ${it.cap}` : REGION[it.region];
      if (km && it.cap) fact = `${it.name}: capital ${it.cap}. ${dir}`;
    } else if (it.type === 'state') {
      const other = S.hitName && S.hitName !== it.name ? S.hitName : '';
      sub = other ? `You tapped ${other}.` : km ? 'You landed outside it.' : `Capital: ${it.cap}`;
      if (km) fact = `${it.name}: capital ${it.cap}. ${dir}`;
    } else if (it.type === 'event') {
      sub = `${it.title} · ${it.when}`; fact = it.punch + (dir ? ' ' + dir : '');
      cheer = pts >= 95 ? 'You were clearly there.' : pts >= 80 ? 'Close enough for a historian.' : pts >= 50 ? 'Right empire, wrong province.' : pts >= 20 ? 'Maps were worse back then too.' : 'Confidently wrong. Very historical.';
    } else if (it.type === 'city') { sub = `${it.name}, ${it.sub}`; fact = dir; }
    else { sub = it.sub; fact = it.fact + (dir ? ' ' + dir : ''); }
    if (S.hint) fact = (fact ? fact + ' ' : '') + 'Hint used: 75% of the points.';
  }
  if (it.type === 'event') { for (const e of (S.kind === 'first' ? S.options : [it])) if (!stories.includes(e.title)) stories.push(e.title); save('gtt-stories', stories); }
  ui.res = {key: (ui.res ? ui.res.key : 0) + 1, story: it.type === 'event' ? it.title : null, pts, tier: tierOf(pts), title, cheer, sub, fact, next: S.i + 1 < S.queue.length ? 'Next' : 'Results', peak: pts >= 95};
  if (S.kind === 'name') { show('opts', 'res'); emit(); invalidate(); return; }
  if (S.kind === 'first') { show('opts', 'res'); emit(); reveal = {t0: performance.now(), dur: 600}; fly(it.ll, 3); closeUp(it, 1200); return; }
  ui.res.photos = photosFor(it);
  show('res'); emit();
  revealFly(it, km);
}
export function nextRound() { if (!S || S.phase !== 'reveal') return; if (++S.i < S.queue.length) ask(); else summary(); }
export function useHint() {
  if (!S || S.phase !== 'ask' || S.hint) return;
  S.hint = true; ui.hintDisabled = true;
  toast(`It's in ${REGION[S.cur.region]}. Points are capped at 75%.`, 3500);
  const v = VIEW[S.cur.region]; fly(v[0], v[1]);
}

// ---------- Results ----------
export function shareText(d) {
  const sq = d.pts.map(p => p >= 90 ? '🟩' : p >= 70 ? '🟨' : p >= 40 ? '🟧' : '🟥').join('');
  return `Carty G Daily ${d.date}\n${d.total}/500 ${sq}\n${LIVE_URL}`;
}
const yesterday = () => { const y = new Date(), p = n => String(n).padStart(2, '0'); y.setDate(y.getDate() - 1); return `${y.getFullYear()}-${p(y.getMonth() + 1)}-${p(y.getDate())}`; };
function summaryMulti(max) {
  const rank = [...S.sides].sort((a, b) => b.total - a.total), tie = rank[0].total === rank[1].total;
  ui.summary = {
    kind: 'multi', eyebrow: `Pass & play · ${S.label}`, headline: tie ? 'Tie game' : rank[0].name + ' wins',
    verdict: tie ? `Level at ${rank[0].total} of ${max}.` : `By ${rank[0].total - rank[1].total} points over ${S.queue.length} rounds.`,
    board: rank.map(r => ({name: r.name, total: r.total, color: r.color})),
    rows: S.log.map(r => ({name: r.it.name, detail: '', pts: r.taps.map(t => t.pts).join(' – '), tier: ''})),
    canRetry: false, canAgain: true, againLabel: 'Rematch', celebrate: !tie,
    share: `Carty G, ${S.label}: ${rank.map(r => `${r.name} ${r.total}`).join(', ')}. Play: ${LIVE_URL}`,
  };
  emit();
}
function summaryChallenge(max) {
  const c = S.ch, me = set.name || (c.mine ? 'Challenger' : 'Friend'), mine = {name: me, pts: S.log.map(r => r.pts), total: S.total};
  const others = c.board.filter(b => b.name !== me), board = others.concat(mine).sort((a, b) => b.total - a.total);
  const link = chLink({seed: c.seed, cat: c.cat, reg: c.reg, n: c.n, board});
  const keys = Object.keys(chRes); if (keys.length > 30) delete chRes[keys[0]];
  chRes[chKey(c)] = {name: me, pts: mine.pts}; save('gtt-chres', chRes); save('gtt-pending', null);
  let line, text;
  if (others.length) {
    const top = [...others].sort((a, b) => b.total - a.total)[0], d = S.total - top.total;
    line = d > 0 ? `You beat ${top.name} by ${d}.` : d < 0 ? `${top.name} still leads by ${-d}.` : `Dead level with ${top.name}.`;
    text = `Carty G (${S.label}): ${board.map(b => `${b.name} ${b.total}`).join(', ')}. ${d > 0 ? 'Your move' : 'Rematch?'} ${link}`;
  } else {
    line = c.mine ? 'Text your score so they know what to beat.' : 'Text your score back.';
    text = scoreText(S.total, max, S.label, c.n, link, c.mine);
  }
  incoming = {seed: c.seed, cat: c.cat, reg: c.reg, n: c.n, board, mine: c.mine};
  draftCh = {seed: newSeed(), cat: c.cat, reg: c.reg, n: c.n, board: []}; draftKey = 'rematch';   // a fresh set of places, ready to send
  const rematch = SMS + encodeURIComponent(`Rematch? ${S.label}, ${c.n} rounds, new places: ${chLink(draftCh)}`);
  return {line, text, board, rematch};
}
function summary() {
  S.phase = 'done';
  const max = S.queue.length * 100, pct = S.total / max, secs = Math.round((Date.now() - S.t0) / 1000);
  if (S.mini) return summaryMini();
  if (S.sides) return summaryMulti(max);
  const ch = S.ch ? summaryChallenge(max) : null;
  const miss = S.log.filter(r => r.pts < 75).map(r => r.it);
  let share = ch ? ch.text : null, nudge = '';
  if (S.daily) {
    let d = load('gtt-daily', null);
    if (!d || d.date !== today()) {
      d = {date: today(), pts: S.log.map(r => r.pts), total: S.total}; save('gtt-daily', d);
      const st = load('gtt-streak', {last: '', n: 0});
      save('gtt-streak', {last: today(), n: st.last === yesterday() ? st.n + 1 : 1});
    }
    share = shareText(d);
    const n = load('gtt-streak', {n: 0}).n;
    nudge = n > 1 ? `${n} days in a row. Five new places land tomorrow.` : 'You showed up today. Five new places land tomorrow.';
  }
  const log = load('gtt-log', []); log.push({t: Date.now(), label: S.label, pct: Math.round(pct * 100)}); save('gtt-log', log.slice(-30));
  ui.summary = {
    kind: 'solo', eyebrow: `${S.ch ? 'Challenge · ' : ''}${S.label} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`,
    total: S.total, max, pct,
    verdict: ch ? ch.line : S.history ? (pct >= .9 ? 'Suspiciously good. Were you there?' : pct >= .7 ? 'Solid. Those who learn history get to watch everyone else repeat it.' : pct >= .45 ? 'Not bad. History is mostly other people\'s mistakes anyway.' : 'Rough. On the bright side, nobody lost an empire.') : pct >= .9 ? 'Sharp. You know these cold.' : pct >= .7 ? 'Solid work. A few spots to tighten up.' : pct >= .45 ? 'Getting there. Run the misses again.' : 'Tough round. Every miss is one you will remember.',
    nudge, board: ch ? ch.board : null,
    rows: [...S.log].sort((a, b) => a.pts - b.pts).map(r => ({name: r.it.title || r.it.name, detail: r.km ? `${fmt(r.km)} off` : S.kind === 'first' ? r.it.when : '', pts: r.pts, tier: tierOf(r.pts)})),
    canRetry: !!miss.length && !S.daily && !S.ch && S.kind !== 'first', canAgain: !S.daily && !S.ch, againLabel: 'Play again', celebrate: pct >= .8, share, rematchHref: ch ? ch.rematch : null,
  };
  emit();
}
export function retryMisses() { const miss = S.log.filter(r => r.pts < 75).map(r => r.it); startSession(S.kind, miss, 'Retry', S.history ? {history: true} : null); }
export function again() {
  const s = S;
  if (s.mini) return s.kind === 'mystery' ? startMystery(true) : startRun(true);
  if (s.sides) startPP(s.sides.map(x => x.name)); else if (s.kind === 'first') startFirst(); else if (s.history) startHistory(); else if (s.kind === 'name') startName(s.quiz);
  else if (s.label === 'Retry' || s.label === 'Weak spots') startSession('tap', pick(s.queue, s.queue.length), s.label); else startPractice();
}
export function goHome() { setScreen('home'); }

// ---------- Starting things from the home screen ----------
export function startDaily() { startSession('tap', dailyItems(), 'Daily', {daily: true}); }
const practiceReg = () => isStateCat(set.cat) ? set.cc : set.region;
export function startPractice() {
  const cat = set.cat, reg = practiceReg();
  const go = () => startSession('tap', pick(pool(cat, reg), set.rounds), catLabel(cat, reg), isStateCat(cat) ? {cc: reg, scale: CC_SCALE[reg] || 1500} : {regionView: reg !== 'ALL'});
  if (isStateCat(cat)) withStates(go); else go();
}
export function startName(quiz) {     // 'capital' asks for the capital; otherwise it asks for the name
  const capQ = quiz === 'capital', label = capQ ? 'Name the capital' : 'Name it', extra = {quiz: capQ ? 'capital' : 'name'};
  if (isStateCat(set.cat)) { const cc = set.cc; return withStates(() => startSession('name', pick(st[cc].states, set.rounds), `${label} · ${COUNTRY_SETS[cc]}`, Object.assign({cc}, extra))); }
  startSession('name', pick(countryPool().filter(c => (set.region === 'ALL' || c.region === set.region) && (!capQ || c.cap)), set.rounds), label, extra);
}
// ---------- History stories ----------
let stories = load('gtt-stories', []); if (!Array.isArray(stories)) stories = [];   // titles unlocked by playing
export function openStory(title) {     // the few-paragraph lesson behind an event; the text loads on first use
  const e = events.find(x => x.title === title); if (!e) return;
  ui.story = {title: e.title, when: e.when, place: e.name, paras: null}; emit();
  import('./lessons.js').then(m => { if (ui.story && ui.story.title === title) { ui.story = Object.assign({}, ui.story, {paras: m.LESSONS[title] || [e.punch]}); emit(); } })
    .catch(() => { if (ui.story) { ui.story = Object.assign({}, ui.story, {paras: [e.punch, 'The full story could not load. Check your connection and try again.']}); emit(); } });
}
export function closeStory() { ui.story = null; emit(); }
export function library() {
  return {total: events.length, unlocked: events.filter(e => stories.includes(e.title)).sort((a, b) => a.year - b.year).map(e => ({title: e.title, when: e.when, place: e.name}))};
}
export function startHistory() { startSession('tap', pick(events, set.rounds), "History's bad ideas", {history: true}); }
export function startFirst() {         // two events, pick the earlier one
  const queue = [];
  for (let guard = 0; queue.length < set.rounds && guard < 500; guard++) {
    const a = events[Math.floor(Math.random() * events.length)], b = events[Math.floor(Math.random() * events.length)];
    if (a === b || Math.abs(a.year - b.year) < 8 || queue.some(q => q.pair.includes(a) && q.pair.includes(b))) continue;
    queue.push({pair: [a, b], first: a.year < b.year ? a : b});
  }
  startSession('first', queue, 'Which came first?', {history: true});
}
export function startWeak() { startSession('tap', weakItems().slice(0, set.rounds), 'Weak spots'); }
export function setSetting(key, val) {
  if (key === 'topo') return setTopo(val);
  set[key] = key === 'name' ? cleanName(val) : val; saveSet(); emit(); invalidate();
}
export function homeData() {
  const d = load('gtt-daily', null), st = load('gtt-streak', {last: '', n: 0}), done = !!(d && d.date === today());
  const streak = st.n && (st.last === today() || st.last === yesterday()) ? st.n : 0;
  const cats = [['Countries', countryPool()], ['Capitals', cities.filter(c => c.capital)], ['Cities', cities.filter(c => !c.capital)], ['Landmarks', places]]
    .map(([name, items]) => ({name, total: items.length, got: items.filter(it => { const a = avg(it); return a != null && a >= 75; }).length}));
  const seen = Object.keys(hist).length;
  let best = null;
  for (const code of Object.keys(REGION)) {
    const xs = countries.concat(cities, places).filter(it => it.region === code).map(avg).filter(a => a != null);
    if (xs.length >= 5) { const m = xs.reduce((a, b) => a + b, 0) / xs.length; if (!best || m > best.m) best = {m, name: REGION[code]}; }
  }
  const weak = weakItems();
  return {
    daily: {done, total: done ? d.total : 0, data: d, date: new Date().toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'})},
    streak, cats, seen, weak: weak.slice(0, 5).map(it => ({name: it.name, avg: Math.round(avg(it))})), weakCount: weak.length,
    insight: best ? {region: best.name, score: Math.round(best.m)} : null,
    log: load('gtt-log', []).slice(-12).map((r, i) => ({i: i + 1, pct: r.pct, label: r.label})),
    stage: seen === 0 ? 'new' : seen < 60 ? 'returning' : 'power',
    incoming: incomingView(), invite: prepChallenge(), mini: miniToday(), stories: {got: stories.length, total: events.length},
  };
}

// ---------- Play with friends ----------
let draftCh = null, draftKey = '';
function prepChallenge() {             // keeps the Challenge by text link ready, so one tap opens the draft
  const reg = practiceReg(), key = [set.cat, reg, set.rounds].join('|');
  if (!draftCh || draftKey !== key) { draftKey = key; draftCh = {seed: newSeed(), cat: set.cat, reg, n: set.rounds, board: []}; }
  const text = inviteText(catLabel(set.cat, reg), set.rounds, chLink(draftCh));
  return {href: SMS + encodeURIComponent(text), text};
}
export function challengeSent() {     // runs on the tap that opens Messages
  const c = Object.assign({mine: true}, draftCh);
  save('gtt-pending', c); draftCh = null;   // saved right away, in case the phone reloads the page on the way back
  setTimeout(() => { incoming = c; emit(); toast('Draft opened in Messages. Add your contact and send, then play your turn.', 5000); }, 500);
}
function incomingView() {
  const c = incoming; if (!c) return null;
  const board = withMine(c), played = !!chRes[chKey(c)], label = catLabel(c.cat, c.reg);
  return {
    eyebrow: played ? 'Challenge scoreboard' : c.mine ? 'Your challenge is out' : "You've been challenged",
    title: `${label} · ${c.n} rounds`,
    note: played ? (board.length > 1 ? `${board[0].name} leads` : 'Waiting for their score') : board.length ? `Score to beat: ${board[0].total}` : c.mine ? 'Play the same places you just sent.' : 'Same places for both of you.',
    board, played, cta: c.mine ? 'Play your turn' : 'Accept challenge',
    textHref: played ? SMS + encodeURIComponent(`Carty G (${label}): ${board.map(b => `${b.name} ${b.total}`).join(', ')}. ${chLink({seed: c.seed, cat: c.cat, reg: c.reg, n: c.n, board})}`) : null,
  };
}
export function acceptChallenge() {
  const c = incoming; if (!c) return;
  ui.landing = null;
  const go = () => startSession('tap', challengeItems(c), catLabel(c.cat, c.reg), Object.assign({ch: c}, isStateCat(c.cat) ? {cc: c.reg, scale: CC_SCALE[c.reg] || 1500} : {}));
  if (isStateCat(c.cat)) withStates(go); else go();
}
export function dismissLanding() { ui.landing = null; emit(); }
export function dismissChallenge() { incoming = null; ui.landing = null; save('gtt-pending', null); emit(); }
export function savedSides() { return load('gtt-sides', ['Team 1', 'Team 2']); }
export function startPP(names) {
  names = names.map(cleanName).filter(Boolean);
  if (names.length < 2) return toast('Name at least two players or teams.');
  save('gtt-sides', names);
  startSession('tap', pick(pool(set.cat, set.region), set.rounds), catLabel(set.cat, set.region), {sides: names.map((name, i) => ({name, color: SIDE[i], total: 0}))});
  if (S && S.sides) toast(names[0] + ' goes first', 2200);
  return true;
}

// ---------- Explore ----------
const allItems = () => countries.concat(cities, places);
function suggestions() {               // never a blank search: weak spots first, then well-known places
  const weak = weakItems().slice(0, 3), famous = ['Mount Everest', 'Machu Picchu', 'Pyramids of Giza', 'Grand Canyon', 'Singapore', 'Great Barrier Reef'].map(n => allItems().find(it => it.name === n)).filter(Boolean);
  return weak.concat(famous.filter(f => !weak.includes(f))).slice(0, 6);
}
export function openExplore() {
  S = null; ex = null; setScreen('explore'); show('exp');
  ui.exp = {title: 'Explore the globe', info: 'Tap a country, a city dot or a landmark diamond. Zoom in for more.', query: '', results: suggestions(), suggested: true};
  emit();
}
function selectItem(it, flyTo) {
  ex = it.type === 'country' ? {atlas: it.atlas, item: it} : {item: it};
  ui.exp = Object.assign({}, ui.exp, {
    title: it.name, results: flyTo ? [] : ui.exp.results, query: flyTo ? '' : ui.exp.query, suggested: false,
    info: it.type === 'country' ? (it.cap ? `Capital: ${it.cap} · ` : '') + REGION[it.region]
      : it.type === 'city' ? `${it.capital ? 'Capital of' : 'City in'} ${it.sub} · ${REGION[it.region]}` : `${it.sub}. ${it.fact}`,
  });
  emit();
  if (flyTo) fly(it.ll, it.type === 'country' ? Math.max(1.5, fitZoom(it)) : Math.max(zoom, 3)); else invalidate();
}
export function pickResult(i) { const it = ui.exp.results[i]; if (it) selectItem(it, true); }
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
  ui.exp = Object.assign({}, ui.exp, {title: f ? f.properties.name : 'Explore the globe', info: f ? 'A territory or area outside the quiz set.' : 'Open water. Try a country, a dot or a diamond.'});
  emit(); invalidate();
}
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function search(text) {
  const q = norm(text.trim());
  if (q.length < 2) { ui.exp = Object.assign({}, ui.exp, {query: text, results: suggestions(), suggested: true}); return emit(); }
  const all = allItems().filter(it => it.type !== 'country' || featOf(it));
  const hits = all.filter(it => norm(it.name).startsWith(q)).concat(all.filter(it => { const n = norm(it.name); return !n.startsWith(q) && n.includes(q); })).slice(0, 6);
  ui.exp = Object.assign({}, ui.exp, {query: text, results: hits, suggested: false}); emit();
}

// ---------- States and provinces ----------
// Shapes and capitals for ten countries live in one file that is fetched the first time they are needed.
let st = null, stLoading = null;
function loadStates() {
  if (st) return Promise.resolve(st);
  return stLoading || (stLoading = fetch(statesUrl).then(r => r.json()).then(d => {
    const out = {};
    for (const cc of Object.keys(COUNTRY_SETS)) {
      const feats = topojson.feature(d.topo, d.topo.objects[cc]).features, capBy = {}, states = [], caps = [];
      (d.caps[cc] || []).forEach(r => { capBy[r[0]] = r; });
      feats.forEach(f => {
        const n = f.properties.n, c = capBy[n]; if (!c) return;
        f._b = d3.geoBounds(f);
        const s = {k: `s:${cc}:${n}`, type: 'state', cc, name: n, f, cap: c[1], ll: [c[3], c[2]]};
        fitZoom(s); states.push(s);
        caps.push({k: `sc:${cc}:${c[1]}:${n}`, type: 'city', name: c[1], sub: n, cc, ll: [c[3], c[2]]});
      });
      out[cc] = {feats: feats.filter(f => capBy[f.properties.n]), states, caps};
    }
    st = out; emit(); return st;
  }).catch(e => { stLoading = null; throw e; }));
}
function withStates(go) {              // runs `go` once the states file is in
  if (st) return go();
  toast('Loading states…', 1500);
  loadStates().then(go).catch(() => toast('The states map could not load. Check your connection.'));
}
function stateAt(cc, ll) {
  for (const f of st[cc].feats) if (inBox(ll, f._b) && d3.geoContains(f, ll)) return f;
  return null;
}
function drawStates(cc, topo, edge) {
  const it = S.cur, mark = {};
  if (it && it.type === 'state') {
    if (S.phase === 'reveal') { mark[it.name] = COL.good; if (S.hitName && S.hitName !== it.name) mark[S.hitName] = COL.bad; }
    else if (S.kind === 'name') mark[it.name] = COL.accent;
  }
  for (const f of st[cc].feats) {
    const c = mark[f.properties.n];
    ctx.beginPath(); path(f);
    if (c) { ctx.globalAlpha = topo ? .62 : .92; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1; }
    if (set.hard && !c) continue;
    ctx.lineWidth = edge + 1.2; ctx.strokeStyle = 'rgba(10,16,26,.32)'; ctx.stroke();
    ctx.lineWidth = Math.max(0.8, edge * 0.9); ctx.strokeStyle = c ? '#fff' : topo ? 'rgba(255,255,255,.8)' : 'rgba(84,62,36,.8)'; ctx.stroke();
  }
}

// ---------- Globe games: Mystery country and Border run ----------
let adj = null;                        // country -> the countries it shares a land border with
function buildAdj(world) {
  const gs = world.objects.countries.geometries, nb = topojson.neighbors(gs), ok = a => infoByAtlas[a] && !infoByAtlas[a].tiny;
  adj = {};
  gs.forEach((g, i) => { const a = g.properties.name; if (ok(a)) adj[a] = nb[i].map(j => gs[j].properties.name).filter(ok); });
}
function seeded(str) {                 // the same text always gives the same sequence, so a daily game matches on every phone
  let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const miniToday = () => { const m = load('gtt-mini', {}); return m && m.date === today() ? m : {date: today()}; };
function heat(km) {                    // pale for far away, deep red for close
  const stops = [[253, 236, 200], [250, 190, 90], [240, 120, 50], [205, 40, 40]], x = clamp(1 - km / 9000, 0, 1) * 3, i = Math.min(2, Math.floor(x)), f = x - i;
  return `rgb(${stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f)).join(',')})`;
}
export function startMystery(random) {
  if (!hi || !adj) return toast('Still loading the map. Try again in a moment.');
  const daily = !random && !miniToday().mystery, big = countries.filter(c => !c.tiny), r = daily ? seeded('mystery' + today()) : Math.random;
  startSession('mystery', [big[Math.floor(r() * big.length)]], daily ? "Today's mystery" : 'Mystery country', {mini: true, dailyMini: daily, guesses: []});
}
function mysteryTap(ll) {
  const f = countryAt(ll), c = f && infoByAtlas[f.properties.name], t = S.cur;
  if (!c) return toast(f ? 'That one is not in the game. Try a country.' : 'Tap a country to guess.', 1600);
  if (S.guesses.some(g => g.c === c)) return toast(`You already tried ${c.name}.`, 1500);
  fitZoom(c); fitZoom(t);
  const border = adj[c.atlas] && adj[c.atlas].includes(t.atlas), km = c === t ? 0 : d3.geoDistance(c._lab || c.ll, t._lab || t.ll) * KM;
  const prev = S.guesses.length ? S.guesses[S.guesses.length - 1].km : null;
  S.guesses.push({c, km, border, color: c === t ? COL.good : border ? '#a11616' : heat(km)});
  if (c === t) return finishMystery(true);
  ui.mini = {kind: 'mystery', title: `${c.name}: ${border ? 'it borders the answer' : fmt(km) + ' away'}`, note: prev == null ? 'Darker red means closer. Keep guessing.' : km < prev ? 'Warmer.' : 'Colder.', hintUsed: S.hint};
  hudMeta(); emit(); invalidate();
}
function finishMystery(found) {
  const t = S.cur, n = S.guesses.length, pts = found ? clamp(110 - 10 * n - (S.hint ? 10 : 0), 10, 100) : 0;
  S.phase = 'reveal'; S.pts = pts; S.total = pts; S.km = 0;
  S.rows = S.guesses.map((g, i) => ({name: `${i + 1}. ${g.c.name}`, detail: g.c === t ? 'the answer' : g.border ? 'borders it' : fmt(g.km), pts: '', tier: ''}));
  S.verdictText = found ? `Found in ${n} guess${n === 1 ? '' : 'es'}.` : `It was ${t.name}.`;
  const sq = S.guesses.map(g => g.c === t ? '🟩' : g.border || g.km < 1500 ? '🟥' : g.km < 4000 ? '🟧' : '🟨').join('');
  S.share = found ? `Carty G mystery country${S.dailyMini ? ' ' + today() : ''}: found in ${n} ${sq}\n${LIVE_URL}` : null;
  if (found && S.dailyMini) { const m = miniToday(); m.mystery = n; save('gtt-mini', m); }
  ui.res = {key: (ui.res ? ui.res.key : 0) + 1, story: null, pts, tier: tierOf(pts), title: found ? `${t.name}!` : `It was ${t.name}`, cheer: found ? (n <= 3 ? 'Detective work.' : n <= 7 ? 'Nicely narrowed down.' : 'Got there in the end.') : 'It was hiding in plain sight.',
    sub: `${n} guess${n === 1 ? '' : 'es'}` + (t.cap ? ` · capital ${t.cap}` : ''), fact: '', next: 'Results', peak: found && n <= 4};
  ui.res.photos = photosFor(t);
  hudMeta(); show('res'); emit();
  reveal = {t0: performance.now(), dur: 900}; fly(t.ll, clamp(fitZoom(t), 1.6, 4)); if (S.cur === t) closeUp(t, 1700);
}
function bfs(from) { const d = {[from]: 0}, q = [from]; for (let i = 0; i < q.length; i++) for (const n of adj[q[i]] || []) if (!(n in d)) { d[n] = d[q[i]] + 1; q.push(n); } return d; }
function shortest(from, to) {
  const prev = {[from]: null}, q = [from];
  for (let i = 0; i < q.length && !(to in prev); i++) for (const n of adj[q[i]] || []) if (!(n in prev)) { prev[n] = q[i]; q.push(n); }
  const p = []; for (let x = to; x != null; x = prev[x]) p.unshift(x); return p;
}
export function startRun(random) {
  if (!hi || !adj) return toast('Still loading the map. Try again in a moment.');
  const daily = !random && !miniToday().run, r = daily ? seeded('run' + today()) : Math.random, names = Object.keys(adj).filter(a => adj[a].length).sort();
  let from = null, to = null, best = 0;
  for (let i = 0; i < 300 && !to; i++) {
    from = names[Math.floor(r() * names.length)];
    const d = bfs(from), far = Object.keys(d).filter(k => d[k] >= 3 && d[k] <= 6).sort();
    if (far.length) { to = far[Math.floor(r() * far.length)]; best = d[to]; }
  }
  if (!to) return toast('Could not set up a run. Try again.');
  startSession('run', [infoByAtlas[to]], daily ? "Today's border run" : 'Border run', {mini: true, dailyMini: daily, from: infoByAtlas[from], chain: [infoByAtlas[from]], best});
}
function runTap(ll) {
  const f = countryAt(ll), c = f && infoByAtlas[f.properties.name], last = S.chain[S.chain.length - 1];
  if (!c || c.tiny) return toast('Tap a country next to your route.', 1500);
  if (c === last) return;
  if (S.chain.includes(c)) return toast(`${c.name} is already on your route.`, 1500);
  if (!adj[last.atlas] || !adj[last.atlas].includes(c.atlas)) return toast(`${c.name} does not border ${last.name}.`, 1800);
  S.chain.push(c);
  if (c === S.cur) return finishRun(true);
  const steps = S.chain.length - 1;
  ui.mini = {kind: 'run', title: `Now in ${c.name}`, note: `${steps} tap${steps === 1 ? '' : 's'} so far. Heading for ${S.cur.name}; the shortest route is ${S.best}.`, canUndo: true};
  hudMeta(); emit(); invalidate();
}
function finishRun(done) {
  const t = S.cur, steps = S.chain.length - 1, pts = done ? clamp(100 - 15 * (steps - S.best), 20, 100) : 0;
  if (!done) S.path = shortest(S.from.atlas, t.atlas);
  const route = done ? S.chain.map(c => c.name) : S.path.map(a => infoByAtlas[a].name);
  S.phase = 'reveal'; S.pts = pts; S.total = pts; S.km = 0;
  S.rows = route.map((n, i) => ({name: `${i === 0 ? 'Start' : i}. ${n}`.replace('Start. ', 'Start: '), detail: '', pts: '', tier: ''}));
  S.verdictText = done ? (steps === S.best ? `The shortest route: ${steps} taps.` : `${steps} taps. The shortest route is ${S.best}.`) : `A shortest route takes ${S.best} taps.`;
  S.share = done ? `Carty G border run${S.dailyMini ? ' ' + today() : ''}: ${S.from.name} to ${t.name} in ${steps} (best ${S.best}).\n${LIVE_URL}` : null;
  if (done && S.dailyMini) { const m = miniToday(); m.run = steps; save('gtt-mini', m); }
  ui.res = {key: (ui.res ? ui.res.key : 0) + 1, story: null, pts, tier: tierOf(pts), title: done ? (steps === S.best ? 'Perfect route!' : `Made it in ${steps}`) : 'Route revealed',
    cheer: done ? (steps === S.best ? 'No shorter way exists.' : `The shortest is ${S.best}.`) : 'Borders are sneaky.', sub: route.join(' → '), fact: '', next: 'Results', peak: done && steps === S.best};
  hudMeta(); show('res'); emit();
  reveal = {t0: performance.now(), dur: 900}; invalidate();
}
export function miniHint() {
  if (!S || S.kind !== 'mystery' || S.phase !== 'ask' || S.hint) return;
  S.hint = true; ui.mini = Object.assign({}, ui.mini, {hintUsed: true}); emit();
  toast(`It's in ${REGION[S.cur.region]}. That costs you 10 points.`, 3200);
}
export function miniUndo() {
  if (!S || S.kind !== 'run' || S.phase !== 'ask' || S.chain.length < 2) return;
  S.chain.pop(); const last = S.chain[S.chain.length - 1];
  ui.mini = {kind: 'run', title: S.chain.length === 1 ? `Start: ${last.name}` : `Back in ${last.name}`, note: `Tap a country that borders it. The shortest route is ${S.best}.`, canUndo: S.chain.length > 1};
  hudMeta(); emit(); invalidate();
}
export function miniGiveUp() { if (!S || S.phase !== 'ask') return; if (S.kind === 'mystery') finishMystery(false); else if (S.kind === 'run') finishRun(false); }
function summaryMini() {
  ui.summary = {kind: 'solo', eyebrow: S.label, total: S.pts, max: 100, pct: S.pts / 100, verdict: S.verdictText, nudge: S.dailyMini && S.pts ? 'A new one lands tomorrow.' : '', board: null, rows: S.rows,
    canRetry: false, canAgain: true, againLabel: 'Play another', celebrate: S.pts >= 70, share: S.share};
  emit();
}

// ---------- Boot and mounting ----------
export { set, SMS, CATS, REGION, VERSION, setTopo, COUNTRY_SETS, UNIT, TONES, isStateCat };
function loadFine() {                  // close-up outlines are fetched the first time someone zooms in
  fineAsked = true;
  fetch(world10Url).then(r => r.json()).then(w => { fine = prep(w); invalidate(); }).catch(() => {});
  fetch(lakes10Url).then(r => r.json()).then(t => { lakeHi = prepLakes(t); invalidate(); }).catch(() => {});
}
export function zoomBy(f) { cancelClose(); fly([-rot[0], -rot[1]], zoom * f, 250); }
export function mount(canvas, glCanvas, stage) {
  cv = canvas; glc = glCanvas; stageEl = stage; ctx = cv.getContext('2d'); path = d3.geoPath(proj, ctx);
  bindPointer();
  new ResizeObserver(resize).observe(stage);
  if (set.topo) initTerrain();
  resize();
}
export function boot() {
  try { const q = new URLSearchParams(location.search).get('c'); if (q) incoming = decodeCh(q); } catch (e) {}
  if (incoming && !chRes[chKey(incoming)]) { const top = [...incoming.board].sort((a, b) => b.total - a.total)[0]; ui.landing = {label: catLabel(incoming.cat, incoming.reg), n: incoming.n, by: top ? top.name : '', beat: top ? top.total : null, max: incoming.n * 100}; }
  if (!incoming) { const pd = load('gtt-pending', null); if (pd && pd.seed >= 0 && CATS[pd.cat]) incoming = pd; }
  fetch(world110Url).then(r => r.json()).then(w => {
    lo = prep(w); ui.loading = false; emit(); resize();
    fetch(lakes50Url).then(r => r.json()).then(t => { lakeLo = prepLakes(t); invalidate(); }).catch(() => {});
    setTimeout(() => fetch(photosUrl).then(r => r.json()).then(p => { photos = p; }).catch(() => {}), 600);
    return fetch(world50Url).then(r => r.json()).then(w2 => { hi = prep(w2); buildAdj(w2); emit(); invalidate(); });
  }).catch(() => { if (!lo) { ui.loadError = true; emit(); } });
  addEventListener('keydown', e => {
    if (e.key !== 'Enter' || (e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) return;
    if (ui.story) return;
    if (S && S.phase === 'reveal' && !ui.summary) nextRound(); else if (S && S.phase === 'ask' && S.tap) lockIn();
  });
}
// test and debugging hooks
window.__carty = {get S() { return S; }, set, scoreFor: km => scoreFor(km), get st() { return !!st; }, get adj() { return adj; }, info: n => infoByAtlas[n] && {name: infoByAtlas[n].name, ll: infoByAtlas[n].ll}, ui, get gl() { return !!gl; }, get glReady() { return glReady; }, get glHidden() { return glc ? glc.hidden : true; }, get incoming() { return incoming; }, get fine() { return !!fine; }, get photos() { return photos ? Object.keys(photos).length : 0; }, get zoom() { return zoom; }, get closeAt() { return closeAt; }, get closing() { return !!closeT; }, get lakes() { return {lo: lakeLo ? lakeLo.length : 0, hi: lakeHi ? lakeHi.length : 0, shown: lakesShown}; }, get detail() { return detShown ? {level: detPlan && detPlan.z, tiles: detShown[4]} : null; }, renderMs(m) { const a = performance.now(); for (let i = 0; i < 5; i++) render(a, m); return (performance.now() - a) / 5; }, setView(lon, lat, z) { rot = [-lon, -lat, 0]; zoom = z; invalidate(); }};
