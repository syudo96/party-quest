/**
* Party Quest - プレイヤーキャラクター生成モジュール (Three.js r160 / importmap 対応)
*
*
* HTML 側で importmap を設定した上で、本ファイル（例: character.js）を import してください。
*
* import * as THREE from 'three';
* import { createCharacter} from './character.js';
*
* // プレイヤー生成（例: プレイヤー1 = 赤、バリエーション0）
* const player = createCharacter('#e74c3c', 0);
* scene.add(player.group);
*
* // メインループ内で毎フレーム更新
* function animate(dt) {
* player.update(dt, {
* speed: 3.5, // 移動速度（0で待機、値が大きいほど速く大きく腕脚を振る）
* grounded: true, // false でジャンプ中のバタバタモーション
* celebrating: false, // true で両手バンザイ＋小ジャンプ
* panicking: false, // true で小刻みに震え＋両手振り
* fallen: false, // true で仰向け転倒ポーズ
*});
*}
*
*
* - キャラクター正面は +Z 方向、原点は足元（y = 0 が地面に接する位置）。
* - 全体の高さは約 0.9 ワールド単位（2.5頭身）。
* - すべてのメッシュで castShadow = true を有効化済み。
*/

import * as THREE from 'three';

// 共通カラーパレット（肌・髪・靴・顔のパーツ）
const PALETTE = {
skin: 0xffd5b8,
hair: 0x4a3525,
eyeWhite: 0xffffff,
eyePupil: 0x221b18,
cheek: 0xff9eb5,
mouth: 0xd96b75,
collar: 0xffffff,
button: 0xfff3d6,
pants: 0x3b4252,
shoe: 0x5c4033,
shoeSole: 0xf1f2f6,
};

// バリアント別アクセサリー配色（各プレイヤーのメインカラーと被らない配色）
const ACCESSORY_PALETTES = [
// 0: キャップ（赤メイン想定 → ネイビー × ホワイト）
{ primary: 0x243b6b, secondary: 0xffffff, accent: 0x74b9ff},
// 1: 星のヘアピン（青メイン想定 → シャンパンゴールド × コーラルピンク）
{ primary: 0xffd32a, secondary: 0xff6b81, accent: 0xffffff},
// 2: くま耳カチューシャ（緑メイン想定 → クリームホワイト × ソフトピンク）
{ primary: 0xf7f1e3, secondary: 0xff9ff3, accent: 0xffeaa7},
// 3: 小さな王冠（黄メイン想定 → プラチナシルバー × ロイヤルパープル × ルビーピンク）
{ primary: 0xdfe6e9, secondary: 0x8e44ad, accent: 0xfd79a8},
];

/**
* 影設定付きのメッシュ生成ヘルパー
*/
function createShadowMesh(geometry, material) {
const mesh = new THREE.Mesh(geometry, material);
mesh.castShadow = true;
mesh.receiveShadow = false;
return mesh;
}

/**
* 標準マテリアル生成ヘルパー（単色・マット寄り）
*/
function createMat(color, roughness = 0.72, metalness = 0.05) {
return new THREE.MeshStandardMaterial({
color,
roughness,
metalness,
});
}

/**
* バリアント番号に応じた頭用アクセサリーを構築する
*/
function buildAccessory(variant) {
const accessoryGroup = new THREE.Group();
const colors = ACCESSORY_PALETTES[variant];

if (variant === 0) {
// バリアント0: スポーティなキャップ（ネイビー × ホワイト）
const capMainMat = createMat(colors.primary, 0.75, 0.05);
const capSubMat = createMat(colors.secondary, 0.65, 0.05);

const capTiltGroup = new THREE.Group();
capTiltGroup.position.set(0, 0.22, -0.01);
capTiltGroup.rotation.x = -0.16; // 少し後ろ気味にかぶって顔を見やすく

const capCrownMesh = createShadowMesh(
new THREE.SphereGeometry(0.214, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
capMainMat
);
capCrownMesh.scale.set(1.04, 0.96, 1.02);
capTiltGroup.add(capCrownMesh);

const capVisorMesh = createShadowMesh(
new THREE.CylinderGeometry(0.155, 0.165, 0.018, 20),
capSubMat
);
capVisorMesh.position.set(0, 0.04, 0.145);
capVisorMesh.scale.set(0.96, 1.0, 1.15);
capVisorMesh.rotation.x = 0.08;
capTiltGroup.add(capVisorMesh);

const capTopButtonMesh = createShadowMesh(
new THREE.SphereGeometry(0.022, 10, 8),
capSubMat
);
capTopButtonMesh.position.set(0, 0.21, 0);
capTiltGroup.add(capTopButtonMesh);

const capBadgeMesh = createShadowMesh(
new THREE.CylinderGeometry(0.032, 0.032, 0.012, 14),
capSubMat
);
capBadgeMesh.rotation.x = Math.PI / 2 - 0.35;
capBadgeMesh.position.set(0, 0.11, 0.195);
capTiltGroup.add(capBadgeMesh);

accessoryGroup.add(capTiltGroup);
} else if (variant === 1) {
// バリアント1: 星のヘアピン（ゴールド × コーラルピンク）
const starMat = createMat(colors.primary, 0.35, 0.3);
const clipMat = createMat(colors.secondary, 0.6, 0.08);

const hairpinAnchor = new THREE.Group();
hairpinAnchor.position.set(0.135, 0.335, 0.105);
hairpinAnchor.rotation.set(-0.35, 0.55, -0.52);

// ピンの台座バー
const pinBaseMesh = createShadowMesh(
new THREE.CapsuleGeometry(0.011, 0.075, 6, 10),
clipMat
);
pinBaseMesh.rotation.z = Math.PI / 2;
pinBaseMesh.position.set(-0.02, -0.01, -0.008);
hairpinAnchor.add(pinBaseMesh);

// プリミティブ組み合わせの5芒星
const starGroup = new THREE.Group();
const starCoreMesh = createShadowMesh(
new THREE.SphereGeometry(0.024, 12, 10),
starMat
);
starCoreMesh.scale.set(1.0, 1.0, 0.55);
starGroup.add(starCoreMesh);

const starSpikeGeo = new THREE.ConeGeometry(0.02, 0.052, 4);
for (let i = 0; i < 5; i++) {
const angle = (i / 5) * Math.PI * 2;
const spikePivot = new THREE.Group();
spikePivot.rotation.z = angle;

const spikeMesh = createShadowMesh(starSpikeGeo, starMat);
spikeMesh.position.y = 0.032;
spikeMesh.scale.set(1.0, 1.0, 0.55);
spikePivot.add(spikeMesh);

starGroup.add(spikePivot);
}

starGroup.position.set(0.01, 0.005, 0.008);
hairpinAnchor.add(starGroup);
accessoryGroup.add(hairpinAnchor);
} else if (variant === 2) {
// バリアント2: 動物耳（くま耳カチューシャ・クリーム × ピンク）
const earOuterMat = createMat(colors.primary, 0.85, 0.02);
const earInnerMat = createMat(colors.secondary, 0.78, 0.02);

// カチューシャのバンド
const headbandMesh = createShadowMesh(
new THREE.TorusGeometry(0.208, 0.017, 10, 24, Math.PI),
earOuterMat
);
headbandMesh.position.set(0, 0.215, 0.005);
accessoryGroup.add(headbandMesh);

// 左右のくま耳
const outerEarGeo = new THREE.SphereGeometry(0.068, 16, 14);
const innerEarGeo = new THREE.SphereGeometry(0.042, 12, 10);

[-1, 1].forEach((side) => {
const earGroup = new THREE.Group();
earGroup.position.set(side * 0.142, 0.39, 0.005);
earGroup.rotation.z = -side * 0.22;

const outerEarMesh = createShadowMesh(outerEarGeo, earOuterMat);
outerEarMesh.scale.set(1.0, 1.0, 0.52);
earGroup.add(outerEarMesh);

const innerEarMesh = createShadowMesh(innerEarGeo, earInnerMat);
innerEarMesh.scale.set(1.0, 1.0, 0.45);
innerEarMesh.position.set(0, -0.004, 0.02);
earGroup.add(innerEarMesh);

accessoryGroup.add(earGroup);
});
} else {
// バリアント3: 小さな王冠（シルバー × ロイヤルパープル × ルビー）
const metalMat = createMat(colors.primary, 0.28, 0.55);
const cushionMat = createMat(colors.secondary, 0.82, 0.05);
const gemMat = createMat(colors.accent, 0.22, 0.25);

const crownGroup = new THREE.Group();
crownGroup.position.set(0, 0.405, 0.0);
crownGroup.rotation.z = -0.1; // ほんのり傾けて可愛らしさを演出

// 王冠の土台バンド
const crownBandMesh = createShadowMesh(
new THREE.CylinderGeometry(0.082, 0.066, 0.052, 16),
metalMat
);
crownBandMesh.position.y = 0.026;
crownGroup.add(crownBandMesh);

// 内側のクッション
const crownCushionMesh = createShadowMesh(
new THREE.SphereGeometry(0.066, 14, 10),
cushionMat
);
crownCushionMesh.scale.set(1.0, 0.72, 1.0);
crownCushionMesh.position.y = 0.042;
crownGroup.add(crownCushionMesh);

// 5つの尖り＋先端パール
const crownSpikeGeo = new THREE.ConeGeometry(0.022, 0.05, 4);
const crownTipGeo = new THREE.SphereGeometry(0.011, 8, 8);
const spikeCount = 5;
for (let i = 0; i < spikeCount; i++) {
const angle = (i / spikeCount) * Math.PI * 2 + Math.PI / 2;
const radius = 0.072;
const sx = Math.cos(angle) * radius;
const sz = Math.sin(angle) * radius;

const spikeMesh = createShadowMesh(crownSpikeGeo, metalMat);
spikeMesh.position.set(sx, 0.068, sz);
crownGroup.add(spikeMesh);

const tipMesh = createShadowMesh(crownTipGeo, metalMat);
tipMesh.position.set(sx, 0.095, sz);
crownGroup.add(tipMesh);
}

// 正面中央の宝石
const crownGemMesh = createShadowMesh(
new THREE.SphereGeometry(0.017, 10, 8),
gemMat
);
crownGemMesh.scale.set(1.0, 1.2, 0.6);
crownGemMesh.position.set(0, 0.03, 0.078);
crownGroup.add(crownGemMesh);

accessoryGroup.add(crownGroup);
}

return accessoryGroup;
}

/**
 * プレイヤーキャラクターを生成する
 *
 * @param {string|number} colorHex - メインカラー（例: '#e74c3c' または 0xe74c3c）
 * @param {number} variantIndex - プレイヤー番号 0〜3
 * @returns {{ group: THREE.Group, update: (dt: number, state?: object) => void }}
 */
export function createCharacter(colorHex, variantIndex = 0) {
  const safeVariant = ((Math.floor(variantIndex) % 4) + 4) % 4;

  // マテリアル定義
  const outfitMat = createMat(colorHex, 0.68, 0.06);
  const skinMat = createMat(PALETTE.skin, 0.72, 0.02);
  const hairMat = createMat(PALETTE.hair, 0.78, 0.04);
  const eyeWhiteMat = createMat(PALETTE.eyeWhite, 0.35, 0.02);
  const eyePupilMat = createMat(PALETTE.eyePupil, 0.25, 0.05);
  const cheekMat = createMat(PALETTE.cheek, 0.75, 0.0);
  const mouthMat = createMat(PALETTE.mouth, 0.65, 0.0);
  const collarMat = createMat(PALETTE.collar, 0.65, 0.04);
  const buttonMat = createMat(PALETTE.button, 0.55, 0.08);
  const pantsMat = createMat(PALETTE.pants, 0.8, 0.04);
  const shoeMat = createMat(PALETTE.shoe, 0.72, 0.05);
  const shoeSoleMat = createMat(PALETTE.shoeSole, 0.85, 0.02);

  // ルート階層（group 原点 y = 0 が足元）
  const group = new THREE.Group();
  group.name = `PartyQuestCharacter_${safeVariant}`;

  // 転倒・ジャンプの高さ調整用ピボット
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  group.add(bodyPivot);

  // 腰基準グループ（脚の付け根 = y: 0.20）
  const HIP_BASE_Y = 0.20;
  const hipGroup = new THREE.Group();
  hipGroup.name = 'hipGroup';
  hipGroup.position.y = HIP_BASE_Y;
  bodyPivot.add(hipGroup);

  // 胴体パーツ（服）
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'torsoGroup';
  hipGroup.add(torsoGroup);

  // 胴体メイン（ふっくら台形の服）
  const torsoMesh = createShadowMesh(
    new THREE.CylinderGeometry(0.105, 0.142, 0.24, 18),
    outfitMat
  );
  torsoMesh.position.y = 0.13;
  torsoGroup.add(torsoMesh);

  // 腰まわりの丸み（服の下端を可愛く繋ぐ）
  const pelvisMesh = createShadowMesh(
    new THREE.SphereGeometry(0.138, 16, 12),
    outfitMat
  );
  pelvisMesh.scale.set(1.0, 0.52, 0.94);
  pelvisMesh.position.y = 0.028;
  torsoGroup.add(pelvisMesh);

  // 白い丸襟
  const collarMesh = createShadowMesh(
    new THREE.TorusGeometry(0.072, 0.02, 10, 20),
    collarMat
  );
  collarMesh.rotation.x = Math.PI / 2;
  collarMesh.position.y = 0.246;
  torsoGroup.add(collarMesh);

  // 胸の小さなボタン（正面の目印）
  const buttonGeo = new THREE.SphereGeometry(0.015, 10, 8);
  const topButtonMesh = createShadowMesh(buttonGeo, buttonMat);
  topButtonMesh.scale.set(1.0, 1.0, 0.55);
  topButtonMesh.position.set(0, 0.185, 0.118);
  torsoGroup.add(topButtonMesh);

  const bottomButtonMesh = createShadowMesh(buttonGeo, buttonMat);
  bottomButtonMesh.scale.set(1.0, 1.0, 0.55);
  bottomButtonMesh.position.set(0, 0.125, 0.13);
  torsoGroup.add(bottomButtonMesh);

  // 首
  const neckMesh = createShadowMesh(
    new THREE.CylinderGeometry(0.048, 0.056, 0.06, 12),
    skinMat
  );
  neckMesh.position.y = 0.265;
  torsoGroup.add(neckMesh);

  // 頭部パーツ（大きな2.5頭身ヘッド・顔・髪・アクセサリー）
  const headGroup = new THREE.Group();
  headGroup.name = 'headGroup';
  headGroup.position.y = 0.285; // ワールド座標 y ≈ 0.485
  torsoGroup.add(headGroup);

  // 顔のベース球（肌色）
  const headMesh = createShadowMesh(
    new THREE.SphereGeometry(0.195, 24, 20),
    skinMat
  );
  headMesh.scale.set(1.04, 0.96, 0.98);
  headMesh.position.y = 0.19;
  headGroup.add(headMesh);

  // 左右の耳
  const earGeo = new THREE.SphereGeometry(0.038, 12, 10);
  const leftEarMesh = createShadowMesh(earGeo, skinMat);
  leftEarMesh.scale.set(0.65, 1.0, 0.85);
  leftEarMesh.position.set(0.198, 0.175, -0.005);
  headGroup.add(leftEarMesh);

  const rightEarMesh = createShadowMesh(earGeo, skinMat);
  rightEarMesh.scale.set(0.65, 1.0, 0.85);
  rightEarMesh.position.set(-0.198, 0.175, -0.005);
  headGroup.add(rightEarMesh);

  // 髪の毛（後頭部〜頭頂部）
  const hairGroup = new THREE.Group();
  hairGroup.name = 'hairGroup';
  headGroup.add(hairGroup);

  const hairMainMesh = createShadowMesh(
    new THREE.SphereGeometry(0.205, 24, 20),
    hairMat
  );
  hairMainMesh.scale.set(1.05, 0.97, 1.02);
  hairMainMesh.position.set(0, 0.214, -0.025);
  hairGroup.add(hairMainMesh);

  // 前髪（3つの丸いふさ）
  const bangCenterMesh = createShadowMesh(
    new THREE.SphereGeometry(0.072, 14, 12),
    hairMat
  );
  bangCenterMesh.scale.set(1.15, 0.72, 0.7);
  bangCenterMesh.position.set(0, 0.282, 0.156);
  hairGroup.add(bangCenterMesh);

  const bangSideGeo = new THREE.SphereGeometry(0.062, 12, 10);
  const bangLeftMesh = createShadowMesh(bangSideGeo, hairMat);
  bangLeftMesh.scale.set(1.0, 0.8, 0.75);
  bangLeftMesh.position.set(0.092, 0.272, 0.135);
  hairGroup.add(bangLeftMesh);

  const bangRightMesh = createShadowMesh(bangSideGeo, hairMat);
  bangRightMesh.scale.set(1.0, 0.8, 0.75);
  bangRightMesh.position.set(-0.092, 0.272, 0.135);
  hairGroup.add(bangRightMesh);

  // サイドの髪（もみあげ風）
  const sideHairGeo = new THREE.SphereGeometry(0.052, 12, 10);
  const sideHairLeftMesh = createShadowMesh(sideHairGeo, hairMat);
  sideHairLeftMesh.scale.set(0.7, 1.2, 0.75);
  sideHairLeftMesh.position.set(0.165, 0.195, 0.072);
  hairGroup.add(sideHairLeftMesh);

  const sideHairRightMesh = createShadowMesh(sideHairGeo, hairMat);
  sideHairRightMesh.scale.set(0.7, 1.2, 0.75);
  sideHairRightMesh.position.set(-0.165, 0.195, 0.072);
  hairGroup.add(sideHairRightMesh);

  // 目（白目＋黒目＋ハイライト：まばたき用に左右グループ化）
  function createEye(side) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.072, 0.185, 0.172);
    eyeGroup.rotation.y = side * 0.26;

    const scleraMesh = createShadowMesh(
      new THREE.SphereGeometry(0.036, 14, 12),
      eyeWhiteMat
    );
    scleraMesh.scale.set(0.88, 1.06, 0.45);
    eyeGroup.add(scleraMesh);

    const pupilMesh = createShadowMesh(
      new THREE.SphereGeometry(0.025, 12, 10),
      eyePupilMat
    );
    pupilMesh.scale.set(0.86, 1.06, 0.45);
    pupilMesh.position.set(-side * 0.002, -0.002, 0.011);
    eyeGroup.add(pupilMesh);

    const highlightMesh = createShadowMesh(
      new THREE.SphereGeometry(0.0085, 8, 8),
      eyeWhiteMat
    );
    highlightMesh.position.set(0.008, 0.011, 0.02);
    eyeGroup.add(highlightMesh);

    return eyeGroup;
  }

  const leftEyeGroup = createEye(1);
  leftEyeGroup.name = 'leftEyeGroup';
  headGroup.add(leftEyeGroup);

  const rightEyeGroup = createEye(-1);
  rightEyeGroup.name = 'rightEyeGroup';
  headGroup.add(rightEyeGroup);

  // ほっぺ（チーク）
  const cheekGeo = new THREE.SphereGeometry(0.024, 10, 8);
  const leftCheekMesh = createShadowMesh(cheekGeo, cheekMat);
  leftCheekMesh.scale.set(1.2, 0.7, 0.35);
  leftCheekMesh.position.set(0.114, 0.142, 0.155);
  leftCheekMesh.rotation.y = 0.46;
  headGroup.add(leftCheekMesh);

  const rightCheekMesh = createShadowMesh(cheekGeo, cheekMat);
  rightCheekMesh.scale.set(1.2, 0.7, 0.35);
  rightCheekMesh.position.set(-0.114, 0.142, 0.155);
  rightCheekMesh.rotation.y = -0.46;
  headGroup.add(rightCheekMesh);

  // 口（小さく可愛い口）
  const mouthMesh = createShadowMesh(
    new THREE.SphereGeometry(0.016, 10, 8),
    mouthMat
  );
  mouthMesh.name = 'mouthMesh';
  mouthMesh.scale.set(1.25, 0.65, 0.4);
  mouthMesh.position.set(0, 0.125, 0.184);
  headGroup.add(mouthMesh);

  // バリアント別アクセサリー
  const accessoryGroup = buildAccessory(safeVariant);
  accessoryGroup.name = 'accessoryGroup';
  headGroup.add(accessoryGroup);

  // 腕パーツ（左右肩ピボット＋袖＋丸い手）
  function createArm(side) {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.136, 0.215, 0);

    const shoulderMesh = createShadowMesh(
      new THREE.SphereGeometry(0.048, 12, 10),
      outfitMat
    );
    armPivot.add(shoulderMesh);

    const sleeveMesh = createShadowMesh(
      new THREE.CylinderGeometry(0.044, 0.038, 0.115, 12),
      outfitMat
    );
    sleeveMesh.position.y = -0.058;
    armPivot.add(sleeveMesh);

    const handMesh = createShadowMesh(
      new THREE.SphereGeometry(0.045, 14, 12),
      skinMat
    );
    handMesh.position.y = -0.132;
    armPivot.add(handMesh);

    return armPivot;
  }

  const leftArmPivot = createArm(1);
  leftArmPivot.name = 'leftArmPivot';
  torsoGroup.add(leftArmPivot);

  const rightArmPivot = createArm(-1);
  rightArmPivot.name = 'rightArmPivot';
  torsoGroup.add(rightArmPivot);

  // 脚パーツ（左右股関節ピボット＋脚＋丸い靴、靴底がワールド y = 0）
  function createLeg(side) {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.068, 0, 0);

    const thighMesh = createShadowMesh(
      new THREE.CylinderGeometry(0.052, 0.044, 0.13, 12),
      pantsMat
    );
    thighMesh.position.y = -0.065;
    legPivot.add(thighMesh);

    // 靴本体（底面が hipGroup 基準 -0.200 = 接地）
    const shoeMesh = createShadowMesh(
      new THREE.SphereGeometry(0.055, 14, 12),
      shoeMat
    );
    shoeMesh.scale.set(0.95, 0.72, 1.35);
    shoeMesh.position.set(0, -0.1604, 0.018);
    legPivot.add(shoeMesh);

    // 靴底アクセント
    const soleMesh = createShadowMesh(
      new THREE.CylinderGeometry(0.046, 0.048, 0.012, 12),
      shoeSoleMat
    );
    soleMesh.scale.set(0.95, 1.0, 1.32);
    soleMesh.position.set(0, -0.194, 0.018);
    legPivot.add(soleMesh);

    return legPivot;
  }

  const leftLegPivot = createLeg(1);
  leftLegPivot.name = 'leftLegPivot';
  hipGroup.add(leftLegPivot);

  const rightLegPivot = createLeg(-1);
  rightLegPivot.name = 'rightLegPivot';
  hipGroup.add(rightLegPivot);

// アニメーション内部ステート
// 複数キャラが完全に同期しないよう初期位相をわずかにずらす
let elapsedTime = safeVariant * 1.37;
let walkPhase = 0;

// まばたき制御（2.5〜5.0秒おきに約0.14秒間まばたき）
let blinkCooldown = 1.8 + Math.random() * 2.5;
let blinkProgress = -1;
const BLINK_DURATION = 0.14;

// 補間ターゲット用オブジェクト（毎フレームGCを発生させないよう再利用）
const target = {
bodyPosX: 0,
bodyPosY: 0,
bodyPosZ: 0,
bodyRotX: 0,
hipPosY: HIP_BASE_Y,
torsoRotX: 0,
torsoRotZ: 0,
torsoScaleY: 1,
headRotX: 0,
headRotY: 0,
headRotZ: 0,
leftArmRotX: 0,
leftArmRotZ: 0.16,
rightArmRotX: 0,
rightArmRotZ: -0.16,
leftLegRotX: 0,
leftLegRotZ: 0,
rightLegRotX: 0,
rightLegRotZ: 0,
mouthScaleX: 1.25,
mouthScaleY: 0.65,
};

/**
* 毎フレーム呼ばれるアニメーション更新関数
* @param {number} dt - 経過時間（秒）
* @param {object} [state] - キャラクター状態
*/
function update(dt, state = {}) {
const delta = Math.min(Math.max(dt || 0, 0), 0.1);
elapsedTime += delta;

const {
speed = 0,
grounded = true,
celebrating = false,
panicking = false,
fallen = false,
} = state;

// 1. まばたき更新（数秒に1回、目が一瞬細くなる）
let eyeScaleY = 1.0;
if (blinkProgress >= 0) {
blinkProgress += delta / BLINK_DURATION;
if (blinkProgress >= 1.0) {
blinkProgress = -1;
blinkCooldown = 2.4 + Math.random() * 2.8;
} else {
// 1.0 -> 0.12 -> 1.0 の滑らかなカーブ
eyeScaleY = 1.0 - Math.sin(blinkProgress * Math.PI) * 0.88;
}
} else {
blinkCooldown -= delta;
if (blinkCooldown <= 0) {
blinkProgress = 0;
}
}
leftEyeGroup.scale.y = eyeScaleY;
rightEyeGroup.scale.y = eyeScaleY;

// 2. ターゲット姿勢のリセット
target.bodyPosX = 0;
target.bodyPosY = 0;
target.bodyPosZ = 0;
target.bodyRotX = 0;
target.hipPosY = HIP_BASE_Y;
target.torsoRotX = 0;
target.torsoRotZ = 0;
target.torsoScaleY = 1.0;
target.headRotX = 0;
target.headRotY = 0;
target.headRotZ = 0;
target.leftArmRotX = 0;
target.leftArmRotZ = 0.16;
target.rightArmRotX = 0;
target.rightArmRotZ = -0.16;
target.leftLegRotX = 0;
target.leftLegRotZ = 0;
target.rightLegRotX = 0;
target.rightLegRotZ = 0;
target.mouthScaleX = 1.25;
target.mouthScaleY = 0.65;

// 3. 優先度に応じたモーション計算
if (fallen) {
// 仰向けに倒れて手足を投げ出す
target.bodyRotX = -Math.PI / 2;
target.bodyPosY = 0.16;
target.leftArmRotZ = 1.25;
target.rightArmRotZ = -1.25;
target.leftArmRotX = 0.18;
target.rightArmRotX = -0.12;
target.leftLegRotZ = 0.24;
target.rightLegRotZ = -0.24;
target.leftLegRotX = 0.1;
target.rightLegRotX = -0.08;
target.headRotZ = 0.22;
target.mouthScaleX = 1.0;
target.mouthScaleY = 1.1;
} else if (celebrating) {
// 両手を高く上げて小ジャンプ
const hop = Math.abs(Math.sin(elapsedTime * 9.5));
const wave = Math.sin(elapsedTime * 15.0);

target.bodyPosY = hop * 0.15;
target.leftArmRotZ = 2.68 + wave * 0.22;
target.rightArmRotZ = -2.68 - wave * 0.22;
target.leftArmRotX = -0.15;
target.rightArmRotX = -0.15;
target.leftLegRotZ = 0.2 * hop;
target.rightLegRotZ = -0.2 * hop;
target.headRotZ = Math.sin(elapsedTime * 9.5) * 0.14;
target.headRotX = -0.1;
target.mouthScaleX = 1.35;
target.mouthScaleY = 1.55;
} else if (panicking) {
// 小刻みに震えて両手を激しく振る
const wave = Math.sin(elapsedTime * 25.0);
const legKick = Math.sin(elapsedTime * 28.0);

target.bodyPosX = Math.sin(elapsedTime * 46.0) * 0.024;
target.bodyPosZ = Math.cos(elapsedTime * 41.0) * 0.016;
target.hipPosY = HIP_BASE_Y + Math.abs(Math.sin(elapsedTime * 22.0)) * 0.02;

target.leftArmRotZ = 2.15 + wave * 0.42;
target.rightArmRotZ = -2.15 + wave * 0.42;
target.leftArmRotX = Math.cos(elapsedTime * 25.0) * 0.32;
target.rightArmRotX = -Math.cos(elapsedTime * 25.0) * 0.32;

target.leftLegRotX = legKick * 0.32;
target.rightLegRotX = -legKick * 0.32;

target.headRotY = Math.sin(elapsedTime * 19.0) * 0.28;
target.headRotZ = Math.cos(elapsedTime * 23.0) * 0.1;
target.mouthScaleX = 0.9;
target.mouthScaleY = 1.85;
} else if (!grounded) {
// 手足を空中でばたつかせる
const flail = Math.sin(elapsedTime * 18.0);

target.leftArmRotZ = 1.85 + flail * 0.38;
target.rightArmRotZ = -1.85 - flail * 0.38;
target.leftArmRotX = flail * 0.5;
target.rightArmRotX = -flail * 0.5;

target.leftLegRotX = flail * 0.65;
target.rightLegRotX = -flail * 0.65;
target.leftLegRotZ = 0.12;
target.rightLegRotZ = -0.12;

target.torsoRotX = 0.08;
target.headRotX = -0.08;
target.mouthScaleX = 1.05;
target.mouthScaleY = 1.25;
} else if (speed > 0.05) {
// 速度に応じて腕と脚の振りが大きく速くなる
const clampedSpeed = Math.min(speed, 10.0);
const strideFreq = 6.2 + clampedSpeed * 2.1;
walkPhase += delta * strideFreq;

const swingAmp = Math.min(0.32 + clampedSpeed * 0.13, 1.05);
const swing = Math.sin(walkPhase);
const bounce = Math.abs(Math.sin(walkPhase));

// 脚の前後振り
target.leftLegRotX = swing * swingAmp;
target.rightLegRotX = -swing * swingAmp;

// 腕は脚と逆位相で前後に振る
target.leftArmRotX = -swing * swingAmp * 0.92;
target.rightArmRotX = swing * swingAmp * 0.92;
target.leftArmRotZ = 0.22 + clampedSpeed * 0.025;
target.rightArmRotZ = -(0.22 + clampedSpeed * 0.025);

// 歩幅に応じた上下バウンス・前傾・左右揺れ
target.hipPosY = HIP_BASE_Y + bounce * Math.min(0.018 + clampedSpeed * 0.006, 0.055);
target.torsoRotX = Math.min(clampedSpeed * 0.038, 0.24);
target.torsoRotZ = Math.cos(walkPhase) * Math.min(0.04 + clampedSpeed * 0.008, 0.09);
target.headRotY = swing * 0.05;
} else {
// 呼吸でわずかに上下し、腕が小さく揺れる
const breath = Math.sin(elapsedTime * 2.6);
const sway = Math.sin(elapsedTime * 2.6 - 0.5);

target.hipPosY = HIP_BASE_Y + breath * 0.007;
target.torsoScaleY = 1.0 + breath * 0.024;
target.leftArmRotZ = 0.16 + breath * 0.045;
target.rightArmRotZ = -0.16 - breath * 0.045;
target.leftArmRotX = sway * 0.05;
target.rightArmRotX = -sway * 0.05;
target.headRotZ = Math.sin(elapsedTime * 1.3) * 0.045;
}

// 4. フレームレート非依存の滑らかな補間適用
const blend = 1 - Math.exp(-14 * delta);
const fastBlend = panicking? 1 - Math.exp(-32 * delta): blend;

bodyPivot.position.x = THREE.MathUtils.lerp(bodyPivot.position.x, target.bodyPosX, fastBlend);
bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, target.bodyPosY, blend);
bodyPivot.position.z = THREE.MathUtils.lerp(bodyPivot.position.z, target.bodyPosZ, fastBlend);
bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, target.bodyRotX, blend);

hipGroup.position.y = THREE.MathUtils.lerp(hipGroup.position.y, target.hipPosY, blend);

torsoGroup.rotation.x = THREE.MathUtils.lerp(torsoGroup.rotation.x, target.torsoRotX, blend);
torsoGroup.rotation.z = THREE.MathUtils.lerp(torsoGroup.rotation.z, target.torsoRotZ, blend);
torsoGroup.scale.y = THREE.MathUtils.lerp(torsoGroup.scale.y, target.torsoScaleY, blend);

headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, target.headRotX, blend);
headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, target.headRotY, blend);
headGroup.rotation.z = THREE.MathUtils.lerp(headGroup.rotation.z, target.headRotZ, blend);

leftArmPivot.rotation.x = THREE.MathUtils.lerp(leftArmPivot.rotation.x, target.leftArmRotX, blend);
leftArmPivot.rotation.z = THREE.MathUtils.lerp(leftArmPivot.rotation.z, target.leftArmRotZ, blend);
rightArmPivot.rotation.x = THREE.MathUtils.lerp(rightArmPivot.rotation.x, target.rightArmRotX, blend);
rightArmPivot.rotation.z = THREE.MathUtils.lerp(rightArmPivot.rotation.z, target.rightArmRotZ, blend);

leftLegPivot.rotation.x = THREE.MathUtils.lerp(leftLegPivot.rotation.x, target.leftLegRotX, blend);
leftLegPivot.rotation.z = THREE.MathUtils.lerp(leftLegPivot.rotation.z, target.leftLegRotZ, blend);
rightLegPivot.rotation.x = THREE.MathUtils.lerp(rightLegPivot.rotation.x, target.rightLegRotX, blend);
rightLegPivot.rotation.z = THREE.MathUtils.lerp(rightLegPivot.rotation.z, target.rightLegRotZ, blend);

mouthMesh.scale.x = THREE.MathUtils.lerp(mouthMesh.scale.x, target.mouthScaleX, blend);
mouthMesh.scale.y = THREE.MathUtils.lerp(mouthMesh.scale.y, target.mouthScaleY, blend);
}

return {
group,
update,
};
}

/* ============================================================================
* プレイヤー色とアクセサリーの対応表
* ============================================================================
* variantIndex | 想定メインカラー（服） | アクセサリー | アクセサリー配色（非重複）
* -------------|--------------------------|--------------------------|-----------------------------------------
* 0 | #e74c3c（赤） | スポーティなキャップ | ネイビー (#243b6b) × ホワイト (#ffffff)
* 1 | #3498db（青） | 星のヘアピン | ゴールド (#ffd32a) × コーラルピンク (#ff6b81)
* 2 | #2ecc71（緑） | くま耳カチューシャ | クリーム (#f7f1e3) × ソフトピンク (#ff9ff3)
* 3 | #f1c40f（黄） | 小さな王冠 | シルバー (#dfe6e9) × パープル (#8e44ad) × ルビー (#fd79a8)
* ============================================================================
*/
