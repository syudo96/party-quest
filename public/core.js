/*
 * Party Quest 共通モジュール（サーバーとブラウザの両方で読み込む）
 *  - サーバー：require('./public/core.js')
 *  - ブラウザ：<script src="core.js"> → window.PQ
 * オンラインではサーバーが、ローカルではブラウザが、同じ GameEngine を動かす。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PQ = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ===== 基本設定（タイトルはここを変えれば全体に反映される） =====
  const TITLE = 'Party Quest';
  const VERSION = '0.8.1';

  const MAX_PLAYERS = 4;
  const MIN_PLAYERS = 2;
  const NAME_MAX = 10;
  const ROOM_CODE_LENGTH = 4;

  // ===== ゲームバランス（ここの数値を変えれば調整できる） =====
  const RULES = {
    START_COINS: 10,        // 初期コイン
    TILE_COIN: 3,           // コインマスの増減
    TROPHY_COST: 30,        // トロフィー1個の値段
    TROPHIES_TO_WIN: 3,     // これだけ集めたら即勝利
    MAX_ROUNDS: 15,         // 最大ラウンド数
    MG_REWARD: [10, 6, 3, 0], // ミニゲームの順位ごとのコイン
    MINI_MODE_GAMES: 5,     // ミニゲームモードで遊ぶ数
    PROMPT_MS: 15000,       // 入力待ちの制限時間（過ぎたら自動で行動）
    BOT_THINK_MS: [700, 1400], // Bot が考えるふりをする時間
    DICE_MS: 900,           // サイコロ演出の時間
    STEP_MS: 260,           // 1マス進む時間
    TILE_WAIT_MS: 1400,     // マス効果のあと次の手番までの間
    MG_INTRO_MS: 2500,      // ミニゲーム紹介の時間
    MG_RESULT_MS: 4500,     // ミニゲーム結果表示の時間
    ITEM_LIMIT: 3,          // アイテムの所持上限
    ITEM_TILE_COINS: 3,     // アイテムマスで上限だったときの代わりのコイン
    GLOVE_STEAL: 5,         // グローブで奪うコイン
    BOMB_DAMAGE: 10,        // ボムのダメージ（コイン）
    BOT_ITEM_RATE: 0.5,     // Bot が手番にアイテムを使う確率
    // ===== ミニゲーム（ステップ4） =====
    MG_COUNTDOWN_MS: 3000,  // ミニゲーム説明＋カウントダウンの時間
    MG_SYNC_MS: 100,        // ミニゲーム中に state を送る間隔（ステップ7で150→100に短縮し、カクつきを減らす）
    BOMB_ARENA_R: 3.0,      // ボムパスのアリーナ半径（3Dの円盤と合わせる）
    BOMB_PLAYER_R: 0.34,    // キャラ同士の当たり判定の半径
    BOMB_SPEED: 2.7,        // ボムパスの移動速度（単位/秒）
    BOMB_TOTAL_MS: [20000, 30000], // ボムパス全体の目安時間（ラウンド数で割って1回の導火線にする）
    DIG_MS: 30000,          // 連打発掘の制限時間
    DIG_TAP_LIMIT: 15,      // 連打の受け付け上限（1秒あたり。これ以上は数えない）
    // ===== ミニゲーム（ステップ5） =====
    ICE_MS: 75000,          // 氷盤の制限時間（安全装置。ステップ6で90秒→75秒に短縮）
    ICE_R_START: 3.0,       // 氷盤の最初の半径
    ICE_R_MIN: 1.5,         // 氷盤の最小半径（時間でここまで縮む）
    ICE_SHRINK: 0.04,       // 氷盤が縮む速さ（半径/秒。0.018→0.025→0.04と加速。ユーザーの実機フィードバックで「もっと速くていい」）
    ICE_SPEED: 3.4,         // 氷盤での最高速度
    COLOR_MS: 90000,        // カラーフロアの制限時間（安全装置）
    COLOR_AREA: 2.75,       // カラーフロアの移動範囲（中心からの最大値）
    COLOR_ROUNDS_MAX: 14,   // カラーフロアの最大ラウンド数（安全装置）
    STOP_MS: 10000,         // タイミングストップの制限時間
    STOP_ZONE: 0.18,        // タイミングストップの「ど真ん中」ゾーン（針位置 -1〜1 に対する半幅）
    BOT_SHOP_RATE: 0.6,     // Bot がショップで買う確率
    // ===== ミニゲーム（ステップ7で追加） =====
    ARROW_MS: 60000,        // やじるしラッシュの制限時間
    ARROW_SEQ_START: 3,     // 最初のシーケンスの長さ（クリアするたびに+1、上限あり）
    ARROW_SEQ_MAX: 8,       // シーケンスの最大長
    BLADE_MS: 90000,        // かいてんブレードの制限時間（安全装置）
    BLADE_COUNT: 3,         // 刃の最大数（開始時は2個で、途中でもう1個増える）
    BLADE_START_COUNT: 2,   // 開始時の刃の数（ステップ8：開始直後の即死対策で3→2に）
    BLADE_WARN_MS: 2500,    // 開始直後の予告フェーズ（この間、刃は半透明で接触判定なし）
    BLADE_ADD_MS: 25000,    // 3個目の刃が追加される時刻（開始から）
    BLADE_ADD_WARN_MS: 1000, // 追加された刃の予告時間（この間は接触判定なし）
    BLADE_SPAWN_DIST: 1.8,  // 刃の出現位置は全プレイヤーからこれ以上離す
    BLADE_R: 0.42,          // 刃の半径
    BLADE_SPEED: 2.2,       // 刃の最初の速さ（単位/秒。時間で加速）
    BLADE_SPEED_MAX: 4.4,   // 刃の最高速度
    ROCKET_STEPS: 5,        // ロケットで進むマス数
  };

  // ===== Bot の難易度（ホスト設定で選ぶ。ステップ7） =====
  // skill: ミニゲームの腕前（速度・精度の倍率の範囲）／itemRate・shopRate: ボードでの判断／tap: 発掘の連打速度（回/秒）／stopErr: タイミングストップの狙いのばらつき
  const BOT_LEVELS = {
    easy:   { name: 'よわい', skill: [0.55, 0.85], itemRate: 0.25, shopRate: 0.35, tap: [3, 6],  stopErr: 1.6 },
    normal: { name: 'ふつう', skill: [0.78, 1.13], itemRate: 0.5,  shopRate: 0.6,  tap: [5, 11], stopErr: 1.0 },
    hard:   { name: 'つよい', skill: [0.98, 1.28], itemRate: 0.75, shopRate: 0.85, tap: [8, 13], stopErr: 0.55 },
  };

  // ===== アイテム（ステップ3） =====
  // target: true のものは使うときに対象プレイヤーを選ぶ。シールドは所持しているだけで自動防御（使う操作はない）
  const ITEMS = [
    { id: 'glove', name: 'パンチグローブ', icon: '🥊', price: 5, target: true,  desc: '相手1人から5コイン奪う' },
    { id: 'bomb',  name: 'ボム',           icon: '💣', price: 8, target: true,  desc: '相手1人を10コインダメージ' },
    { id: 'dice2', name: 'ダブルダイス',   icon: '🎲', price: 6, target: false, desc: '次のサイコロが2個になる' },
    { id: 'shield', name: 'シールド',      icon: '🛡️', price: 7, target: false, desc: 'グローブ／ボムを1回自動で防ぐ' },
    { id: 'rocket', name: 'ロケット',      icon: '🚀', price: 8, target: false, desc: 'その場で5マス進む（進んだ先のマス効果も発動）' },
    { id: 'swapitem', name: 'いれかえ',    icon: '🔄', price: 7, target: false, desc: 'ランダムな相手1人と自分の位置を交換する' },
  ];
  function itemInfo(id) { return ITEMS.find((i) => i.id === id) || null; }

  // キャラの色（8色）
  const COLORS = [
    { id: 'blue',   name: 'あお',     hex: '#4a9dff' },
    { id: 'red',    name: 'あか',     hex: '#ff5a5f' },
    { id: 'yellow', name: 'きいろ',   hex: '#ffcf3a' },
    { id: 'green',  name: 'みどり',   hex: '#4cc76a' },
    { id: 'purple', name: 'むらさき', hex: '#9d6bff' },
    { id: 'pink',   name: 'ピンク',   hex: '#ff7cc3' },
    { id: 'orange', name: 'オレンジ', hex: '#ff9433' },
    { id: 'teal',   name: 'みずいろ', hex: '#2fd0c8' },
  ];

  // 帽子・アクセサリー
  const HATS = [
    { id: 'none',    name: 'なし' },
    { id: 'cap',     name: 'キャップ' },
    { id: 'crown',   name: '王冠' },
    { id: 'glasses', name: 'メガネ' },
    { id: 'bear',    name: 'クマ耳' },
    { id: 'leaf',    name: '葉っぱ' },
  ];

  const MODES = ['board', 'mini'];
  const BOT_NAMES = ['ピコボット', 'ルナ', 'ノヴァ', 'ポポ', 'モチ', 'ソラ'];

  // ===== ボード（9×5。外周24マス＋内側ルート9マス＝全33マス） =====
  // ステップ8で一本道ループから「複数ルート式」に作り替え：
  // 外周は従来どおり左上から時計回り（マス番号 0〜23、座標・並びは不変）。
  // 内側ルートは z=2 の横の近道（x=1〜7）と、中央 (4,2) から上下のトロフィーへつながる連絡路。
  // 移動は「次のマス候補」方式：分岐マスでは候補が2つ以上になり、進路選択が出る。
  const BOARD_COLS = 9;
  const BOARD_ROWS = 5;
  const BOARD_LAYOUT = [
    'start', 'plus', 'item', 'event', 'trophy', 'plus', 'minus', 'item', 'plus',   // 上の列（左→右）
    'event', 'shop', 'plus', 'minus',                                              // 右の列（上→下）
    'plus', 'item', 'event', 'trophy', 'minus', 'plus', 'shop', 'plus',            // 下の列（右→左）
    'item', 'minus', 'event',                                                      // 左の列（下→上）
  ];
  function buildBoardCells() {
    const cells = [];
    for (let x = 0; x < BOARD_COLS; x++) cells.push([x, 0]);
    for (let y = 1; y < BOARD_ROWS; y++) cells.push([BOARD_COLS - 1, y]);
    for (let x = BOARD_COLS - 2; x >= 0; x--) cells.push([x, BOARD_ROWS - 1]);
    for (let y = BOARD_ROWS - 2; y >= 1; y--) cells.push([0, y]);
    return cells;
  }
  const OUTER_SIZE = 24; // 外周マスの数
  // 内側ルートの9マス（マス番号 24〜32）。中央 (4,2) はイベントマス
  const INNER_CELLS = [
    [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2], // 横の近道（左→右）
    [4, 1], [4, 3],                                          // 縦の連絡路
  ];
  const INNER_LAYOUT = [
    'plus', 'item', 'minus', 'event', 'plus', 'event', 'item', // (1,2)〜(7,2)
    'plus', 'minus',                                           // (4,1)・(4,3)
  ];
  const BOARD = buildBoardCells().map(([x, y], i) => ({ i, x, y, type: BOARD_LAYOUT[i] }))
    .concat(INNER_CELLS.map(([x, y], k) => ({ i: OUTER_SIZE + k, x, y, type: INNER_LAYOUT[k] })));
  const BOARD_SIZE = BOARD.length; // 33

  // 主要マスの番号（座標から決まる）
  const CELL_TROPHY_TOP = 4;    // (4,0) 上辺中央のトロフィー
  const CELL_RIGHT_MID = 10;    // (8,2) 右辺中央
  const CELL_TROPHY_BOTTOM = 16; // (4,4) 下辺中央のトロフィー
  const CELL_LEFT_MID = 22;     // (0,2) 左辺中央
  const CELL_CENTER = 27;       // (4,2) 中央
  const CELL_LINK_TOP = 31;     // (4,1)
  const CELL_LINK_BOTTOM = 32;  // (4,3)

  // 内側ルートの隣接関係（双方向。移動は「来たマス以外」へ進む）
  const LINKS = {
    24: [22, 25], 25: [24, 26], 26: [25, 27], 27: [26, 28, 31, 32],
    28: [27, 29], 29: [28, 30], 30: [29, 10], 31: [4, 27], 32: [16, 27],
  };
  // 外周の分岐マス：[外周の次マス, 内側への入口]（先頭＝既定の進路）
  const BRANCH_NEXT = {
    22: [23, 24], // (0,2) 左辺中央
    10: [11, 30], // (8,2) 右辺中央
    4: [5, 31],   // (4,0) 上辺中央トロフィー
    16: [17, 32], // (4,4) 下辺中央トロフィー
  };
  // 分岐マスの一覧（描画側で目印を付けるのに使う）
  const BRANCH_TILES = [4, 10, 16, 22, 27];

  // マス pos から、来たマス from を考慮した「次のマス候補」を返す
  // 連絡路 (4,1)・(4,3) は「来た側の反対へ進む」だけなので候補は1つ（分岐として扱わない）
  function nextCandidates(pos, from) {
    if (BRANCH_NEXT[pos]) return BRANCH_NEXT[pos].slice();
    if (pos === CELL_CENTER) {
      const ns = LINKS[CELL_CENTER].filter((c) => c !== from);
      // 進行方向（来たマスの反対側）を先頭にする
      const opp = { 26: 28, 28: 26, 31: 32, 32: 31 }[from];
      if (opp != null && ns.includes(opp)) return [opp].concat(ns.filter((c) => c !== opp));
      return ns;
    }
    if (LINKS[pos]) {
      const ns = LINKS[pos].filter((c) => c !== from);
      return ns.length ? ns : LINKS[pos].slice();
    }
    return [(pos + 1) % OUTER_SIZE]; // 外周の通常マスは時計回りの次
  }

  // 分岐の選択肢ラベル（行き先マスの座標ではなく、意味ベースの短い文にする）
  function branchLabel(fromPos, toPos) {
    const LABELS = {
      '22>23': '外周を進む', '22>24': '近道に入る',
      '10>11': '外周を進む', '10>30': '近道に入る',
      '4>5': '外周を進む', '4>31': '中央への近道に入る',
      '16>17': '外周を進む', '16>32': '中央への近道に入る',
      '31>4': 'トロフィーマスへ戻る', '31>27': '中央へ進む',
      '32>16': 'トロフィーマスへ戻る', '32>27': '中央へ進む',
      '27>26': '近道を左へ進む', '27>28': '近道を右へ進む',
      '27>31': '上のトロフィー方面へ', '27>32': '下のトロフィー方面へ',
    };
    const key = fromPos + '>' + toPos;
    if (LABELS[key]) return LABELS[key];
    if (toPos === CELL_CENTER) return '中央へ進む';
    if (toPos < OUTER_SIZE) return '外周へ出る';
    return '近道を進む';
  }

  // 各マスから一番近いトロフィーマスまでの距離（マスグラフの幅優先探索。Bot の進路選択用）
  const TROPHY_DIST = (() => {
    // 逆向きの辺を作って、トロフィーマスから多始点 BFS
    const rev = BOARD.map(() => []);
    for (const cell of BOARD) {
      const nexts = BRANCH_NEXT[cell.i]
        ? BRANCH_NEXT[cell.i]
        : LINKS[cell.i] ? LINKS[cell.i]
        : [(cell.i + 1) % OUTER_SIZE];
      for (const n of nexts) rev[n].push(cell.i);
    }
    const dist = BOARD.map(() => Infinity);
    const queue = [];
    for (const cell of BOARD) if (cell.type === 'trophy') { dist[cell.i] = 0; queue.push(cell.i); }
    while (queue.length) {
      const cur = queue.shift();
      for (const pre of rev[cur]) {
        if (dist[pre] === Infinity) { dist[pre] = dist[cur] + 1; queue.push(pre); }
      }
    }
    return dist;
  })();

  const TILE_INFO = {
    start:  { name: 'スタート',     desc: 'コイン+3' },
    plus:   { name: 'コインマス',   desc: 'コイン+3' },
    minus:  { name: 'トゲマス',     desc: 'コイン-3' },
    item:   { name: 'アイテムマス', desc: 'アイテムを1つもらえる' },
    shop:   { name: 'ショップ',     desc: 'コインでアイテムを買える' },
    event:  { name: 'イベントマス', desc: '何かが起こる！' },
    trophy: { name: 'トロフィー',   desc: 'コイン30枚でトロフィーと交換（通過でもOK）' },
  };

  // ランダムイベント
  const EVENTS = [
    { id: 'all_plus',  name: 'みんなにボーナス' },
    { id: 'all_minus', name: 'つむじ風' },
    { id: 'warp',      name: 'ワープ' },
    { id: 'shuffle',   name: '順番シャッフル' },
    { id: 'swap',      name: '位置いれかえ' },
  ];

  // ミニゲーム（ステップ4で bomb/dig、ステップ5で残り3種を実装し、全5種が実プレイになった）
  const MINIGAMES = [
    { id: 'bomb',  name: '爆弾パス', desc: '爆弾を持ったまま爆発すると脱落！誰かに触れると爆弾が移る。最後まで残った人が1位' },
    { id: 'ice',   name: 'ぐるぐる氷盤', desc: '回る氷の盤の上で体当たり！滑るので止まれない。盤はだんだん小さくなる。落ちたら脱落、最後まで残った人が1位' },
    { id: 'color', name: 'カラーフロア', desc: 'お題の色の床に急いで移動！時間になると他の色の床が落ちる。最後まで残った人が1位' },
    { id: 'dig',   name: '連打発掘レース', desc: 'ボタンを連打して掘り進め！30秒で一番深く掘った人が1位' },
    { id: 'stop',  name: 'タイミングストップ', desc: '左右に動く針をボタン1回で止める。真ん中のゾーンの中心に一番近い人が1位。途中で針が速くなるフェイントあり！' },
    { id: 'arrow', name: 'やじるしラッシュ', desc: '表示された矢印の並びを、同じ順番に方向入力！間違えると最初からやり直し。60秒で一番たくさんクリアした人が1位' },
    { id: 'blade', name: 'かいてんブレード', desc: '跳ね回る刃を避け続ける生存ゲーム。刃に触れたら脱落、最後まで残った人が1位。刃は半透明の予告つきで現れ、途中でもう1個増える' },
  ];
  // 実際に遊べるミニゲーム（全7種）
  const MG_IMPLEMENTED = ['bomb', 'ice', 'color', 'dig', 'stop', 'arrow', 'blade'];
  // カラーフロアの4色（並びは象限の番号と対応：0=左奥 1=右奥 2=左前 3=右前）
  const MG_COLORS = [
    { id: 'red',    name: 'あか',   hex: '#ff5a5f' },
    { id: 'blue',   name: 'あお',   hex: '#4a9dff' },
    { id: 'yellow', name: 'きいろ', hex: '#ffcf3a' },
    { id: 'green',  name: 'みどり', hex: '#4cc76a' },
  ];
  // 座標 (x, y) が何色の床か（中心で4象限に分ける。y は奥行き方向）
  function mgColorIndexAt(x, y) { return (x >= 0 ? 1 : 0) + (y >= 0 ? 2 : 0); }

  // ===== 入力チェック =====
  function isColor(id) { return COLORS.some((c) => c.id === id); }
  function isHat(id) { return HATS.some((h) => h.id === id); }
  function isMode(m) { return MODES.includes(m); }

  // 名前の整形：制御文字や < > を除去、前後の空白を削り、10文字まで
  function sanitizeName(s, fallback) {
    const str = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
    const cut = Array.from(str).slice(0, NAME_MAX).join(''); // 絵文字などを途中で切らない
    return cut || (fallback || '');
  }

  function colorHex(id) {
    const c = COLORS.find((c) => c.id === id);
    return c ? c.hex : '#999999';
  }

  // ===== 小道具 =====
  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function randInt(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }
  function pick(rng, arr) { return arr[Math.floor(rng() * arr.length)]; }
  function norm2(x, y) {
    const l = Math.hypot(x, y);
    return l > 0.001 ? { dx: x / l, dy: y / l } : { dx: 0, dy: 0 };
  }
  function cmpArrDesc(a, b) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
    return 0;
  }

  /*
   * ===== ゲームエンジン =====
   * ・時間で進む処理はすべて update(now) の中で行う（サーバー・ローカルとも50msごとに呼ぶ）
   * ・プレイヤーの入力は handleAction(pid, act, now) で受け取る
   * ・画面に伝えることは emit(msg) で外に出す（オンラインなら全員に配信、ローカルなら直接描画側へ）
   *
   * 出すメッセージ：
   *   { t:'state', ...snapshot }   盤面の全体（入力待ち prompt もここに含む）
   *   { t:'ev', type, text, ... }  演出用の出来事（サイコロ・移動・マス効果など）
   *   { t:'mg_result', ... }       ミニゲームの結果
   *   { t:'game_over', ... }       最終結果
   */
  class GameEngine {
    constructor(players, opts = {}) {
      this.mode = opts.mode === 'mini' ? 'mini' : 'board';
      this.rng = opts.rng || Math.random;
      this.emit = opts.emit || function () {};
      // ===== ホスト設定（ステップ7） =====
      // opts.settings（ロビーでホストが決めた値）で既定値を上書きする。RULES 自体は書き換えない
      const S = opts.settings || {};
      this.maxRounds = S.rounds || opts.maxRounds || RULES.MAX_ROUNDS;
      this.trophiesToWin = S.trophies || RULES.TROPHIES_TO_WIN;
      this.startCoins = S.startCoins != null ? S.startCoins : RULES.START_COINS;
      this.botLevel = BOT_LEVELS[S.botLevel] ? S.botLevel : 'normal';
      this.botCfg = BOT_LEVELS[this.botLevel];
      this.bonusAwards = S.bonus !== false; // ボーナス表彰（デフォルトON）
      const enabled = Array.isArray(S.mgEnabled) ? MINIGAMES.map((m) => m.id).filter((id) => S.mgEnabled.includes(id)) : [];
      this.mgList = enabled.length ? enabled : MINIGAMES.map((m) => m.id); // 有効なミニゲーム（最低1つ）
      this.miniGames = S.miniGames || RULES.MINI_MODE_GAMES; // ミニモードの試合数
      this.players = players.map((p) => ({
        id: p.id, name: p.name, color: p.color, hat: p.hat, bot: !!p.bot,
        pos: 0, from: -1, // from: 直前にいたマス（内側ルートの進行方向の判定に使う）
        coins: this.startCoins, trophies: 0, mgWins: 0, mgPoints: 0,
        coinsEarned: 0, // 累計で獲得したコイン（ボーナス表彰「大富豪」用）
        itemUses: 0,    // アイテムを使った回数（ボーナス表彰「アイテム使い」用）
        bonus: 0,       // ボーナス表彰でもらったトロフィー数
        items: [], // 所持アイテム（アイテムIDの配列）
      }));
      // アイテムまわりの集計（バランス確認・テスト用）
      this.stats = { itemUsed: { glove: 0, bomb: 0, dice2: 0, rocket: 0, swapitem: 0 }, itemGained: 0, shopBought: 0, shieldBlocked: 0, itemTileFallback: 0,
        board: { branch: 0, innerSteps: 0 }, // ステップ8：分岐選択の回数と、内側ルートを通過した歩数
        mg: { realPlays: 0, stubPlays: 0, bombPlays: 0, digPlays: 0, icePlays: 0, colorPlays: 0, stopPlays: 0, arrowPlays: 0, bladePlays: 0, bombExplosions: 0, digTotalDepth: 0, falls: 0, colorRounds: 0 } };
      this.lastMgRanking = null; // 直近のミニゲームの順位（次ラウンドの手番順に使う）
      this.mg = null;          // 進行中のミニゲーム（ステップ4の共通基盤。{ id, subphase, mp: {pid: 状態}, ... }）
      this.mgLastSync = 0;     // ミニゲーム中に state を送った最後の時刻
      this.order = shuffle(this.players.map((p) => p.id), this.rng); // 手番の順番
      this.turnIdx = 0;
      this.round = 1;
      this.phase = 'intro';
      this.prompt = null;      // 入力待ち { pid, kind, options, deadline, botAt }
      this.move = null;        // 移動中 { pid, remain }
      this.next = null;        // 予約された次の処理
      this.waitUntil = 0;
      this.now = 0;
      this.over = false;
      this.pendingShuffle = false;
      this.lastMg = null;
      this.currentMg = null;
      this.mgQueue = shuffle(this.mgList, this.rng);
      this.mgIndex = 0;
    }

    // --- 補助 ---
    getP(id) { return this.players.find((p) => p.id === id); }
    nameOf(id) { const p = this.getP(id); return p ? p.name : '？'; }
    schedule(ms, fn) { this.waitUntil = this.now + ms; this.next = fn; }
    ev(obj) { this.emit(Object.assign({ t: 'ev' }, obj)); }
    emitState() { this.emit(Object.assign({ t: 'state' }, this.snapshot())); }
    addCoins(p, d) {
      const before = p.coins;
      p.coins = Math.max(0, p.coins + d);
      const actual = p.coins - before;
      if (actual > 0) p.coinsEarned += actual; // 獲得した分だけ累計に足す（表彰用）
      return actual; // 実際に増減した量
    }

    snapshot() {
      const pr = this.prompt;
      return {
        mode: this.mode,
        round: this.round,
        maxRounds: this.maxRounds,
        order: this.order.slice(),
        turn: (this.mode === 'board' && !this.over && this.phase !== 'minigame') ? this.order[this.turnIdx] : null,
        phase: this.phase,
        minigame: this.currentMg,
        mgIndex: this.mgIndex,
        mgTotal: this.miniGames,
        // ホスト設定の控え（クライアントの表示用）
        settings: {
          rounds: this.maxRounds, trophiesToWin: this.trophiesToWin, startCoins: this.startCoins,
          botLevel: this.botLevel, bonus: this.bonusAwards, mgEnabled: this.mgList.slice(), miniGames: this.miniGames,
        },
        prompt: pr ? { pid: pr.pid, kind: pr.kind, options: pr.options, timeLeft: Math.max(0, pr.deadline - this.now) } : null,
        mg: this.mgSnapshot(), // ミニゲーム中だけ中身が入る（それ以外は null）
        // 所持アイテムも含める（items は配列ごとコピーして、参照共有で書き換わらないようにする）
        players: this.players.map((p) => Object.assign({}, p, { items: p.items.slice() })),
      };
    }

    // --- 外から呼ぶ関数 ---
    start(now) {
      this.now = now;
      if (this.mode === 'board') {
        const names = this.order.map((id) => this.nameOf(id)).join(' → ');
        this.ev({ type: 'intro', text: `順番：${names}` });
        this.emitState();
        this.schedule(2200, () => this.beginTurn());
      } else {
        this.ev({ type: 'intro', text: `ミニゲーム${this.miniGames}連戦！勝ち数で順位が決まります` });
        this.emitState();
        this.schedule(2200, () => this.startMinigame());
      }
    }

    update(now) {
      this.now = now;
      if (this.over) return;
      if (this.next && now >= this.waitUntil) {
        const f = this.next;
        this.next = null;
        f();
      }
      const pr = this.prompt;
      if (pr) {
        const p = this.getP(pr.pid);
        // Bot は少し考えてから行動（アイテムを使うこともある）
        // 人間は時間切れで自動行動（アイテムは使わず、安全な既定行動にする）
        if (p.bot && now >= pr.botAt) this.resolvePrompt(this.botAnswer(pr, false));
        else if (now >= pr.deadline) this.resolvePrompt(this.botAnswer(pr, true));
      }
      // ミニゲームのシミュレーション（サーバー／ローカルの update から進める）
      if (this.mg) this.mgUpdate(now);
    }

    handleAction(pid, act, now) {
      this.now = now;
      if (this.over) return false;
      // ミニゲーム中の入力は prompt とは別枠で受ける（移動方向・連打）
      if (act && act.kind === 'mg_input') return this.mgHandleInput(pid, act);
      const pr = this.prompt;
      if (!pr || pr.pid !== pid || !act || act.kind !== pr.kind) return false;
      this.resolvePrompt(act);
      return true;
    }

    // 切断したプレイヤーを Bot に切り替える
    setBot(pid) {
      const p = this.getP(pid);
      if (!p) return;
      p.bot = true;
      if (this.prompt && this.prompt.pid === pid) this.prompt.botAt = 0;
      this.emitState();
    }

    // --- 入力待ち ---
    setPrompt(pid, kind, options) {
      const [a, b] = RULES.BOT_THINK_MS;
      this.prompt = {
        pid, kind, options: options || {},
        deadline: this.now + RULES.PROMPT_MS,
        botAt: this.now + randInt(this.rng, a, b),
      };
      this.emitState();
    }

    // Bot（timeout=false）と時間切れ（timeout=true）の自動行動
    botAnswer(pr, timeout) {
      switch (pr.kind) {
        case 'roll': {
          if (timeout) return { kind: 'roll' };
          // Bot は持っている「使えるアイテム」をたまに使う
          const usable = (pr.options && pr.options.items) || [];
          if (usable.length && this.rng() < this.botCfg.itemRate) return { kind: 'roll', use: pick(this.rng, usable) };
          return { kind: 'roll' };
        }
        case 'target': {
          if (timeout) return { kind: 'target', cancel: true };
          // 対象は基本ランダム。ただし最下位（トロフィー→コインで最弱）の相手はなるべく狙わない
          const ids = ((pr.options && pr.options.targets) || []).slice();
          if (!ids.length) return { kind: 'target', cancel: true };
          const score = (id) => { const q = this.getP(id); return q ? q.trophies * 1000 + q.coins : 0; };
          const min = Math.min(...ids.map(score));
          const cand = ids.filter((id) => score(id) > min);
          return { kind: 'target', target: pick(this.rng, cand.length ? cand : ids) };
        }
        case 'shop': {
          if (timeout) return { kind: 'shop', buy: null };
          const p = this.getP(pr.pid);
          const cand = ITEMS.filter((i) => p.coins >= i.price && p.items.length < RULES.ITEM_LIMIT);
          if (cand.length && this.rng() < this.botCfg.shopRate) return { kind: 'shop', buy: pick(this.rng, cand).id };
          return { kind: 'shop', buy: null };
        }
        case 'trophy': return { kind: 'trophy', buy: true };
        case 'branch': {
          // 進路選択：人間は時間切れで先頭の候補（外周側が既定）。
          // Bot は一番近いトロフィーマスまでの距離が短くなる方を優先し、同等ならランダム。
          // ただし「来たマスへ引き返す（Uターン）」候補は、他に候補があるときは選ばない
          const choices = (pr.options && pr.options.choices) || [];
          if (!choices.length) return { kind: 'branch' };
          if (timeout) return { kind: 'branch', to: choices[0].to };
          const p = this.getP(pr.pid);
          const forward = choices.filter((c) => !p || c.to !== p.from);
          const pool = forward.length ? forward : choices;
          let best = Infinity;
          for (const c of pool) best = Math.min(best, TROPHY_DIST[c.to]);
          const cand = pool.filter((c) => TROPHY_DIST[c.to] === best);
          return { kind: 'branch', to: pick(this.rng, cand).to };
        }
        default: return { kind: pr.kind };
      }
    }

    resolvePrompt(act) {
      const pr = this.prompt;
      this.prompt = null;
      const p = this.getP(pr.pid);
      if (pr.kind === 'roll') this.resolveRoll(p, act);
      else if (pr.kind === 'target') this.resolveTarget(p, pr, act);
      else if (pr.kind === 'shop') this.resolveShop(p, act);
      else if (pr.kind === 'trophy') this.doTrophy(p, !!act.buy, !!pr.options.passing);
      else if (pr.kind === 'branch') this.resolveBranch(p, pr, act);
    }

    // --- アイテム ---
    // 手番に「使える」アイテム（シールドは自動防御なので含めない。重複は1つにまとめる）
    usableItems(p) {
      const out = [];
      for (const id of p.items) if (id !== 'shield' && itemInfo(id) && !out.includes(id)) out.push(id);
      return out;
    }
    hasItem(p, id) { return p.items.includes(id); }
    consumeItem(p, id) {
      const i = p.items.indexOf(id);
      if (i >= 0) p.items.splice(i, 1);
      return i >= 0;
    }
    // アイテムを1つ渡す。上限なら false
    gainItem(p, id) {
      if (p.items.length >= RULES.ITEM_LIMIT) return false;
      p.items.push(id);
      this.stats.itemGained++;
      return true;
    }

    // 手番の入口：アイテムがあれば「使うかどうか」を同じ roll プロンプトで選ばせる
    resolveRoll(p, act) {
      const info = act && act.use ? itemInfo(act.use) : null;
      if (info && this.hasItem(p, info.id)) {
        if (info.id === 'dice2') {
          this.consumeItem(p, 'dice2');
          this.stats.itemUsed.dice2++;
          p.itemUses++;
          this.ev({ type: 'item_dice2', pid: p.id, item: 'dice2', text: `${p.name} はダブルダイスを使った！サイコロ2個！` });
          this.emitState();
          this.doRoll(p, 2);
          return;
        }
        if (info.id === 'rocket') {
          // ロケット：サイコロの代わりに5マス進む（トロフィー通過・到着マスの効果も通常どおり）
          this.consumeItem(p, 'rocket');
          this.stats.itemUsed.rocket++;
          p.itemUses++;
          this.ev({ type: 'item_rocket', pid: p.id, item: 'rocket', text: `${p.name} はロケットで ${RULES.ROCKET_STEPS}マス進む！` });
          this.emitState();
          this.move = { pid: p.id, remain: RULES.ROCKET_STEPS };
          this.continueMove();
          return;
        }
        if (info.id === 'swapitem') {
          // いれかえ：ランダムな相手1人と位置を交換する（対象選択は不要）。そのあと通常どおりサイコロへ
          this.consumeItem(p, 'swapitem');
          this.stats.itemUsed.swapitem++;
          p.itemUses++;
          const q = pick(this.rng, this.players.filter((x) => x.id !== p.id));
          const t = p.pos; p.pos = q.pos; q.pos = t;
          p.from = -1; q.from = -1; // 瞬間移動したので進行方向はリセット
          this.ev({
            type: 'item_swap', pid: p.id, target: q.id, item: 'swapitem',
            snap: [{ pid: p.id, pos: p.pos }, { pid: q.id, pos: q.pos }],
            text: `${p.name} は「いれかえ」を使った！${q.name} と位置が入れ替わった！`,
          });
          this.emitState();
          this.setPrompt(p.id, 'roll', {});
          return;
        }
        if (info.target) {
          // 対象を選ぶプロンプトへ（アイテムの消費は対象が決まった時点）
          const targets = this.players.filter((q) => q.id !== p.id).map((q) => q.id);
          this.phase = 'turn';
          this.setPrompt(p.id, 'target', { item: info.id, targets });
          return;
        }
      }
      this.doRoll(p, 1);
    }

    // 対象が決まった（またはキャンセルされた）とき
    resolveTarget(p, pr, act) {
      const itemId = pr.options.item;
      const target = act && !act.cancel ? this.getP(act.target) : null;
      if (target && target.id !== p.id && this.hasItem(p, itemId)) {
        this.consumeItem(p, itemId);
        this.applyAttack(p, target, itemId);
      } else {
        // キャンセル・時間切れ：アイテムは消費せず、そのままサイコロへ
        this.ev({ type: 'tile', pid: p.id, tile: 'item', text: `${p.name} はアイテムを使うのをやめた` });
      }
      this.emitState();
      // アイテム使用は手番に1回まで。以後の roll プロンプトではアイテムを出さない
      this.setPrompt(p.id, 'roll', {});
    }

    // グローブ／ボムの効果（対象がシールドを持っていたら自動で防ぐ）
    applyAttack(atk, def, itemId) {
      const info = itemInfo(itemId);
      this.stats.itemUsed[itemId] = (this.stats.itemUsed[itemId] || 0) + 1;
      atk.itemUses++;
      if (this.hasItem(def, 'shield')) {
        this.consumeItem(def, 'shield');
        this.stats.shieldBlocked++;
        this.ev({
          type: 'shield_block', pid: atk.id, target: def.id, item: itemId,
          text: `${def.name} のシールドが ${atk.name} の${info.name}を防いだ！`,
        });
        return;
      }
      if (itemId === 'glove') {
        const steal = Math.min(RULES.GLOVE_STEAL, def.coins);
        const dDef = this.addCoins(def, -steal);
        const dAtk = this.addCoins(atk, steal);
        this.ev({
          type: 'item_glove', pid: atk.id, target: def.id, item: 'glove',
          deltas: [{ pid: def.id, d: dDef }, { pid: atk.id, d: dAtk }],
          text: `${atk.name} のパンチグローブ！${def.name} から ${steal}コイン奪った！`,
        });
      } else if (itemId === 'bomb') {
        const d = this.addCoins(def, -RULES.BOMB_DAMAGE);
        this.ev({
          type: 'item_bomb', pid: atk.id, target: def.id, item: 'bomb',
          deltas: [{ pid: def.id, d }],
          text: d < 0
            ? `${atk.name} のボムが爆発！${def.name} は ${-d} コイン失った！`
            : `${atk.name} のボムが爆発！でも ${def.name} はコインを持っていなかった`,
        });
      }
    }

    // ショップでの購入（買わない・買えない場合は何もしない）
    resolveShop(p, act) {
      const info = act && act.buy ? itemInfo(act.buy) : null;
      if (info && p.coins >= info.price && p.items.length < RULES.ITEM_LIMIT) {
        p.coins -= info.price;
        p.items.push(info.id);
        this.stats.shopBought++;
        this.ev({
          type: 'shop_buy', pid: p.id, item: info.id,
          deltas: [{ pid: p.id, d: -info.price }],
          text: `${p.name} は ${info.icon}${info.name} を買った！（${info.price}コイン）`,
        });
      } else if (info) {
        this.ev({ type: 'tile', pid: p.id, tile: 'shop', text: `${p.name}：買えなかった…` });
      }
      this.afterTile();
    }

    // --- ボードの流れ ---
    beginTurn() {
      this.phase = 'turn';
      const pid = this.order[this.turnIdx];
      const p = this.getP(pid);
      this.ev({ type: 'turn', pid, text: `${this.nameOf(pid)} の番！` });
      // 使えるアイテムがあれば、サイコロを振る前に使うかどうかを選べる
      const usable = this.usableItems(p);
      this.setPrompt(pid, 'roll', usable.length ? { items: usable } : {});
    }

    // n はサイコロの個数（ダブルダイス使用時は2）
    doRoll(p, n = 1) {
      const values = [];
      for (let i = 0; i < n; i++) values.push(randInt(this.rng, 1, 6));
      const v = values.reduce((a, b) => a + b, 0);
      this.phase = 'dice';
      // 文言：1個のときは数字を重ねない（「5 で 5 を出した」にならないように）
      const diceText = n === 1
        ? `${p.name} はサイコロで ${v} を出した！`
        : `${p.name} は ${values.join(' と ')} で合計 ${v} を出した！`;
      this.ev({ type: 'dice', pid: p.id, values, total: v, text: diceText });
      this.emitState();
      this.schedule(RULES.DICE_MS, () => {
        this.move = { pid: p.id, remain: v };
        this.continueMove();
      });
    }

    // 1マスずつ進む。途中でトロフィーマスを通過し、コインが足りていれば止まって購入確認。
    // 分岐マス（次の候補が2つ以上）に残り歩数つきで差しかかったら、進路選択のプロンプトを出す
    continueMove() {
      const p = this.getP(this.move.pid);
      const from0 = p.pos; // この区間の移動の始点（描画側のジャンプ開始マス）
      const path = [];
      let stopForTrophy = false;
      let stopForBranch = false;
      while (this.move.remain > 0) {
        const cands = nextCandidates(p.pos, p.from);
        if (cands.length > 1) { stopForBranch = true; break; }
        const nx = cands[0];
        p.from = p.pos;
        p.pos = nx;
        path.push(nx);
        this.move.remain--;
        if (nx >= OUTER_SIZE) this.stats.board.innerSteps++;
        // トロフィーの通過購入は1回の移動で最大1回まで（中央の十字路を回って何度も買えないように）
        if (this.move.remain > 0 && !this.move.trophyDone && BOARD[p.pos].type === 'trophy' && p.coins >= RULES.TROPHY_COST) {
          stopForTrophy = true;
          this.move.trophyDone = true;
          break;
        }
      }
      this.phase = 'moving';
      if (path.length) this.ev({ type: 'move', pid: p.id, path, from: from0 });
      this.emitState();
      this.schedule(path.length * RULES.STEP_MS + 250, () => {
        if (stopForTrophy) {
          this.phase = 'trophy';
          this.ev({ type: 'tile', pid: p.id, tile: 'trophy', text: `${p.name} はトロフィーマスを通過中…` });
          this.setPrompt(p.id, 'trophy', { cost: RULES.TROPHY_COST, passing: true });
        } else if (stopForBranch) {
          this.setPrompt(p.id, 'branch', { choices: this.branchChoices(p) });
        } else {
          this.move = null;
          this.landOn(p);
        }
      });
    }

    // 分岐マスでの選択肢（行き先＋意味ベースのラベル）
    branchChoices(p) {
      return nextCandidates(p.pos, p.from).map((to) => ({ to, label: branchLabel(p.pos, to) }));
    }

    // 進路が選ばれた：選んだマスへ1歩進み、残り歩数があれば移動を続ける
    resolveBranch(p, pr, act) {
      const choices = (pr.options && pr.options.choices) || [];
      let to = choices.length ? choices[0].to : null;
      if (act && choices.some((c) => c.to === act.to)) to = act.to;
      if (to == null || !this.move) { this.move = null; this.landOn(p); return; }
      this.stats.board.branch++;
      const from = p.pos;
      p.from = p.pos;
      p.pos = to;
      this.move.remain--;
      if (to >= OUTER_SIZE) this.stats.board.innerSteps++;
      this.phase = 'moving';
      this.ev({ type: 'move', pid: p.id, path: [to], from });
      this.emitState();
      this.schedule(RULES.STEP_MS + 250, () => {
        if (this.move.remain > 0 && !this.move.trophyDone && BOARD[p.pos].type === 'trophy' && p.coins >= RULES.TROPHY_COST) {
          this.move.trophyDone = true; // 通過購入は1回の移動で最大1回まで
          this.phase = 'trophy';
          this.ev({ type: 'tile', pid: p.id, tile: 'trophy', text: `${p.name} はトロフィーマスを通過中…` });
          this.setPrompt(p.id, 'trophy', { cost: RULES.TROPHY_COST, passing: true });
        } else if (this.move.remain > 0) {
          this.continueMove();
        } else {
          this.move = null;
          this.landOn(p);
        }
      });
    }

    landOn(p) {
      const tile = BOARD[p.pos];
      this.phase = 'tile';
      const base = { type: 'tile', pid: p.id, tile: tile.type };
      switch (tile.type) {
        case 'start':
        case 'plus': {
          const d = this.addCoins(p, RULES.TILE_COIN);
          this.ev(Object.assign(base, { deltas: [{ pid: p.id, d }], text: `${p.name}：コイン +${d}` }));
          break;
        }
        case 'minus': {
          const d = this.addCoins(p, -RULES.TILE_COIN);
          this.ev(Object.assign(base, {
            deltas: [{ pid: p.id, d }],
            text: d < 0 ? `${p.name}：トゲトゲ！コインが ${-d} 枚減った…` : `${p.name}：トゲトゲ！でもコインは減らなかった`,
          }));
          break;
        }
        case 'item': {
          // ランダムでアイテム1個。上限のときは代わりにコイン
          const info = pick(this.rng, ITEMS);
          if (this.gainItem(p, info.id)) {
            this.ev(Object.assign(base, { type: 'item_get', item: info.id, text: `${p.name}：${info.icon}${info.name} を手に入れた！` }));
          } else {
            this.stats.itemTileFallback++;
            const d = this.addCoins(p, RULES.ITEM_TILE_COINS);
            this.ev(Object.assign(base, { type: 'item_get', item: null, deltas: [{ pid: p.id, d }], text: `${p.name}：アイテムがいっぱいなので代わりにコイン +${d}` }));
          }
          break;
        }
        case 'shop':
          // 購入の選択待ちにする（resolveShop で afterTile へ進む）
          this.ev(Object.assign(base, { text: `${p.name}：ショップへようこそ！` }));
          this.emitState();
          this.setPrompt(p.id, 'shop', {
            items: ITEMS.map((i) => ({ id: i.id, price: i.price, canBuy: p.coins >= i.price && p.items.length < RULES.ITEM_LIMIT })),
          });
          return;
        case 'event':
          this.doEvent(p);
          break;
        case 'trophy':
          if (p.coins >= RULES.TROPHY_COST) {
            this.phase = 'trophy';
            this.setPrompt(p.id, 'trophy', { cost: RULES.TROPHY_COST, passing: false });
            return;
          }
          this.ev(Object.assign(base, { text: `${p.name}：コインが${RULES.TROPHY_COST}枚あればトロフィーと交換できます` }));
          break;
      }
      this.afterTile();
    }

    doTrophy(p, buy, passing) {
      const cost = RULES.TROPHY_COST;
      if (buy && p.coins >= cost) {
        p.coins -= cost;
        p.trophies++;
        this.ev({ type: 'trophy', pid: p.id, deltas: [{ pid: p.id, d: -cost }], text: `${p.name} がトロフィーを手に入れた！（${p.trophies}個目）` });
        if (p.trophies >= this.trophiesToWin) {
          // トロフィー規定数で即勝利
          this.move = null;
          this.phase = 'tile';
          this.emitState();
          this.schedule(2000, () => this.endGame());
          return;
        }
      } else {
        this.ev({ type: 'tile', pid: p.id, tile: 'trophy', text: `${p.name} はトロフィーを見送った` });
      }
      this.emitState();
      if (passing && this.move && this.move.remain > 0) {
        this.phase = 'moving';
        this.schedule(900, () => this.continueMove());
      } else {
        this.move = null;
        this.afterTile();
      }
    }

    doEvent(p) {
      const e = pick(this.rng, EVENTS);
      const out = { type: 'event', pid: p.id, event: e.id, deltas: [], snap: [] };
      switch (e.id) {
        case 'all_plus':
          for (const q of this.players) out.deltas.push({ pid: q.id, d: this.addCoins(q, 5) });
          out.text = `イベント「${e.name}」全員コイン+5！`;
          break;
        case 'all_minus':
          for (const q of this.players) out.deltas.push({ pid: q.id, d: this.addCoins(q, -3) });
          out.text = `イベント「${e.name}」全員コイン-3…`;
          break;
        case 'warp': {
          let to = p.pos;
          while (to === p.pos) to = randInt(this.rng, 0, BOARD_SIZE - 1);
          p.pos = to;
          p.from = -1; // 瞬間移動したので進行方向はリセット
          out.snap.push({ pid: p.id, pos: to });
          out.text = `イベント「${e.name}」${p.name} はどこかへ飛ばされた！`;
          break;
        }
        case 'shuffle':
          this.pendingShuffle = true;
          out.text = `イベント「${e.name}」次のラウンドから手番の順番が入れ替わる！`;
          break;
        case 'swap': {
          const q = pick(this.rng, this.players.filter((x) => x.id !== p.id));
          const t = p.pos; p.pos = q.pos; q.pos = t;
          p.from = -1; q.from = -1; // 瞬間移動したので進行方向はリセット
          out.snap.push({ pid: p.id, pos: p.pos }, { pid: q.id, pos: q.pos });
          out.text = `イベント「${e.name}」${p.name} と ${q.name} の位置が入れ替わった！`;
          break;
        }
      }
      this.ev(out);
    }

    afterTile() {
      this.emitState();
      this.schedule(RULES.TILE_WAIT_MS, () => this.endTurn());
    }

    endTurn() {
      this.turnIdx++;
      if (this.turnIdx >= this.order.length) this.startMinigame();
      else this.beginTurn();
    }

    // --- ミニゲーム ---
    startMinigame() {
      this.phase = 'minigame';
      let gid;
      if (this.mode === 'mini') {
        gid = this.mgQueue[this.mgIndex % this.mgQueue.length];
      } else {
        // 有効なミニゲームの中から、前回と違うものを選ぶ（1種しか有効でない場合はそれを繰り返す）
        const cand = this.mgList.filter((id) => id !== this.lastMg);
        gid = pick(this.rng, cand.length ? cand : this.mgList);
      }
      this.lastMg = gid;
      this.currentMg = gid;
      const mg = MINIGAMES.find((m) => m.id === gid);
      this.ev({ type: 'mg_intro', game: gid, text: `ミニゲーム：${mg.name}` });
      if (MG_IMPLEMENTED.includes(gid)) {
        // ステップ4で実装したゲームは実際にプレイする
        this.mgStartReal(gid);
      } else {
        // 未実装のゲーム（ステップ5で実装）は従来どおりランダム順位で仮進行
        this.mg = null;
        this.stats.mg.stubPlays++;
        this.emitState();
        this.schedule(RULES.MG_INTRO_MS, () => this.applyMgResult(shuffle(this.players.map((p) => p.id), this.rng), true));
      }
    }

    /*
     * ===== ミニゲーム共通基盤（ステップ4） =====
     * ・進行はすべてエンジン側（サーバー権威）。update(now) の中で簡易物理を進める
     * ・クライアントへは MG_SYNC_MS ごとに state（mg フィールド）でスナップショットを送り、描画側で補間する
     * ・クライアントからの入力は act { kind:'mg_input', dx, dy, tap } で受け取る
     * ・Bot はエンジンの中で入力を自動生成する（＝ローカルでもオンラインでも同じ基盤で動く）
     * ・人間が何も入力しなくても、制限時間（導火線・制限時間）で必ず終わる
     * ・切断で Bot 化したプレイヤーは setBot で bot フラグが立つので、そのまま Bot 入力に切り替わる
     */

    // state に載せるミニゲームのスナップショット（ミニゲーム中以外は null）
    mgSnapshot() {
      const mg = this.mg;
      if (!mg || this.phase !== 'minigame') return null;
      const r2 = (v) => Math.round(v * 100) / 100;
      return {
        id: mg.id,
        subphase: mg.subphase, // 'intro' | 'play' | 'done'
        timeLeft: Math.max(0, (mg.subphase === 'intro' ? mg.playAt : mg.endsAt) - this.now),
        holder: mg.holder || null,
        // ステップ5の汎用フィールド（ゲーム種別ごとの追加情報）
        target: mg.targetColor != null ? MG_COLORS[mg.targetColor].id : null, // カラーフロアのお題の色
        round: mg.round || 0,          // カラーフロアのラウンド数
        stage: mg.stage || null,       // カラーフロアの局面（'move' | 'fall'）
        radius: mg.arenaR != null ? r2(mg.arenaR) : null, // 氷盤の現在の半径
        needle: mg.needlePos != null ? r2(mg.needlePos) : null, // タイミングストップの針位置（-1〜1）
        zone: mg.id === 'stop' ? RULES.STOP_ZONE : null, // タイミングストップの中心ゾーン半幅
        blades: mg.blades ? mg.blades.map((b) => ({ x: r2(b.x), y: r2(b.y), warn: this.now < (b.warnUntil || 0) })) : null, // かいてんブレードの刃の位置（warn=true の間は予告表示で接触判定なし）
        players: this.players.map((p) => {
          const mp = mg.mp[p.id];
          return {
            id: p.id,
            x: mp ? r2(mp.x) : 0,
            y: mp ? r2(mp.y) : 0,
            alive: mp ? mp.alive : true,
            depth: mp ? mp.depth : 0,
            hasBomb: mg.holder === p.id,
            // やじるしラッシュ用：その人の現在のシーケンス・進み具合・クリア本数
            seq: mg.id === 'arrow' && mp ? mp.seq.slice() : null,
            seqIdx: mp ? (mp.seqIdx || 0) : 0,
            done: mp ? (mp.seqDone || 0) : 0,
            // 汎用：stop=止めた針位置 / color=今いる床の色番号 / ice=中心からの距離。それ以外は null
            value: !mp ? null
              : mg.id === 'stop' ? (mp.stopped ? r2(mp.stopPos) : null)
              : mg.id === 'color' ? mgColorIndexAt(mp.x, mp.y)
              : mg.id === 'ice' ? r2(Math.hypot(mp.x, mp.y))
              : null,
            flag: mp ? !!mp.stopped : false, // 汎用フラグ（stop で「止めた」かどうか）
          };
        }),
      };
    }

    // 実プレイするミニゲームの開始（説明＋カウントダウン → プレイ）
    mgStartReal(gid) {
      const mg = {
        id: gid, subphase: 'intro',
        playAt: this.now + RULES.MG_COUNTDOWN_MS,
        endsAt: 0, fuseEndsAt: 0, hardEndsAt: 0,
        holder: null, eliminations: [], firstExplosionDone: false,
        lastPair: null, pairSeparated: true, transferReadyAt: 0,
        lastTick: this.now, mp: {},
      };
      this.players.forEach((p, i) => {
        const a = (i / Math.max(1, this.players.length)) * Math.PI * 2;
        mg.mp[p.id] = {
          x: Math.cos(a) * 1.6, y: Math.sin(a) * 1.6, // 移動系ゲーム用（円形アリーナ内の位置）
          vx: 0, vy: 0,                               // 氷盤用（速度。氷は慣性で滑る）
          alive: true, depth: 0, reachedAt: 0,        // 発掘用（深さと到達時刻）
          input: { dx: 0, dy: 0 },
          skill: this.botCfg.skill[0] + this.rng() * (this.botCfg.skill[1] - this.botCfg.skill[0]), // Bot の腕前（難易度で変わる）
          tapRate: this.botCfg.tap[0] + this.rng() * (this.botCfg.tap[1] - this.botCfg.tap[0]), tapAcc: 0, taps: [], // Bot の連打速度と人間の連打記録
          stopped: false, stopPos: 0, stopAt: 0, desired: 0, // タイミングストップ用
          intent: null, intentRound: 0,               // カラーフロアの Bot の移動先
          seq: null, seqIdx: 0, seqDone: 0, dist: 0, lastAt: 0, nextPressAt: 0, // やじるしラッシュ用
        };
      });
      if (gid === 'bomb') {
        mg.holder = pick(this.rng, this.players).id; // 最初の持ち主はランダム
        mg.endsAt = mg.playAt;
        this.stats.mg.bombPlays++;
      } else if (gid === 'dig') {
        this.stats.mg.digPlays++;
      } else if (gid === 'ice') {
        mg.arenaR = RULES.ICE_R_START;
        mg.endsAt = mg.playAt;
        this.stats.mg.icePlays++;
      } else if (gid === 'color') {
        mg.round = 0;
        mg.targetColor = null;
        mg.stage = 'move';
        mg.endsAt = mg.playAt;
        this.stats.mg.colorPlays++;
        // カラーフロアは四隅寄りに立つ（象限の中央あたり）
        this.players.forEach((p, i) => {
          const q = [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]][i % 4];
          mg.mp[p.id].x = q[0]; mg.mp[p.id].y = q[1];
        });
      } else if (gid === 'stop') {
        mg.needlePos = -1;
        mg.endsAt = mg.playAt;
        this.stats.mg.stopPlays++;
        // Bot が狙う位置（中心寄りだが誤差がある。誤差の大きさは難易度で変わる）
        for (const p of this.players) {
          const mp = mg.mp[p.id];
          mp.desired = Math.max(-1, Math.min(1, ((this.rng() + this.rng() + this.rng()) / 3 * 2 - 1) * 0.6 * this.botCfg.stopErr));
        }
      } else if (gid === 'arrow') {
        mg.endsAt = mg.playAt;
        this.stats.mg.arrowPlays++;
        // 全員に最初のシーケンスを配る
        for (const p of this.players) {
          const mp = mg.mp[p.id];
          mp.seq = this.mgArrowNewSeq(RULES.ARROW_SEQ_START);
          mp.seqIdx = 0;
          mp.seqDone = 0;
          mp.dist = 0;
          mp.nextPressAt = 0;
        }
      } else if (gid === 'blade') {
        mg.endsAt = mg.playAt;
        this.stats.mg.bladePlays++;
        // 跳ね回る刃を用意する（ステップ8：開始時は2個だけ。全プレイヤーから離れた縁寄りに出し、
        // 開始から BLADE_WARN_MS の間は予告フェーズ＝接触判定なしにして、開始直後の即死を防ぐ）
        mg.blades = [];
        mg.bladeAdded = false; // 3個目を追加したかどうか
        for (let i = 0; i < RULES.BLADE_START_COUNT; i++) {
          const b = this.mgBladeSpawn(mg);
          b.warnUntil = mg.playAt + RULES.BLADE_WARN_MS; // プレイ開始から2.5秒は予告
          mg.blades.push(b);
        }
      }
      this.stats.mg.realPlays++;
      this.mg = mg;
      this.mgLastSync = this.now;
      this.emitState();
      this.schedule(RULES.MG_COUNTDOWN_MS, () => this.mgBeginPlay());
    }

    mgBeginPlay() {
      const mg = this.mg;
      if (!mg || mg.subphase !== 'intro') return;
      mg.subphase = 'play';
      mg.lastTick = this.now;
      mg.playStartedAt = this.now;
      if (mg.id === 'bomb') {
        mg.hardEndsAt = this.now + 120000; // 安全装置：どう転んでも2分で終わる
        this.mgBombNewRound(true);
      } else if (mg.id === 'dig') {
        mg.endsAt = this.now + RULES.DIG_MS;
      } else if (mg.id === 'ice') {
        mg.hardEndsAt = this.now + RULES.ICE_MS; // 安全装置：制限時間で必ず終わる
        mg.endsAt = mg.hardEndsAt;
      } else if (mg.id === 'color') {
        mg.hardEndsAt = this.now + RULES.COLOR_MS;
        this.mgColorNewRound();
      } else if (mg.id === 'stop') {
        mg.endsAt = this.now + RULES.STOP_MS;
        mg.needleDir = 1;
        mg.needleSpeed = 1.5; // 針位置 -1〜1 を毎秒1.5進む
        mg.feintAt = this.now + randInt(this.rng, 2500, 4500); // フェイント（加速）の時刻
        mg.feintDone = false;
      } else if (mg.id === 'arrow') {
        mg.endsAt = this.now + RULES.ARROW_MS;
        for (const p of this.players) mg.mp[p.id].nextPressAt = this.now + 400 + this.rng() * 600;
      } else if (mg.id === 'blade') {
        mg.hardEndsAt = this.now + RULES.BLADE_MS; // 安全装置：制限時間で必ず終わる
        mg.endsAt = mg.hardEndsAt;
      }
      this.ev({ type: 'mg_start', game: mg.id, text: 'スタート！' });
      this.emitState();
    }

    // update() から毎回呼ばれる：シミュレーションを進めて、一定間隔で state を送る
    mgUpdate(now) {
      const mg = this.mg;
      const dt = Math.min(0.25, Math.max(0, (now - mg.lastTick) / 1000));
      mg.lastTick = now;
      if (mg.subphase === 'play') {
        if (mg.id === 'bomb') this.mgBombStep(dt);
        else if (mg.id === 'dig') this.mgDigStep(dt);
        else if (mg.id === 'ice') this.mgIceStep(dt);
        else if (mg.id === 'color') this.mgColorStep(dt);
        else if (mg.id === 'stop') this.mgStopStep(dt);
        else if (mg.id === 'arrow') this.mgArrowStep(dt);
        else if (mg.id === 'blade') this.mgBladeStep(dt);
      }
      if (now - this.mgLastSync >= RULES.MG_SYNC_MS) {
        this.mgLastSync = now;
        this.emitState();
      }
    }

    // クライアントからのミニゲーム入力（移動方向・連打）
    mgHandleInput(pid, act) {
      const mg = this.mg;
      if (!mg || mg.subphase !== 'play' || this.phase !== 'minigame') return false;
      const p = this.getP(pid);
      if (!p || p.bot) return false; // Bot（切断で Bot 化した席を含む）の入力は受け付けない
      const mp = mg.mp[pid];
      if (!mp) return false;
      if (mg.id === 'bomb' || mg.id === 'ice' || mg.id === 'color' || mg.id === 'blade') {
        if (!mp.alive) return false;
        if (act.tap) return true; // 移動系では tap は使わない（受け取るだけ）
        let dx = Number(act.dx) || 0;
        let dy = Number(act.dy) || 0;
        const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        mp.input = { dx, dy };
        return true;
      }
      if (mg.id === 'arrow') {
        // 方向入力を「押した方向」として解釈する（移動の保存はしない）
        const dx = Number(act.dx) || 0, dy = Number(act.dy) || 0;
        if (!dx && !dy) return true;
        const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        return this.mgArrowPress(pid, dir);
      }
      if (mg.id === 'dig') {
        if (act.tap) return this.mgDigTap(pid, false);
        return true;
      }
      if (mg.id === 'stop') {
        if (act.tap) return this.mgStopPlayer(pid);
        return true;
      }
      return false;
    }

    // ミニゲームの終了：順位を確定して既存の報酬処理（mg_result）へ
    mgFinish(rankIds) {
      if (this.mg) this.mg.subphase = 'done';
      this.applyMgResult(rankIds, false);
    }

    // --- ボムパス ---
    // 導火線をセットする（全体で BOMB_TOTAL_MS 程度になるよう、残りラウンド数ではなく総人数で割る）
    mgBombNewRound(first) {
      const mg = this.mg;
      const total = randInt(this.rng, RULES.BOMB_TOTAL_MS[0], RULES.BOMB_TOTAL_MS[1]);
      mg.fuseEndsAt = this.now + Math.round(total / Math.max(1, this.players.length - 1));
      mg.endsAt = mg.fuseEndsAt;
      mg.transferReadyAt = this.now + 600; // 開始直後の即受け渡しを防ぐ
      mg.lastPair = null;
      mg.pairSeparated = true;
      if (!first) {
        const alive = this.players.filter((p) => mg.mp[p.id].alive);
        mg.holder = pick(this.rng, alive).id;
      }
    }

    // Bot の移動方向（持ち主は一番近い相手を追い、他は持ち主から逃げる）
    mgBotDir(mg, p, mp) {
      const hmp = mg.holder != null ? mg.mp[mg.holder] : null;
      if (!hmp) return { dx: 0, dy: 0 };
      if (mg.holder === p.id) {
        let best = null, bd = Infinity;
        for (const q of this.players) {
          if (q.id === p.id) continue;
          const qp = mg.mp[q.id];
          if (!qp.alive) continue;
          const d = (qp.x - mp.x) ** 2 + (qp.y - mp.y) ** 2;
          if (d < bd) { bd = d; best = qp; }
        }
        if (!best) return { dx: 0, dy: 0 };
        return norm2(best.x - mp.x, best.y - mp.y);
      }
      let dx = mp.x - hmp.x, dy = mp.y - hmp.y;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d; dy /= d;
      const toC = Math.hypot(mp.x, mp.y);
      if (toC > RULES.BOMB_ARENA_R * 0.75 && toC > 0) { dx += (-mp.x / toC) * 0.7; dy += (-mp.y / toC) * 0.7; }
      dx += (this.rng() - 0.5) * 0.3;
      dy += (this.rng() - 0.5) * 0.3;
      return norm2(dx, dy);
    }

    mgBombStep(dt) {
      const mg = this.mg;
      const Rr = RULES.BOMB_ARENA_R, pr = RULES.BOMB_PLAYER_R;
      // 移動（入力は人間＝保存した方向、Bot＝自動生成）
      for (const p of this.players) {
        const mp = mg.mp[p.id];
        if (!mp.alive) continue;
        const inp = p.bot ? this.mgBotDir(mg, p, mp) : mp.input;
        const sp = RULES.BOMB_SPEED * (p.bot ? mp.skill : 1);
        mp.x += inp.dx * sp * dt;
        mp.y += inp.dy * sp * dt;
        const d = Math.hypot(mp.x, mp.y), max = Rr - pr;
        if (d > max) { mp.x *= max / d; mp.y *= max / d; }
      }
      // 円同士の当たり判定（押し出し＋爆弾の受け渡し）
      const alive = this.players.filter((p) => mg.mp[p.id].alive);
      for (let i = 0; i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          const a = mg.mp[alive[i].id], b = mg.mp[alive[j].id];
          const pairKey = [alive[i].id, alive[j].id].sort().join(':');
          let dx = b.x - a.x, dy = b.y - a.y;
          let d = Math.hypot(dx, dy);
          if (d >= pr * 2) {
            if (mg.lastPair === pairKey) mg.pairSeparated = true; // 離れたら再び受け渡し可能に
            continue;
          }
          if (d < 0.0001) { dx = 0.01; dy = 0; d = 0.01; }
          const push = (pr * 2 - d) / 2, ux = dx / d, uy = dy / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
          for (const mp of [a, b]) {
            const dd = Math.hypot(mp.x, mp.y), mx = Rr - pr;
            if (dd > mx) { mp.x *= mx / dd; mp.y *= mx / dd; }
          }
          // 受け渡し（同じペアは一度離れるまで再受け渡ししない。開始直後の猶予中もしない）
          if (mg.holder != null && (mg.holder === alive[i].id || mg.holder === alive[j].id)) {
            const samePairLocked = mg.lastPair === pairKey && !mg.pairSeparated;
            if (!samePairLocked && this.now >= mg.transferReadyAt) {
              mg.holder = mg.holder === alive[i].id ? alive[j].id : alive[i].id;
              mg.lastPair = pairKey;
              mg.pairSeparated = false;
              this.ev({ type: 'mg_pass', game: 'bomb', pid: mg.holder, text: `爆弾は ${this.nameOf(mg.holder)} へ！` });
              this.emitState();
            }
          }
        }
      }
      // 爆発／安全装置
      if (this.now >= mg.fuseEndsAt) this.mgBombExplode();
      else if (this.now >= mg.hardEndsAt) {
        const rest = shuffle(this.players.filter((p) => mg.mp[p.id].alive).map((p) => p.id), this.rng);
        this.mgFinish(rest.concat(mg.eliminations.slice().reverse()));
      }
    }

    mgBombExplode() {
      const mg = this.mg;
      const holder = this.getP(mg.holder);
      const hmp = mg.holder != null ? mg.mp[mg.holder] : null;
      if (!holder || !hmp || !hmp.alive) { this.mgBombNewRound(false); return; }
      hmp.alive = false;
      mg.eliminations.push(holder.id);
      this.stats.mg.bombExplosions++;
      const first = !mg.firstExplosionDone;
      mg.firstExplosionDone = true;
      // ペナルティ -10コインは「最初に爆発した1人だけ」（承認済み決定）
      const deltas = first ? [{ pid: holder.id, d: this.addCoins(holder, -10) }] : undefined;
      this.ev({
        type: 'mg_explode', game: 'bomb', pid: holder.id, first, deltas,
        text: first ? `ドカン！${holder.name} が爆発…ペナルティ -10コイン` : `ドカン！${holder.name} が爆発…`,
      });
      const alive = this.players.filter((p) => mg.mp[p.id].alive);
      if (alive.length <= 1) {
        const rankIds = alive.map((p) => p.id).concat(mg.eliminations.slice().reverse());
        this.mgFinish(rankIds);
      } else {
        mg.holder = null;
        this.mgBombNewRound(false);
        this.emitState();
      }
    }

    // --- 連打発掘 ---
    // 1回掘る。人間は1秒15回までの受け付け上限で数える（Bot の連打速度は上限以下に設定済み）
    mgDigTap(pid, fromBot) {
      const mg = this.mg;
      const mp = mg ? mg.mp[pid] : null;
      if (!mp) return false;
      if (!fromBot) {
        mp.taps = mp.taps.filter((t) => this.now - t < 1000);
        if (mp.taps.length >= RULES.DIG_TAP_LIMIT) return false;
        mp.taps.push(this.now);
      }
      mp.depth++;
      mp.reachedAt = this.now; // 同点のときは「先にその深さに届いた順」で判定する
      return true;
    }

    mgDigStep(dt) {
      const mg = this.mg;
      for (const p of this.players) {
        if (!p.bot) continue;
        const mp = mg.mp[p.id];
        mp.tapAcc += mp.tapRate * dt;
        while (mp.tapAcc >= 1) { mp.tapAcc -= 1; this.mgDigTap(p.id, true); }
      }
      if (this.now >= mg.endsAt) {
        this.stats.mg.digTotalDepth += this.players.reduce((s, p) => s + mg.mp[p.id].depth, 0);
        const rankIds = this.players.map((p) => p.id).sort((a, b) => {
          const A = mg.mp[a], B = mg.mp[b];
          if (B.depth !== A.depth) return B.depth - A.depth;
          if (A.reachedAt !== B.reachedAt) return A.reachedAt - B.reachedAt;
          return this.rng() - 0.5;
        });
        this.mgFinish(rankIds);
      }
    }


    // --- ぐるぐる氷盤（ステップ5） ---
    // Bot の移動方向：盤が小さくなってきたら中心へ戻り、余裕があれば一番近い相手に体当たりしに行く
    mgBotDirIce(mg, p, mp) {
      const d = Math.hypot(mp.x, mp.y);
      if (d > mg.arenaR * 0.55) return norm2(-mp.x, -mp.y);
      let best = null, bd = Infinity;
      for (const q of this.players) {
        if (q.id === p.id) continue;
        const qp = mg.mp[q.id];
        if (!qp.alive) continue;
        const dd = (qp.x - mp.x) ** 2 + (qp.y - mp.y) ** 2;
        if (dd < bd) { bd = dd; best = qp; }
      }
      if (!best) return { dx: 0, dy: 0 };
      return norm2(best.x - mp.x, best.y - mp.y);
    }

    mgIceStep(dt) {
      const mg = this.mg;
      const elapsed = (this.now - mg.playStartedAt) / 1000;
      // 盤は時間で少しずつ小さくなり、回転（引きずり）も速くなる＝決着を早める
      mg.arenaR = Math.max(RULES.ICE_R_MIN, RULES.ICE_R_START - elapsed * RULES.ICE_SHRINK);
      const omega = Math.min(0.85, 0.25 + elapsed * 0.007); // 回転の強さ（ラジアン/秒相当）
      const pr = RULES.BOMB_PLAYER_R;
      for (const p of this.players) {
        const mp = mg.mp[p.id];
        if (!mp.alive) continue;
        const inp = p.bot ? this.mgBotDirIce(mg, p, mp) : mp.input;
        const acc = 7.0 * (p.bot ? mp.skill : 1);
        mp.vx += inp.dx * acc * dt;
        mp.vy += inp.dy * acc * dt;
        // 回る盤に引きずられる力（接線方向）
        const d = Math.hypot(mp.x, mp.y);
        if (d > 0.05) {
          mp.vx += (-mp.y / d) * omega * 1.6 * dt;
          mp.vy += (mp.x / d) * omega * 1.6 * dt;
        }
        // 氷なので摩擦が小さい（滑る）
        const fr = Math.exp(-0.55 * dt);
        mp.vx *= fr; mp.vy *= fr;
        const sp = Math.hypot(mp.vx, mp.vy);
        if (sp > RULES.ICE_SPEED) { mp.vx *= RULES.ICE_SPEED / sp; mp.vy *= RULES.ICE_SPEED / sp; }
        mp.x += mp.vx * dt;
        mp.y += mp.vy * dt;
      }
      // 体当たり：重なりを解消し、向かい合う速度成分を跳ね返す
      const alive = this.players.filter((p) => mg.mp[p.id].alive);
      for (let i = 0; i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          const a = mg.mp[alive[i].id], b = mg.mp[alive[j].id];
          let dx = b.x - a.x, dy = b.y - a.y;
          let d = Math.hypot(dx, dy);
          if (d >= pr * 2) continue;
          if (d < 0.0001) { dx = 0.01; dy = 0; d = 0.01; }
          const ux = dx / d, uy = dy / d, push = (pr * 2 - d) / 2;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
          const rvn = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy;
          if (rvn < 0) {
            const imp = -(1.9 * rvn) / 2 + 0.25; // 反発＋少し強めに押し出す
            a.vx -= imp * ux; a.vy -= imp * uy;
            b.vx += imp * ux; b.vy += imp * uy;
          }
        }
      }
      // 落下判定
      let fell = false;
      for (const p of this.players) {
        const mp = mg.mp[p.id];
        if (!mp.alive) continue;
        if (Math.hypot(mp.x, mp.y) > mg.arenaR + 0.08) {
          mp.alive = false;
          mg.eliminations.push(p.id);
          this.stats.mg.falls++;
          fell = true;
          this.ev({ type: 'mg_fall', game: 'ice', pid: p.id, text: `${p.name} が氷盤から落ちた！` });
        }
      }
      const rest = this.players.filter((p) => mg.mp[p.id].alive);
      if (rest.length <= 1) {
        this.mgFinish(rest.map((p) => p.id).concat(mg.eliminations.slice().reverse()));
      } else if (this.now >= mg.hardEndsAt) {
        // 安全装置：残った人は中心に近い順
        rest.sort((a, b) => Math.hypot(mg.mp[a.id].x, mg.mp[a.id].y) - Math.hypot(mg.mp[b.id].x, mg.mp[b.id].y));
        this.mgFinish(rest.map((p) => p.id).concat(mg.eliminations.slice().reverse()));
      } else if (fell) {
        this.emitState();
      }
    }

    // --- カラーフロア（ステップ5） ---
    mgColorNewRound() {
      const mg = this.mg;
      mg.round++;
      this.stats.mg.colorRounds++;
      // お題の色（前回と違う色にする）
      let c = randInt(this.rng, 0, 3);
      if (c === mg.targetColor) c = (c + 1 + randInt(this.rng, 0, 2)) % 4;
      mg.targetColor = c;
      mg.stage = 'move';
      // 移動できる時間はラウンドごとに短くなる
      const moveMs = Math.max(2200, 4300 - (mg.round - 1) * 280);
      mg.phaseAt = this.now + moveMs;
      mg.endsAt = mg.phaseAt;
      // Bot の移動先を決める（大半は正解の象限。たまに間違える／遅れる）
      const centers = [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]];
      for (const p of this.players) {
        const mp = mg.mp[p.id];
        if (!mp.alive) continue;
        const wrong = this.rng() < 0.16;
        const idx = wrong ? (c + 1 + randInt(this.rng, 0, 2)) % 4 : c;
        mp.intent = { x: centers[idx][0] + (this.rng() - 0.5) * 0.7, y: centers[idx][1] + (this.rng() - 0.5) * 0.7 };
        mp.intentRound = mg.round;
      }
      this.ev({ type: 'mg_color', game: 'color', target: MG_COLORS[c].id, round: mg.round, text: `ラウンド${mg.round}：${MG_COLORS[c].name} の床へ！` });
      this.emitState();
    }

    mgBotDirColor(mg, p, mp) {
      if (mg.stage !== 'move' || !mp.intent) return { dx: 0, dy: 0 };
      const dx = mp.intent.x - mp.x, dy = mp.intent.y - mp.y;
      if (Math.hypot(dx, dy) < 0.18) return { dx: 0, dy: 0 };
      return norm2(dx, dy);
    }

    mgColorStep(dt) {
      const mg = this.mg;
      const A = RULES.COLOR_AREA, pr = RULES.BOMB_PLAYER_R;
      // 移動（ボムパスと同じ直接移動。落下局面では動けない）
      if (mg.stage === 'move') {
        for (const p of this.players) {
          const mp = mg.mp[p.id];
          if (!mp.alive) continue;
          const inp = p.bot ? this.mgBotDirColor(mg, p, mp) : mp.input;
          const sp = RULES.BOMB_SPEED * (p.bot ? mp.skill : 1);
          mp.x = Math.max(-A, Math.min(A, mp.x + inp.dx * sp * dt));
          mp.y = Math.max(-A, Math.min(A, mp.y + inp.dy * sp * dt));
        }
        // 円同士の押し出し
        const alive = this.players.filter((p) => mg.mp[p.id].alive);
        for (let i = 0; i < alive.length; i++) {
          for (let j = i + 1; j < alive.length; j++) {
            const a = mg.mp[alive[i].id], b = mg.mp[alive[j].id];
            let dx = b.x - a.x, dy = b.y - a.y;
            let d = Math.hypot(dx, dy);
            if (d >= pr * 2 || d < 0.0001) continue;
            const push = (pr * 2 - d) / 2, ux = dx / d, uy = dy / d;
            a.x -= ux * push; a.y -= uy * push;
            b.x += ux * push; b.y += uy * push;
          }
        }
      }
      if (this.now < mg.phaseAt) {
        if (this.now >= mg.hardEndsAt) return this.mgColorTimeoutFinish();
        return;
      }
      if (mg.stage === 'move') {
        // 判定：お題以外の床にいる人は脱落
        mg.stage = 'fall';
        mg.phaseAt = this.now + 950;
        mg.endsAt = mg.phaseAt;
        const out = [];
        for (const p of this.players) {
          const mp = mg.mp[p.id];
          if (!mp.alive) continue;
          if (mgColorIndexAt(mp.x, mp.y) !== mg.targetColor) {
            mp.alive = false;
            mg.eliminations.push(p.id);
            out.push(p.id);
            this.stats.mg.falls++;
            this.ev({ type: 'mg_fall', game: 'color', pid: p.id, text: `${p.name} は床から落ちた！` });
          }
        }
        this.emitState();
        return;
      }
      // 落下局面が終わったら次のラウンドへ（または終了）
      const rest = this.players.filter((p) => mg.mp[p.id].alive);
      if (rest.length <= 1 || mg.round >= RULES.COLOR_ROUNDS_MAX) {
        this.mgFinish(rest.map((p) => p.id).concat(mg.eliminations.slice().reverse()));
      } else {
        this.mgColorNewRound();
      }
    }

    // カラーフロアの安全装置：残った人は「お題の象限の中心に近い順」
    mgColorTimeoutFinish() {
      const mg = this.mg;
      const centers = [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]];
      const c = centers[mg.targetColor || 0];
      const rest = this.players.filter((p) => mg.mp[p.id].alive);
      rest.sort((a, b) => {
        const A = mg.mp[a.id], B = mg.mp[b.id];
        return Math.hypot(A.x - c[0], A.y - c[1]) - Math.hypot(B.x - c[0], B.y - c[1]);
      });
      this.mgFinish(rest.map((p) => p.id).concat(mg.eliminations.slice().reverse()));
    }

    // --- タイミングストップ（ステップ5） ---
    mgStopPlayer(pid) {
      const mg = this.mg;
      if (!mg || mg.id !== 'stop' || mg.subphase !== 'play') return false;
      const mp = mg.mp[pid];
      if (!mp || mp.stopped) return false;
      mp.stopped = true;
      mp.stopPos = mg.needlePos;
      mp.stopAt = this.now;
      this.ev({ type: 'mg_stop', game: 'stop', pid, value: Math.round(mg.needlePos * 100) / 100, text: `${this.nameOf(pid)} が針を止めた！` });
      this.emitState();
      if (this.players.every((p) => mg.mp[p.id].stopped)) this.mgStopFinish();
      return true;
    }

    mgStopStep(dt) {
      const mg = this.mg;
      // フェイント：途中で1回だけ針が速くなる
      if (!mg.feintDone && this.now >= mg.feintAt) {
        mg.feintDone = true;
        mg.needleSpeed *= 1.8;
        this.ev({ type: 'mg_feint', game: 'stop', text: '針が速くなった！' });
        this.emitState();
      }
      // 針の往復（-1〜1で反射）
      mg.needlePos += mg.needleDir * mg.needleSpeed * dt;
      if (mg.needlePos > 1) { mg.needlePos = 2 - mg.needlePos; mg.needleDir = -1; }
      if (mg.needlePos < -1) { mg.needlePos = -2 - mg.needlePos; mg.needleDir = 1; }
      // Bot は狙いの位置に針が近づいたら止める（誤差は desired の決め方に含まれる）
      for (const p of this.players) {
        if (!p.bot) continue;
        const mp = mg.mp[p.id];
        if (mp.stopped) continue;
        if (Math.abs(mg.needlePos - mp.desired) <= mg.needleSpeed * dt * 0.6 + 0.012) this.mgStopPlayer(p.id);
        if (!this.mg || this.mg.subphase !== 'play') return; // 全員止めて終了した場合はここで抜ける
      }
      if (this.now >= mg.endsAt) {
        // 制限時間：まだ止めていない人はその場の針位置で自動停止
        for (const p of this.players) if (!mg.mp[p.id].stopped) this.mgStopPlayer(p.id);
        if (this.mg && this.mg.subphase === 'play') this.mgStopFinish();
      }
    }

    mgStopFinish() {
      const mg = this.mg;
      const rankIds = this.players.map((p) => p.id).sort((a, b) => {
        const A = mg.mp[a], B = mg.mp[b];
        const ea = Math.abs(A.stopPos), eb = Math.abs(B.stopPos);
        if (ea !== eb) return ea - eb;               // 中心に近い順
        if (A.stopAt !== B.stopAt) return A.stopAt - B.stopAt; // 同じ近さなら早く止めた順
        return this.rng() - 0.5;
      });
      this.mgFinish(rankIds);
    }

    // --- やじるしラッシュ（ステップ7） ---
    mgArrowNewSeq(len) {
      const dirs = ['up', 'down', 'left', 'right'];
      const seq = [];
      for (let i = 0; i < len; i++) seq.push(dirs[randInt(this.rng, 0, 3)]);
      return seq;
    }

    // 方向を1つ入力する。正解で進み、間違えるとそのシーケンスは最初から
    mgArrowPress(pid, dir) {
      const mg = this.mg;
      if (!mg || mg.id !== 'arrow' || mg.subphase !== 'play') return false;
      const mp = mg.mp[pid];
      if (!mp || !mp.seq) return false;
      if (dir === mp.seq[mp.seqIdx]) {
        mp.seqIdx++;
        mp.dist++; // 進んだ距離（正解した入力の総数）
        mp.lastAt = this.now;
        if (mp.seqIdx >= mp.seq.length) {
          mp.seqDone++;
          mp.seq = this.mgArrowNewSeq(Math.min(RULES.ARROW_SEQ_MAX, RULES.ARROW_SEQ_START + mp.seqDone));
          mp.seqIdx = 0;
          this.ev({ type: 'mg_seq_done', game: 'arrow', pid, count: mp.seqDone }); // 演出専用（text なし）
        }
      } else {
        mp.seqIdx = 0; // 間違えたら最初から
        this.ev({ type: 'mg_seq_miss', game: 'arrow', pid }); // 演出専用（text なし）
      }
      this.emitState();
      return true;
    }

    mgArrowStep(dt) {
      const mg = this.mg;
      // Bot は一定間隔で方向を押す（たまに間違える。間隔とミス率は腕前で変わる）
      for (const p of this.players) {
        if (!p.bot) continue;
        const mp = mg.mp[p.id];
        if (this.now < mp.nextPressAt) continue;
        const missRate = Math.max(0.05, Math.min(0.35, 0.42 - mp.skill * 0.28));
        let dir = mp.seq[mp.seqIdx];
        if (this.rng() < missRate) {
          const others = ['up', 'down', 'left', 'right'].filter((d) => d !== dir);
          dir = pick(this.rng, others);
        }
        mp.nextPressAt = this.now + (950 / mp.skill) * (0.75 + this.rng() * 0.5);
        this.mgArrowPress(p.id, dir);
        if (!this.mg || this.mg.subphase !== 'play') return;
      }
      if (this.now >= mg.endsAt) {
        // 順位：クリア本数 → 進んだ距離（正解総数） → 最後に進んだ時刻が早い順
        const rankIds = this.players.map((p) => p.id).sort((a, b) => {
          const A = mg.mp[a], B = mg.mp[b];
          if (B.seqDone !== A.seqDone) return B.seqDone - A.seqDone;
          if (B.dist !== A.dist) return B.dist - A.dist;
          return (A.lastAt || Infinity) - (B.lastAt || Infinity);
        });
        this.mgFinish(rankIds);
      }
    }

    // --- かいてんブレード（ステップ7／ステップ8で開始直後の即死対策） ---
    // 刃の出現位置を決める：全プレイヤーから BLADE_SPAWN_DIST 以上離れた場所を探す。
    // プレイヤーが円形に並ぶ開始直後は「対角・縁寄り」しか条件を満たさないので、
    // ランダム任せにせず、角度×半径の候補を縁側から走査して最初に満たした場所を使う。
    // どうしても見つからなければ、走査の中で一番遠かった場所を使う
    mgBladeSpawn(mg) {
      const maxR = RULES.BOMB_ARENA_R - RULES.BLADE_R;
      const minDistToPlayers = (x, y) => {
        let md = Infinity;
        for (const p of this.players) {
          const mp = mg.mp[p.id];
          if (mp) md = Math.min(md, Math.hypot(mp.x - x, mp.y - y));
        }
        return md;
      };
      let best = null, bestScore = -1;
      const a0 = this.rng() * Math.PI * 2; // 走査の開始角（毎回ずらして偏りをなくす）
      const radii = [maxR, maxR * 0.88, maxR * 0.74, maxR * 0.55, maxR * 0.35, 0];
      let found = null;
      // 条件を満たす角度の範囲はとても狭い（開始直後は対角の±1.3°ほど）ので、角度は0.5°刻みで走査する
      for (const r of radii) {
        for (let k = 0; k < 720 && !found; k++) {
          const a = a0 + (k / 720) * Math.PI * 2;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          const md = minDistToPlayers(x, y);
          if (md > bestScore) { bestScore = md; best = { x, y }; }
          if (md >= RULES.BLADE_SPAWN_DIST) found = best;
        }
        if (found) break;
      }
      const spot = found || best;
      const va = this.rng() * Math.PI * 2;
      return {
        x: spot.x, y: spot.y,
        vx: Math.cos(va) * RULES.BLADE_SPEED, vy: Math.sin(va) * RULES.BLADE_SPEED,
        warnUntil: 0,
      };
    }

    // Bot の移動方向：刃から逃げつつ、端に寄りすぎたら中心へ戻る
    mgBotDirBlade(mg, p, mp) {
      let dx = 0, dy = 0;
      for (const b of mg.blades) {
        const ddx = mp.x - b.x, ddy = mp.y - b.y;
        const d2 = ddx * ddx + ddy * ddy + 0.04;
        dx += ddx / d2;
        dy += ddy / d2;
      }
      const d = Math.hypot(mp.x, mp.y);
      if (d > RULES.BOMB_ARENA_R * 0.7) { dx += -mp.x * 0.8; dy += -mp.y * 0.8; }
      dx += (this.rng() - 0.5) * 0.25;
      dy += (this.rng() - 0.5) * 0.25;
      return norm2(dx, dy);
    }

    mgBladeStep(dt) {
      const mg = this.mg;
      const Rr = RULES.BOMB_ARENA_R, pr = RULES.BOMB_PLAYER_R;
      const elapsed = (this.now - mg.playStartedAt) / 1000;
      // 25秒経過で3個目の刃を追加する（出現位置は全員から離し、1秒は予告表示）
      if (!mg.bladeAdded && elapsed * 1000 >= RULES.BLADE_ADD_MS && mg.blades.length < RULES.BLADE_COUNT) {
        mg.bladeAdded = true;
        const b = this.mgBladeSpawn(mg);
        b.warnUntil = this.now + RULES.BLADE_ADD_WARN_MS;
        mg.blades.push(b);
        this.ev({ type: 'mg_blade_add', game: 'blade', text: '刃が増えた！' });
        this.emitState();
      }
      // 移動（ボムパスと同じ直接移動）
      for (const p of this.players) {
        const mp = mg.mp[p.id];
        if (!mp.alive) continue;
        const inp = p.bot ? this.mgBotDirBlade(mg, p, mp) : mp.input;
        const sp = RULES.BOMB_SPEED * (p.bot ? mp.skill : 1);
        mp.x += inp.dx * sp * dt;
        mp.y += inp.dy * sp * dt;
        const d = Math.hypot(mp.x, mp.y), max = Rr - pr;
        if (d > max) { mp.x *= max / d; mp.y *= max / d; }
      }
      // キャラ同士の押し出し
      const alive = this.players.filter((p) => mg.mp[p.id].alive);
      for (let i = 0; i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          const a = mg.mp[alive[i].id], b = mg.mp[alive[j].id];
          let dx = b.x - a.x, dy = b.y - a.y;
          let d = Math.hypot(dx, dy);
          if (d >= pr * 2 || d < 0.0001) continue;
          const push = (pr * 2 - d) / 2, ux = dx / d, uy = dy / d;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
        }
      }
      // 刃の移動：壁で反射し、時間で少しずつ速くなる
      const targetSpeed = Math.min(RULES.BLADE_SPEED_MAX, RULES.BLADE_SPEED + elapsed * 0.03);
      for (const b of mg.blades) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const d = Math.hypot(b.x, b.y), max = Rr - RULES.BLADE_R;
        if (d > max && d > 0.0001) {
          const nx = b.x / d, ny = b.y / d;
          b.x = nx * max; b.y = ny * max;
          const dot = b.vx * nx + b.vy * ny;
          b.vx -= 2 * dot * nx;
          b.vy -= 2 * dot * ny;
        }
        const sp = Math.hypot(b.vx, b.vy) || 1;
        b.vx *= targetSpeed / sp;
        b.vy *= targetSpeed / sp;
      }
      // 刃との接触で脱落（予告フェーズ中の刃は接触判定なし）
      let fell = false;
      for (const p of this.players) {
        const mp = mg.mp[p.id];
        if (!mp.alive) continue;
        for (const b of mg.blades) {
          if (this.now < (b.warnUntil || 0)) continue; // 予告中はすり抜ける
          if (Math.hypot(mp.x - b.x, mp.y - b.y) < RULES.BLADE_R + pr * 0.9) {
            mp.alive = false;
            mg.eliminations.push(p.id);
            this.stats.mg.falls++;
            fell = true;
            this.ev({ type: 'mg_fall', game: 'blade', pid: p.id, text: `${p.name} は刃に当たった！` });
            break;
          }
        }
      }
      const rest = this.players.filter((p) => mg.mp[p.id].alive);
      if (rest.length <= 1) {
        this.mgFinish(rest.map((p) => p.id).concat(mg.eliminations.slice().reverse()));
      } else if (this.now >= mg.hardEndsAt) {
        // 安全装置：生存者は「刃からの総距離が遠い順」
        const distSum = (id) => mg.blades.reduce((s, b) => s + Math.hypot(mg.mp[id].x - b.x, mg.mp[id].y - b.y), 0);
        rest.sort((a, b) => distSum(b.id) - distSum(a.id));
        this.mgFinish(rest.map((p) => p.id).concat(mg.eliminations.slice().reverse()));
      } else if (fell) {
        this.emitState();
      }
    }

    // 順位（1位から順の pid 配列）を反映してコインを配る
    applyMgResult(rankIds, stub) {
      this.lastMgRanking = rankIds.slice(); // 次ラウンドの手番順に使う（ボードモード）
      const ranking = rankIds.map((id, i) => {
        const p = this.getP(id);
        const coins = this.mode === 'board' ? (RULES.MG_REWARD[i] || 0) : 0;
        if (coins) this.addCoins(p, coins);
        p.mgPoints += Math.max(0, 3 - i);
        if (i === 0) p.mgWins++;
        return { id, rank: i + 1, coins };
      });
      this.emit({ t: 'mg_result', game: this.currentMg, ranking, stub: !!stub });
      this.emitState();
      this.schedule(RULES.MG_RESULT_MS, () => this.afterMinigame());
    }

    afterMinigame() {
      if (this.mode === 'mini') {
        this.mgIndex++;
        if (this.mgIndex >= this.miniGames) return this.endGame();
        return this.startMinigame();
      }
      if (this.round >= this.maxRounds) return this.endGame();
      this.round++;
      this.turnIdx = 0;
      this.phase = 'round';
      // ステップ7：次のラウンドの手番順は、直前のミニゲームの順位（1位から先手）で決める
      if (this.lastMgRanking && this.lastMgRanking.length === this.players.length) {
        this.order = this.lastMgRanking.slice();
      }
      if (this.pendingShuffle) {
        this.pendingShuffle = false;
        this.order = shuffle(this.order, this.rng);
        this.ev({ type: 'order', text: `順番シャッフル！ ${this.order.map((id) => this.nameOf(id)).join(' → ')}` });
      } else {
        this.ev({ type: 'order', text: `ミニゲームの順位で手番が決定！ ${this.order.map((id) => this.nameOf(id)).join(' → ')}` });
        this.ev({ type: 'round', round: this.round, text: `ラウンド ${this.round} / ${this.maxRounds}` });
      }
      this.emitState();
      this.schedule(1600, () => this.beginTurn());
    }

    // --- 終了 ---
    endGame() {
      this.over = true;
      this.phase = 'over';
      this.prompt = null;
      this.next = null;
      // ===== ボーナス表彰（ステップ7・ボードモードのみ） =====
      // 3部門の受賞者にトロフィー+1 を付けてから、最終順位を決める。同点なら該当者全員が受賞
      const awards = [];
      if (this.mode === 'board' && this.bonusAwards) {
        const cats = [
          { key: 'mg_king', name: 'ミニゲーム王', icon: '👑', val: (p) => p.mgWins, unit: '勝' },
          { key: 'rich', name: '大富豪', icon: '💰', val: (p) => p.coinsEarned, unit: 'コイン獲得' },
          { key: 'item_user', name: 'アイテム使い', icon: '🎒', val: (p) => p.itemUses, unit: '回使用' },
        ];
        for (const c of cats) {
          const max = Math.max(...this.players.map(c.val));
          if (max <= 0) continue;
          const winners = this.players.filter((p) => c.val(p) === max);
          for (const w of winners) { w.trophies++; w.bonus++; }
          awards.push({ key: c.key, name: c.name, icon: c.icon, winners: winners.map((w) => w.id), value: max, unit: c.unit });
        }
      }
      const key = this.mode === 'board'
        ? (p) => [p.trophies, p.coins, p.mgWins]
        : (p) => [p.mgWins, p.mgPoints, p.coins];
      const sorted = this.players.slice().sort((a, b) => cmpArrDesc(key(a), key(b)));
      let rank = 0;
      const ranking = sorted.map((p, i) => {
        if (i === 0 || cmpArrDesc(key(sorted[i - 1]), key(p)) !== 0) rank = i + 1; // 同点は同順位
        // mgPoints はステップ6で追加（ミニモード結果画面の順位内訳表示に使う。同順位判定のキーには影響しない）
        return { id: p.id, name: p.name, color: p.color, hat: p.hat, bot: p.bot, rank, trophies: p.trophies, coins: p.coins, mgWins: p.mgWins, mgPoints: p.mgPoints, bonus: p.bonus, coinsEarned: p.coinsEarned, itemUses: p.itemUses };
      });
      this.emit({ t: 'game_over', mode: this.mode, ranking, awards });
      this.emitState();
    }
  }

  return {
    TITLE, VERSION, MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, ROOM_CODE_LENGTH,
    RULES, BOT_LEVELS, COLORS, HATS, MODES, BOT_NAMES,
    BOARD, BOARD_COLS, BOARD_ROWS, BOARD_SIZE, OUTER_SIZE, BRANCH_TILES, nextCandidates, TILE_INFO, EVENTS, MINIGAMES,
    ITEMS, itemInfo, MG_COLORS, mgColorIndexAt,
    isColor, isHat, isMode, sanitizeName, colorHex, shuffle,
    GameEngine,
  };
});
