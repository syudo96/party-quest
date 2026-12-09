/*
 * Party Quest 3D描画レイヤー（Three.js）
 * ・ゲームのロジックは一切持たない。client.js から渡される state / ev を見て描くだけ
 * ・Three.js を使うのはこのファイルだけ（index.html の importmap で CDN から読み込む）
 *
 * 窓口（client.js から呼ぶ）:
 *   const view = createView(canvas, { onHop })
 *   view.reset(players, mode)   … 試合開始時。キャラを作り直す
 *   view.setState(st)           … state を受け取るたびに呼ぶ
 *   view.playEvent(ev)          … ev（サイコロ・移動・コイン増減など）の演出
 *   view.setActive(bool)        … ゲーム画面を表示している間だけ描画する
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PQ = window.PQ;
const R = PQ.RULES;

// ===== 寸法・色 =====
const GAP = 1.15;        // マスの間隔
const TILE_W = 1.0;      // マスの幅
const TILE_H = 0.4;      // マスの高さ
const TOP = TILE_H;      // マス上面の高さ（キャラが立つ高さ）
const CHAR_SCALE = 0.95;  // キャラの大きさ
const CHAR_H = 0.95 * CHAR_SCALE; // キャラの身長（頭のてっぺんまで）
const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", Meiryo, system-ui, sans-serif';

const TILE_COLORS = {
  start: 0x7fd3ff, plus: 0x5aa9ec, minus: 0xa58be0, item: 0xf28b8b,
  shop: 0xf7d062, event: 0x82d07f, trophy: 0xffd659,
};

// カメラ：斜め約50°の見下ろし
const CAM_TARGET = new THREE.Vector3(0, 0, 0.35);
const CAM_DIR = new THREE.Vector3(0, Math.sin(THREE.MathUtils.degToRad(50)), Math.cos(THREE.MathUtils.degToRad(50)));
const CAM_DIST = 13.2;

// 同じマスに複数人いるときのずらし方
const OFFSETS = {
  1: [[0, 0]],
  2: [[-0.24, 0], [0.24, 0]],
  3: [[-0.25, -0.14], [0.25, -0.14], [0, 0.19]],
  4: [[-0.25, -0.18], [0.25, -0.18], [-0.25, 0.2], [0.25, 0.2]],
};

function tilePos(i, out = new THREE.Vector3()) {
  const t = PQ.BOARD[i];
  return out.set((t.x - (PQ.BOARD_COLS - 1) / 2) * GAP, 0, (t.y - (PQ.BOARD_ROWS - 1) / 2) * GAP);
}

// ===== マテリアル（同じ色は使い回す） =====
const matCache = new Map();
function mat(color, extra) {
  const key = color + ':' + JSON.stringify(extra || {});
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial(Object.assign({ color, flatShading: true, roughness: 0.8, metalness: 0 }, extra)));
  }
  return matCache.get(key);
}
const GOLD = new THREE.MeshStandardMaterial({ color: 0xffc83d, metalness: 0.55, roughness: 0.32, emissive: 0x3a2600, flatShading: true });
const GOLD_DS = GOLD.clone();
GOLD_DS.side = THREE.DoubleSide;

function mk(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ===== 形（ジオメトリ）は最初に1回だけ作って使い回す =====
const GEO = {
  tile: new RoundedBoxGeometry(TILE_W, TILE_H, TILE_W, 3, 0.12),
  pedestal: new RoundedBoxGeometry(0.72, 0.22, 0.72, 2, 0.06),
  icon: new THREE.PlaneGeometry(0.8, 0.8),
  body: new THREE.CapsuleGeometry(0.2, 0.2, 3, 10),
  head: new THREE.SphereGeometry(0.25, 12, 9),
  foot: new THREE.SphereGeometry(0.085, 8, 6),
  arm: new THREE.SphereGeometry(0.07, 8, 6),
  eye: new THREE.SphereGeometry(0.034, 8, 6),
  shine: new THREE.SphereGeometry(0.012, 6, 4),
  cheek: new THREE.SphereGeometry(0.045, 8, 6),
  mouth: new THREE.TorusGeometry(0.04, 0.012, 6, 10, Math.PI),
  capDome: new THREE.SphereGeometry(0.265, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45),
  capBrim: new THREE.CylinderGeometry(0.17, 0.17, 0.03, 12),
  crown: new THREE.CylinderGeometry(0.15, 0.14, 0.1, 10, 1, true),
  crownSpike: new THREE.ConeGeometry(0.035, 0.09, 4),
  gem: new THREE.SphereGeometry(0.03, 6, 4),
  lens: new THREE.TorusGeometry(0.065, 0.013, 6, 14),
  bridge: new THREE.CylinderGeometry(0.008, 0.008, 0.07, 4),
  ear: new THREE.SphereGeometry(0.09, 8, 6),
  earIn: new THREE.SphereGeometry(0.05, 8, 6),
  stem: new THREE.CylinderGeometry(0.012, 0.012, 0.1, 4),
  leaf: new THREE.SphereGeometry(0.1, 8, 5),
  coin: new THREE.CylinderGeometry(0.13, 0.13, 0.035, 16),
  arrow: new THREE.ConeGeometry(0.12, 0.24, 4),
  puff: new THREE.IcosahedronGeometry(0.12, 0),
  die: new RoundedBoxGeometry(0.6, 0.6, 0.6, 3, 0.08),
};

/* =====================================================================
 * Canvas で作るテクスチャ（マスのアイコン・サイコロの目・浮かぶ文字）
 * ===================================================================== */
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function pathCircle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
function pathRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function outlined(ctx, text, x, y, size, fill, stroke) {
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(4, size * 0.22);
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}
function coin2d(ctx, x, y, r) {
  ctx.fillStyle = '#d99a14'; pathCircle(ctx, x, y + r * 0.15, r); ctx.fill();
  ctx.fillStyle = '#ffd34d'; pathCircle(ctx, x, y, r); ctx.fill();
  ctx.strokeStyle = '#c98a10'; ctx.lineWidth = r * 0.14; pathCircle(ctx, x, y, r * 0.68); ctx.stroke();
}
function spike2d(ctx, x, y, r) {
  ctx.fillStyle = '#5b3f8f';
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rr = i % 2 === 0 ? r * 1.35 : r * 0.85;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7a58b8'; pathCircle(ctx, x, y, r * 0.8); ctx.fill();
}
const PIPS = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
function pips2d(ctx, cx, cy, size, n, color) {
  ctx.fillStyle = color || (n === 1 ? '#e04848' : '#2a2a3a');
  for (const [px, py] of PIPS[n]) {
    pathCircle(ctx, cx + px * size * 0.27, cy + py * size * 0.27, size * (n === 1 ? 0.14 : 0.095)); ctx.fill();
  }
}

// マス上面に貼るアイコン（透明背景）
const iconCache = {};
function tileIcon(type) {
  if (iconCache[type] !== undefined) return iconCache[type];
  let tex = null;
  const S = 128, c = S / 2;
  const draw = {
    start: (ctx) => { outlined(ctx, 'START', c, c - 14, 30, '#fff', '#2f78bd'); outlined(ctx, '➜', c, c + 26, 34, '#fff', '#2f78bd'); },
    plus: (ctx) => { coin2d(ctx, c, c - 14, 26); outlined(ctx, '+3', c, c + 34, 30, '#fff', '#2f78bd'); },
    minus: (ctx) => { spike2d(ctx, c, c - 14, 20); outlined(ctx, '-3', c, c + 34, 30, '#fff', '#5b3f8f'); },
    item: (ctx) => {
      ctx.fillStyle = '#fff4e6'; ctx.strokeStyle = '#8a3a3a'; ctx.lineWidth = 4;
      pathRoundRect(ctx, c - 32, c - 26, 64, 56, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e04848'; ctx.fillRect(c - 7, c - 26, 14, 56); ctx.fillRect(c - 32, c - 8, 64, 12);
      outlined(ctx, '?', c, c + 2, 40, '#ffd34d', '#8a3a3a');
    },
    shop: (ctx) => { coin2d(ctx, c - 16, c - 6, 18); coin2d(ctx, c + 16, c - 6, 18); coin2d(ctx, c, c - 24, 18); outlined(ctx, 'SHOP', c, c + 36, 26, '#fff', '#a07612'); },
    event: (ctx) => {
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#3a2a2a'; ctx.lineWidth = 4;
      pathRoundRect(ctx, c - 34, c - 34, 68, 68, 14); ctx.fill(); ctx.stroke();
      pips2d(ctx, c, c, 68, 5);
    },
  };
  if (draw[type]) tex = canvasTexture(S, S, draw[type]);
  iconCache[type] = tex;
  return tex;
}

// サイコロの面（BoxGeometry の面の順番：+x, -x, +y, -y, +z, -z）
const DIE_FACE_ORDER = [3, 4, 1, 6, 2, 5];
let dieMaterials = null;
function getDieMaterials() {
  if (!dieMaterials) {
    dieMaterials = DIE_FACE_ORDER.map((n) => new THREE.MeshStandardMaterial({
      map: canvasTexture(128, 128, (ctx, w) => { ctx.fillStyle = '#fffaf0'; ctx.fillRect(0, 0, w, w); pips2d(ctx, w / 2, w / 2, w, n); }),
      roughness: 0.55,
    }));
  }
  return dieMaterials;
}
// 出目 n の面を真上に向ける回転
const FACE_UP = {
  1: new THREE.Quaternion(),
  2: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2),
  3: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
  4: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2),
  5: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
  6: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI),
};

// 浮かぶ文字（スプライト）
function textSprite(text, color) {
  const tex = canvasTexture(256, 112, (ctx, w, h) => outlined(ctx, text, w / 2, h / 2, 56, color, 'rgba(40,30,30,0.9)'));
  const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const s = new THREE.Sprite(m);
  s.scale.set(1.3, 0.57, 1);
  s.renderOrder = 10;
  return s;
}

/* =====================================================================
 * モデル（キャラ・トロフィー・装飾）
 * ===================================================================== */

// キャラ：カプセル（体）＋球（頭）＋小物。足元が原点
function buildCharacter(colorId, hatId) {
  const base = new THREE.Color(PQ.colorHex(colorId));
  const cBody = base.getHex();
  const cHead = base.clone().lerp(new THREE.Color(0xffffff), 0.1).getHex();
  const cDark = base.clone().multiplyScalar(0.7).getHex();
  const cLight = base.clone().lerp(new THREE.Color(0xffffff), 0.45).getHex();

  const root = new THREE.Group();
  const inner = new THREE.Group(); // つぶれ・伸びの演出用
  root.add(inner);

  inner.add(mk(GEO.body, mat(cBody), 0, 0.3, 0));
  for (const sx of [-1, 1]) {
    const f = mk(GEO.foot, mat(cDark), sx * 0.1, 0.05, 0.04);
    f.scale.set(1, 0.6, 1.3);
    inner.add(f);
    inner.add(mk(GEO.arm, mat(cBody), sx * 0.22, 0.32, 0.02));
  }

  const head = new THREE.Group();
  head.position.y = 0.66;
  inner.add(head);
  head.add(mk(GEO.head, mat(cHead)));

  const black = mat(0x2a2030, { flatShading: false, roughness: 0.4 });
  const white = mat(0xffffff, { flatShading: false });
  const pink = mat(0xff8a9a, { flatShading: false });
  for (const sx of [-1, 1]) {
    const e = mk(GEO.eye, black, sx * 0.085, 0.03, 0.215);
    e.scale.set(1, 1.25, 0.6);
    head.add(e);
    head.add(mk(GEO.shine, white, sx * 0.085 + 0.012, 0.05, 0.236));
    const ch = mk(GEO.cheek, pink, sx * 0.15, -0.05, 0.19);
    ch.scale.set(1, 0.6, 0.35);
    head.add(ch);
  }
  const mouth = mk(GEO.mouth, black, 0, -0.035, 0.236);
  mouth.rotation.z = Math.PI; // 下向きの弧 = にっこり
  head.add(mouth);

  // 帽子・アクセサリー
  if (hatId === 'cap') {
    head.add(mk(GEO.capDome, mat(cDark), 0, 0.02, 0));
    const brim = mk(GEO.capBrim, mat(cDark), 0, 0.075, 0.17);
    brim.scale.set(1, 1, 0.75);
    head.add(brim);
  } else if (hatId === 'crown') {
    head.add(mk(GEO.crown, GOLD_DS, 0, 0.27, 0));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      head.add(mk(GEO.crownSpike, GOLD, Math.sin(a) * 0.145, 0.355, Math.cos(a) * 0.145));
    }
    head.add(mk(GEO.gem, mat(0xff4a5a, { flatShading: false, roughness: 0.3 }), 0, 0.27, 0.15));
  } else if (hatId === 'glasses') {
    const frame = mat(0x222222, { flatShading: false });
    for (const sx of [-1, 1]) head.add(mk(GEO.lens, frame, sx * 0.085, 0.03, 0.235));
    const br = mk(GEO.bridge, frame, 0, 0.03, 0.24);
    br.rotation.z = Math.PI / 2;
    head.add(br);
  } else if (hatId === 'bear') {
    for (const sx of [-1, 1]) {
      head.add(mk(GEO.ear, mat(cBody), sx * 0.17, 0.19, -0.02));
      head.add(mk(GEO.earIn, mat(cLight), sx * 0.17, 0.19, 0.035));
    }
  } else if (hatId === 'leaf') {
    head.add(mk(GEO.stem, mat(0x3c7a2e), 0, 0.29, 0));
    const lf = mk(GEO.leaf, mat(0x5cc85c), 0.08, 0.35, 0);
    lf.scale.set(1.3, 0.25, 0.65);
    lf.rotation.z = 0.5;
    head.add(lf);
  }

  root.scale.setScalar(CHAR_SCALE);
  return { root, inner, head };
}

// トロフィー（金色のプリミティブ）。台座の下が原点
function buildTrophy() {
  const g = new THREE.Group();
  const prof = [
    new THREE.Vector2(0.0, 0.36), new THREE.Vector2(0.05, 0.37), new THREE.Vector2(0.12, 0.43),
    new THREE.Vector2(0.18, 0.54), new THREE.Vector2(0.21, 0.66), new THREE.Vector2(0.22, 0.74),
  ];
  g.add(mk(new THREE.LatheGeometry(prof, 12), GOLD_DS));
  for (const sx of [-1, 1]) {
    const h = mk(new THREE.TorusGeometry(0.08, 0.022, 6, 10, Math.PI), GOLD, sx * 0.21, 0.6, 0);
    h.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(h);
  }
  g.add(mk(new THREE.CylinderGeometry(0.03, 0.04, 0.24, 8), GOLD, 0, 0.24, 0));
  g.add(mk(new THREE.CylinderGeometry(0.15, 0.17, 0.12, 10), mat(0x9c6a2a), 0, 0.06, 0));
  return g;
}

function buildTree(s) {
  const g = new THREE.Group();
  g.add(mk(new THREE.CylinderGeometry(0.07, 0.1, 0.55, 6), mat(0x8a5a36), 0, 0.27, 0));
  g.add(mk(new THREE.IcosahedronGeometry(0.45, 0), mat(0x5fb04a), 0, 0.85, 0));
  g.add(mk(new THREE.IcosahedronGeometry(0.34, 0), mat(0x76c35a), 0.25, 0.7, 0.12));
  g.add(mk(new THREE.IcosahedronGeometry(0.3, 0), mat(0x6abb52), -0.22, 0.72, -0.08));
  g.scale.setScalar(s);
  return g;
}
function buildRock(s) {
  const m = mk(new THREE.DodecahedronGeometry(0.3, 0), mat(0xa3abb0), 0, 0.1, 0);
  m.scale.set(s, s * 0.7, s);
  m.rotation.y = s * 3;
  return m;
}
function buildBush(s) {
  const g = new THREE.Group();
  g.add(mk(new THREE.IcosahedronGeometry(0.26, 0), mat(0x8fd06a), 0, 0.18, 0));
  g.add(mk(new THREE.IcosahedronGeometry(0.2, 0), mat(0xa6dc80), 0.24, 0.13, 0.05));
  g.add(mk(new THREE.IcosahedronGeometry(0.18, 0), mat(0x7cc45c), -0.22, 0.12, 0.02));
  g.scale.setScalar(s);
  return g;
}
function buildHouse(wall, roof) {
  const g = new THREE.Group();
  g.add(mk(new THREE.BoxGeometry(0.9, 0.7, 0.8), mat(wall), 0, 0.35, 0));
  const r = mk(new THREE.ConeGeometry(0.78, 0.5, 4), mat(roof), 0, 0.95, 0);
  r.rotation.y = Math.PI / 4;
  r.scale.set(1, 1, 0.9);
  g.add(r);
  g.add(mk(new THREE.BoxGeometry(0.22, 0.38, 0.04), mat(0xf2c38f), 0.12, 0.19, 0.41));
  g.add(mk(new THREE.BoxGeometry(0.14, 0.3, 0.14), mat(0xe8d8c0), -0.22, 1.05, 0));
  return g;
}
function buildFlower(color) {
  const g = new THREE.Group();
  g.add(mk(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 4), mat(0x4f9a3a), 0, 0.07, 0));
  g.add(mk(new THREE.IcosahedronGeometry(0.045, 0), mat(color), 0, 0.15, 0));
  return g;
}
function buildCoinPile() {
  const g = new THREE.Group();
  const spots = [[0, 0, 0], [0.18, 0, 0.05], [-0.15, 0, 0.1], [0.05, 0.035, 0.03], [0.02, 0.07, 0.02], [-0.05, 0, -0.16], [0.12, 0.035, -0.08]];
  for (const [x, y, z] of spots) {
    const c = mk(GEO.coin, GOLD, x, 0.02 + y, z);
    c.rotation.set((Math.random() - 0.5) * 0.3, Math.random() * 3, (Math.random() - 0.5) * 0.3);
    g.add(c);
  }
  return g;
}

/* =====================================================================
 * ビュー本体
 * ===================================================================== */
export function createView(canvas, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); // スマホ負荷対策
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc4e8f5);

  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
  let zoom = 0.82; // ステップ7：初期ズームを寄せて盤を大きく見せる（小さいほど近い）
  function applyCamera() {
    camera.position.copy(CAM_TARGET).addScaledVector(CAM_DIR, CAM_DIST * zoom);
    camera.lookAt(CAM_TARGET);
  }
  applyCamera();

  // ライト：環境光＋平行光源1つ（影は低解像度）
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.0);
  sun.position.set(5, 12, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 30 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  // ---------- ボード ----------
  const boardGroup = new THREE.Group();
  scene.add(boardGroup);
  const spinners = []; // 回転させる飾り（トロフィー）

  {
    const far = new THREE.Mesh(new THREE.CircleGeometry(18, 28), mat(0xb6e29b));
    far.rotation.x = -Math.PI / 2;
    far.position.y = -0.6;
    far.receiveShadow = true;
    boardGroup.add(far);

    boardGroup.add(mk(new RoundedBoxGeometry(12.6, 0.6, 7.6, 2, 0.25), mat(0x86c95f), 0, -0.3, 0));
    const innerGrass = new THREE.Mesh(new THREE.PlaneGeometry(GAP * 7 - 0.25, GAP * 3 - 0.25), mat(0x9bd77a));
    innerGrass.rotation.x = -Math.PI / 2;
    innerGrass.position.y = 0.01;
    innerGrass.receiveShadow = true;
    boardGroup.add(innerGrass);

    // マス
    const p = new THREE.Vector3();
    for (const t of PQ.BOARD) {
      tilePos(t.i, p);
      boardGroup.add(mk(GEO.tile, mat(TILE_COLORS[t.type], { flatShading: false, roughness: 0.7 }), p.x, TILE_H / 2, p.z));
      const tex = tileIcon(t.type);
      if (tex) {
        const icon = new THREE.Mesh(GEO.icon, new THREE.MeshStandardMaterial({
          map: tex, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2,
        }));
        icon.rotation.x = -Math.PI / 2;
        icon.position.set(p.x, TOP + 0.003, p.z);
        icon.receiveShadow = true;
        boardGroup.add(icon);
      }
      if (t.type === 'trophy') {
        // 紫の台座＋回る金のトロフィー（画像4）
        boardGroup.add(mk(GEO.pedestal, mat(0x9d74d6, { flatShading: false }), p.x, TOP + 0.11, p.z));
        const tr = buildTrophy();
        tr.position.set(p.x, TOP + 0.22, p.z);
        tr.scale.setScalar(0.9);
        boardGroup.add(tr);
        spinners.push(tr);
      }
    }

    // 装飾（盤の外：家・木・岩・茂み、奥に丘）
    const place = (obj, x, z, ry = 0) => { obj.position.set(x, obj.position.y, z); obj.rotation.y = ry; boardGroup.add(obj); return obj; };
    place(buildHouse(0x6fb6ff, 0xff6f8a), -5.6, -2.9, 0.3);
    place(buildHouse(0xffd36b, 0xff9a4a), 5.5, -2.95, -0.4);
    place(buildHouse(0x8fd67a, 0x4a9dff), 5.75, 3.0, -0.8);
    place(buildTree(1.0), -5.75, 0.3);
    place(buildTree(0.85), -5.6, 2.9);
    place(buildTree(1.1), 5.8, 0.4);
    place(buildTree(0.8), -1.8, -3.45);
    place(buildTree(0.9), 2.4, -3.45);
    place(buildRock(1.0), -3.6, 3.35);
    place(buildRock(0.7), 3.4, 3.4);
    place(buildRock(0.8), 0.5, -3.4);
    place(buildBush(1.0), -4.6, -3.35);
    place(buildBush(0.9), 4.2, -3.4);
    place(buildBush(0.8), -1.2, 3.4);
    place(buildBush(0.9), 1.6, 3.38);
    // 内側の芝生の飾り
    place(buildCoinPile(), -2.6, 0.55);
    place(buildCoinPile(), 2.7, 0.4);
    place(buildBush(0.7), -1.6, -0.75);
    place(buildBush(0.6), 1.7, -0.8);
    const flowerColors = [0xff9fb8, 0xfff07a, 0xb79cff, 0xffffff];
    [[-3.3, -0.5], [-0.8, 0.9], [0.9, 0.95], [3.3, -0.6], [-2.2, -0.9], [2.1, 0.9]].forEach(([x, z], i) => place(buildFlower(flowerColors[i % 4]), x, z));
    // 奥の丘（画面上端からはみ出さないよう低めにする）
    [[-5.2, -5.4, 1.5, 0.9], [-2.3, -6.0, 1.9, 1.2], [1.6, -5.9, 1.7, 1.0], [5.0, -5.3, 1.4, 0.8]].forEach(([x, z, r, h]) => {
      const hill = mk(new THREE.ConeGeometry(r, h, 7, 1), mat(0x9ed47e), x, h / 2 - 0.35, z);
      boardGroup.add(hill);
    });
  }

  // ---------- ミニゲーム（仮）ステージ：回る氷の円盤 ----------
  const miniGroup = new THREE.Group();
  miniGroup.visible = false;
  scene.add(miniGroup);
  const miniDisc = new THREE.Group();
  {
    const water = new THREE.Mesh(new THREE.CircleGeometry(30, 32), mat(0x55b8e6, { roughness: 0.3 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.45;
    water.receiveShadow = true;
    miniGroup.add(water);
    miniGroup.add(miniDisc);
    miniDisc.add(mk(new THREE.CylinderGeometry(3.2, 3.35, 0.7, 20), mat(0xd8f2ff, { roughness: 0.35 }), 0, -0.35, 0));
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.02, 20), mat(0xc2e8fb, { roughness: 0.3 }));
    ring.position.y = 0.005;
    ring.receiveShadow = true;
    miniDisc.add(ring);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const cr = mk(new THREE.ConeGeometry(0.16, 0.6, 5), mat(0xe8f8ff, { roughness: 0.2 }), Math.cos(a) * 3.25, -0.05, Math.sin(a) * 3.25);
      cr.rotation.z = Math.cos(a) * 0.6;
      cr.rotation.x = -Math.sin(a) * 0.6;
      miniDisc.add(cr);
    }
  }

  // ---------- ボムパス用アリーナ ----------
  const bombGroup = new THREE.Group();
  bombGroup.visible = false;
  scene.add(bombGroup);
  {
    const water = new THREE.Mesh(new THREE.CircleGeometry(30, 32), mat(0x55b8e6, { roughness: 0.3 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.5;
    water.receiveShadow = true;
    bombGroup.add(water);
    // 砂色の円形アリーナ（上面が y=0。半径は core.js の BOMB_ARENA_R と一致）
    bombGroup.add(mk(new THREE.CylinderGeometry(PQ.RULES.BOMB_ARENA_R, PQ.RULES.BOMB_ARENA_R + 0.18, 0.7, 26), mat(0xe8b04b, { roughness: 0.9 }), 0, -0.35, 0));
    const border = new THREE.Mesh(new THREE.TorusGeometry(PQ.RULES.BOMB_ARENA_R - 0.05, 0.055, 8, 40), mat(0xe04848, { roughness: 0.6 }));
    border.rotation.x = Math.PI / 2;
    border.position.y = 0.02;
    bombGroup.add(border);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), mat(0xf2cd7e, { roughness: 0.9 }));
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.006;
    inner.receiveShadow = true;
    bombGroup.add(inner);
  }
  // 爆弾の小物（持ち主の頭上で点滅させる）
  const bombProp = buildBomb();
  bombProp.scale.setScalar(2.1);
  bombProp.visible = false;
  scene.add(bombProp);

  // かいてんブレードの刃（ステップ7）：ボムパスと同じアリーナの上で使う。位置は state.mg.blades から反映
  const bladeGroup = new THREE.Group();
  bladeGroup.visible = false;
  scene.add(bladeGroup);
  const bladeMeshes = [];
  for (let i = 0; i < 3; i++) {
    const bg = new THREE.Group();
    const discMat = mat(0xd7dde6, { metalness: 0.65, roughness: 0.3 });
    bg.add(mk(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 24), discMat, 0, 0, 0));
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const tooth = mk(new THREE.BoxGeometry(0.22, 0.07, 0.13), discMat, Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48);
      tooth.rotation.y = -a;
      bg.add(tooth);
    }
    bg.add(mk(new THREE.SphereGeometry(0.13, 10, 8), mat(0xe14b4b, { roughness: 0.4 }), 0, 0.09, 0));
    bg.visible = false;
    bladeGroup.add(bg);
    bladeMeshes.push(bg);
  }

  // ---------- 連打発掘用ステージ ----------
  const digGroup = new THREE.Group();
  digGroup.visible = false;
  scene.add(digGroup);
  {
    const water = new THREE.Mesh(new THREE.CircleGeometry(30, 32), mat(0x7ec850, { roughness: 0.9 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.55;
    water.receiveShadow = true;
    digGroup.add(water);
    // 土の地面（上面が y=0）
    digGroup.add(mk(new RoundedBoxGeometry(11.5, 0.5, 6.4, 2, 0.15), mat(0x9a6a44, { roughness: 1 }), 0, -0.25, 0));
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 1.1), mat(0x86c95f));
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(0, 0.006, -2.6);
    grass.receiveShadow = true;
    digGroup.add(grass);
  }
  // 発掘の持ち物（プレイヤーごとの土の柱＋深さラベル）。キーは pid
  const digStations = new Map();
  const digColumnGeo = new THREE.BoxGeometry(0.55, 1, 0.55);
  digColumnGeo.translate(0, 0.5, 0); // 原点を底にして、scale.y で上に伸ばす
  function makeLabel() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 112;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(1.15, 0.5, 1);
    sp.renderOrder = 10;
    return {
      sprite: sp,
      update(text) {
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 256, 112);
        outlined(ctx, text, 128, 56, 52, '#ffffff', 'rgba(40,30,30,0.9)');
        tex.needsUpdate = true;
      },
    };
  }
  function stationX(idx, n) { return (idx - (n - 1) / 2) * 1.9; }
  function syncDigVisuals() {
    if (!st || !st.mg) return;
    const key = st.players.map((p) => p.id).join(',');
    if (syncDigVisuals.key !== key) {
      syncDigVisuals.key = key;
      for (const v of digStations.values()) { digGroup.remove(v.group); }
      digStations.clear();
      st.players.forEach((p, idx) => {
        const group = new THREE.Group();
        const x = stationX(idx, st.players.length);
        group.position.set(x, 0, 0.6);
        // 足元の穴（暗い円）
        const hole = new THREE.Mesh(new THREE.CircleGeometry(0.52, 18), mat(0x5e3d24, { roughness: 1 }));
        hole.rotation.x = -Math.PI / 2;
        hole.position.y = 0.008;
        hole.receiveShadow = true;
        group.add(hole);
        // 掘った土の柱（後ろに高くなる）
        const column = mk(digColumnGeo, mat(0x7d5230, { roughness: 1 }), 0, 0, -0.95);
        column.scale.y = 0.05;
        group.add(column);
        const label = makeLabel();
        label.sprite.position.set(0, 1.6, -0.95);
        group.add(label.sprite);
        digGroup.add(group);
        digStations.set(p.id, { group, column, label, lastDepth: -1 });
      });
    }
    for (const p of st.players) {
      const v = digStations.get(p.id);
      const mp = st.mg.players.find((x) => x.id === p.id);
      if (!v || !mp) continue;
      if (mp.depth !== v.lastDepth) {
        v.lastDepth = mp.depth;
        v.column.scale.y = Math.max(0.05, Math.min(2.4, mp.depth * 0.05));
        v.label.update(`${mp.depth}`);
        v.label.sprite.position.y = 1.0 + v.column.scale.y + 0.55;
      }
    }
  }

  // ---------- カラーフロア用ステージ（ステップ5） ----------
  const colorGroup = new THREE.Group();
  colorGroup.visible = false;
  scene.add(colorGroup);
  const colorTiles = []; // { mesh, colorIdx }
  {
    const base = new THREE.Mesh(new THREE.CircleGeometry(30, 32), mat(0x8a7a5c, { roughness: 1 }));
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.6;
    base.receiveShadow = true;
    colorGroup.add(base);
    // 4×4の床タイル（色は core.js の象限ルールと一致させる）
    const tileGeo = new RoundedBoxGeometry(1.3, 0.35, 1.3, 2, 0.06);
    for (let ix = 0; ix < 4; ix++) {
      for (let iz = 0; iz < 4; iz++) {
        const x = (ix - 1.5) * 1.38, z = (iz - 1.5) * 1.38;
        const ci = PQ.mgColorIndexAt(x, z);
        const m = mk(tileGeo, mat(new THREE.Color(PQ.MG_COLORS[ci].hex).getHex(), { roughness: 0.75 }), x, -0.175, z);
        colorGroup.add(m);
        colorTiles.push({ mesh: m, colorIdx: ci });
      }
    }
  }

  // ---------- タイミングストップ用ステージ（ステップ5） ----------
  const stopGroup = new THREE.Group();
  stopGroup.visible = false;
  scene.add(stopGroup);
  const STOP_BAR_Y = 1.55, STOP_BAR_Z = -0.7, STOP_HALF = 2.3; // 針位置 -1〜1 → x = pos * STOP_HALF
  let stopNeedle = null;
  const stopMarkers = new Map(); // pid → マーカー（止めた位置）
  {
    const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 32), mat(0xb6e29b, { roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.55;
    ground.receiveShadow = true;
    stopGroup.add(ground);
    stopGroup.add(mk(new RoundedBoxGeometry(11.5, 0.5, 6.4, 2, 0.15), mat(0xf2e3c2, { roughness: 1 }), 0, -0.25, 0));
    // バー本体
    stopGroup.add(mk(new THREE.BoxGeometry(STOP_HALF * 2 + 0.3, 0.34, 0.4), mat(0x3a3f52, { roughness: 0.6 }), 0, STOP_BAR_Y, STOP_BAR_Z));
    // 中心ゾーン（金色）
    const zoneW = R.STOP_ZONE * 2 * STOP_HALF;
    stopGroup.add(mk(new THREE.BoxGeometry(zoneW, 0.4, 0.44), GOLD, 0, STOP_BAR_Y, STOP_BAR_Z));
    // 両端の柱
    for (const sx of [-1, 1]) stopGroup.add(mk(new THREE.BoxGeometry(0.22, STOP_BAR_Y, 0.22), mat(0x6a7186), sx * (STOP_HALF + 0.25), STOP_BAR_Y / 2 - 0.05, STOP_BAR_Z));
    // 針（細い棒＋三角の先端）
    stopNeedle = new THREE.Group();
    const nm = new THREE.MeshStandardMaterial({ color: 0xff4a5a, emissive: 0x7a0f18, flatShading: true });
    stopNeedle.add(mk(new THREE.BoxGeometry(0.09, 1.0, 0.09), nm, 0, 0, 0));
    const tip = mk(new THREE.ConeGeometry(0.14, 0.3, 4), nm, 0, -0.62, 0);
    tip.rotation.x = Math.PI;
    stopNeedle.add(tip);
    stopNeedle.position.set(-STOP_HALF, STOP_BAR_Y, STOP_BAR_Z);
    stopGroup.add(stopNeedle);
  }
  function syncStopVisuals() {
    if (!st || !st.mg) return;
    // 針の位置は補間済みの値があればそちらを使う（ステップ7：針の動きも滑らかに）
    const sm = sampleMg(performance.now());
    const needle = sm && sm.needle != null ? sm.needle : st.mg.needle;
    if (stopNeedle && needle != null) stopNeedle.position.x = needle * STOP_HALF;
    const key = st.players.map((p) => p.id).join(',');
    if (syncStopVisuals.key !== key) {
      syncStopVisuals.key = key;
      for (const v of stopMarkers.values()) stopGroup.remove(v);
      stopMarkers.clear();
      for (const p of st.players) {
        const mkMarker = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8),
          new THREE.MeshStandardMaterial({ color: new THREE.Color(PQ.colorHex(p.color)).getHex(), emissive: 0x222222, flatShading: true }));
        mkMarker.position.set(0, STOP_BAR_Y, STOP_BAR_Z + 0.32);
        mkMarker.visible = false;
        stopGroup.add(mkMarker);
        stopMarkers.set(p.id, mkMarker);
      }
    }
    for (const p of st.players) {
      const mkMarker = stopMarkers.get(p.id);
      const mp = st.mg.players.find((x) => x.id === p.id);
      if (!mkMarker || !mp) continue;
      mkMarker.visible = !!mp.flag;
      if (mp.flag && mp.value != null) mkMarker.position.x = mp.value * STOP_HALF;
    }
  }

  // ---------- 手番の矢印 ----------
  const arrow = mk(GEO.arrow, new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0x6a4a00, flatShading: true }));
  arrow.rotation.x = Math.PI; // 下向き
  arrow.visible = false;
  scene.add(arrow);

  // ---------- サイコロ ----------
  const dice = [0, 1].map(() => {
    const m = mk(GEO.die, getDieMaterials());
    m.visible = false;
    scene.add(m);
    return { mesh: m, anim: null };
  });

  // ---------- 状態 ----------
  let st = null;
  let mode = 'board';
  let sceneKind = 'board'; // 'board' | 'mini'（仮ステージ） | 'bomb' | 'dig'
  const chars = new Map(); // pid → { root, inner, head, colorId, hat, move, placed, phase }
  const effects = [];

  /* =====================================================================
   * ミニゲームのスナップショット補間（ステップ7）
   * state.mg は 100ms 間隔で届くので、そのまま描くとカクついて見える。
   * 受信したスナップショットを貯め、「今より少し前（120ms）」の時刻で
   * 前後の2点を時刻ベースで補間する（フレームレートに依存しない）。
   * 最新のスナップショットより先の時刻は、直前の速度で少しだけ外挿する。
   * ===================================================================== */
  const MG_INTERP_DELAY = 120; // 補間の遅延（ms）
  const MG_EXTRAP_MAX = 80;    // 外挿の上限（ms）
  let mgSnaps = [];            // { t, mg } の配列（古い順）

  function pushMgSnap(mg) {
    const t = performance.now();
    if (mgSnaps.length && mgSnaps[mgSnaps.length - 1].mg.id !== mg.id) mgSnaps = [];
    if (mgSnaps.length && t - mgSnaps[mgSnaps.length - 1].t > 600) mgSnaps = []; // 間が空いたら貯め直す
    mgSnaps.push({ t, mg });
    while (mgSnaps.length > 8) mgSnaps.shift();
  }

  // a→b を係数 f で補間した mg を返す（離散的な項目は discrete＝最新の mg から取る）
  function interpMg(a, b, f, discrete) {
    const byId = new Map(a.players.map((p) => [p.id, p]));
    const players = b.players.map((pb) => {
      const pa = byId.get(pb.id) || pb;
      return Object.assign({}, pb, {
        x: pa.x + (pb.x - pa.x) * f,
        y: pa.y + (pb.y - pa.y) * f,
        depth: (pa.depth || 0) + ((pb.depth || 0) - (pa.depth || 0)) * f,
      });
    });
    const out = Object.assign({}, discrete, { players });
    if (b.blades) {
      out.blades = b.blades.map((bb, i) => {
        const ba = (a.blades || [])[i] || bb;
        return { x: ba.x + (bb.x - ba.x) * f, y: ba.y + (bb.y - ba.y) * f };
      });
    }
    if (a.needle != null && b.needle != null) out.needle = a.needle + (b.needle - a.needle) * f;
    return out;
  }

  // 「今」の表示用 mg（補間済み）を返す。貯まっていなければ null
  function sampleMg(now) {
    if (!mgSnaps.length) return null;
    const latest = mgSnaps[mgSnaps.length - 1];
    if (mgSnaps.length === 1) return latest.mg;
    const target = now - MG_INTERP_DELAY;
    if (target <= mgSnaps[0].t) return mgSnaps[0].mg;
    if (target >= latest.t) {
      // 外挿：直前2点の速度で、最大80ms先まで進める
      const prev = mgSnaps[mgSnaps.length - 2];
      const dt = Math.max(1, latest.t - prev.t);
      const f = 1 + Math.min(MG_EXTRAP_MAX, target - latest.t) / dt;
      return interpMg(prev.mg, latest.mg, f, latest.mg);
    }
    for (let i = 0; i < mgSnaps.length - 1; i++) {
      const A = mgSnaps[i], B = mgSnaps[i + 1];
      if (A.t <= target && target <= B.t) {
        return interpMg(A.mg, B.mg, (target - A.t) / Math.max(1, B.t - A.t), latest.mg);
      }
    }
    return latest.mg;
  }
  let active = false;
  let raf = 0;
  let last = performance.now();
  let lastW = 0, lastH = 0;

  function removeChar(pid) {
    const c = chars.get(pid);
    if (c) { scene.remove(c.root); chars.delete(pid); }
  }

  function ensureChars(players) {
    const ids = new Set(players.map((p) => p.id));
    for (const pid of Array.from(chars.keys())) if (!ids.has(pid)) removeChar(pid);
    players.forEach((p, i) => {
      const c = chars.get(p.id);
      if (c && c.colorId === p.color && c.hat === p.hat) return;
      if (c) removeChar(p.id);
      const built = buildCharacter(p.color, p.hat);
      // 後半の数値はステップ7のアニメーション用（前フレーム位置・速度・つぶれ時刻など）
      const nc = Object.assign(built, {
        colorId: p.color, hat: p.hat, move: null, placed: false, phase: i * 1.7,
        px: null, pz: null, vx: 0, vz: 0, bobPh: 0, squashAt: 0, bounceAt: 0, arrowProg: null,
      });
      scene.add(nc.root);
      chars.set(p.id, nc);
    });
  }

  // 止まっているキャラの立ち位置
  function restTarget(pid, out) {
    if (sceneKind === 'mini') {
      const n = st.players.length;
      const idx = st.players.findIndex((p) => p.id === pid);
      const a = (idx / n) * Math.PI * 2 + miniDisc.rotation.y * -1 + Math.PI / 2;
      return out.set(Math.cos(a) * 1.3, 0, Math.sin(a) * 1.3);
    }
    const p = st.players.find((x) => x.id === pid);
    const same = st.players.filter((x) => x.pos === p.pos && !(chars.get(x.id) || {}).move);
    const idx = Math.max(0, same.findIndex((x) => x.id === pid));
    const off = (OFFSETS[same.length] || OFFSETS[4])[idx] || [0, 0];
    tilePos(p.pos, out);
    return out.set(out.x + off[0], TOP, out.z + off[1]);
  }

  function headPos(pid, out = new THREE.Vector3()) {
    const c = chars.get(pid);
    if (!c) return out.set(0, 1, 0);
    return out.copy(c.root.position).add(new THREE.Vector3(0, CHAR_H + 0.15, 0));
  }

  // ---------- 演出 ----------
  function addEffect(obj, dur, fn, cleanup) {
    scene.add(obj);
    effects.push({ obj, start: performance.now(), dur, fn, cleanup });
  }

  function coinBurst(pos, n, up) {
    const material = GOLD.clone();
    material.transparent = true;
    const group = new THREE.Group();
    const items = [];
    for (let k = 0; k < n; k++) {
      const c = new THREE.Mesh(GEO.coin, material);
      c.rotation.x = Math.PI / 2; // 立てる
      const ang = Math.random() * Math.PI * 2;
      const spd = up ? 0.4 + Math.random() * 0.4 : 1.2 + Math.random() * 0.6;
      items.push({
        mesh: c,
        v: new THREE.Vector3(Math.cos(ang) * spd, up ? 2.6 + Math.random() * 0.8 : 1.6 + Math.random() * 0.6, Math.sin(ang) * spd),
        spin: 6 + Math.random() * 6,
      });
      group.add(c);
    }
    group.position.copy(pos);
    addEffect(group, 1100, (t) => {
      const T = t * 1.1;
      for (const it of items) {
        it.mesh.position.set(it.v.x * T, it.v.y * T - 4.5 * T * T, it.v.z * T);
        it.mesh.rotation.z = it.spin * T;
      }
      material.opacity = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    }, () => material.dispose());
  }

  function textPop(pos, text, color) {
    const s = textSprite(text, color);
    const p0 = pos.clone().add(new THREE.Vector3(0, 0.3, 0));
    s.position.copy(p0);
    addEffect(s, 1400, (t) => {
      s.position.y = p0.y + t * 0.7;
      s.material.opacity = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    }, () => { s.material.map.dispose(); s.material.dispose(); });
  }

  function trophyPop(pos) {
    const tr = buildTrophy();
    tr.position.copy(pos);
    addEffect(tr, 1800, (t) => {
      tr.position.y = pos.y + Math.min(1, t * 2) * 0.6;
      tr.rotation.y = t * Math.PI * 4;
      const s = t < 0.2 ? t / 0.2 : t > 0.85 ? (1 - t) / 0.15 : 1;
      tr.scale.setScalar(Math.max(0.001, s) * 1.2);
    }, () => {});
  }

  function poof(pos) {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, flatShading: true });
    const g = new THREE.Group();
    const parts = [];
    for (let k = 0; k < 7; k++) {
      const m = new THREE.Mesh(GEO.puff, material);
      const a = (k / 7) * Math.PI * 2;
      parts.push({ m, d: new THREE.Vector3(Math.cos(a), 0.4 + Math.random() * 0.5, Math.sin(a)) });
      g.add(m);
    }
    g.position.copy(pos).add(new THREE.Vector3(0, 0.3, 0));
    addEffect(g, 600, (t) => {
      for (const p of parts) { p.m.position.copy(p.d).multiplyScalar(t * 0.5); p.m.scale.setScalar(1 + t * 1.5); }
      material.opacity = 1 - t;
    }, () => material.dispose());
  }

  // キャラの足元座標（いなければ盤面から計算）
  function charPos(pid, out = new THREE.Vector3()) {
    const c = chars.get(pid);
    if (c) return out.copy(c.root.position);
    if (st) {
      const p = st.players.find((x) => x.id === pid);
      if (p && mode === 'board') { tilePos(p.pos, out); return out.set(out.x, TOP, out.z); }
    }
    return out.set(0, 0, 0);
  }

  // 飛翔体（グローブ／ボム）：from から to へ放物線で飛ばす
  function projectile(mesh, from, to, dur, onArrive) {
    mesh.position.copy(from);
    addEffect(mesh, dur, (t) => {
      mesh.position.lerpVectors(from, to, t);
      mesh.position.y += Math.sin(t * Math.PI) * 0.9;
      mesh.rotation.x = t * Math.PI * 4;
      mesh.rotation.z = t * Math.PI * 2;
      if (t > 0.92 && onArrive && !mesh.userData.arrived) { mesh.userData.arrived = true; onArrive(); }
    }, () => {});
  }

  // パンチグローブの簡易モデル（赤い球の塊）
  function buildGlove() {
    const g = new THREE.Group();
    const red = mat(0xe04848, { roughness: 0.5 });
    const main = mk(new THREE.SphereGeometry(0.17, 10, 8), red, 0, 0, 0);
    main.scale.set(1, 1.1, 1);
    g.add(main);
    g.add(mk(new THREE.SphereGeometry(0.08, 8, 6), red, 0.14, -0.02, 0.06)); // 親指
    const cuff = mk(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 10), mat(0xf2f2f2), -0.02, -0.18, 0);
    g.add(cuff);
    return g;
  }

  // ボムの簡易モデル（黒い球＋導火線）
  function buildBomb() {
    const g = new THREE.Group();
    g.add(mk(new THREE.SphereGeometry(0.16, 12, 9), mat(0x2a2a33, { roughness: 0.35 }), 0, 0, 0));
    g.add(mk(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8), mat(0x777777), 0, 0.17, 0));
    const fuse = mk(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 4), mat(0xc9a86a), 0.05, 0.26, 0);
    fuse.rotation.z = -0.5;
    g.add(fuse);
    const spark = mk(new THREE.IcosahedronGeometry(0.045, 0), new THREE.MeshStandardMaterial({ color: 0xffb02e, emissive: 0xcc7700, flatShading: true }), 0.1, 0.33, 0);
    g.add(spark);
    return g;
  }

  // ロケットの簡易モデル（ステップ7）：白い筒＋赤い先端と羽＋炎
  function buildRocket() {
    const g = new THREE.Group();
    g.add(mk(new THREE.CylinderGeometry(0.09, 0.09, 0.34, 10), mat(0xf2f2f2, { roughness: 0.4 }), 0, 0, 0));
    g.add(mk(new THREE.ConeGeometry(0.09, 0.18, 10), mat(0xe04848), 0, 0.26, 0));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const fin = mk(new THREE.BoxGeometry(0.03, 0.14, 0.12), mat(0xe04848), Math.cos(a) * 0.1, -0.18, Math.sin(a) * 0.1);
      fin.rotation.y = -a;
      g.add(fin);
    }
    const flame = mk(new THREE.ConeGeometry(0.06, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: 0xffb02e, emissive: 0xcc7700, flatShading: true }), 0, -0.28, 0);
    flame.rotation.x = Math.PI;
    flame.name = 'flame';
    g.add(flame);
    return g;
  }

  // 爆発パーティクル（オレンジ系の破片が飛び散る）
  function explosion(pos) {
    const colors = [0xff7b2e, 0xffb02e, 0xff4a3d, 0x555560];
    const g = new THREE.Group();
    const parts = [];
    for (let k = 0; k < 14; k++) {
      // 色ごとに使い捨てのマテリアル（透明度を個別に変えるため、共有キャッシュは使わない）
      const m = new THREE.Mesh(GEO.puff, new THREE.MeshStandardMaterial({ color: colors[k % colors.length], transparent: true, flatShading: true }));
      const a = Math.random() * Math.PI * 2;
      parts.push({ m, v: new THREE.Vector3(Math.cos(a) * (0.8 + Math.random()), 1.2 + Math.random() * 1.4, Math.sin(a) * (0.8 + Math.random())), spin: Math.random() * 8 });
      g.add(m);
    }
    g.position.copy(pos).add(new THREE.Vector3(0, 0.35, 0));
    addEffect(g, 750, (t) => {
      for (const p of parts) {
        p.m.position.copy(p.v).multiplyScalar(t * 0.55);
        p.m.position.y -= 2.2 * t * t * 0.55;
        p.m.rotation.x = p.spin * t;
        p.m.scale.setScalar(1 + t * 1.6);
        p.m.material.opacity = 1 - t;
      }
    }, () => { for (const p of parts) p.m.material.dispose(); });
  }

  // シールドのバリア（対象キャラの周りに広がる輪）
  function shieldRing(pos) {
    const material = new THREE.MeshBasicMaterial({ color: 0x53e0ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 8, 28), material);
    ring.rotation.x = Math.PI / 2; // 横向きの輪（キャラを囲む）
    ring.position.copy(pos).add(new THREE.Vector3(0, 0.45, 0));
    addEffect(ring, 900, (t) => {
      const s = 0.6 + t * 0.9;
      ring.scale.set(s, s, 1 + t * 0.4);
      material.opacity = 0.9 * (1 - t);
    }, () => { ring.geometry.dispose(); material.dispose(); });
  }

  function playDice(values) {
    const now = performance.now();
    const n = values.length;
    dice.forEach((d, i) => {
      if (i >= n) { d.mesh.visible = false; d.anim = null; return; }
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.8);
      d.anim = {
        start: now,
        dur: R.DICE_MS - 150,
        from: new THREE.Vector3(-2.8 + i * 0.5, 3.2, 2.6),
        to: new THREE.Vector3((i - (n - 1) / 2) * 0.85, 0.3, -0.25),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
        spin: 10 + Math.random() * 5,
        target: yaw.multiply(FACE_UP[values[i]] || FACE_UP[1]),
      };
      d.mesh.visible = true;
      d.mesh.scale.setScalar(1);
    });
  }

  function updateDice(now) {
    const q = new THREE.Quaternion();
    for (const d of dice) {
      const a = d.anim;
      if (!a) continue;
      const t = Math.min(1, (now - a.start) / a.dur);
      const e = 1 - Math.pow(1 - t, 3);
      d.mesh.position.lerpVectors(a.from, a.to, e);
      d.mesh.position.y = a.from.y + (a.to.y - a.from.y) * Math.min(1, t * 1.6) + Math.abs(Math.sin(t * Math.PI * 3)) * (1 - t) * 0.9;
      // 回転は徐々に弱まり、最後に出目の向きでぴたっと止まる
      q.setFromAxisAngle(a.axis, a.spin * (1 - e));
      d.mesh.quaternion.copy(a.target).multiply(q);
      // しばらく見せたら縮んで消える
      const hide = now - (a.start + a.dur + 2300);
      if (hide > 0) {
        const s = 1 - hide / 300;
        if (s <= 0) { d.mesh.visible = false; d.anim = null; } else d.mesh.scale.setScalar(s);
      }
    }
  }

  // ---------- 毎フレームの更新 ----------
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpT = new THREE.Vector3();

  function angleLerp(a, b, f) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * f;
  }

  // 喜びモーションの対象（ステップ7）：最終結果なら勝者、ミニゲーム結果表示中ならその勝者
  function celebrateSet() {
    if (!st) return null;
    if (st.phase === 'over' && st.players.length) {
      let best = null;
      for (const p of st.players) {
        const k = [p.trophies || 0, p.coins || 0];
        if (!best || k[0] > best[0] || (k[0] === best[0] && k[1] > best[1])) best = k;
      }
      return new Set(st.players.filter((p) => (p.trophies || 0) === best[0] && (p.coins || 0) === best[1]).map((p) => p.id));
    }
    if (st.mg && st.mg.subphase === 'result') {
      const mg = st.mg, ps = mg.players;
      let ids = [];
      if (mg.id === 'dig') {
        const m = Math.max(...ps.map((x) => x.depth || 0));
        ids = ps.filter((x) => (x.depth || 0) === m).map((x) => x.id);
      } else if (mg.id === 'stop') {
        const fl = ps.filter((x) => x.flag);
        if (fl.length) {
          const m = Math.min(...fl.map((x) => Math.abs(x.value || 0)));
          ids = fl.filter((x) => Math.abs(x.value || 0) === m).map((x) => x.id);
        }
      } else if (mg.id === 'arrow') {
        const m = Math.max(...ps.map((x) => x.done || 0));
        ids = ps.filter((x) => (x.done || 0) === m).map((x) => x.id);
      } else {
        ids = ps.filter((x) => x.alive).map((x) => x.id); // 生存系は生き残った人が勝者
      }
      return new Set(ids);
    }
    return null;
  }

  function updateChars(now, dt) {
    if (!st) return;
    // 表示用 mg は補間済みのものを使う（ステップ7）。無ければ最新の state のまま
    const smg = st.mg ? (sampleMg(now) || st.mg) : null;
    const celeb = celebrateSet();
    const moveScene = ['bomb', 'ice', 'color', 'blade'].includes(sceneKind);
    // ぶつかった瞬間の検出（移動系ミニゲーム共通）：接近した生存キャラ同士に「つぶれ」を付ける
    if (moveScene && smg && smg.subphase === 'play') {
      const alivePs = smg.players.filter((x) => x.alive);
      for (let i = 0; i < alivePs.length; i++) {
        for (let j = i + 1; j < alivePs.length; j++) {
          if (Math.hypot(alivePs[i].x - alivePs[j].x, alivePs[i].y - alivePs[j].y) < 0.55) {
            for (const pp of [alivePs[i], alivePs[j]]) {
              const cc = chars.get(pp.id);
              if (cc && now - cc.squashAt > 350) cc.squashAt = now;
            }
          }
        }
      }
    }
    for (const [pid, c] of chars) {
      if (!st.players.some((p) => p.id === pid)) continue;
      let moving = false;
      if (c.move && mode === 'board') {
        const k = (now - c.move.start) / R.STEP_MS;
        const i = Math.floor(k);
        if (i < c.move.path.length) {
          moving = true;
          if (i !== c.move.lastStep) { c.move.lastStep = i; if (hooks.onHop) hooks.onHop(); }
          tilePos(i === 0 ? c.move.from : c.move.path[i - 1], tmpA);
          tilePos(c.move.path[i], tmpB);
          const f = k - i;
          c.root.position.lerpVectors(tmpA, tmpB, f);
          c.root.position.y = TOP + Math.sin(f * Math.PI) * 0.55;
          // 踏み切りでつぶれ、空中で伸びる
          const squash = f < 0.15 ? 1 - f / 0.15 : 0;
          const stretch = Math.sin(f * Math.PI) * 0.12;
          c.inner.scale.set(1 + squash * 0.15 - stretch * 0.5, 1 - squash * 0.22 + stretch, 1 + squash * 0.15 - stretch * 0.5);
          c.inner.rotation.x = Math.sin(f * Math.PI) * 0.3; // ジャンプ中の前傾（ステップ7）
          // 進む方向を向く
          c.root.rotation.y = angleLerp(c.root.rotation.y, Math.atan2(tmpB.x - tmpA.x, tmpB.z - tmpA.z), Math.min(1, dt * 14));
          c.placed = true;
        } else {
          c.move = null;
        }
      }
      if (moving) { c.px = c.root.position.x; c.pz = c.root.position.z; continue; }

      // --- ミニゲーム中：補間済み mg（smg）から立ち位置を決める ---
      if ((sceneKind === 'bomb' || sceneKind === 'blade') && smg) {
        const mp = smg.players.find((x) => x.id === pid);
        if (mp) {
          tmpT.set(mp.x, mp.alive ? 0 : -0.9, mp.y); // 脱落したら沈む（回転は下のアニメーション側）
          if (!c.placed) { c.root.position.copy(tmpT); c.placed = true; }
          else c.root.position.lerp(tmpT, Math.min(1, dt * 18)); // 補間済み座標へ素早く追従
        }
      } else if ((sceneKind === 'ice' || sceneKind === 'color') && smg) {
        const mp = smg.players.find((x) => x.id === pid);
        if (mp) {
          // 脱落したら下へ沈む
          tmpT.set(mp.x, mp.alive ? 0 : -1.3, mp.y);
          if (!c.placed) { c.root.position.copy(tmpT); c.placed = true; }
          else c.root.position.lerp(tmpT, Math.min(1, dt * 18));
        }
      } else if (sceneKind === 'arrow' && st.mg) {
        // アリーナの円周上に並んで立つ。正解が進んだら小さく跳ねる
        const idx = st.players.findIndex((x) => x.id === pid);
        const n = Math.max(1, st.players.length);
        const a = (idx / n) * Math.PI * 2 + Math.PI / 2;
        tmpT.set(Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7);
        c.root.position.copy(tmpT);
        c.placed = true;
        const mp = st.mg.players.find((x) => x.id === pid);
        if (mp) {
          const prog = (mp.done || 0) * 100 + (mp.seqIdx || 0);
          if (c.arrowProg != null && prog > c.arrowProg) c.bounceAt = now;
          c.arrowProg = prog;
        }
      } else if (sceneKind === 'stop') {
        const idx = st.players.findIndex((x) => x.id === pid);
        tmpT.set(stationX(idx, st.players.length), 0, 1.3);
        c.root.position.copy(tmpT);
        c.placed = true;
      } else if (sceneKind === 'dig' && st.mg) {
        const idx = st.players.findIndex((x) => x.id === pid);
        tmpT.set(stationX(idx, st.players.length), 0, 0.6);
        c.root.position.copy(tmpT);
        c.placed = true;
        // プレイ中は掘る動きで小刻みに跳ねる
        c.inner.position.y = st.mg.subphase === 'play' ? Math.abs(Math.sin(now / 70 + c.phase * 3)) * 0.06 : 0;
      } else if (sceneKind === 'mini') {
        restTarget(pid, tmpT);
        // ミニゲーム（仮）ステージ：回る円盤の上にそのまま乗せる
        c.root.position.copy(tmpT);
        c.placed = true;
      } else if (!c.placed) {
        restTarget(pid, tmpT); // ボード表示：止まっているマスの位置
        c.root.position.copy(tmpT);
        c.placed = true;
      } else {
        restTarget(pid, tmpT); // ボード表示：止まっているマスの位置
        if (c.root.position.distanceTo(tmpT) > 1.6) {
          // ワープ・位置いれかえ：ぽんっと消えて現れる
          poof(c.root.position.clone());
          c.root.position.copy(tmpT);
          poof(tmpT.clone());
        } else {
          c.root.position.lerp(tmpT, Math.min(1, dt * 10));
        }
      }
      /* ===== キャラアニメーション（ステップ7：外部モデルなしの手続きアニメ） =====
       * ・速度（前フレームとの位置差分）から前傾・上下動を決める
       * ・待機中は呼吸の揺れ、爆弾持ちはパニック震え、脱落中は回転しながら沈む
       * ・勝者はジャンプ＋回転の喜びモーション
       */
      const dtS = Math.max(dt, 0.001);
      const ivx = (c.root.position.x - (c.px != null ? c.px : c.root.position.x)) / dtS;
      const ivz = (c.root.position.z - (c.pz != null ? c.pz : c.root.position.z)) / dtS;
      c.px = c.root.position.x;
      c.pz = c.root.position.z;
      c.vx += (ivx - c.vx) * Math.min(1, dt * 10);
      c.vz += (ivz - c.vz) * Math.min(1, dt * 10);
      const speed = Math.hypot(c.vx, c.vz);
      const mpA = smg ? smg.players.find((x) => x.id === pid) : null;
      const falling = !!(moveScene && mpA && !mpA.alive);
      const celebrating = !!(celeb && celeb.has(pid) && !falling);

      // 向き：脱落中と喜び中は回り続け、それ以外はカメラの方へ戻る
      if (falling) c.root.rotation.y += dt * 7;
      else if (celebrating) c.root.rotation.y += dt * 5.5;
      else c.root.rotation.y = angleLerp(c.root.rotation.y, 0, Math.min(1, dt * 6));

      // 前傾・横傾け（移動中のみ。速いほど大きく）
      let leanX = 0, leanZ = 0;
      if (moveScene && !falling && !celebrating) {
        leanX = THREE.MathUtils.clamp(c.vz * 0.09, -0.42, 0.42);
        leanZ = THREE.MathUtils.clamp(-c.vx * 0.09, -0.42, 0.42);
      }
      // 爆弾持ちのパニック震え
      let panX = 0;
      if (sceneKind === 'bomb' && st.mg && st.mg.holder === pid && st.mg.subphase === 'play') {
        panX = Math.sin(now / 26) * 0.022;
        leanZ += Math.sin(now / 21) * 0.05;
      }
      c.inner.rotation.x = leanX;
      c.inner.rotation.z = leanZ;
      c.inner.position.x = panX;

      // 上下動：移動中は小走りのバウンド、勝者は大きなジャンプ、正解の跳ねもここで
      if (sceneKind !== 'dig') { // 発掘は専用の跳ね方（上の分岐で設定済み）
        let bobY = 0;
        if (moveScene && speed > 0.4 && !falling && !celebrating) {
          c.bobPh += dt * (6 + speed * 3.2);
          bobY = Math.abs(Math.sin(c.bobPh)) * 0.07 * Math.min(1, speed / 2.5);
        }
        if (celebrating) bobY = Math.abs(Math.sin(now / 130 + c.phase)) * 0.3;
        const bAge = now - c.bounceAt;
        if (bAge >= 0 && bAge < 300) bobY = Math.max(bobY, Math.sin((bAge / 300) * Math.PI) * 0.22);
        c.inner.position.y = bobY;
      }

      // スケール：呼吸の揺れ＋ぶつかった瞬間のつぶれ→戻る
      const b = Math.sin(now / 320 + c.phase) * 0.03;
      let sy = 1 + b, sxz = 1 - b * 0.5;
      const sqAge = now - c.squashAt;
      if (sqAge >= 0 && sqAge < 260) {
        const s = Math.sin((sqAge / 260) * Math.PI);
        sy *= 1 - 0.3 * s;
        sxz *= 1 + 0.16 * s;
      }
      c.inner.scale.set(sxz, sy, sxz);
    }
  }

  function updateArrow(now) {
    const pid = st && mode === 'board' ? st.turn : null;
    const c = pid != null ? chars.get(pid) : null;
    arrow.visible = !!c;
    if (c) {
      arrow.position.copy(c.root.position);
      arrow.position.y += CHAR_H + 0.4 + Math.sin(now / 160) * 0.06;
      arrow.rotation.y = now / 400;
    }
  }

  function updateEffects(now) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      const t = (now - e.start) / e.dur;
      if (t >= 1) {
        scene.remove(e.obj);
        if (e.cleanup) e.cleanup();
        effects.splice(i, 1);
      } else {
        e.fn(Math.max(0, t));
      }
    }
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === lastW && h === lastH)) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    resize();
    for (const s of spinners) {
      s.rotation.y += dt * 0.9;
    }
    if (sceneKind === 'mini') miniDisc.rotation.y -= dt * 0.25;
    if (sceneKind === 'ice') {
      miniDisc.rotation.y -= dt * 0.7;
      if (st && st.mg && st.mg.radius) {
        const sc = st.mg.radius / 3.2;
        miniDisc.scale.set(sc, 1, sc);
      }
      // 体当たりの効果音（ステップ6）：プレイ中、生存キャラ同士が接近したら hooks.onBump を呼ぶ（鳴らしすぎないよう間引く）
      if (hooks.onBump && st && st.mg && st.mg.subphase === 'play') {
        if (frame.bumpAt == null) frame.bumpAt = 0;
        if (now - frame.bumpAt > 240) {
          const alive = st.mg.players.filter((x) => x.alive);
          let hit = false;
          for (let i = 0; i < alive.length && !hit; i++) {
            for (let j = i + 1; j < alive.length; j++) {
              if (Math.hypot(alive[i].x - alive[j].x, alive[i].y - alive[j].y) < 0.62) { hit = true; break; }
            }
          }
          if (hit) { frame.bumpAt = now; hooks.onBump(); }
        }
      }
    }
    if (sceneKind === 'color' && st && st.mg) {
      const targetIdx = PQ.MG_COLORS.findIndex((c) => c.id === st.mg.target);
      for (const t of colorTiles) {
        const down = st.mg.stage === 'fall' && t.colorIdx !== targetIdx;
        const goal = down ? -1.5 : -0.175;
        t.mesh.position.y += (goal - t.mesh.position.y) * Math.min(1, dt * 7);
      }
    }
    if (sceneKind === 'stop') syncStopVisuals();
    // ボムパス：爆弾を持ち主の頭上に表示し、導火線が短いほど速く点滅させる
    if (sceneKind === 'bomb' && st && st.mg && st.mg.holder != null) {
      const hc = chars.get(st.mg.holder);
      bombProp.visible = true;
      if (hc) {
        bombProp.position.copy(hc.root.position).add(tmpA.set(0, 1.62, 0));
        const urgent = st.mg.subphase === 'play' && st.mg.timeLeft < 3000;
        const rate = urgent ? 22 : 9;
        const pulse = 2.1 + Math.sin(now / (urgent ? 45 : 90)) * 0.18;
        bombProp.scale.setScalar(pulse);
        bombProp.visible = st.mg.subphase !== 'play' || Math.sin(now * rate / 60) > -0.35;
        bombProp.rotation.y = now / 300;
      }
    } else {
      bombProp.visible = false;
    }
    if (sceneKind === 'dig') syncDigVisuals();
    // かいてんブレード：刃の位置を補間済み mg から反映し、高速回転させる（ステップ7）
    if (sceneKind === 'blade' && st && st.mg) {
      const smg2 = sampleMg(now) || st.mg;
      bladeMeshes.forEach((bm, i) => {
        const bl = smg2.blades ? smg2.blades[i] : null;
        bm.visible = !!bl;
        if (bl) {
          bm.position.set(bl.x, 0.3, bl.y);
          bm.rotation.y = now / 35 + i * 2.1;
        }
      });
    }
    updateChars(now, dt);
    updateArrow(now);
    updateDice(now);
    updateEffects(now);
    renderer.render(scene, camera);
  }

  // ホイールで軽くズーム（任意機能）
  canvas.addEventListener('wheel', (e) => {
    if (!active) return;
    e.preventDefault();
    zoom = THREE.MathUtils.clamp(zoom * (e.deltaY > 0 ? 1.07 : 0.93), 0.55, 1.35); // ステップ7：ズーム範囲を拡大
    applyCamera();
  }, { passive: false });

  // ---------- 窓口 ----------
  // 表示シーンの切り替え（ボード／仮ステージ／ボムパス／発掘）
  function applyScene(kind) {
    if (kind === sceneKind) return;
    sceneKind = kind;
    boardGroup.visible = kind === 'board';
    miniGroup.visible = kind === 'mini' || kind === 'ice'; // 氷盤は仮ステージの円盤をそのまま使う
    bombGroup.visible = kind === 'bomb' || kind === 'blade' || kind === 'arrow'; // 新ゲーム2種はボムパスのアリーナを流用
    bladeGroup.visible = kind === 'blade';
    digGroup.visible = kind === 'dig';
    colorGroup.visible = kind === 'color';
    stopGroup.visible = kind === 'stop';
    for (const c of chars.values()) {
      c.placed = false;
      c.move = null;
    }
  }
  function setMode(m) {
    mode = m === 'mini' ? 'mini' : 'board';
    applyScene(mode);
  }

  return {
    reset(players, m) {
      for (const pid of Array.from(chars.keys())) removeChar(pid);
      for (const e of effects) { scene.remove(e.obj); if (e.cleanup) e.cleanup(); }
      effects.length = 0;
      for (const d of dice) { d.mesh.visible = false; d.anim = null; }
      st = { players: players.map((p) => Object.assign({ pos: 0 }, p)), mode: m, turn: null };
      ensureChars(st.players);
      sceneKind = m === 'mini' ? 'mini' : 'board';
      boardGroup.visible = sceneKind === 'board';
      miniGroup.visible = sceneKind === 'mini';
      bombGroup.visible = false;
      digGroup.visible = false;
      colorGroup.visible = false;
      stopGroup.visible = false;
      miniDisc.scale.set(1, 1, 1);
      syncStopVisuals.key = null;
      bombProp.visible = false;
      bladeGroup.visible = false;
      mgSnaps = [];
      syncDigVisuals.key = null;
      zoom = 0.82; // ステップ7：デフォルトで盤に寄せる
      applyCamera();
    },

    setState(s) {
      st = s;
      ensureChars(s.players);
      if ((s.mode === 'mini' ? 'mini' : 'board') !== mode) setMode(s.mode);
      // ミニゲーム中はゲームごとのシーンへ（未実装ゲームは従来の表示のまま）
      let kind = mode;
      if (s.phase === 'minigame' && s.mg && ['bomb', 'dig', 'ice', 'color', 'stop', 'arrow', 'blade'].includes(s.mg.id)) kind = s.mg.id;
      applyScene(kind);
      if (s.mg) pushMgSnap(s.mg); else mgSnaps = []; // 補間用にスナップショットを貯める（ステップ7）
      if (kind === 'dig') syncDigVisuals();
      if (kind === 'stop') syncStopVisuals();
    },

    playEvent(ev) {
      const now = performance.now();
      if (ev.type === 'dice') playDice(ev.values || [ev.total]);
      // --- ステップ4：ミニゲーム演出 ---
      if (ev.type === 'mg_explode') {
        // 爆発したキャラの位置で爆発パーティクル＋コインの噴出
        const pos = charPos(ev.pid);
        explosion(pos.clone());
        poof(pos.clone());
      }
      if (ev.type === 'mg_fall') {
        const pos = charPos(ev.pid);
        poof(pos.clone());
      }
      if (ev.type === 'mg_stop') {
        textPop(headPos(ev.pid), '止めた！', '#53e0ff');
      }
      if (ev.type === 'mg_pass') {
        // 受け渡し先の頭上に小さな合図
        textPop(headPos(ev.pid), '💣', '#ffffff');
      }
      // --- ステップ3：アイテム演出 ---
      if (ev.type === 'item_glove' || ev.type === 'item_bomb') {
        // 攻撃側から対象へ飛翔体を飛ばす（ボムは着弾で爆発も追加）
        const from = charPos(ev.pid).add(new THREE.Vector3(0, 0.75, 0));
        const to = charPos(ev.target).add(new THREE.Vector3(0, 0.55, 0));
        const mesh = ev.type === 'item_glove' ? buildGlove() : buildBomb();
        projectile(mesh, from, to, 550, ev.type === 'item_bomb' ? () => explosion(to.clone()) : null);
      }
      if (ev.type === 'shield_block') {
        // 防いだ側の周りにバリアの輪。飛んできたアイテムも見せる
        const from = charPos(ev.pid).add(new THREE.Vector3(0, 0.75, 0));
        const to = charPos(ev.target).add(new THREE.Vector3(0, 0.55, 0));
        projectile(ev.item === 'bomb' ? buildBomb() : buildGlove(), from, to, 550, null);
        shieldRing(charPos(ev.target));
      }
      if (ev.type === 'item_rocket') {
        // ロケット：キャラの位置から真上に打ち上がり、煙を残す（ステップ7）
        const start = charPos(ev.pid).clone();
        const rocket = buildRocket();
        const flame = rocket.getObjectByName('flame');
        rocket.position.copy(start).add(new THREE.Vector3(0, 0.5, 0));
        let smokeAt = 0;
        addEffect(rocket, 950, (t) => {
          const e2 = 1 - Math.pow(1 - t, 2);
          rocket.position.y = start.y + 0.5 + e2 * 3.6;
          rocket.rotation.y = t * 2.5;
          if (flame) flame.scale.set(1, 0.8 + Math.random() * 0.7, 1);
          const nowE = performance.now();
          if (nowE - smokeAt > 85 && t < 0.8) {
            smokeAt = nowE;
            poof(new THREE.Vector3(start.x, start.y + 0.25 + e2 * 2.6, start.z));
          }
        }, () => {});
      }
      if (ev.type === 'item_swap') {
        // いれかえ：両者の周りに渦巻きの輪＋アイコン（ステップ7）
        shieldRing(charPos(ev.pid));
        shieldRing(charPos(ev.target));
        textPop(headPos(ev.pid), '🔄', '#ffffff');
        textPop(headPos(ev.target), '🔄', '#ffffff');
      }
      if (ev.type === 'mg_seq_done') {
        textPop(headPos(ev.pid), '✓', '#7be382');
      }
      if (ev.type === 'mg_seq_miss') {
        textPop(headPos(ev.pid), '✗', '#ff6b6b');
      }
      if (ev.type === 'item_get' || ev.type === 'shop_buy') {
        // 入手したアイテムのアイコンを頭上にポップ
        const info = PQ.itemInfo(ev.item);
        if (info) textPop(headPos(ev.pid), info.icon, '#ffffff');
      }
      if (ev.type === 'move') {
        const c = chars.get(ev.pid);
        if (c) c.move = { path: ev.path, from: (ev.path[0] - 1 + PQ.BOARD_SIZE) % PQ.BOARD_SIZE, start: now, lastStep: -1 };
      }
      if (ev.type === 'trophy') {
        const hp = headPos(ev.pid);
        trophyPop(hp);
        textPop(hp.clone().add(new THREE.Vector3(0, 0.6, 0)), 'トロフィー+1', '#ffd34d');
      }
      if (ev.deltas) {
        for (const d of ev.deltas) {
          if (!d.d) continue;
          const hp = headPos(d.pid);
          coinBurst(hp, Math.min(6, Math.max(2, Math.round(Math.abs(d.d) / 2))), d.d > 0);
          if (ev.type !== 'trophy') textPop(hp, d.d > 0 ? `+${d.d}` : `${d.d}`, d.d > 0 ? '#ffd34d' : '#ff6b6b');
        }
      }
    },

    setActive(on) {
      active = on;
      if (on && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
      if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
  };
}
