'use strict';
/*
 * Party Quest サーバー
 *  - public/ フォルダの静的ファイル配信
 *  - WebSocket 通信（ws パッケージ）
 *  - ルーム管理（メモリ上のみ。再起動で消える）
 *  - ゲーム進行（サーバー権威）… public/core.js の GameEngine をルームごとに動かす
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');
const PQ = require('./public/core.js');

// ===== 設定 =====
const PORT = process.env.PORT || 3000;          // Render は PORT を環境変数で渡してくる
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_ROOMS = 30;                           // 同時に存在できるルーム数
const MAX_CONNECTIONS = 200;                    // 同時接続数の上限
const ROOM_IDLE_MS = 10 * 60 * 1000;            // 10分間操作がないルームは削除
const MAX_MSG_PER_SEC = 40;                     // 1接続あたりの受信メッセージ上限（秒間）
const MAX_PAYLOAD = 1024;                       // 1メッセージの最大バイト数
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 紛らわしい 0 O 1 I を除外

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// ===== HTTP（静的ファイル配信） =====
const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (e) {
    res.writeHead(400); res.end('Bad Request'); return;
  }

  // Render のヘルスチェック用
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); res.end(); return;
  }

  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, urlPath));
  // public/ の外を読ませない（パストラバーサル対策）
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});

// ===== ルーム管理 =====
/*
 * room = {
 *   code, hostId, state: 'lobby' | 'game',
 *   settings: { mode, fillBots, rounds, trophies, startCoins, botLevel, bonus, mgEnabled, miniGames },
 *   players: [{ id, name, color, hat, ready, bot, online, ws }],
 *   game: GameEngine | null,
 *   lastActive
 * }
 */
const rooms = new Map();
let nextPlayerId = 1;

function genRoomCode() {
  for (let tries = 0; tries < 200; tries++) {
    let code = '';
    for (let i = 0; i < PQ.ROOM_CODE_LENGTH; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!rooms.has(code)) return code;
  }
  return null;
}

function send(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

function sendError(ws, code, msg) {
  send(ws, { t: 'error', code, msg });
}

// クライアントに見せてよい形に変換（ws などの内部情報は送らない）
function publicPlayer(p) {
  return { id: p.id, name: p.name, color: p.color, hat: p.hat, ready: p.ready, bot: p.bot, online: p.online };
}

function broadcast(room, obj) {
  const data = JSON.stringify(obj);
  for (const p of room.players) {
    if (p.ws && p.ws.readyState === WebSocket.OPEN) p.ws.send(data);
  }
}

function broadcastRoom(room) {
  broadcast(room, {
    t: 'room',
    code: room.code,
    hostId: room.hostId,
    state: room.state,
    settings: room.settings,
    players: room.players.map(publicPlayer),
  });
}

function onlineHumans(room) {
  return room.players.filter((p) => !p.bot && p.online);
}

// 他の人が使っていない色を返す（希望色が空いていればそれ）
function pickFreeColor(room, wish, exceptId) {
  const used = new Set(room.players.filter((p) => p.id !== exceptId).map((p) => p.color));
  if (PQ.isColor(wish) && !used.has(wish)) return wish;
  const free = PQ.COLORS.find((c) => !used.has(c.id));
  return free ? free.id : PQ.COLORS[0].id;
}

function addHumanToRoom(room, ws, msg) {
  const p = {
    id: ws.pq.id,
    name: PQ.sanitizeName(msg.name, 'プレイヤー'),
    color: pickFreeColor(room, msg.color),
    hat: PQ.isHat(msg.hat) ? msg.hat : 'none',
    ready: false,
    bot: false,
    online: true,
    ws,
  };
  room.players.push(p);
  ws.pq.room = room;
  room.lastActive = Date.now();
  return p;
}

function deleteRoom(room) {
  rooms.delete(room.code);
  log(`ルーム削除 ${room.code}（残り ${rooms.size}）`);
}

// プレイヤーがルームから抜けたとき（退出ボタン or 切断）
function removeFromRoom(ws) {
  const room = ws.pq.room;
  if (!room) return;
  ws.pq.room = null;
  const idx = room.players.findIndex((p) => p.id === ws.pq.id);
  if (idx < 0) return;
  const p = room.players[idx];

  if (room.state === 'lobby') {
    // ロビー中は単純に席を空ける
    room.players.splice(idx, 1);
  } else {
    // ゲーム中は Bot が席を引き継いでゲームを止めない
    p.bot = true;
    p.online = false;
    p.ws = null;
    broadcast(room, { t: 'bot_takeover', pid: p.id });
    if (room.game) room.game.setBot(p.id);
  }

  // 人間がいなくなったらルームごと削除
  const humans = onlineHumans(room);
  if (humans.length === 0) {
    deleteRoom(room);
    return;
  }
  // ホストが抜けたら次の人間にホストを渡す
  if (room.hostId === p.id) room.hostId = humans[0].id;
  broadcastRoom(room);
}

// ホスト設定の初期値（ステップ7：ゲームマスター設定）
// mgEnabled は有効なミニゲームのID配列（最低1つ）。再戦でもこの設定を引き継ぐ
function defaultSettings() {
  return {
    mode: 'board', fillBots: true,
    rounds: 15, trophies: 3, startCoins: 10,
    botLevel: 'normal', bonus: true,
    mgEnabled: PQ.MINIGAMES.map((m) => m.id),
    miniGames: 5,
  };
}

// ゲーム開始の共通処理（初回の start と、ステップ6で追加した再戦 rematch の両方から使う）
// 前提：room.players は確定済み（Bot 補充も済んでいること）
function startGame(room) {
  room.state = 'game';
  log(`ゲーム開始 ${room.code} mode=${room.settings.mode} players=${room.players.length}`);
  broadcastRoom(room);
  broadcast(room, {
    t: 'game_start',
    mode: room.settings.mode,
    players: room.players.map(publicPlayer),
  });
  // ゲームエンジン（core.js と共通）を作って開始。出てきたメッセージは全員に配信
  // ホスト設定は settings としてそのまま渡す（エンジン側で検証・適用される）
  room.game = new PQ.GameEngine(room.players.map(publicPlayer), {
    mode: room.settings.mode,
    settings: room.settings,
    emit: (msg) => broadcast(room, msg),
  });
  room.game.start(Date.now());
}

// ===== メッセージ処理 =====
const handlers = {
  // ルームを作る
  create_room(ws, msg) {
    if (ws.pq.room) return sendError(ws, 'already', 'すでにルームに入っています');
    if (rooms.size >= MAX_ROOMS) return sendError(ws, 'room_limit', 'サーバーが混雑しています。しばらくしてから試してね');
    const code = genRoomCode();
    if (!code) return sendError(ws, 'room_limit', 'ルームを作れませんでした');
    const room = {
      code,
      hostId: ws.pq.id,
      state: 'lobby',
      settings: defaultSettings(),
      players: [],
      game: null,
      lastActive: Date.now(),
    };
    rooms.set(code, room);
    addHumanToRoom(room, ws, msg);
    log(`ルーム作成 ${code}（合計 ${rooms.size}）`);
    broadcastRoom(room);
  },

  // コードで参加
  join_room(ws, msg) {
    if (ws.pq.room) return sendError(ws, 'already', 'すでにルームに入っています');
    const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, PQ.ROOM_CODE_LENGTH);
    const room = rooms.get(code);
    if (!room) return sendError(ws, 'no_room', `ルーム「${code}」が見つかりません`);
    if (room.state !== 'lobby') return sendError(ws, 'in_game', 'このルームはゲーム中です');
    if (room.players.length >= PQ.MAX_PLAYERS) return sendError(ws, 'full', 'このルームは満員です');
    addHumanToRoom(room, ws, msg);
    broadcastRoom(room);
  },

  // 名前・色・帽子の変更
  profile(ws, msg) {
    const room = ws.pq.room;
    if (!room || room.state !== 'lobby') return;
    const p = room.players.find((x) => x.id === ws.pq.id);
    if (!p) return;
    if (msg.name !== undefined) p.name = PQ.sanitizeName(msg.name, p.name);
    if (msg.hat !== undefined && PQ.isHat(msg.hat)) p.hat = msg.hat;
    if (msg.color !== undefined && PQ.isColor(msg.color)) {
      const used = room.players.some((x) => x.id !== p.id && x.color === msg.color);
      if (used) sendError(ws, 'color_taken', 'その色は他の人が使っています');
      else p.color = msg.color;
    }
    broadcastRoom(room);
  },

  // READY 切り替え
  ready(ws, msg) {
    const room = ws.pq.room;
    if (!room || room.state !== 'lobby') return;
    const p = room.players.find((x) => x.id === ws.pq.id);
    if (!p) return;
    p.ready = !!msg.ready;
    broadcastRoom(room);
  },

  // モード・Bot設定＋ホスト（ゲームマスター）設定（ホストのみ。ステップ7で拡張）
  // 値は候補の中からのみ採用し、それ以外は無視する。mgEnabled は最低1つ残す（全部OFFは弾く）
  settings(ws, msg) {
    const room = ws.pq.room;
    if (!room || room.state !== 'lobby' || room.hostId !== ws.pq.id) return;
    const s = room.settings;
    if (PQ.isMode(msg.mode)) s.mode = msg.mode;
    if (typeof msg.fillBots === 'boolean') s.fillBots = msg.fillBots;
    if ([10, 15, 20].includes(msg.rounds)) s.rounds = msg.rounds;
    if ([2, 3, 4].includes(msg.trophies)) s.trophies = msg.trophies;
    if ([5, 10, 20].includes(msg.startCoins)) s.startCoins = msg.startCoins;
    if (PQ.BOT_LEVELS && PQ.BOT_LEVELS[msg.botLevel]) s.botLevel = msg.botLevel;
    if (typeof msg.bonus === 'boolean') s.bonus = msg.bonus;
    if ([3, 5, 10].includes(msg.miniGames)) s.miniGames = msg.miniGames;
    if (Array.isArray(msg.mgEnabled)) {
      const valid = PQ.MINIGAMES.map((m) => m.id).filter((id) => msg.mgEnabled.includes(id));
      if (valid.length >= 1) s.mgEnabled = valid;
    }
    broadcastRoom(room);
  },

  // ゲーム開始（ホストのみ）
  start(ws) {
    const room = ws.pq.room;
    if (!room || room.state !== 'lobby') return;
    if (room.hostId !== ws.pq.id) return sendError(ws, 'not_host', 'スタートできるのはホストだけです');
    const humans = room.players.filter((p) => !p.bot);
    if (!humans.every((p) => p.ready)) return sendError(ws, 'not_ready', '全員がREADYになっていません');

    // 空き席を Bot で埋める
    if (room.settings.fillBots) {
      const usedNames = new Set(room.players.map((p) => p.name));
      const botNames = PQ.BOT_NAMES.filter((n) => !usedNames.has(n));
      const hats = PQ.HATS.filter((h) => h.id !== 'none');
      while (room.players.length < PQ.MAX_PLAYERS) {
        room.players.push({
          id: nextPlayerId++,
          name: botNames.shift() || 'Bot',
          color: pickFreeColor(room, null),
          hat: hats[crypto.randomInt(hats.length)].id,
          ready: true,
          bot: true,
          online: true,
          ws: null,
        });
      }
    }
    if (room.players.length < PQ.MIN_PLAYERS) {
      return sendError(ws, 'few_players', '2人以上必要です（Botで埋める設定をONにしてね）');
    }

    startGame(room);
  },

  // もう1試合（ステップ6。ホストのみ・ゲーム終了後に限る）
  // 同じルーム・同じメンバー（Bot席・切断してBot化した席もそのまま）・同じモードで即再戦する。
  // 既存の game_start / state / ev の配信で全員の画面が新しい試合に切り替わるので、新しいメッセージ種別は追加していない
  rematch(ws) {
    const room = ws.pq.room;
    if (!room || room.state !== 'game') return;
    if (room.hostId !== ws.pq.id) return sendError(ws, 'not_host', 'もう1試合できるのはホストだけです');
    if (!room.game || !room.game.over) return; // 試合が終わっていないときは何もしない
    log(`再戦 ${room.code} mode=${room.settings.mode}`);
    startGame(room);
  },

  // ゲーム中の入力（サイコロ・トロフィー購入など）
  act(ws, msg) {
    const room = ws.pq.room;
    if (!room || !room.game) return;
    // pid はクライアントの申告ではなく、接続から決める（なりすまし防止）
    room.game.handleAction(ws.pq.id, msg, Date.now());
  },

  // ロビーに戻る（ホストのみ）
  to_lobby(ws) {
    const room = ws.pq.room;
    if (!room || room.state !== 'game' || room.hostId !== ws.pq.id) return;
    // Bot（切断して Bot になった人も含む）を外し、人間の READY を解除
    room.game = null;
    room.players = room.players.filter((p) => !p.bot);
    for (const p of room.players) p.ready = false;
    room.state = 'lobby';
    broadcastRoom(room);
  },

  // 退出
  leave(ws) {
    removeFromRoom(ws);
  },

  // 時刻合わせ・生存確認
  ping(ws, msg) {
    send(ws, { t: 'pong', ct: Number(msg.ct) || 0, st: Date.now() });
  },
};

// ===== WebSocket =====
const wss = new WebSocketServer({ server, maxPayload: MAX_PAYLOAD });

wss.on('connection', (ws) => {
  if (wss.clients.size > MAX_CONNECTIONS) {
    ws.close(1013, 'server busy');
    return;
  }
  ws.pq = { id: nextPlayerId++, room: null, msgCount: 0, windowStart: Date.now() };
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  send(ws, { t: 'welcome', you: ws.pq.id, title: PQ.TITLE, version: PQ.VERSION });

  ws.on('message', (data) => {
    // 送りすぎ対策（1秒あたりの件数制限）
    const now = Date.now();
    if (now - ws.pq.windowStart >= 1000) { ws.pq.windowStart = now; ws.pq.msgCount = 0; }
    if (++ws.pq.msgCount > MAX_MSG_PER_SEC) return;

    let msg;
    try { msg = JSON.parse(String(data)); } catch (e) { return; }
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
    const fn = Object.prototype.hasOwnProperty.call(handlers, msg.t) ? handlers[msg.t] : null;
    if (!fn) return;
    if (ws.pq.room) ws.pq.room.lastActive = now;
    try {
      fn(ws, msg);
    } catch (e) {
      console.error('handler error', msg.t, e);
    }
  });

  ws.on('close', () => removeFromRoom(ws));
  ws.on('error', () => {});
});

// 50msごとに全ルームのゲームを進める（ステップ7で100ms→50msに短縮。ミニゲームの動きを滑らかにするため）
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.game) continue;
    try {
      room.game.update(now);
    } catch (e) {
      console.error('game update error', room.code, e);
    }
  }
}, 50);

// 30秒ごとに死んだ接続を切る
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch (e) {}
  }
}, 30000);

// 1分ごとに放置ルームを掃除（メモリを使い切らないため）
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (now - room.lastActive > ROOM_IDLE_MS || onlineHumans(room).length === 0) {
      for (const p of room.players) {
        if (p.ws) {
          sendError(p.ws, 'room_closed', '長時間操作がなかったためルームを閉じました');
          p.ws.pq.room = null;
        }
      }
      deleteRoom(room);
    }
  }
}, 60000);

function log(s) {
  console.log(`[${new Date().toISOString()}] ${s}`);
}

server.listen(PORT, () => {
  log(`${PQ.TITLE} v${PQ.VERSION} 起動 → http://localhost:${PORT}`);
});
