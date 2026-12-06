import * as THREE from 'three';
import { RoomEnvironment } from '../vendor/addons/RoomEnvironment.js';
import { ARTWORKS, renderArtwork } from './artworks.js';

const $ = (id) => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const N = ARTWORKS.length;
// 작가 · 연도 · 재료 · 크기 중 적힌 것만 한 줄로
const metaOf = (a) => [a.artist, a.year, a.medium, a.size].filter(Boolean).join(' · ');
const WALL_R = 11.5;         // 작품이 걸리는 둥근 벽 반지름
const DOME_R = 26;         // 돔 반지름
const EYE = 1.6;           // 눈높이
const ART_Y = 2.2;        // 작품 중심 높이

// ---------- 작품 그림 준비 (목록과 3D가 같이 씀) ----------
const canvases = [];
async function prepareArt() {
  for (let i = 0; i < N; i++) {
    $('status').textContent = `작품을 거는 중 (${i + 1}/${N}) · ${ARTWORKS[i].title}`;
    $('barI').style.width = `${((i + 1) / N) * 90}%`;
    try { canvases[i] = await renderArtwork(ARTWORKS[i], i); }
    catch { const c = document.createElement('canvas'); c.width = c.height = 8; canvases[i] = c; }
    await new Promise((r) => setTimeout(r, 0)); // 화면이 멈추지 않게 한 점씩
  }
}

function buildCatalogue() {
  $('grid').innerHTML = ARTWORKS.map((a, i) =>
    `<button class="card" data-i="${i}"><div class="im"></div><b></b><span></span><p></p></button>`).join('');
  [...$('grid').children].forEach((el, i) => {
    const a = ARTWORKS[i];
    const thumb = document.createElement('canvas');
    const src = canvases[i], s = 480 / Math.max(src.width, src.height);
    thumb.width = Math.round(src.width * s); thumb.height = Math.round(src.height * s);
    thumb.getContext('2d').drawImage(src, 0, 0, thumb.width, thumb.height);
    el.querySelector('.im').append(thumb);
    el.querySelector('b').textContent = a.title;
    el.querySelector('span').textContent = `${String(i + 1).padStart(2, '0')} · ${metaOf(a)}`;
    el.querySelector('p').textContent = a.desc;
    el.addEventListener('click', () => { if (!renderer || !artMeshes.length) { openViewer(i); return; } closeCatalogue(); focusArt(i); });
  });
}

// ---------- 3D 전시실 ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('stage'), antialias: true });
} catch { renderer = null; }

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf6e3cc);
scene.fog = new THREE.Fog(0xf3e4d0, 26, 60);
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 100);
const artMeshes = [];
const pickables = [];
const CHANDELIER = -2, SOFA = -3;

// ---------- 큐레이터 ----------
// 작품마다 artworks.js 의 curator 글을, 없으면 설명(desc)의 첫 문장을 들려줍니다.
const CURATOR_SPACE = { title: '크리스탈 샹들리에', say: '돔 한가운데의 샹들리에는 노을빛을 작품 쪽으로 흩어 주는 조명입니다. 천천히 돌면서 반짝이니, 작품 사이를 걸을 때 빛이 바뀌는 것도 느껴 보세요.' };
const CURATOR_SOFA = { title: '르네상스풍 소파', say: '금박을 입힌 조각 틀과 붉은 벨벳, 둥글게 말린 팔걸이는 르네상스 귀족의 응접실에서 가져온 모양입니다. 잠시 앉아 쉬어 가듯, 이 자리에서 둘레의 작품들을 천천히 바라보세요.' };
const CURATOR_POSTER = { title: '전시 포스터 · 다시 짜는 야생', say: '이번 전시 "다시 짜는 야생 – 장채원 작가전"의 포스터입니다. 폐섬유와 3D 프린팅, 미디어가 만나 다시 짜인 표범이 빛결 속에서 살아납니다. 누르시면 크게 보실 수 있어요.' };
const GREETING = { title: '어서 오세요', say: '저는 이 전시의 큐레이터입니다. 작품 위에 커서를 올리시면 제가 곁에서 이야기를 들려 드릴게요.' };
let curKey = null, curTimer = 0;
function curatorNote(i) {
  if (i === CHANDELIER) return CURATOR_SPACE;
  if (i === SOFA) return CURATOR_SOFA;
  if (i === POSTER) return CURATOR_POSTER;
  const a = ARTWORKS[i];
  return { title: a.title, say: a.curator || (a.desc.match(/^.+?[.!?。](\s|$)/) || [a.desc])[0] };
}
function showCurator(note, key, at) {
  const c = $('curator');
  if (curKey !== key) { $('cTitle').textContent = note.title; $('cSay').textContent = note.say; curKey = key; }
  clearTimeout(curTimer);
  c.classList.toggle('dock', !at); c.classList.toggle('greet', key === 'greet');
  if (at) {
    const w = c.offsetWidth, h = c.offsetHeight;
    let x = at.x + 18, y = at.y + 16;
    if (x + w > innerWidth - 12) x = at.x - w - 14;
    if (y + h > innerHeight - 12) y = at.y - h - 14;
    c.style.left = `${Math.max(12, x)}px`; c.style.top = `${Math.max(12, y)}px`;
  }
  c.classList.add('on');
}
function hideCurator(delay = 0) {
  clearTimeout(curTimer);
  curTimer = setTimeout(() => { $('curator').classList.remove('on'); curKey = null; }, delay);
}

function domeMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uTime;
      float h(vec3 p){ p = fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fbm(vec3 p){ float v=0.0,a=0.5; for(int k=0;k<5;k++){ v+=a*n(p); p*=2.03; a*=0.5; } return v; }
      vec3 rotY(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z); }
      void main(){
        vec3 d = rotY(normalize(vDir), uTime*0.006);
        float up = clamp(d.y,0.0,1.0);
        // 지평선 살구빛 → 크림 → 맑은 상아빛 하늘
        vec3 col = mix(vec3(1.0,0.80,0.62), vec3(1.0,0.93,0.83), smoothstep(0.0,0.35,up));
        col = mix(col, vec3(0.97,0.94,0.90), smoothstep(0.35,1.0,up));
        // 느리게 흐르는 구름
        float c = smoothstep(0.52,0.82,fbm(d*vec3(2.2,5.0,2.2)+vec3(uTime*0.015,0.0,0.0)));
        col = mix(col, vec3(1.0,0.985,0.96), c*0.65*(1.0-up*0.5));
        // 낮게 뜬 해
        vec3 sd = normalize(vec3(0.62,0.16,-0.48));
        float sdot = max(dot(normalize(vDir),sd),0.0);
        col += vec3(1.0,0.72,0.40)*(pow(sdot,6.0)*0.22 + pow(sdot,400.0)*0.9);
        // 천구의 금빛 경선·위선
        float PI = 3.14159265;
        float lat = asin(clamp(d.y,-1.0,1.0)), lon = atan(d.x,d.z);
        float l1 = abs(fract(lon/(PI/6.0)+0.5)-0.5)*(PI/6.0)*cos(lat);
        float l2 = abs(fract(lat/(PI/12.0)+0.5)-0.5)*(PI/12.0);
        float grid = smoothstep(0.0035,0.0,l1)*smoothstep(0.97,0.7,up) + smoothstep(0.0025,0.0,l2)*step(0.06,up);
        vec3 gold = vec3(0.74,0.52,0.26);
        col = mix(col, gold, clamp(grid,0.0,1.0)*0.32);
        // 금빛 별
        for(int L=0; L<2; L++){
          float sc = 70.0 + float(L)*60.0;
          vec3 cell = floor(d*sc); vec3 fp = fract(d*sc)-0.5;
          float r = h(cell+float(L)*7.1);
          if(r > 0.982 && up > 0.08){
            vec3 off = vec3(h(cell+1.3),h(cell+2.7),h(cell+4.1))-0.5;
            float dist = length(fp-off*0.6);
            float tw = 0.75+0.25*sin(uTime*(1.0+r*3.0)+r*80.0);
            float s = smoothstep(0.14,0.0,dist)*tw;
            col = mix(col, gold*0.95, clamp(s,0.0,1.0)*0.85);
          }
        }
        gl_FragColor = vec4(col,1.0);
      }`,
  });
}

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => g.addColorStop(o, col));
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function floorTexture() {
  const s = 2048, c = document.createElement('canvas'); c.width = c.height = s;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, '#fbf1e2'); g.addColorStop(0.55, '#efdfc6'); g.addColorStop(1, '#e2cba9');
  x.fillStyle = g; x.fillRect(0, 0, s, s);
  x.strokeStyle = 'rgba(120,80,45,0.16)'; x.lineWidth = 2;
  for (let r = 1; r <= 10; r++) { x.beginPath(); x.arc(s / 2, s / 2, (r / 10) * s * 0.49, 0, Math.PI * 2); x.stroke(); }
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2; x.beginPath();
    x.moveTo(s / 2 + Math.cos(a) * s * 0.1, s / 2 + Math.sin(a) * s * 0.1);
    x.lineTo(s / 2 + Math.cos(a) * s * 0.49, s / 2 + Math.sin(a) * s * 0.49); x.stroke();
  }
  x.strokeStyle = 'rgba(200,87,47,0.6)'; x.lineWidth = 5;
  x.beginPath(); x.arc(s / 2, s / 2, s * 0.098, 0, Math.PI * 2); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function plaqueTexture(i) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#efe9dc'; x.fillRect(0, 0, 512, 128);
  x.fillStyle = '#c0573f'; x.font = '500 26px "Binggrae", sans-serif';
  x.fillText(String(i + 1).padStart(2, '0'), 28, 52);
  x.fillStyle = '#0b0c1c'; x.font = '700 38px "Binggrae", sans-serif';
  x.fillText(ARTWORKS[i].title, 80, 56, 410);
  x.fillStyle = '#55566a'; x.font = '400 24px "Binggrae", sans-serif';
  x.fillText(metaOf(ARTWORKS[i]), 80, 98, 410);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

let dome, sculpture, corniceRef;
const pool = radialTexture([[0, 'rgba(255,250,240,0.85)'], [0.5, 'rgba(255,236,210,0.3)'], [1, 'rgba(255,236,210,0)']]);
const shade = radialTexture([[0, 'rgba(90,55,30,0.45)'], [0.55, 'rgba(90,55,30,0.12)'], [1, 'rgba(90,55,30,0)']]);

// ---------- 르네상스 액자 ----------
// 피렌체식 카세타 액자: 금박 몰딩 + 무늬를 새긴 넓은 띠 + 구슬 줄 + 모서리 장미꽃 + 꼭대기 조개 장식
const FW = 0.32;           // 액자 폭
function friezeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#6b2a1c'; x.fillRect(0, 0, 256, 256);              // 붉은 볼(금박 밑칠)
  x.strokeStyle = '#d9ad5c'; x.fillStyle = '#d9ad5c'; x.lineWidth = 7;
  // 덩굴 소용돌이(아라베스크)
  for (const [cx, cy, f] of [[64, 64, 1], [192, 192, 1], [192, 64, -1], [64, 192, -1]]) {
    x.beginPath(); for (let t = 0; t < 9.5; t += 0.1) { const r = 6 + t * 5.2; x.lineTo(cx + Math.cos(t * f) * r, cy + Math.sin(t * f) * r); } x.stroke();
  }
  x.lineWidth = 4; x.beginPath(); x.moveTo(0, 128); x.bezierCurveTo(64, 70, 192, 186, 256, 128); x.stroke();
  for (let i = 0; i < 140; i++) { x.beginPath(); x.arc((i * 73) % 256, (i * 151) % 256, 2.2, 0, Math.PI * 2); x.fill(); } // 펀칭 점
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3.2, 3.2);
  t.anisotropy = 8; return t;
}
function renaissanceFrameMaterials() {
  return {
    gold: new THREE.MeshStandardMaterial({ color: 0xd8a94e, roughness: 0.28, metalness: 0.9, envMapIntensity: 1.6 }),
    deep: new THREE.MeshStandardMaterial({ color: 0x9c7430, roughness: 0.4, metalness: 0.85 }),
    frieze: new THREE.MeshStandardMaterial({ map: friezeTexture(), roughness: 0.45, metalness: 0.55 }),
  };
}
function rectRing(ow, oh, iw, ih) {
  const sh = new THREE.Shape(); sh.moveTo(-ow, -oh); sh.lineTo(ow, -oh); sh.lineTo(ow, oh); sh.lineTo(-ow, oh); sh.closePath();
  const ho = new THREE.Path(); ho.moveTo(-iw, -ih); ho.lineTo(-iw, ih); ho.lineTo(iw, ih); ho.lineTo(iw, -ih); ho.closePath();
  sh.holes.push(ho); return sh;
}
function renaissanceFrame(W, h, M) {
  const g = new THREE.Group(), hw = W / 2, hh = h / 2;
  const ring = (o, i, depth, bevel, mat, z) => {
    const geo = new THREE.ExtrudeGeometry(rectRing(hw + o, hh + o, hw + i, hh + i), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3 });
    const m = new THREE.Mesh(geo, mat); m.position.z = z; g.add(m);
  };
  ring(FW - 0.02, FW - 0.08, 0.1, 0.025, M.gold, -0.06);      // 바깥 굵은 몰딩
  ring(FW - 0.075, 0.085, 0.02, 0, M.frieze, -0.03);         // 무늬 띠(카세타)
  ring(0.09, 0.035, 0.08, 0.022, M.gold, -0.05);             // 안쪽 몰딩
  ring(0.035, 0.0, 0.02, 0.008, M.deep, -0.03);              // 그림 둘레 가는 금 띠
  // 바깥 몰딩 안쪽 구슬 줄
  const bead = new THREE.SphereGeometry(0.017, 8, 6);
  const bo = FW - 0.095, pts = [];
  const along = (x0, y0, x1, y1) => { const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.05); for (let k = 0; k < n; k++) pts.push([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]); };
  along(-hw - bo, -hh - bo, hw + bo, -hh - bo); along(hw + bo, -hh - bo, hw + bo, hh + bo); along(hw + bo, hh + bo, -hw - bo, hh + bo); along(-hw - bo, hh + bo, -hw - bo, -hh - bo);
  const beads = new THREE.InstancedMesh(bead, M.gold, pts.length), mx = new THREE.Matrix4();
  pts.forEach(([x, y], k) => { mx.makeTranslation(x, y, 0.02); beads.setMatrixAt(k, mx); }); g.add(beads);
  // 모서리와 변 가운데 장미꽃 장식
  const fc = (FW + 0.085) / 2 - 0.0;
  const petal = new THREE.SphereGeometry(0.045, 10, 8);
  const rosette = (x, y, s) => {
    const r = new THREE.Group();
    for (let k = 0; k < 8; k++) { const p = new THREE.Mesh(petal, M.gold); const a = k * Math.PI / 4; p.position.set(Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0); p.scale.set(1, 0.55, 0.45); p.rotation.z = a; r.add(p); }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), M.deep); core.position.z = 0.02; r.add(core);
    r.position.set(x, y, 0.01); r.scale.setScalar(s); g.add(r);
  };
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) rosette(sx * (hw + fc), sy * (hh + fc), 1.15);
  rosette(0, -(hh + fc), 0.9); rosette(-(hw + fc), 0, 0.9); rosette(hw + fc, 0, 0.9);
  // 꼭대기 조개 장식과 양쪽 소용돌이
  const crest = new THREE.Group();
  for (let k = -4; k <= 4; k++) {
    const rib = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.34, 10), M.gold);
    const a = k * 0.22; rib.position.set(Math.sin(a) * 0.15, Math.cos(a) * 0.15, 0); rib.rotation.z = -a; crest.add(rib);
  }
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.08, 14, 10), M.deep); boss.position.y = 0.02; crest.add(boss);
  for (const sx of [-1, 1]) {
    const vol = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 8, 24, Math.PI * 1.5), M.gold);
    vol.position.set(sx * 0.42, 0.02, 0); vol.rotation.z = sx > 0 ? Math.PI : -Math.PI / 2; crest.add(vol);
    const leaf = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.22, 4, 8), M.gold);
    leaf.position.set(sx * 0.25, -0.02, 0); leaf.rotation.z = sx * 1.35; crest.add(leaf);
  }
  crest.position.set(0, hh + FW - 0.03, 0.03); g.add(crest);
  return g;
}

// ---------- 살아 움직이는 그림 ----------
// 그림 위로 빛 한 줄기가 천천히 지나가고, 밝은 반짝이가 깜빡이며, glints 자리(눈)가 은은히 빛납니다.
const artTime = { value: 0 };
function livingArtMaterial(tex, a, i) {
  const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const g = a.glints || [];
  const eyes = new THREE.Vector4(g[0] ? g[0][0] : -9, g[0] ? 1 - g[0][1] : -9, g[1] ? g[1][0] : -9, g[1] ? 1 - g[1][1] : -9);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: artTime, uSeed: { value: i * 0.37 }, uEyes: { value: eyes }, uAspect: { value: tex.image.width / tex.image.height } });
    sh.fragmentShader = 'uniform float uTime, uSeed, uAspect; uniform vec4 uEyes;\nfloat hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\n' +
      sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec2 uv = vMapUv;
        float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        // 대각선으로 지나가는 빛줄기 (약 7초마다)
        float ph = fract(uTime / 7.0 + uSeed);
        float d = (uv.x + 1.0 - uv.y) * 0.5 - (ph * 1.8 - 0.4);
        diffuseColor.rgb += exp(-d * d * 160.0) * (0.12 + 0.35 * lum) * vec3(1.0, 0.95, 0.85);
        // 밝은 곳의 반짝이
        vec2 gp = uv * vec2(110.0 * uAspect, 110.0);
        vec2 id = floor(gp), f = fract(gp) - 0.5;
        float hh = hash21(id + uSeed * 31.0);
        float tw = pow(max(0.0, sin(uTime * (1.2 + hh * 2.4) + hh * 60.0)), 30.0);
        float star = (smoothstep(0.22, 0.0, length(f)) + 0.6 * smoothstep(0.06, 0.0, abs(f.x)) * smoothstep(0.45, 0.0, abs(f.y)) + 0.6 * smoothstep(0.06, 0.0, abs(f.y)) * smoothstep(0.45, 0.0, abs(f.x)));
        diffuseColor.rgb += star * step(0.8, hh) * tw * smoothstep(0.5, 0.85, lum) * 0.9;
        // 눈빛: 보랏빛이 숨 쉬듯 밝아졌다 어두워짐
        float pulse = 0.5 + 0.5 * sin(uTime * 1.4);
        vec2 sc = vec2(uAspect, 1.0);
        float e = smoothstep(0.05, 0.0, length((uv - uEyes.xy) * sc)) + smoothstep(0.05, 0.0, length((uv - uEyes.zw) * sc));
        diffuseColor.rgb += e * vec3(0.55, 0.32, 0.95) * (0.12 + 0.4 * pulse);
        float core = smoothstep(0.012, 0.0, length((uv - uEyes.xy - vec2(-0.006, 0.006)) * sc)) + smoothstep(0.012, 0.0, length((uv - uEyes.zw - vec2(-0.006, 0.006)) * sc));
        diffuseColor.rgb += core * pulse * 0.9;
      }`);
  };
  return m;
}

// ---------- 포스터 영상: 금박 이젤 위 ----------
const POSTER = -4;
const posterVideo = Object.assign(document.createElement('video'), { src: 'works/poster.mp4', muted: true, loop: true, playsInline: true, crossOrigin: 'anonymous' });
posterVideo.setAttribute('muted', ''); posterVideo.setAttribute('playsinline', '');
function buildPoster(frameMats) {
  const g = new THREE.Group();
  // 소파 앞, 입구 쪽을 바라보도록 세움
  // 첫 작품(표범)과 마지막 자리 사이, 벽 앞 빈 곳에 세움 (걸어 다니는 시점보다 바깥이라 앞을 가리지 않음)
  const th = -Math.PI / N, R = WALL_R - 1.3;
  g.position.set(Math.sin(th) * R, 0, -Math.cos(th) * R);
  g.lookAt(0, 0, 0);
  const h = 2.4, w = h * 9 / 16, S = 0.55;
  // 이젤: 금박 다리 셋과 받침대
  const wood = frameMats.gold;
  const legGeo = new THREE.CylinderGeometry(0.035, 0.05, 3.9, 10);
  for (const sx of [-1, 1]) { const l = new THREE.Mesh(legGeo, wood); l.position.set(sx * 0.62, 1.9, 0.05); l.rotation.set(-0.08, 0, sx * -0.12); g.add(l); }
  const back = new THREE.Mesh(legGeo, wood); back.position.set(0, 1.75, -0.55); back.rotation.x = 0.3; g.add(back);
  const ledge = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.2), wood); ledge.position.set(0, 0.55, 0.18); g.add(ledge);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), wood); top.position.set(0, 3.78, -0.08); g.add(top);
  // 액자 + 영상
  const board = new THREE.Group(); board.position.set(0, 0.6 + h / 2 + 0.12, 0.24); board.rotation.x = -0.08; g.add(board);
  const fr = renaissanceFrame(w / S, h / S, frameMats); fr.scale.setScalar(S); board.add(fr);
  const vtex = new THREE.VideoTexture(posterVideo); vtex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: vtex, toneMapped: false }));
  screen.position.z = 0.01; board.add(screen);
  const zone = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, h + 0.6, 0.6), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  zone.position.copy(board.position); zone.userData.index = POSTER; g.add(zone); pickables.push(zone);
  const light = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, opacity: 0.45 }));
  light.rotation.x = -Math.PI / 2; light.position.set(0, 0.015, 0.4); g.add(light);
  scene.add(g);
}

// ---------- 햇빛 ----------
// 해는 오른쪽 뒤 높은 곳(고도 약 45°)에 있고, 그 빛이 돔 안으로 비스듬히 기둥처럼 내려와 바닥에 밝은 자국을 남깁니다.
const SUN_DIR = new THREE.Vector3(0.62, 0.72, -0.31).normalize();
let dust;
function beamTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d'), img = x.createImageData(64, 256);
  for (let v = 0; v < 256; v++) for (let u = 0; u < 64; u++) {
    const t = v / 255, across = Math.exp(-(((u / 63) - 0.5) ** 2) * 18);
    const along = Math.min(1, t / 0.35) * (0.55 + 0.45 * t);   // 위(돔 쪽)에서 서서히 짙어짐
    const k = (u + v * 64) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = 255 * across * along;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function patchTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'); x.filter = 'blur(9px)'; x.fillStyle = '#fff'; x.fillRect(22, 14, 84, 100);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function buildSunbeams() {
  const rig = new THREE.Group();
  const bTex = beamTexture(), pTex = patchTexture();
  const beamMat = new THREE.MeshBasicMaterial({ map: bTex, color: 0xffd9a0, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const patchMat = new THREE.MeshBasicMaterial({ map: pTex, color: 0xffe2b5, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const h = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize(), perp = new THREE.Vector2(-h.y, h.x);
  const elev = Math.asin(SUN_DIR.y), L = 17;
  const up = new THREE.Vector3(0, 1, 0), dustPts = [];
  [[-2, 0.55], [-1, 0.8], [0, 0.65], [1, 0.9], [2, 0.5]].forEach(([k, w]) => {
    const fx = -0.6 + perp.x * k * 1.0, fz = 0.6 + perp.y * k * 1.0;
    const foot = new THREE.Vector3(fx, 0, fz), mid = foot.clone().addScaledVector(SUN_DIR, L / 2);
    const beam = new THREE.Group(); beam.position.copy(mid); beam.quaternion.setFromUnitVectors(up, SUN_DIR);
    for (const r of [0, Math.PI / 2]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, L), beamMat); pl.rotation.y = r; pl.material = beamMat; beam.add(pl); }
    // 텍스처의 아래쪽(v=0)이 돔 쪽이 되도록 뒤집음
    beam.rotateX(Math.PI); rig.add(beam);
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.15, w / Math.sin(elev) * 1.1), patchMat);
    patch.rotation.set(-Math.PI / 2, 0, Math.atan2(h.x, h.y)); patch.position.set(fx, 0.02, fz); rig.add(patch);
    for (let n = 0; n < 70; n++) { const p = foot.clone().addScaledVector(SUN_DIR, Math.random() * 7); p.x += (Math.random() - 0.5) * w * 0.8; p.z += (Math.random() - 0.5) * w * 0.8; dustPts.push(p.x, p.y, p.z); }
  });
  scene.add(rig);
  // 햇살 속을 떠다니는 먼지
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(dustPts, 3));
  dust = new THREE.Points(geo, new THREE.PointsMaterial({ map: radialTexture([[0, "rgba(255,240,210,1)"], [0.35, "rgba(255,225,170,0.5)"], [1, "rgba(255,210,150,0)"]], 64), color: 0xfff0d0, size: 0.06, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  dust.userData.base = Float32Array.from(dustPts); scene.add(dust);
}

function buildScene() {
  dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 64, 32), domeMaterial());
  scene.add(dome);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(DOME_R, 96),
    new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.75, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  scene.add(new THREE.HemisphereLight(0xfff4e4, 0xd9c1a0, 1.45));
  // 비스듬히 들어오는 햇빛: 그림자를 드리움
  const sun = new THREE.DirectionalLight(0xffdcae, 2.4);
  sun.position.copy(SUN_DIR).multiplyScalar(22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun);
  // 수정이 반짝이도록 주변 반사광
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;

  // 크림색 둥근 벽과 위쪽 금빛 띠
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(WALL_R + 0.22, WALL_R + 0.22, 4.4, 160, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf5ebdc, roughness: 0.95, side: THREE.BackSide }));
  wall.position.y = 2.2; wall.receiveShadow = true; scene.add(wall);
  const cornice = new THREE.Mesh(new THREE.TorusGeometry(WALL_R + 0.18, 0.06, 8, 160),
    new THREE.MeshStandardMaterial({ color: 0xc9995a, roughness: 0.35, metalness: 0.7 }));
  cornice.rotation.x = Math.PI / 2; cornice.position.y = 4.4; scene.add(cornice); corniceRef = cornice;

  // 낮은 둥근 벽(받침 띠)
  const rail = new THREE.Mesh(new THREE.TorusGeometry(WALL_R + 0.6, 0.04, 8, 160),
    new THREE.MeshStandardMaterial({ color: 0xc8572f, roughness: 0.6 }));
  rail.rotation.x = Math.PI / 2; rail.position.y = 0.02; scene.add(rail);

  const frameMats = renaissanceFrameMaterials();
  ARTWORKS.forEach((a, i) => {
    const src = canvases[i];
    const slot = (2 * Math.PI * (WALL_R - 0.3)) / N - 2 * FW - 1.0;  // 옆 액자와 겹치지 않는 최대 폭
    const H = 3.1, W = Math.min(4.4, slot, H * (src.width / src.height));
    const h = W / (src.width / src.height);
    const g = new THREE.Group();
    const th = (i / N) * Math.PI * 2;
    const AR = WALL_R - 0.3; // 넓은 그림 가장자리가 둥근 벽에 묻히지 않게 조금 앞으로
    g.position.set(Math.sin(th) * AR, ART_Y, -Math.cos(th) * AR);
    g.lookAt(0, ART_Y, 0);

    g.add(renaissanceFrame(W, h, frameMats));
    // 액자 전체를 누를 수 있게 하는 보이지 않는 판
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(W + 2 * FW, h + 2 * FW + 0.3), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    frame.position.set(0, 0.15, 0.2); g.add(frame);

    const tex = new THREE.CanvasTexture(src); tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const art = new THREE.Mesh(new THREE.PlaneGeometry(W, h), livingArtMaterial(tex, a, i));
    art.userData.index = i; g.add(art);

    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.14), new THREE.MeshBasicMaterial({ map: plaqueTexture(i), toneMapped: false }));
    plaque.position.set(W / 2 + FW - 0.28, -h / 2 - FW - 0.13, 0.01); g.add(plaque);

    // 벽에 비친 조명(위)과 액자 그림자(아래)
    const halo = new THREE.Mesh(new THREE.PlaneGeometry((W + 2 * FW) * 2.0, (h + 2 * FW) * 1.9), new THREE.MeshBasicMaterial({
      map: pool, transparent: true, depthWrite: false, opacity: 0.9 }));
    halo.position.set(0, 0.25, -0.13); g.add(halo);
    const drop = new THREE.Mesh(new THREE.PlaneGeometry((W + 2 * FW) * 1.2, (h + 2 * FW) * 1.2), new THREE.MeshBasicMaterial({
      map: shade, transparent: true, depthWrite: false, opacity: 0.7 }));
    drop.position.set(0.06, -0.1, -0.11); g.add(drop);

    scene.add(g);
    const light = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({
      map: pool, transparent: true, depthWrite: false, opacity: 0.55 }));
    light.rotation.x = -Math.PI / 2;
    light.position.set(Math.sin(th) * (WALL_R - 0.9), 0.015, -Math.cos(th) * (WALL_R - 0.9));
    scene.add(light);

    artMeshes.push({ group: g, art, th, w: W + 2 * FW, h: h + 2 * FW + 0.3 });
    pickables.push(art, frame);
    frame.userData.index = i;
  });

  buildChandelier();
  buildSofas();
  buildPoster(frameMats);
  buildSunbeams();
  // 소파·이젤·액자가 햇빛 그림자를 드리우도록
  scene.traverse((o) => { if (o.isMesh && o.material && o.material.colorWrite !== false && !o.material.transparent && o !== floor && o !== wall && o !== dome) o.castShadow = true; });
  artMeshes.forEach((m) => m.group.traverse((o) => { o.castShadow = false; }));
}

// 가운데 크리스탈 샹들리에: 놋쇠 고리 세 단, 촛불 전구, 줄줄이 매달린 수정, 아래로 모이는 수정 폭포
function buildChandelier() {
  sculpture = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a05a, roughness: 0.25, metalness: 0.9 });
  const crystal = new THREE.MeshPhysicalMaterial({
    color: 0xf6f9ff, roughness: 0.02, metalness: 0, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.35,
    envMapIntensity: 3, emissive: 0x4a3a22, emissiveIntensity: 1, transparent: true, opacity: 0.92 });
  const TOP = 7.8;
  // 돔 꼭대기에서 내려오는 줄과 왕관
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, DOME_R - TOP, 8), brass);
  rod.position.y = TOP + (DOME_R - TOP) / 2; sculpture.add(rod);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 12), brass); crown.position.y = TOP; sculpture.add(crown);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 2.2, 16), brass); stem.position.y = TOP - 1.1; sculpture.add(stem);

  const tiers = [{ y: 7.25, r: 0.8, arms: 8, drops: 32, len: 6 }, { y: 6.5, r: 1.3, arms: 12, drops: 44, len: 8 }, { y: 5.75, r: 1.8, arms: 16, drops: 60, len: 10 }];
  const spots = [];                                   // 수정 위치
  const bulbs = [];                                   // 전구 위치
  tiers.forEach((t) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(t.r, 0.022, 8, 96), brass);
    ring.rotation.x = Math.PI / 2; ring.position.y = t.y; sculpture.add(ring);
    for (let k = 0; k < t.arms; k++) {
      const a = (k / t.arms) * Math.PI * 2, x = Math.cos(a) * t.r, z = Math.sin(a) * t.r;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, t.r, 6), brass);
      spoke.rotation.z = Math.PI / 2; spoke.rotation.y = -a; spoke.position.set(x / 2, t.y, z / 2); sculpture.add(spoke);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.07, 12), brass); cup.position.set(x, t.y + 0.05, z); sculpture.add(cup);
      bulbs.push(new THREE.Vector3(x, t.y + 0.14, z));
    }
    for (let k = 0; k < t.drops; k++) {
      const a = ((k + 0.5) / t.drops) * Math.PI * 2;
      for (let j = 0; j < t.len; j++) spots.push([Math.cos(a) * t.r, t.y - 0.1 - j * 0.15, Math.sin(a) * t.r, j === t.len - 1 ? 1.7 : 1]);
    }
  });
  // 아래쪽 수정 폭포 (점점 좁아지는 원뿔)
  for (let L = 0; L < 14; L++) {
    const r = 1.55 * (1 - L / 14), y = 5.45 - L * 0.1, n = Math.max(6, Math.round(48 * (1 - L / 14)));
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + L * 0.3; spots.push([Math.cos(a) * r, y - (L % 2) * 0.03, Math.sin(a) * r, 1]); }
  }
  // 고리 사이를 잇는 수정 꽃줄
  for (let k = 0; k < 16; k++) {
    const a0 = (k / 16) * Math.PI * 2, a1 = ((k + 1) / 16) * Math.PI * 2;
    for (let j = 1; j < 8; j++) {
      const u = j / 8, a = a0 + (a1 - a0) * u, sag = Math.sin(u * Math.PI) * 0.28;
      spots.push([Math.cos(a) * 1.8, 5.75 - sag, Math.sin(a) * 1.8, 0.8]);
    }
  }
  const drop = new THREE.OctahedronGeometry(0.055, 0); drop.scale(1, 2.7, 1);
  const inst = new THREE.InstancedMesh(drop, crystal, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  spots.forEach(([x, y, z, s], k) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), k * 0.7); sc.setScalar(s);
    inst.setMatrixAt(k, m4.compose(p.set(x, y, z), q, sc));
  });
  sculpture.add(inst);
  const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), crystal); finial.scale.set(1, 3, 1); finial.position.y = 3.95; sculpture.add(finial);

  // 전구 불빛과 반짝임
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff1d0 });
  const glowTex = radialTexture([[0, 'rgba(255,236,200,1)'], [0.25, 'rgba(255,214,150,0.45)'], [1, 'rgba(255,200,120,0)']]);
  bulbs.forEach((b) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), bulbMat); s.position.copy(b); sculpture.add(s);
    const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7 }));
    g.scale.setScalar(0.5); g.position.copy(b); sculpture.add(g);
  });
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35 }));
  aura.scale.setScalar(7.5); aura.position.y = 6.0; sculpture.add(aura);
  const starTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 10); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(31, 2, 2, 60); x.fillRect(2, 31, 60, 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  sculpture.userData.sparks = Array.from({ length: 110 }, (_, k) => {
    const sp = spots[(k * 37) % spots.length];
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.set(sp[0], sp[1], sp[2]); s.userData.ph = k * 1.7; sculpture.add(s); return s;
  });
  const light = new THREE.PointLight(0xffd9a6, 55, 24, 1.4); light.position.y = 5.6; sculpture.add(light);
  // 바닥에 비친 불빛
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, opacity: 0.35 }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.02; scene.add(pool);
  scene.add(sculpture);
  // 샹들리에 위에 커서를 올렸을 때 큐레이터가 알아보도록 보이지 않는 영역
  const zone = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 0.6, 4, 16), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  zone.position.y = 5.9; zone.userData.index = CHANDELIER; scene.add(zone); pickables.push(zone);
}

// 르네상스풍 소파: 금박 조각 틀, 붉은 벨벳, 둥글게 말린 팔걸이, 선반으로 깎은 다리
function renaissanceSofa(gold, velvet, carve) {
  const g = new THREE.Group();
  const L = 2.0, D = 0.78;
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  // 다리: 공 모양 발 위에 항아리처럼 깎은 기둥
  const prof = [[0, 0], [0.07, 0], [0.08, 0.03], [0.05, 0.07], [0.045, 0.1], [0.07, 0.15], [0.075, 0.19], [0.04, 0.24], [0.06, 0.27], [0.06, 0.3], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y));
  const leg = new THREE.LatheGeometry(prof, 20);
  for (const x of [-L / 2 + 0.08, 0, L / 2 - 0.08]) for (const z of [-D / 2 + 0.08, D / 2 - 0.08]) add(leg, gold, x, 0, z);
  // 앞 치마널: 가운데가 처진 조각 띠
  const apron = new THREE.Shape();
  apron.moveTo(-L / 2, 0); apron.lineTo(L / 2, 0); apron.lineTo(L / 2, -0.12);
  apron.bezierCurveTo(L / 4, -0.1, 0.25, -0.22, 0, -0.17); apron.bezierCurveTo(-0.25, -0.22, -L / 4, -0.1, -L / 2, -0.12); apron.closePath();
  const apronGeo = new THREE.ExtrudeGeometry(apron, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
  add(apronGeo, gold, 0, 0.42, D / 2 - 0.02);
  add(new THREE.BoxGeometry(L + 0.04, 0.1, D), carve, 0, 0.36, 0);
  // 앉는 쿠션과 테두리 줄
  add(new THREE.CapsuleGeometry(0.09, L - 0.38, 6, 16), velvet, 0, 0.5, 0.06, 0, 0, Math.PI / 2).scale.set(1, 1, 3.6);
  add(new THREE.BoxGeometry(L - 0.2, 0.12, D - 0.12), velvet, 0, 0.47, 0.02);
  add(new THREE.CylinderGeometry(0.018, 0.018, L - 0.2, 8), gold, 0, 0.43, D / 2 - 0.03, 0, 0, Math.PI / 2);
  // 등받이: 가운데가 솟은 낙타등 모양, 금 테두리
  const back = new THREE.Shape();
  back.moveTo(-L / 2 + 0.1, 0); back.lineTo(L / 2 - 0.1, 0); back.lineTo(L / 2 - 0.1, 0.32);
  back.bezierCurveTo(L / 4, 0.36, 0.35, 0.5, 0, 0.54); back.bezierCurveTo(-0.35, 0.5, -L / 4, 0.36, -L / 2 + 0.1, 0.32); back.closePath();
  const backGeo = new THREE.ExtrudeGeometry(back, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 24 });
  add(backGeo, velvet, 0, 0.52, -D / 2 + 0.04, -0.14);
  const rim = new THREE.CurvePath();
  rim.add(new THREE.LineCurve3(new THREE.Vector3(-L / 2 + 0.05, 0, 0), new THREE.Vector3(-L / 2 + 0.05, 0.34, 0)));
  rim.add(new THREE.CubicBezierCurve3(new THREE.Vector3(-L / 2 + 0.05, 0.34, 0), new THREE.Vector3(-L / 4, 0.39, 0), new THREE.Vector3(-0.35, 0.55, 0), new THREE.Vector3(0, 0.59, 0)));
  rim.add(new THREE.CubicBezierCurve3(new THREE.Vector3(0, 0.59, 0), new THREE.Vector3(0.35, 0.55, 0), new THREE.Vector3(L / 4, 0.39, 0), new THREE.Vector3(L / 2 - 0.05, 0.34, 0)));
  rim.add(new THREE.LineCurve3(new THREE.Vector3(L / 2 - 0.05, 0.34, 0), new THREE.Vector3(L / 2 - 0.05, 0, 0)));
  add(new THREE.TubeGeometry(rim, 120, 0.028, 8), gold, 0, 0.52, -D / 2 + 0.11, -0.14);
  // 등받이 단추(터프팅)
  const btn = new THREE.SphereGeometry(0.022, 10, 8);
  [[-0.6, 0.18], [-0.2, 0.2], [0.2, 0.2], [0.6, 0.18], [-0.4, 0.34], [0, 0.4], [0.4, 0.34]].forEach(([x, y]) => add(btn, gold, x, 0.52 + y, -D / 2 + 0.2 + y * 0.14));
  // 꼭대기 조개 장식
  const shell = new THREE.Group();
  for (let k = -3; k <= 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 8), gold); c.position.set(Math.sin(k * 0.3) * 0.08, Math.cos(k * 0.3) * 0.08, 0); c.rotation.z = -k * 0.3; shell.add(c); }
  shell.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), gold));
  shell.position.set(0, 0.52 + 0.62, -D / 2 + 0.03); shell.rotation.x = -0.14; g.add(shell);
  // 팔걸이: 바깥으로 말린 벨벳 두루마리, 끝은 금 소용돌이
  for (const sx of [-1, 1]) {
    const x = sx * (L / 2 - 0.02);
    add(new THREE.BoxGeometry(0.12, 0.2, D - 0.1), velvet, x - sx * 0.02, 0.55, 0);
    add(new THREE.CylinderGeometry(0.11, 0.11, D - 0.06, 20), velvet, x + sx * 0.03, 0.68, 0, Math.PI / 2);
    for (const z of [D / 2 - 0.02, -D / 2 + 0.02]) {
      add(new THREE.TorusGeometry(0.085, 0.022, 8, 24, Math.PI * 1.6), gold, x + sx * 0.03, 0.68, z, 0, 0, sx * 0.6);
      add(new THREE.SphereGeometry(0.035, 10, 8), gold, x + sx * 0.03, 0.68, z);
    }
  }
  return g;
}

let sofaZones = [];
function buildSofas() {
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a05a, roughness: 0.32, metalness: 0.85 });
  const carve = new THREE.MeshStandardMaterial({ color: 0x5a3418, roughness: 0.55, metalness: 0.1 });
  const velvet = new THREE.MeshPhysicalMaterial({ color: 0x5e0f1a, roughness: 0.9, sheen: 0.8, sheenRoughness: 0.5, sheenColor: 0xd0606a });
  const zoneMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const R = 1.55, off = Math.PI / N;   // 작품과 작품 사이를 바라보지 않도록 작품 쪽을 향해 놓음
  for (let k = 0; k < 3; k++) {
    const a = off + (k / 3) * Math.PI * 2 + Math.PI / N;
    const s = renaissanceSofa(gold, velvet, carve);
    s.position.set(Math.sin(a) * R, 0, -Math.cos(a) * R);
    s.rotation.y = Math.PI - a; s.scale.setScalar(0.88);   // 등받이는 가운데, 앉는 쪽은 바깥 벽을 향함
    scene.add(s);
    const zone = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.2, 0.9), zoneMat);
    zone.position.y = 0.6; zone.userData.index = SOFA; s.add(zone); pickables.push(zone);
  }
  // 소파 아래 둥근 그림자
  const sh = new THREE.Mesh(new THREE.RingGeometry(0.9, 2.4, 64), new THREE.MeshBasicMaterial({ color: 0x8a5a30, transparent: true, opacity: 0.08, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; scene.add(sh);
}

// ---------- 시점 움직임 ----------
const view = { yaw: -0.6, pitch: 0.26, fov: 62 };
const BACK = 8.2;          // 가운데에서 물러선 거리
// 전시실 전체 보기: 벽 바깥 높은 곳에서 돔 안을 내려다봄 (가까운 쪽 벽은 비쳐 보이지 않음)
let overview = false, idleSpin = true;
const OV = { dist: 19, height: 6.2 };
const overPos = (yaw) => new THREE.Vector3(-Math.sin(yaw) * OV.dist, OV.height, Math.cos(yaw) * OV.dist);
const OV_LOOK = new THREE.Vector3(0, 1.9, 0);
function setOverview(on, dur = 1800) {
  overview = on;
  $('ovBtn').setAttribute('aria-pressed', String(on));
  $('ovBtn').textContent = on ? '걸어서 보기' : '전시실 전체';
  if (focused >= 0) { focused = -1; $('panel').classList.remove('on'); $('panel').setAttribute('aria-hidden', 'true'); }
  if (on) { idleSpin = true; moveTo(overPos(view.yaw), OV_LOOK.clone(), dur); }
  else { view.pitch = 0.26; const pos = freePos(view.yaw); moveTo(pos, pos.clone().add(dirFrom(view.yaw, view.pitch)), dur); }
}
const freePos = (yaw) => new THREE.Vector3(-Math.sin(yaw) * BACK, EYE, Math.cos(yaw) * BACK);
const cam = { pos: freePos(-0.6), look: new THREE.Vector3(0, EYE, -1) };
let tween = null;        // { from:{pos,look}, to:{pos,look}, t0, dur }
let focused = -1;
let tourOn = false, tourTimer = 0;

const dirFrom = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function moveTo(pos, look, dur = 1600) {
  if (reduce) dur = 1;
  tween = { from: { pos: cam.pos.clone(), look: cam.look.clone() }, to: { pos, look }, t0: performance.now(), dur };
}

function focusArt(i) {
  i = ((i % N) + N) % N;
  focused = i;
  const m = artMeshes[i];
  const target = m.group.position.clone();
  // 꼭대기 조개 장식까지 보이도록 액자 전체의 가운데를 봄
  target.y += 0.06;
  // 그림이 화면의 대부분을 채우는 거리
  const vh = 2 * Math.tan((55 / 2) * Math.PI / 180);
  const dist = Math.max(2.2, m.h / (0.8 * vh), m.w / (0.88 * vh * camera.aspect));
  const pos = new THREE.Vector3(Math.sin(m.th) * (WALL_R - 0.3 - dist), ART_Y - 0.1, -Math.cos(m.th) * (WALL_R - 0.3 - dist));
  moveTo(pos, target);
  view.yaw = m.th; view.pitch = 0.04;
  const a = ARTWORKS[i];
  $('pNo').textContent = `${String(i + 1).padStart(2, '0')} / ${N}`;
  $('pTitle').textContent = a.title;
  $('pMeta').textContent = metaOf(a);
  $('pDesc').textContent = a.desc;
  $('pDesc').hidden = true; $('more').setAttribute('aria-expanded', 'false');
  $('panel').classList.add('on'); $('panel').setAttribute('aria-hidden', 'false');
  $('hint').classList.add('off');
  // 커서가 없는 기기(터치)나 키보드·자동 관람일 때는 띠 위에 잠시 띄웁니다
  if (!matchMedia('(hover: hover)').matches || tourOn || pointer.lastKey) { showCurator(curatorNote(i), i, null); hideCurator(tourOn ? 7000 : 8000); }
  if (location.hash !== `#work-${i + 1}`) history.replaceState(null, '', `#work-${i + 1}`);
}

// 크게 보기: 원본 이미지(없으면 그림 캔버스)를 화면 가득
function openViewer(i) {
  if (tourOn) setTour(false);
  const a = ARTWORKS[i];
  $('vImg').src = a.image || canvases[i].toDataURL('image/png');
  $('vImg').alt = a.title; $('vImg').hidden = false; $('vVid').hidden = true; $('vVid').pause();
  $('vCap').textContent = '누르면 원본 크기 · 다시 누르면 화면에 맞춤';
  $('viewer').classList.remove('full');
  $('viewer').hidden = false; $('vClose').focus();
}
function openPoster() {
  if (tourOn) setTour(false);
  $('vImg').hidden = true; const v = $('vVid'); v.hidden = false;
  if (!v.src) v.src = 'works/poster.mp4';
  v.currentTime = 0; v.play().catch(() => {});
  $('vCap').textContent = '다시 짜는 야생 · 장채원 작가전 포스터';
  $('viewer').classList.remove('full'); $('viewer').hidden = false; $('vClose').focus();
}
function closeViewer() { $('vVid').pause(); $('viewer').hidden = true; (focused >= 0 ? $('zoom') : document.body).focus(); }

function unfocus() {
  if (focused < 0) return;
  focused = -1;
  if (curKey !== null && curKey !== 'greet') hideCurator();
  view.pitch = 0.26;
  const pos = overview ? overPos(view.yaw) : freePos(view.yaw);
  moveTo(pos, overview ? OV_LOOK.clone() : pos.clone().add(dirFrom(view.yaw, view.pitch)), 1300);
  $('panel').classList.remove('on'); $('panel').setAttribute('aria-hidden', 'true');
  if (location.hash.startsWith('#work-')) history.replaceState(null, '', location.pathname + location.search);
}

function setTour(on) {
  tourOn = on; tourTimer = performance.now();
  $('tour').setAttribute('aria-pressed', String(on));
  $('tour').textContent = on ? '자동 관람 멈추기' : '자동 관람';
  if (on) focusArt(focused < 0 ? 0 : focused + 1);
}

// 끌기·누르기
const pointer = { down: false, x: 0, y: 0, moved: 0, id: null };
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function pick(cx, cy) {
  const r = $('stage').getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(pickables, false)[0];
  return hit ? hit.object.userData.index : -1;
}

function bindInput() {
  const st = $('stage');
  st.addEventListener('pointerdown', (e) => { pointer.down = true; pointer.x = e.clientX; pointer.y = e.clientY; pointer.moved = 0; pointer.id = e.pointerId; st.setPointerCapture(e.pointerId); });
  st.addEventListener('pointermove', (e) => {
    if (pointer.down && e.pointerId === pointer.id) {
      const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
      pointer.x = e.clientX; pointer.y = e.clientY; pointer.moved += Math.abs(dx) + Math.abs(dy);
      if (pointer.moved > 6) {
        if (tourOn) setTour(false);
        if (focused >= 0) unfocus();
        const k = (view.fov / 62) * 0.0042;
        idleSpin = false;
        view.yaw -= dx * k * (overview ? 1.4 : 1); view.pitch = Math.max(-0.5, Math.min(1.25, view.pitch + dy * k));
      }
      if (pointer.moved > 6) hideCurator();
    } else if (e.pointerType === 'mouse') {
      const i = pick(e.clientX, e.clientY);
      st.style.cursor = i >= 0 || i === POSTER ? 'pointer' : 'grab';
      if (i >= 0 || i === CHANDELIER || i === SOFA || i === POSTER) showCurator(curatorNote(i), i, { x: e.clientX, y: e.clientY });
      else if (curKey !== null && curKey !== 'greet') hideCurator(250);
    }
  });
  const up = (e) => {
    if (!pointer.down || e.pointerId !== pointer.id) return;
    pointer.down = false;
    if (pointer.moved <= 6) {
      const i = pick(e.clientX, e.clientY);
      if (tourOn) setTour(false);
      if (i === POSTER) openPoster(); else if (i >= 0 && i === focused && !tween) openViewer(i); else if (i >= 0) focusArt(i); else if (focused >= 0) unfocus();
    }
  };
  st.addEventListener('pointerup', up);
  st.addEventListener('pointercancel', () => { pointer.down = false; });
  st.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && curKey !== 'greet') hideCurator(250); });
  st.addEventListener('wheel', (e) => { e.preventDefault(); view.fov = Math.max(35, Math.min(80, view.fov + e.deltaY * 0.03)); }, { passive: false });

  addEventListener('pointerdown', () => { pointer.lastKey = false; }, true);
  addEventListener('keydown', (e) => {
    pointer.lastKey = true;
    if (!$('viewer').hidden) { if (e.key === 'Escape') closeViewer(); return; }
    if ($('catalogue').classList.contains('on')) { if (e.key === 'Escape') closeCatalogue(); return; }
    if (e.key === 'Escape') { if (tourOn) setTour(false); unfocus(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); focusArt(focused < 0 ? nearest() : focused + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); focusArt(focused < 0 ? nearest() : focused - 1); }
  });
  $('close').onclick = () => { if (tourOn) setTour(false); unfocus(); };
  $('zoom').onclick = () => { if (focused >= 0) openViewer(focused); };
  $('vClose').onclick = closeViewer;
  $('vImg').onclick = () => $('viewer').classList.toggle('full');
  $('more').onclick = () => { const open = $('pDesc').hidden; $('pDesc').hidden = !open; $('more').setAttribute('aria-expanded', String(open)); };
  $('prev').onclick = () => { if (tourOn) setTour(false); focusArt(focused - 1); };
  $('next').onclick = () => { if (tourOn) setTour(false); focusArt(focused + 1); };
  $('tour').onclick = () => setTour(!tourOn);
  $('catBtn').onclick = openCatalogue;
  $('ovBtn').onclick = () => { if (tourOn) setTour(false); setOverview(!overview); };
  $('catClose').onclick = closeCatalogue;
  addEventListener('hashchange', fromHash);
}

function nearest() {
  const a = ((view.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.round((a / (Math.PI * 2)) * N) % N;
}

function openCatalogue() { if (tourOn) setTour(false); $('catalogue').classList.add('on'); $('catClose').focus(); }
function closeCatalogue() { $('catalogue').classList.remove('on'); $('catBtn').focus(); }

function fromHash() {
  const m = /^#work-(\d+)$/.exec(location.hash);
  if (m && +m[1] >= 1 && +m[1] <= N && +m[1] - 1 !== focused) focusArt(+m[1] - 1);
  else if (location.hash === '#catalogue') openCatalogue();
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2.5));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

const clock = new THREE.Clock();
function frame(now) {
  const t = clock.getElapsedTime();
  dome.material.uniforms.uTime.value = t;
  if (!reduce) artTime.value = t;
  if (!reduce) {
    sculpture.rotation.y = t * 0.05;
    if (dust) { const a = dust.geometry.attributes.position, b = dust.userData.base; for (let k = 0; k < a.count; k++) { a.array[k * 3] = b[k * 3] + Math.sin(t * 0.3 + k) * 0.12; a.array[k * 3 + 1] = b[k * 3 + 1] + Math.sin(t * 0.2 + k * 1.7) * 0.15; } a.needsUpdate = true; }
    sculpture.userData.sparks.forEach((s) => { const v = Math.max(0, Math.sin(t * 2.2 + s.userData.ph)) ** 8; s.scale.setScalar(0.04 + v * 0.45); s.material.opacity = v; });
  }
  if (tween) {
    const p = Math.min(1, (now - tween.t0) / tween.dur), e = ease(p);
    cam.pos.lerpVectors(tween.from.pos, tween.to.pos, e);
    cam.look.lerpVectors(tween.from.look, tween.to.look, e);
    if (p >= 1) tween = null;
  } else if (focused < 0) {
    if (overview) {
      if (idleSpin && !reduce && !tourOn) view.yaw += 0.0012;
      cam.pos.copy(overPos(view.yaw)); cam.look.copy(OV_LOOK);
    } else {
    cam.pos.copy(freePos(view.yaw));
    cam.look.copy(cam.pos).add(dirFrom(view.yaw, view.pitch));
    }
  }
  if (tourOn && !tween && now - tourTimer > 8000) { tourTimer = now; focusArt(focused + 1); }
  if (tourOn && tween) tourTimer = now;
  const fov = focused >= 0 ? 55 : view.fov;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * 0.08; camera.updateProjectionMatrix(); }
  camera.position.copy(cam.pos); camera.lookAt(cam.look);
  // 벽 바깥에서 볼 때 가까운 쪽 액자의 뒷면은 감춤
  corniceRef.visible = Math.hypot(cam.pos.x, cam.pos.z) < WALL_R;
  for (const m of artMeshes) { const p = m.group.position; m.group.visible = (cam.pos.x - p.x) * -p.x + (cam.pos.z - p.z) * -p.z > 0; }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- 시작 ----------
(async () => {
  await Promise.all(['400 24px Binggrae', '700 38px Binggrae'].map((f) => document.fonts.load(f))).catch(() => {});
  await document.fonts.ready.catch(() => {});
  await prepareArt();
  buildCatalogue();
  if (!renderer) {
    $('intro').classList.add('gone');
    $('nogl').style.display = 'block'; $('catClose').hidden = true;
    $('catalogue').classList.add('on');
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  buildScene(); resize(); addEventListener('resize', resize);
  bindInput();
  requestAnimationFrame(frame);
  $('barI').style.width = '100%';
  $('status').textContent = `작품 ${N}점이 모두 걸렸습니다`;
  const enter = $('enter'); enter.disabled = false; enter.focus();
  enter.onclick = () => {
    posterVideo.play().catch(() => {});
    $('intro').classList.add('gone'); $('top').hidden = false;
    setTimeout(() => $('intro').remove(), 1300);
    if (/^#work-\d+$|^#catalogue$/.test(location.hash)) fromHash();
    else {
      $('hint').classList.remove('off');
      // 들어서면 첫 작품 쪽으로 천천히 고개를 돌림
      view.yaw = 0.55; setOverview(true, 2600);
      setTimeout(() => $('hint').classList.add('off'), 7000);
      setTimeout(() => { if (curKey === null) { showCurator(GREETING, 'greet', null); hideCurator(6500); } }, 1800);
    }
  };
})();
