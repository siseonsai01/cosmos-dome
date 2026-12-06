import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/addons/RoomEnvironment.js';
import { ARTWORKS, renderArtwork } from './artworks.js';
import { THEMES, DEFAULT_THEME } from './themes.js';

const $ = (id) => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const N = ARTWORKS.length;

// 전시실 크기 (미터)
const HW = 20, HD = 12, HH = 6;   // 반너비(x), 반깊이(z), 높이
const SKY_R = 5.5;                 // 천장 가운데 돔 창 반지름
const ART_Y = 2.1;
const SPEED = 3.4, R_ME = 0.35;

// ---------- 작품 그림 ----------
const canvases = [];
async function prepareArt() {
  for (let i = 0; i < N; i++) {
    $('status').textContent = `작품을 거는 중 (${i + 1}/${N}) · ${ARTWORKS[i].title}`;
    $('barI').style.width = `${((i + 1) / N) * 90}%`;
    try { canvases[i] = await renderArtwork(ARTWORKS[i], i); }
    catch { const c = document.createElement('canvas'); c.width = c.height = 8; canvases[i] = c; }
    await new Promise((r) => setTimeout(r, 0));
  }
}

function buildCatalogue() {
  $('grid').innerHTML = ARTWORKS.map(() => '<button class="card"><div class="im"></div><b></b><span></span><p></p></button>').join('');
  [...$('grid').children].forEach((el, i) => {
    const a = ARTWORKS[i], src = canvases[i], s = 480 / Math.max(src.width, src.height);
    const t = document.createElement('canvas');
    t.width = Math.round(src.width * s); t.height = Math.round(src.height * s);
    t.getContext('2d').drawImage(src, 0, 0, t.width, t.height);
    el.querySelector('.im').append(t);
    el.querySelector('b').textContent = a.title;
    el.querySelector('span').textContent = `${String(i + 1).padStart(2, '0')} · ${a.year} · ${a.medium}`;
    el.querySelector('p').textContent = a.desc;
    el.addEventListener('click', () => { if (!ready) return; closeCatalogue(); goToArt(i); });
  });
}

// ---------- 디자인 (UI 색) ----------
let themeKey = DEFAULT_THEME;
try { const k = localStorage.getItem('cosmos-look'); if (k && THEMES[k]) themeKey = k; } catch {}

function buildThemePickers() {
  const keys = Object.keys(THEMES);
  $('looks').innerHTML = keys.map((k) => `<button class="look" data-k="${k}"><i></i><span></span></button>`).join('');
  [...$('looks').children].forEach((b) => {
    b.querySelector('i').style.background = THEMES[b.dataset.k].swatch;
    b.querySelector('span').textContent = THEMES[b.dataset.k].name;
    b.onclick = () => setTheme(b.dataset.k);
  });
  $('look').innerHTML = keys.map((k) => `<option value="${k}"></option>`).join('');
  [...$('look').options].forEach((o) => { o.textContent = `디자인 · ${THEMES[o.value].name}`; });
  $('look').onchange = () => setTheme($('look').value);
}

function setUiTheme(t) {
  const r = document.documentElement.style;
  r.setProperty('--bg', t.ui.bg); r.setProperty('--ink', t.ui.ink); r.setProperty('--dim', t.ui.dim);
  r.setProperty('--line', t.ui.line); r.setProperty('--glass', t.ui.glass); r.setProperty('--acc', t.ui.acc);
  r.setProperty('color-scheme', t.ui.scheme);
  document.body.style.background = t.ui.bg;
}

function setTheme(k) {
  themeKey = k;
  try { localStorage.setItem('cosmos-look', k); } catch {}
  const t = THEMES[k];
  setUiTheme(t);
  if ($('looks')) [...$('looks').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
  $('look').value = k;
  if (ready) applyScene(t);
}

// ---------- 3D ----------
let renderer = null;
try { renderer = new THREE.WebGLRenderer({ canvas: $('stage'), antialias: true }); } catch { renderer = null; }
let ready = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 120);
const M = {};                 // 디자인이 바뀌면 색을 바꿀 재질들
const arts = [];              // { g, n, right, center, yaw, w, h }
const pickArts = [];
const blockers = [];          // 부딪히는 원: { x, z, r }
let floor, dome, centerpiece, avatar, sculptMats = [];

const tex = (c, rep) => {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
};
const rnd0 = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x6D2B79F5 | 0) >>> 0) / 4294967296;

function radial(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return tex(c);
}

const floorCache = {};
function floorTexture(f) {
  const key = f.kind + f.base;
  if (floorCache[key]) return floorCache[key];
  const s = 1024, c = document.createElement('canvas'); c.width = c.height = s;
  const x = c.getContext('2d'), rnd = rnd0(77);
  x.fillStyle = f.base; x.fillRect(0, 0, s, s);
  const light = 'rgba(255,255,255,', darkc = 'rgba(0,0,0,';
  const blot = f.kind === 'concrete' ? 0.06 : f.kind === 'dark' ? 0.04 : 0.03;
  for (let i = 0; i < 900; i++) {
    const r = 10 + rnd() * 90, px = rnd() * s, py = rnd() * s;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, (rnd() < 0.5 ? light : darkc) + blot * rnd() + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  for (let i = 0; i < 20000; i++) { x.fillStyle = (rnd() < 0.5 ? light : darkc) + (0.05 * rnd()) + ')'; x.fillRect(rnd() * s, rnd() * s, 2, 2); }
  if (f.kind === 'marble') {
    x.lineWidth = 1.5;
    for (let v = 0; v < 14; v++) {
      x.strokeStyle = `rgba(90,80,70,${0.08 + rnd() * 0.12})`; x.beginPath();
      let px = rnd() * s, py = 0; x.moveTo(px, py);
      while (py < s) { px += (rnd() - 0.5) * 60; py += 30 + rnd() * 40; x.lineTo(px, py); }
      x.stroke();
    }
  }
  const seams = { concrete: 2, sand: 0, dark: 2, tiles: 4, marble: 2 }[f.kind];
  x.strokeStyle = f.kind === 'dark' ? 'rgba(255,255,255,0.06)' : f.kind === 'tiles' ? 'rgba(150,120,200,0.25)' : f.kind === 'marble' ? 'rgba(150,120,70,0.35)' : 'rgba(0,0,0,0.18)';
  x.lineWidth = 3;
  for (let k = 0; k < seams; k++) {
    const p = (k / seams) * s; x.beginPath(); x.moveTo(p, 0); x.lineTo(p, s); x.moveTo(0, p); x.lineTo(s, p); x.stroke();
  }
  return (floorCache[key] = tex(c, [5, 3]));
}

function ceilingTexture(line) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = line; x.lineWidth = 4;
  x.strokeRect(0, 0, 256, 256);
  x.lineWidth = 1.5; x.beginPath(); x.moveTo(128, 0); x.lineTo(128, 256); x.moveTo(0, 128); x.lineTo(256, 128); x.stroke();
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 0.5);
  return t;
}

function plaqueTexture(i) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const x = c.getContext('2d'), a = ARTWORKS[i];
  x.fillStyle = '#fbfbf9'; x.fillRect(0, 0, 512, 160);
  x.fillStyle = '#c42a2f'; x.font = '700 26px "Noto Sans KR", sans-serif';
  x.fillText(String(i + 1).padStart(2, '0'), 26, 48);
  x.fillStyle = '#141414'; x.font = '700 36px "Gowun Batang", serif';
  x.fillText(a.title, 26, 96, 460);
  x.fillStyle = '#5c5c5c'; x.font = '400 24px "Noto Sans KR", sans-serif';
  x.fillText([a.artist, a.year, a.medium].filter(Boolean).join(' · '), 26, 136, 460);
  return tex(c);
}

function skyMaterial() {
  const v3 = () => ({ value: new THREE.Vector3() });
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uTop: v3(), uHor: v3(), uCloud: v3(), uLine: v3(), uStar: v3(), uAmt: v3(), uGlow: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec3 vDir; uniform float uTime, uGlow; uniform vec3 uTop, uHor, uCloud, uLine, uStar, uAmt;
      float h(vec3 p){ p = fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fbm(vec3 p){ float v=0.0,a=0.5; for(int k=0;k<5;k++){ v+=a*n(p); p*=2.03; a*=0.5; } return v; }
      void main(){
        float a = uTime*0.01; vec3 d = normalize(vDir);
        d = vec3(cos(a)*d.x+sin(a)*d.z, d.y, -sin(a)*d.x+cos(a)*d.z);
        float up = clamp(d.y,0.0,1.0);
        vec3 col = mix(uHor, uTop, smoothstep(0.0,0.75,up));
        float c = smoothstep(0.5,0.85,fbm(d*vec3(3.0,6.0,3.0)+vec3(uTime*0.02,0.0,0.0)));
        col = mix(col, uCloud, c*uAmt.x);
        float PI = 3.14159265, lat = asin(clamp(d.y,-1.0,1.0)), lon = atan(d.x,d.z);
        float l1 = abs(fract(lon/(PI/6.0)+0.5)-0.5)*(PI/6.0)*cos(lat);
        float l2 = abs(fract(lat/(PI/12.0)+0.5)-0.5)*(PI/12.0);
        float grid = smoothstep(0.006,0.0,l1)*smoothstep(0.97,0.6,up) + smoothstep(0.005,0.0,l2);
        col = mix(col, uLine, clamp(grid,0.0,1.0)*uAmt.y);
        for(int L=0; L<2; L++){
          float sc = 40.0 + float(L)*35.0;
          vec3 cell = floor(d*sc); vec3 fp = fract(d*sc)-0.5;
          float r = h(cell+float(L)*7.1);
          if(r > 0.965){
            vec3 off = vec3(h(cell+1.3),h(cell+2.7),h(cell+4.1))-0.5;
            float s = smoothstep(0.16,0.0,length(fp-off*0.6))*(0.7+0.3*sin(uTime*(1.0+r*3.0)+r*80.0));
            col = uGlow > 0.5 ? col + uStar*s*uAmt.z : mix(col, uStar, clamp(s,0.0,1.0)*uAmt.z);
          }
        }
        gl_FragColor = vec4(col,1.0);
      }`,
  });
}

// ---------- 관람객 (단순한 사람 모형) ----------
function makeAvatar() {
  const g = new THREE.Group();
  const std = (c, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const skin = std(0xd9a988, 0.6), shirt = std(0xc7cbd1), pants = std(0x2b2f36), shoe = std(0x141414, 0.5), hair = std(0x1d1a18, 0.8);
  const add = (geo, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const limb = (x, y, len, rad, mat, end, endMat) => {
    const p = new THREE.Group(); p.position.set(x, y, 0); g.add(p);
    add(new THREE.CapsuleGeometry(rad, len, 4, 10), mat, 0, -len / 2 - rad * 0.5, 0, p);
    add(end, endMat, 0, -len - rad * 1.6, endMat === shoe ? -0.05 : 0, p);
    return p;
  };
  g.userData.legs = [
    limb(-0.11, 0.95, 0.7, 0.08, pants, new THREE.BoxGeometry(0.13, 0.08, 0.28), shoe),
    limb(0.11, 0.95, 0.7, 0.08, pants, new THREE.BoxGeometry(0.13, 0.08, 0.28), shoe),
  ];
  const torso = add(new THREE.CapsuleGeometry(0.2, 0.42, 4, 12), shirt, 0, 1.32, 0); torso.scale.set(1.15, 1, 0.72);
  g.userData.arms = [
    limb(-0.29, 1.56, 0.52, 0.06, shirt, new THREE.SphereGeometry(0.06, 10, 8), skin),
    limb(0.29, 1.56, 0.52, 0.06, shirt, new THREE.SphereGeometry(0.06, 10, 8), skin),
  ];
  add(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 10), skin, 0, 1.66, 0);
  add(new THREE.SphereGeometry(0.125, 20, 16), skin, 0, 1.82, 0).scale.set(0.95, 1.08, 1);
  add(new THREE.SphereGeometry(0.135, 20, 12, 0, Math.PI * 2, 0, Math.PI / 1.9), hair, 0, 1.85, 0.015).scale.set(1, 1, 1.06);
  g.userData.phase = 0; g.userData.amt = 0;
  return g;
}

// ---------- 전시실 짓기 ----------
function wallSlots() {
  // 벽 길이에 맞춰 작품 수를 나눔 (북 → 동 → 남 → 서, 시계 방향)
  const long = Math.max(0, Math.round((N * 40) / 128));
  const short = Math.max(0, Math.floor((N - 2 * long) / 2));
  const extra = N - 2 * long - 2 * short;
  const counts = [long + (extra > 0 ? 1 : 0), short, long + (extra > 1 ? 1 : 0), short];
  const walls = [
    { n: [0, 1], len: 2 * HW, at: (u) => [-HW + u, -HD] },
    { n: [-1, 0], len: 2 * HD, at: (u) => [HW, -HD + u] },
    { n: [0, -1], len: 2 * HW, at: (u) => [HW - u, HD] },
    { n: [1, 0], len: 2 * HD, at: (u) => [-HW, HD - u] },
  ];
  const out = [];
  walls.forEach((w, k) => { for (let j = 0; j < counts[k]; j++) out.push({ n: w.n, p: w.at((w.len * (j + 0.5)) / counts[k]) }); });
  return out;
}

function buildScene() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  M.hemi = new THREE.HemisphereLight(0xffffff, 0xcccccc, 1); scene.add(M.hemi);
  M.sun = new THREE.DirectionalLight(0xffffff, 2);
  M.sun.position.set(7, 22, 5); M.sun.castShadow = true;
  const sc = M.sun.shadow.camera; sc.left = -HW - 2; sc.right = HW + 2; sc.top = HD + 2; sc.bottom = -HD - 2; sc.near = 1; sc.far = 60;
  M.sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048); M.sun.shadow.bias = -0.0005; M.sun.shadow.normalBias = 0.03;
  scene.add(M.sun);

  // 바닥
  M.floor = new THREE.MeshStandardMaterial({ roughness: 0.35 });
  floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * HW, 2 * HD), M.floor);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // 벽 네 면
  M.wall = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  [[0, -HD, 0, 2 * HW], [HW, 0, -Math.PI / 2, 2 * HD], [0, HD, Math.PI, 2 * HW], [-HW, 0, Math.PI / 2, 2 * HD]].forEach(([x, z, ry, len]) => {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(len, HH), M.wall);
    w.position.set(x, HH / 2, z); w.rotation.y = ry; w.receiveShadow = true; scene.add(w);
  });

  // 천장 (가운데 둥근 구멍) + 돔 창
  const shape = new THREE.Shape();
  shape.moveTo(-HW, -HD); shape.lineTo(HW, -HD); shape.lineTo(HW, HD); shape.lineTo(-HW, HD); shape.lineTo(-HW, -HD);
  const hole = new THREE.Path(); hole.absarc(0, 0, SKY_R, 0, Math.PI * 2, true); shape.holes.push(hole);
  M.ceiling = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  const ceil = new THREE.Mesh(new THREE.ShapeGeometry(shape, 64), M.ceiling);
  ceil.rotation.x = Math.PI / 2; ceil.position.y = HH; scene.add(ceil);
  dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), skyMaterial());
  dome.position.y = HH; scene.add(dome);
  M.fixture = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.6 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(SKY_R, 0.08, 8, 128), M.fixture);
  rim.rotation.x = Math.PI / 2; rim.position.y = HH; scene.add(rim);

  // 천장 조명 줄
  const lampGeo = new THREE.CylinderGeometry(0.09, 0.12, 0.3, 12);
  M.lampGlow = new THREE.MeshBasicMaterial({ color: 0xfff6e6 });
  const glowGeo = new THREE.CircleGeometry(0.1, 16);
  const lamp = (x, z) => {
    const l = new THREE.Mesh(lampGeo, M.fixture); l.position.set(x, HH - 0.25, z); scene.add(l);
    const gl = new THREE.Mesh(glowGeo, M.lampGlow); gl.rotation.x = Math.PI / 2; gl.position.set(0, -0.151, 0); l.add(gl);
  };
  for (let x = -17.5; x <= 17.5; x += 5) { lamp(x, -HD + 2.2); lamp(x, HD - 2.2); }
  for (let z = -7.5; z <= 7.5; z += 5) { lamp(-HW + 2.2, z); lamp(HW - 2.2, z); }

  // 기둥
  M.pillar = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  const pg = new THREE.BoxGeometry(1, HH, 1);
  for (const x of [-12, -4, 4, 12]) for (const z of [-5.5, 5.5]) {
    const p = new THREE.Mesh(pg, M.pillar); p.position.set(x, HH / 2, z); p.castShadow = p.receiveShadow = true; scene.add(p);
    blockers.push({ x, z, r: 0.78 });
  }

  // 작품 걸기
  M.frame = new THREE.MeshStandardMaterial({ roughness: 0.35 });
  M.halo = new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(255,255,255,1)'], [0.45, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false });
  const shade = new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(0,0,0,0.35)'], [0.55, 'rgba(0,0,0,0.1)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false });
  wallSlots().forEach((slot, i) => {
    const src = canvases[i], asp = src.width / src.height;
    let h = 2.2, w = h * asp; if (w > 3.0) { w = 3.0; h = w / asp; }
    const g = new THREE.Group();
    const n = new THREE.Vector3(slot.n[0], 0, slot.n[1]);
    g.position.set(slot.p[0] + n.x * 0.02, ART_Y, slot.p[1] + n.z * 0.02);
    g.lookAt(g.position.clone().add(n));
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(w * 2.4, h * 2.2), M.halo); halo.position.set(0, 0.3, 0.005); g.add(halo);
    const drop = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.2, h * 1.2), shade); drop.position.set(0.05, -0.08, 0.01); g.add(drop);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.06), M.frame); frame.position.z = 0.05; g.add(frame);
    const t = tex(src); t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    art.position.z = 0.081; g.add(art);
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.2), new THREE.MeshBasicMaterial({ map: plaqueTexture(i), toneMapped: false }));
    plaque.position.set(w / 2 + 0.55, -0.55, 0.02); g.add(plaque);
    scene.add(g);
    art.userData.index = frame.userData.index = i;
    pickArts.push(art, frame);
    const right = new THREE.Vector3().crossVectors(n.clone().negate(), new THREE.Vector3(0, 1, 0));
    arts.push({ g, n, right, center: g.position.clone(), yaw: Math.atan2(-n.x, n.z), w, h });
  });

  // 조각과 받침대
  M.plinth = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  sculptMats = [0, 1, 2, 3, 4].map(() => new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.35 }));
  const plinth = (x, z, w, hgt) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(w, hgt, w), M.plinth); p.position.set(x, hgt / 2, z); p.castShadow = p.receiveShadow = true; scene.add(p);
    blockers.push({ x, z, r: w * 0.72 });
  };
  const piece = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; scene.add(m); return m; };
  plinth(0, 0, 1.8, 0.9);
  centerpiece = piece(new THREE.TorusKnotGeometry(0.75, 0.24, 200, 28), sculptMats[0], 0, 2.15, 0);
  plinth(-16, 0, 1.0, 1.0);
  [[0.42, 1.42], [0.32, 2.12], [0.22, 2.6]].forEach(([r, y]) => piece(new THREE.SphereGeometry(r, 32, 16), sculptMats[1], -16, y, 0));
  plinth(-8, 0, 1.0, 1.0);
  const ico = piece(new THREE.IcosahedronGeometry(0.65, 0), sculptMats[2], -8, 1.75, 0); ico.rotation.set(0.4, 0.3, 0);
  plinth(8, 0, 1.0, 1.0);
  const ring = piece(new THREE.TorusGeometry(0.62, 0.11, 16, 64), sculptMats[3], 8, 1.73, 0); ring.rotation.y = 0.6;
  piece(new THREE.SphereGeometry(0.2, 24, 12), sculptMats[4], 8, 1.73, 0);
  plinth(16, 0, 1.0, 1.0);
  const tw = new THREE.BoxGeometry(0.42, 1.9, 0.42, 1, 24, 1), pos = tw.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const y = pos.getY(k), a = (y + 0.95) * 1.1, x = pos.getX(k), z = pos.getZ(k);
    pos.setXYZ(k, x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a));
  }
  tw.computeVertexNormals();
  piece(tw, sculptMats[4], 16, 1.95, 0);

  avatar = makeAvatar(); avatar.position.set(0, 0, 8.5); scene.add(avatar);
}

function applyScene(t) {
  scene.background = new THREE.Color(t.bg);
  M.wall.color.setHex(t.wall); M.pillar.color.setHex(t.pillar); M.plinth.color.setHex(t.plinth);
  M.ceiling.color.setHex(t.ceiling); M.ceiling.map = ceilingTexture(t.ceilLine); M.ceiling.needsUpdate = true;
  M.floor.map = floorTexture(t.floor); M.floor.roughness = t.floor.rough; M.floor.needsUpdate = true;
  M.frame.color.setHex(t.frame); M.frame.metalness = t.frameMetal;
  M.fixture.color.setHex(t.fixture);
  M.lampGlow.color.set(t.halo.add ? 0xffd9a8 : 0xfffaf0);
  M.halo.color.set(t.halo.color); M.halo.opacity = t.halo.opacity; M.halo.visible = t.halo.opacity > 0;
  M.halo.blending = t.halo.add ? THREE.AdditiveBlending : THREE.NormalBlending; M.halo.needsUpdate = true;
  sculptMats.forEach((m, k) => m.color.setHex(t.sculpt[k]));
  M.hemi.color.setHex(t.hemi[0]); M.hemi.groundColor.setHex(t.hemi[1]); M.hemi.intensity = t.hemi[2];
  M.sun.color.setHex(t.sun[0]); M.sun.intensity = t.sun[1];
  scene.environmentIntensity = t.env;
  const u = dome.material.uniforms, s = t.sky;
  u.uTop.value.fromArray(s.top); u.uHor.value.fromArray(s.hor); u.uCloud.value.fromArray(s.cloud);
  u.uLine.value.fromArray(s.line); u.uStar.value.fromArray(s.star); u.uAmt.value.set(s.cloudAmt, s.lineAmt, s.starAmt);
  u.uGlow.value = s.glow ? 1 : 0;
}

// ---------- 움직임 ----------
const view = { yaw: 0, pitch: 0.28, dist: 5.2 };
const camPos = new THREE.Vector3(0, 4, 11), camLook = new THREE.Vector3(0, 1.5, 0);
let heading = 0;              // 관람객이 바라보는 방향
let walk = null;              // { x, z, art, last, t }
let focused = -1, entered = false, tourOn = false, tourTimer = 0;
const keys = new Set();
const joy = { x: 0, y: 0 };
const dirXZ = (yaw) => [Math.sin(yaw), -Math.cos(yaw)];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function spotFor(i) {
  const a = arts[i];
  const p = a.center.clone().addScaledVector(a.n, 2.7).addScaledVector(a.right, Math.min(1.5, a.w * 0.5 + 0.4));
  return [p.x, p.z];
}

function showPanel(i) {
  const a = ARTWORKS[i];
  $('pNo').textContent = `${String(i + 1).padStart(2, '0')} / ${N}`;
  $('pTitle').textContent = a.title;
  $('pMeta').textContent = [a.artist, a.year, a.medium].filter(Boolean).join(' · ');
  $('pDesc').textContent = a.desc;
  $('panel').classList.add('on'); $('panel').setAttribute('aria-hidden', 'false');
  document.body.classList.add('focus');
  if (location.hash !== `#work-${i + 1}`) history.replaceState(null, '', `#work-${i + 1}`);
}

function goToArt(i, instant = false) {
  i = ((i % N) + N) % N;
  focused = i; showPanel(i); hideHint();
  const [x, z] = spotFor(i);
  if (instant || reduce) { avatar.position.set(x, 0, z); heading = arts[i].yaw; walk = null; }
  else walk = { x, z, art: i, last: avatar.position.clone(), t: 0 };
}

function unfocus() {
  if (focused < 0) return;
  view.yaw = arts[focused].yaw;
  focused = -1;
  $('panel').classList.remove('on'); $('panel').setAttribute('aria-hidden', 'true');
  document.body.classList.remove('focus');
  if (location.hash.startsWith('#work-')) history.replaceState(null, '', location.pathname + location.search);
}

function setTour(on) {
  tourOn = on; tourTimer = performance.now();
  $('tour').setAttribute('aria-pressed', String(on));
  $('tour').textContent = on ? '자동 관람 멈추기' : '자동 관람';
  if (on) goToArt(focused < 0 ? nearestArt() : focused + 1);
}

function nearestArt() {
  let best = 0, bd = Infinity;
  arts.forEach((a, i) => { const d = a.center.distanceToSquared(avatar.position); if (d < bd) { bd = d; best = i; } });
  return best;
}

function collide(p) {
  p.x = Math.max(-HW + R_ME, Math.min(HW - R_ME, p.x));
  p.z = Math.max(-HD + R_ME, Math.min(HD - R_ME, p.z));
  for (const b of blockers) {
    const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz), min = b.r + R_ME;
    if (d < min && d > 1e-4) { p.x = b.x + (dx / d) * min; p.z = b.z + (dz / d) * min; }
  }
}

function step(dt) {
  const fwd = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - joy.y;
  const turn = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + joy.x;
  let speed = 0;
  if (Math.abs(fwd) > 0.08 || Math.abs(turn) > 0.08) {
    if (walk || focused >= 0) { walk = null; if (tourOn) setTour(false); unfocus(); }
    view.yaw += turn * 1.9 * dt;
    heading = view.yaw;
    const [dx, dz] = dirXZ(view.yaw), f = Math.max(-1, Math.min(1, fwd));
    avatar.position.x += dx * f * SPEED * dt; avatar.position.z += dz * f * SPEED * dt;
    speed = Math.abs(f);
  } else if (walk) {
    const dx = walk.x - avatar.position.x, dz = walk.z - avatar.position.z, d = Math.hypot(dx, dz);
    if (d < 0.12) {
      if (walk.art != null) heading = arts[walk.art].yaw;
      walk = null;
    } else {
      heading = Math.atan2(dx, -dz);
      const s = Math.min(d, SPEED * dt);
      avatar.position.x += (dx / d) * s; avatar.position.z += (dz / d) * s;
      speed = 1;
      if (walk.art == null) view.yaw += wrap(heading - view.yaw) * Math.min(1, dt * 1.5);
      walk.t += dt;
      if (walk.t > 0.6) { if (walk.last.distanceTo(avatar.position) < 0.15) walk = null; else { walk.last.copy(avatar.position); walk.t = 0; } }
    }
  }
  collide(avatar.position);

  // 몸 돌리기와 걷는 동작
  const cur = -avatar.rotation.y;
  avatar.rotation.y = -(cur + wrap(heading - cur) * Math.min(1, dt * 10));
  const u = avatar.userData;
  u.amt += ((speed > 0 ? 1 : 0) - u.amt) * Math.min(1, dt * 8);
  u.phase += dt * 7.5 * (speed > 0 ? 1 : 0.3);
  const sw = Math.sin(u.phase) * 0.6 * u.amt;
  u.legs[0].rotation.x = sw; u.legs[1].rotation.x = -sw;
  u.arms[0].rotation.x = -sw * 0.8; u.arms[1].rotation.x = sw * 0.8;
}

function placeCamera(dt, t) {
  const k = reduce ? 1 : 1 - Math.exp(-dt * 5);
  const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  if (!entered) {
    const a = t * 0.06;
    wantPos.set(Math.sin(a) * 13, 3.6, Math.cos(a) * 7.5); wantLook.set(0, 2.2, 0);
  } else if (focused >= 0 && !walk) {
    const a = arts[focused];
    wantLook.copy(a.center);
    if (innerWidth > 600) wantLook.addScaledVector(a.right, Math.min(1.1, a.w * 0.35));
    else wantLook.y -= 0.6;
    wantPos.copy(a.center).addScaledVector(a.n, 5.0); wantPos.y = 2.3;
  } else {
    wantLook.set(avatar.position.x, 1.5, avatar.position.z);
    const [dx, dz] = dirXZ(view.yaw), cp = Math.cos(view.pitch);
    wantPos.set(wantLook.x - dx * view.dist * cp, wantLook.y + Math.sin(view.pitch) * view.dist, wantLook.z - dz * view.dist * cp);
  }
  wantPos.x = Math.max(-HW + 0.4, Math.min(HW - 0.4, wantPos.x));
  wantPos.z = Math.max(-HD + 0.4, Math.min(HD - 0.4, wantPos.z));
  wantPos.y = Math.max(0.6, Math.min(HH - 0.4, wantPos.y));
  camPos.lerp(wantPos, k); camLook.lerp(wantLook, k);
  camera.position.copy(camPos); camera.lookAt(camLook);
}

// ---------- 입력 ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(cx, cy, list) {
  const r = $('stage').getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(list, false)[0];
}

function bindInput() {
  const st = $('stage'), ptr = { down: false, x: 0, y: 0, moved: 0, id: null };
  st.addEventListener('pointerdown', (e) => { if (!entered) return; Object.assign(ptr, { down: true, x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId }); st.setPointerCapture(e.pointerId); });
  st.addEventListener('pointermove', (e) => {
    if (ptr.down && e.pointerId === ptr.id) {
      const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
      ptr.x = e.clientX; ptr.y = e.clientY; ptr.moved += Math.abs(dx) + Math.abs(dy);
      if (ptr.moved > 6) {
        if (focused >= 0) { if (tourOn) setTour(false); unfocus(); }
        view.yaw -= dx * 0.005; view.pitch = Math.max(0.02, Math.min(1.1, view.pitch + dy * 0.004));
      }
      $('label').style.opacity = 0;
    } else if (entered && e.pointerType === 'mouse') {
      const hit = pick(e.clientX, e.clientY, pickArts), lb = $('label');
      st.style.cursor = hit ? 'pointer' : 'grab';
      if (hit && hit.object.userData.index !== focused) {
        lb.textContent = ARTWORKS[hit.object.userData.index].title;
        lb.style.left = `${e.clientX + 16}px`; lb.style.top = `${e.clientY + 12}px`; lb.style.opacity = 1;
      } else lb.style.opacity = 0;
    }
  });
  st.addEventListener('pointerup', (e) => {
    if (!ptr.down || e.pointerId !== ptr.id) return;
    ptr.down = false;
    if (ptr.moved > 6) return;
    if (tourOn) setTour(false);
    const hit = pick(e.clientX, e.clientY, [...pickArts, floor]);
    if (!hit) return;
    if (hit.object === floor) { unfocus(); walk = { x: hit.point.x, z: hit.point.z, art: null, last: avatar.position.clone(), t: 0 }; hideHint(); }
    else goToArt(hit.object.userData.index);
  });
  st.addEventListener('pointercancel', () => { ptr.down = false; });
  st.addEventListener('wheel', (e) => { e.preventDefault(); view.dist = Math.max(2.5, Math.min(10, view.dist + e.deltaY * 0.005)); }, { passive: false });

  const typing = (e) => /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
  addEventListener('keydown', (e) => {
    if (!entered || typing(e)) return;
    if ($('catalogue').classList.contains('on')) { if (e.key === 'Escape') closeCatalogue(); return; }
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (tourOn) setTour(false); unfocus(); return; }
    if (focused >= 0 && !walk && (k === 'arrowleft' || k === 'arrowright')) {
      e.preventDefault(); if (tourOn) setTour(false); goToArt(focused + (k === 'arrowright' ? 1 : -1)); return;
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { e.preventDefault(); keys.add(k); hideHint(); }
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  // 휴대폰 조이스틱
  const jb = $('joy'), knob = jb.querySelector('i');
  let jid = null;
  const jmove = (e) => {
    const r = jb.getBoundingClientRect(), R = r.width / 2;
    let dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R;
    const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    joy.x = dx * 0.8; joy.y = dy;
    knob.style.transform = `translate(${dx * R * 0.55}px,${dy * R * 0.55}px)`;
  };
  jb.addEventListener('pointerdown', (e) => { jid = e.pointerId; jb.setPointerCapture(jid); jmove(e); hideHint(); });
  jb.addEventListener('pointermove', (e) => { if (e.pointerId === jid) jmove(e); });
  const jend = (e) => { if (e.pointerId !== jid) return; jid = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  jb.addEventListener('pointerup', jend); jb.addEventListener('pointercancel', jend);

  $('close').onclick = () => { if (tourOn) setTour(false); unfocus(); };
  $('prev').onclick = () => { if (tourOn) setTour(false); goToArt(focused - 1); };
  $('next').onclick = () => { if (tourOn) setTour(false); goToArt(focused + 1); };
  $('tour').onclick = () => setTour(!tourOn);
  $('catBtn').onclick = openCatalogue;
  $('catClose').onclick = closeCatalogue;
  addEventListener('hashchange', fromHash);
}

function hideHint() { $('hint').classList.add('off'); }
function openCatalogue() { if (tourOn) setTour(false); $('catalogue').classList.add('on'); $('catClose').focus(); }
function closeCatalogue() { $('catalogue').classList.remove('on'); $('catBtn').focus(); }
function fromHash() {
  const m = /^#work-(\d+)$/.exec(location.hash);
  if (m && +m[1] >= 1 && +m[1] <= N && +m[1] - 1 !== focused) goToArt(+m[1] - 1, true);
  else if (location.hash === '#catalogue') openCatalogue();
}

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}

const clock = new THREE.Clock();
function frame(now) {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  dome.material.uniforms.uTime.value = t;
  if (!reduce) centerpiece.rotation.y = t * 0.25;
  if (entered) step(dt);
  if (tourOn && (walk || focused < 0)) tourTimer = now;
  if (tourOn && now - tourTimer > 7000) { tourTimer = now; goToArt(focused + 1); }
  placeCamera(dt, t);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- 시작 ----------
(async () => {
  if (coarse) document.body.classList.add('coarse');
  buildThemePickers(); setTheme(themeKey);
  await document.fonts.ready.catch(() => {});
  await prepareArt();
  buildCatalogue();
  if (!renderer) {
    $('intro').classList.add('gone'); $('nogl').style.display = 'block'; $('catClose').hidden = true;
    $('catalogue').classList.add('on');
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  buildScene(); ready = true; applyScene(THEMES[themeKey]);
  resize(); addEventListener('resize', resize);
  bindInput();
  requestAnimationFrame(frame);
  $('barI').style.width = '100%';
  $('status').textContent = `작품 ${N}점과 조각 다섯 점이 놓였습니다`;
  const enter = $('enter'); enter.disabled = false;
  enter.onclick = () => {
    entered = true;
    $('intro').classList.add('gone'); $('top').hidden = false; document.body.classList.add('in');
    setTimeout(() => $('intro').remove(), 1100);
    $('hint').textContent = coarse
      ? '왼쪽 아래 조이스틱으로 걷기 · 끌어서 둘러보기 · 작품을 누르면 그 앞으로'
      : 'W·S 또는 ↑↓ 걷기 · A·D 또는 ←→ 돌기 · 끌어서 둘러보기 · 바닥이나 작품을 누르면 그곳으로';
    if (/^#work-\d+$|^#catalogue$/.test(location.hash)) fromHash();
    else { $('hint').classList.remove('off'); setTimeout(hideHint, 9000); }
  };
})();
