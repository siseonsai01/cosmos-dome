// 지음업싸이클링 온라인전시관 전시 작품 목록
// ------------------------------------------------------------
// 실제 작품으로 바꾸는 법:
//   1) 이미지 파일(JPG·PNG·WebP)을 works/ 폴더에 넣습니다.
//   2) 해당 작품에 image: 'works/파일이름.jpg' 를 적습니다.
//      image 가 있으면 아래 paint(그림 그리기) 대신 그 이미지를 겁니다.
//   3) title, artist, year, medium, desc 를 실제 내용으로 고칩니다.
//   4) curator 에는 커서를 올렸을 때 큐레이터가 들려줄 짧은 해설을 씁니다.
// 작품 수는 자유입니다. 돔 벽을 따라 같은 간격으로 걸립니다.
// ------------------------------------------------------------

const TAU = Math.PI * 2;

function glow(ctx, x, y, r, color, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}

function stars(ctx, w, h, rnd, n, max = 1.6) {
  for (let i = 0; i < n; i++) {
    const r = rnd() ** 3 * max + 0.3;
    ctx.globalAlpha = 0.35 + rnd() * 0.65;
    ctx.fillStyle = rnd() < 0.15 ? '#ffd9c9' : rnd() < 0.3 ? '#cfe3ff' : '#fff';
    ctx.beginPath(); ctx.arc(rnd() * w, rnd() * h, r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function ground(ctx, w, h, top, bottom) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}

export const ARTWORKS = [
  {
    title: '순백의 눈빛',
    artist: '장채원',
    year: 2027,
    medium: '3D 프린팅, 폴리에스테르(폐웨딩드레스)',
    size: '77 × 77 cm',
    desc: '버려진 웨딩드레스의 폴리에스테르 천을 구겨 눈 덮인 털결처럼 펼치고, 3D 프린터로 출력한 무늬와 발톱 자국을 올려 순백의 표범 얼굴을 빚었습니다. 한때 하루를 위해 입었던 드레스가 보랏빛 눈을 가진 생명으로 다시 태어나, 순백의 화면 너머에서 관람객을 바라봅니다.',
    image: 'works/white-tiger.webp',
    glints: [[0.40, 0.427], [0.64, 0.423]], // 보랏빛 눈이 반짝이는 자리 (그림 왼쪽 위 기준 비율)
    curator: '가까이 보시면 털결 하나하나가 구겨진 웨딩드레스 천입니다. 장채원 작가는 버려진 섬유로 "다시 짜는 야생"을 빚었는데, 보랏빛 눈이 어느 자리에서든 여러분을 따라오는지 한번 걸어 보세요.',
  },
  {
    title: '궤도 연습', year: 2026, medium: '디지털 드로잉',
    curator: '점선과 실선이 번갈아 가는 궤도를 따라가 보세요. 서로 다른 속도의 행성들이 결국 같은 해를 돈다는 것이 이 작품의 핵심입니다.',
    desc: '여섯 행성이 각자의 타원을 그리며 같은 해를 돕니다. 서로 다른 길을 걸어도 한 중심을 공유한다는 이야기입니다.',
    w: 1280, h: 1024,
    paint(ctx, w, h, rnd) {
      ground(ctx, w, h, '#f8efdf', '#efdcc0');
      for (let i = 0; i < 260; i++) { ctx.fillStyle = 'rgba(120,80,40,0.35)'; ctx.beginPath(); ctx.arc(rnd() * w, rnd() * h, rnd() * 1.6 + 0.4, 0, TAU); ctx.fill(); }
      const cx = w / 2, cy = h / 2;
      glow(ctx, cx, cy, 260, '#ffb04a', 0.45);
      glow(ctx, cx, cy, 70, '#ff9a2e', 1);
      const pc = ['#3f7fb8', '#c8572f', '#6f9a3c', '#8a5bb0', '#d89a1c', '#2f9a8c'];
      for (let i = 0; i < 6; i++) {
        const a = 140 + i * 72, b = a * (0.55 + rnd() * 0.08), rot = -0.25 + i * 0.04;
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
        ctx.strokeStyle = 'rgba(70,45,25,0.45)'; ctx.lineWidth = 1.6;
        ctx.setLineDash(i % 2 ? [6, 10] : []);
        ctx.beginPath(); ctx.ellipse(0, 0, a, b, 0, 0, TAU); ctx.stroke();
        const t = rnd() * TAU, px = Math.cos(t) * a, py = Math.sin(t) * b;
        glow(ctx, px, py, 34, pc[i], 0.25);
        ctx.setLineDash([]); ctx.fillStyle = pc[i];
        ctx.beginPath(); ctx.arc(px, py, 9 + i * 2.5, 0, TAU); ctx.fill();
        ctx.restore();
      }
    },
  },
  {
    title: '개기일식', year: 2026, medium: '디지털 회화',
    curator: '가운데 검은 원보다 그 둘레의 가는 빛줄기를 보세요. 가장 어두울 때 비로소 드러나는 빛, 이 전시가 말하는 "버려진 것의 두 번째 삶"과도 닮아 있습니다.',
    desc: '달이 해를 완전히 가린 몇 분. 가장 어두운 순간에야 보이는 코로나의 가는 빛줄기를 그렸습니다.',
    w: 1024, h: 1024,
    paint(ctx, w, h, rnd) {
      ground(ctx, w, h, '#0b0d22', '#020208');
      stars(ctx, w, h, rnd, 260, 1.2);
      const cx = w / 2, cy = h / 2, R = 170;
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 420; i++) {
        const a = rnd() * TAU, len = R * (1.1 + rnd() ** 2 * 1.7);
        const g = ctx.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        g.addColorStop(0.55, 'rgba(255,245,225,0.22)'); g.addColorStop(1, 'rgba(255,245,225,0)');
        ctx.strokeStyle = g; ctx.lineWidth = 1 + rnd() * 2.5;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(cx + Math.cos(a + 0.1) * len * 0.6, cy + Math.sin(a + 0.1) * len * 0.6, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        ctx.stroke();
      }
      glow(ctx, cx, cy, R * 1.6, '#fff1d8', 0.6);
      glow(ctx, cx + R * 0.7, cy - R * 0.72, 30, '#ff5a6e', 0.9);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#030308'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    },
  },
  {
    title: '고리를 두른 행성', year: 2026, medium: '디지털 회화',
    curator: '고리가 행성 앞과 뒤를 동시에 지나갑니다. 뒤쪽 고리는 몸에 가려지고 앞쪽 고리는 그림자를 드리우지요. 빛의 순서를 찾아보시면 재미있습니다.',
    desc: '얼음 조각으로 된 고리가 행성의 몸에 그림자를 드리웁니다. 빛과 그림자가 서로를 가로지르는 순간을 담았습니다.',
    w: 1280, h: 1024,
    paint(ctx, w, h, rnd) {
      ground(ctx, w, h, '#0d0a1f', '#04030b');
      stars(ctx, w, h, rnd, 600);
      const cx = w * 0.5, cy = h * 0.52, R = 230;
      const ring = (front) => {
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.32);
        for (let i = 0; i < 90; i++) {
          const rr = R * (1.3 + i / 90 * 0.95);
          ctx.strokeStyle = `rgba(${220 + rnd() * 35 | 0},${190 + rnd() * 40 | 0},${150 + rnd() * 50 | 0},${0.1 + rnd() * 0.3})`;
          ctx.lineWidth = 1 + rnd() * 2;
          ctx.beginPath(); ctx.ellipse(0, 0, rr, rr * 0.22, 0, front ? 0 : Math.PI, front ? Math.PI : TAU); ctx.stroke();
        }
        ctx.restore();
      };
      ring(false);
      const g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      g.addColorStop(0, '#f6d7a4'); g.addColorStop(0.5, '#c98b5a'); g.addColorStop(1, '#2a1830');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
      for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(90,40,30,${0.05 + rnd() * 0.12})`; ctx.fillRect(cx - R, cy - R + i * 34 + rnd() * 10, R * 2, 8 + rnd() * 16); }
      ctx.restore();
      ring(true);
    },
  },
  {
    title: '달의 여덟 얼굴', year: 2025, medium: '연작 · 디지털',
    curator: '왼쪽 위에서 시작해 오른쪽 아래까지 읽어 보세요. 한 달이 한 장에 담겨 있습니다. 차오르고 기우는 리듬이 한 줄 시처럼 읽힙니다.',
    desc: '그믐에서 보름을 지나 다시 그믐까지, 한 달 동안 달이 보여 주는 여덟 얼굴을 한 장에 나란히 놓았습니다.',
    w: 1280, h: 768,
    paint(ctx, w, h, rnd) {
      ground(ctx, w, h, '#f6ead6', '#ecd8ba');
      const r = 62;
      for (let i = 0; i < 8; i++) {
        const cx = 110 + (i % 4) * 353, cy = i < 4 ? h * 0.3 : h * 0.72;
        const p = i / 8;
        ctx.fillStyle = '#3a3148'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
        const lit = Math.cos(p * TAU); // 1 = 그믐, -1 = 보름
        ctx.fillStyle = '#fff6e2';
        ctx.beginPath();
        if (p <= 0.5) { ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2); ctx.ellipse(cx, cy, Math.abs(lit) * r, r, 0, Math.PI / 2, -Math.PI / 2, lit < 0); }
        else { ctx.arc(cx, cy, r, Math.PI / 2, -Math.PI / 2); ctx.ellipse(cx, cy, Math.abs(lit) * r, r, 0, -Math.PI / 2, Math.PI / 2, lit < 0); }
        ctx.fill();
        for (let k = 0; k < 9; k++) { ctx.fillStyle = 'rgba(120,110,100,0.25)'; ctx.beginPath(); ctx.arc(cx + (rnd() - 0.5) * r * 1.4, cy + (rnd() - 0.5) * r * 1.4, 4 + rnd() * 10, 0, TAU); ctx.fill(); }
        ctx.restore();
        glow(ctx, cx, cy, r * 1.8, '#e0a040', 0.08 + (1 - lit) * 0.06);
      }
    },
  },
];

// ---------- 새 작품을 걸 빈 자리 6개 ----------
// 작품이 준비되면 해당 자리의 title·artist·year·medium·size·desc 를 고치고 image: 'works/파일이름.jpg' 를 넣으세요.
for (let k = 6; k <= 11; k++) {
  ARTWORKS.push({
    title: `작품 준비 중 ${String(k).padStart(2, '0')}`,
    desc: '곧 새로운 업싸이클링 작품이 걸릴 자리입니다.',
    curator: '이 자리에는 곧 새 작품이 걸립니다. 버려진 재료가 어떤 모습으로 다시 태어날지, 다음 전시를 기다려 주세요.',
    w: 1200, h: 1500,
    paint(ctx, w, h, rnd) {
      // 밑칠한 리넨 캔버스
      ground(ctx, w, h, '#f6efe2', '#ece1cd');
      for (let i = 0; i < 5000; i++) { ctx.fillStyle = `rgba(120,95,60,${0.03 + rnd() * 0.05})`; ctx.fillRect(rnd() * w, rnd() * h, rnd() < 0.5 ? 6 : 1, rnd() < 0.5 ? 1 : 6); }
      ctx.strokeStyle = 'rgba(150,110,60,0.35)'; ctx.lineWidth = 3; ctx.strokeRect(80, 80, w - 160, h - 160);
      ctx.fillStyle = '#b08a52'; ctx.textAlign = 'center';
      ctx.font = '700 120px "Binggrae", sans-serif'; ctx.fillText(String(k).padStart(2, '0'), w / 2, h / 2 - 20);
      ctx.font = '400 58px "Binggrae", sans-serif'; ctx.fillStyle = '#8c7458'; ctx.fillText('작품 준비 중', w / 2, h / 2 + 80);
    },
  });
}

// 같은 그림이 매번 같게 나오도록 작품마다 고정된 난수를 씁니다.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 작품 한 점을 캔버스로 만들어 돌려줍니다 (image 가 있으면 그 이미지를 그림).
export async function renderArtwork(art, i) {
  if (art.image) {
    const img = new Image();
    img.src = art.image;
    await img.decode();
    const c = document.createElement('canvas');
    const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  const c = document.createElement('canvas');
  c.width = art.w; c.height = art.h;
  art.paint(c.getContext('2d'), art.w, art.h, seeded(1009 * (i + 1)));
  return c;
}
