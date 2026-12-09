'use strict';
/*
 * Party Quest クライアント
 * ステップ2.5：ゲーム画面の描画を3D（render3d.js / Three.js）に差し替え
 * ・このファイルは「受け取ったメッセージの処理」「ロビー・ローカル対戦」「入力」「HTMLのUI」を担当
 * ・3Dの描画は render3d.js に任せる（state / ev をそのまま渡すだけ）
 * ・オンライン（サーバー）とローカル（ブラウザ内のエンジン）は区別せず、同じメッセージを受け取って描く
 */
(() => {
  const PQ = window.PQ;
  const R = PQ.RULES;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // ===== WebGL が使えなければ、ここで止める（2Dへの切り替えはしない） =====
  function hasWebGL() {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) {
      return false;
    }
  }
  function showFatal(title, msg) {
    $('#fatal-title').textContent = title;
    $('#fatal-msg').textContent = msg;
    $('#fatal').classList.remove('hidden');
  }
  if (!hasWebGL()) {
    showFatal('このブラウザはWebGL未対応です', '3D表示に対応したブラウザ（最新の Chrome / Edge / Safari / Firefox）で開いてください。');
    return;
  }

  // ===== クライアントの状態 =====
  const S = {
    net: 'online',   // 'online' | 'local'
    ws: null,
    connected: false,
    you: null,       // 自分のプレイヤーID（オンラインはサーバーが発行、ローカルは 1）
    controls: {},    // この画面で操作するプレイヤー { pid: 'p1' | 'p2' | 'any' }
    room: null,      // 最新のルーム情報（オンラインのみ）
    screen: 'title',
    profile: loadProfile(),
    localOpts: { humans: 1, total: 4, mode: 'board' },
  };

  // 名前・色・帽子はブラウザに覚えておく（次回の入力を楽にするだけ。セーブ機能ではない）
  function loadProfile() {
    const def = { name: '', color: PQ.COLORS[0].id, hat: 'cap' };
    try {
      const p = JSON.parse(localStorage.getItem('pq_profile') || '{}');
      return {
        name: PQ.sanitizeName(p.name, ''),
        color: PQ.isColor(p.color) ? p.color : def.color,
        hat: PQ.isHat(p.hat) ? p.hat : def.hat,
      };
    } catch (e) {
      return def;
    }
  }
  function saveProfile() {
    try { localStorage.setItem('pq_profile', JSON.stringify(S.profile)); } catch (e) {}
  }

  // ===== 効果音（Web Audio API で生成。音声ファイルは使わない） =====
  const Sfx = {
    ctx: null,
    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    tone(freq, dur, type = 'sine', vol = 0.12, when = 0, slideTo = null) {
      if (!this.ctx) return;
      const t0 = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g).connect(this.ctx.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    },
    click() { this.tone(720, 0.05, 'square', 0.04); },
    ready() { this.tone(523, 0.08, 'triangle', 0.12); this.tone(784, 0.14, 'triangle', 0.12, 0.08); },
    join() { this.tone(440, 0.08, 'sine', 0.1); this.tone(660, 0.12, 'sine', 0.1, 0.07); },
    start() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.12, i * 0.09)); },
    error() { this.tone(220, 0.2, 'sawtooth', 0.05, 0, 130); },
    turn() { this.tone(660, 0.1, 'triangle', 0.1); this.tone(880, 0.12, 'triangle', 0.1, 0.1); },
    dice() { for (let i = 0; i < 8; i++) this.tone(300 + Math.random() * 400, 0.04, 'square', 0.04, i * 0.09); },
    hop() { this.tone(500, 0.07, 'sine', 0.07, 0, 800); },
    coinUp() { this.tone(988, 0.07, 'square', 0.06); this.tone(1319, 0.14, 'square', 0.06, 0.07); },
    coinDown() { this.tone(400, 0.12, 'sawtooth', 0.06, 0, 200); },
    event() { [392, 523, 659].forEach((f, i) => this.tone(f, 0.1, 'sine', 0.1, i * 0.07)); },
    trophy() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.13, i * 0.1)); },
    punch() { this.tone(180, 0.12, 'square', 0.14, 0, 60); this.tone(90, 0.16, 'sine', 0.16, 0.03, 45); },
    bomb() { this.tone(120, 0.45, 'sawtooth', 0.16, 0, 30); this.tone(60, 0.5, 'sine', 0.2, 0, 25); },
    shield() { this.tone(880, 0.1, 'triangle', 0.12); this.tone(1175, 0.18, 'triangle', 0.12, 0.09); },
    itemGet() { this.tone(784, 0.08, 'triangle', 0.12); this.tone(1046, 0.14, 'triangle', 0.12, 0.08); },
    win() { [523, 523, 659, 784, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.13, i * 0.13)); },
    // ===== ステップ6で追加した効果音 =====
    fall() { this.tone(620, 0.4, 'sine', 0.13, 0, 110); this.tone(310, 0.35, 'triangle', 0.08, 0.05, 70); }, // ミニゲームの脱落（下降音）
    bump() { this.tone(150, 0.07, 'square', 0.09, 0, 80); this.tone(240, 0.05, 'sine', 0.06); }, // 氷盤の体当たり
    reveal() { [659, 784, 988].forEach((f, i) => this.tone(f, 0.1, 'triangle', 0.11, i * 0.07)); }, // カラーフロアのお題発表
    stopHit() { this.tone(1180, 0.06, 'square', 0.1); this.tone(880, 0.16, 'triangle', 0.12, 0.05); }, // タイミングストップで止めた音
    rematch() { [784, 659, 784, 1046, 1319].forEach((f, i) => this.tone(f, 0.13, 'triangle', 0.12, i * 0.08)); }, // 再戦開始のファンファーレ
  };
  // ブラウザは「ユーザー操作のあと」でないと音を出せないので、最初の操作で有効化
  window.addEventListener('pointerdown', () => Sfx.unlock(), { passive: true });
  window.addEventListener('keydown', () => Sfx.unlock());

  // ===== 2Dアイコン（ロビー・プレイヤー一覧用。3Dキャラと同じ「球＋カプセル」の形） =====
  function shade(hex, amt) {
    // amt: -1（黒に近づく）〜 +1（白に近づく）
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
    else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    return `rgb(${r | 0},${g | 0},${b | 0})`;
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

  /**
   * キャラを2Dで描く（3Dキャラと同じデザイン：カプセルの体＋球の頭＋小物）
   * @param x,y  足元の中心座標
   * @param s    大きさの基準（全身の高さはおよそ s × 2.6）
   */
  function drawChibi(ctx, x, y, s, color, hat) {
    const hex = PQ.colorHex(color);
    const dark = shade(hex, -0.3);
    const headCol = shade(hex, 0.1);
    const light = shade(hex, 0.45);
    const line = 'rgba(40,30,40,0.55)';
    ctx.save();
    ctx.translate(x, y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.strokeStyle = line;

    // 影
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.6, s * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    // 足
    ctx.fillStyle = dark;
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * s * 0.2, -s * 0.08, s * 0.17, s * 0.11, 0, 0, Math.PI * 2); ctx.fill(); }
    // 体（カプセル）
    ctx.fillStyle = hex;
    pathRoundRect(ctx, -s * 0.42, -s * 1.25, s * 0.84, s * 1.2, s * 0.42); ctx.fill(); ctx.stroke();
    // 腕
    for (const sx of [-1, 1]) { pathCircle(ctx, sx * s * 0.46, -s * 0.62, s * 0.14); ctx.fill(); ctx.stroke(); }

    const hy = -s * 1.32; // 頭の中心
    const hr = s * 0.52;  // 頭の半径
    // クマ耳（頭の後ろ）
    if (hat === 'bear') {
      for (const sx of [-1, 1]) {
        ctx.fillStyle = hex; pathCircle(ctx, sx * hr * 0.68, hy - hr * 0.78, hr * 0.36); ctx.fill(); ctx.stroke();
        ctx.fillStyle = light; pathCircle(ctx, sx * hr * 0.68, hy - hr * 0.78, hr * 0.18); ctx.fill();
      }
    }
    // 頭（球）
    ctx.fillStyle = headCol;
    pathCircle(ctx, 0, hy, hr); ctx.fill(); ctx.stroke();
    // ハイライト
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(-hr * 0.35, hy - hr * 0.45, hr * 0.25, hr * 0.14, -0.5, 0, Math.PI * 2); ctx.fill();
    // 目
    const ey = hy + hr * 0.08;
    for (const sx of [-1, 1]) {
      ctx.fillStyle = '#2a2030';
      ctx.beginPath(); ctx.ellipse(sx * hr * 0.34, ey, hr * 0.12, hr * 0.15, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      pathCircle(ctx, sx * hr * 0.34 + hr * 0.04, ey - hr * 0.06, hr * 0.045); ctx.fill();
    }
    // ほっぺ
    ctx.fillStyle = 'rgba(255,130,150,0.6)';
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * hr * 0.6, hy + hr * 0.3, hr * 0.15, hr * 0.09, 0, 0, Math.PI * 2); ctx.fill(); }
    // 口
    ctx.strokeStyle = '#2a2030';
    ctx.lineWidth = Math.max(1, hr * 0.07);
    ctx.beginPath(); ctx.arc(0, hy + hr * 0.22, hr * 0.15, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.strokeStyle = line;
    ctx.lineWidth = Math.max(1, s * 0.06);

    // 帽子・アクセサリー
    if (hat === 'cap') {
      ctx.fillStyle = dark;
      ctx.beginPath(); ctx.arc(0, hy - hr * 0.05, hr * 1.04, Math.PI * 1.08, Math.PI * 1.92); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(hr * 0.45, hy - hr * 0.42, hr * 0.62, hr * 0.14, -0.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (hat === 'crown') {
      ctx.fillStyle = '#ffcc33';
      const by = hy - hr * 0.78, w = hr * 0.6;
      ctx.beginPath();
      ctx.moveTo(-w, by); ctx.lineTo(-w, by - hr * 0.45); ctx.lineTo(-w * 0.5, by - hr * 0.2);
      ctx.lineTo(0, by - hr * 0.55); ctx.lineTo(w * 0.5, by - hr * 0.2); ctx.lineTo(w, by - hr * 0.45); ctx.lineTo(w, by);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff5a6a'; pathCircle(ctx, 0, by - hr * 0.15, hr * 0.09); ctx.fill();
    } else if (hat === 'glasses') {
      ctx.strokeStyle = '#222';
      ctx.lineWidth = Math.max(1.2, hr * 0.08);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      for (const sx of [-1, 1]) { pathCircle(ctx, sx * hr * 0.34, ey, hr * 0.26); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-hr * 0.08, ey); ctx.lineTo(hr * 0.08, ey); ctx.stroke();
    } else if (hat === 'leaf') {
      ctx.strokeStyle = '#3c7a2e';
      ctx.beginPath(); ctx.moveTo(0, hy - hr * 0.95); ctx.lineTo(hr * 0.05, hy - hr * 1.25); ctx.stroke();
      ctx.fillStyle = '#5cc85c';
      ctx.strokeStyle = line;
      ctx.beginPath(); ctx.ellipse(hr * 0.38, hy - hr * 1.3, hr * 0.42, hr * 0.17, -0.45, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  // 丸いアイコン（プレイヤー一覧用）を作る
  function makeAvatar(color, hat, size = 56) {
    const c = document.createElement('canvas');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size * dpr; c.height = size * dpr;
    c.style.width = size + 'px'; c.style.height = size + 'px';
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    pathCircle(ctx, size / 2, size / 2, size / 2); ctx.fill();
    drawChibi(ctx, size / 2, size * 0.95, size * 0.3, color, hat);
    return c;
  }

  function drawAvatarInto(canvas, cssSize, color, hat) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = cssSize * dpr; canvas.height = cssSize * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssSize, cssSize);
    drawChibi(ctx, cssSize / 2, cssSize * 0.9, cssSize * 0.29, color, hat);
  }

  function drawTitleChars() {
    const cv = $('#title-chars');
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    const sets = [['blue', 'cap'], ['yellow', 'crown'], ['red', 'bear'], ['green', 'leaf']];
    sets.forEach(([c, h], i) => drawChibi(ctx, 70 + i * 100, 130, 44, c, h));
  }

  // ===== 画面切り替え・お知らせ =====
  function showScreen(name) {
    S.screen = name;
    $$('.screen').forEach((el) => el.classList.toggle('active', el.id === 'screen-' + name));
    if (G.view) G.view.setActive(name === 'game' && G.viewReady);
  }

  let toastTimer = null;
  function toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text; // textContent で入れる（HTMLとして解釈させない）
    return e;
  }

  // ===== 3D描画モジュールの読み込み（CDN の Three.js を使うので動的 import） =====
  // ロビーは3Dなしで動くように、ゲーム画面に入るまでに読み込めていればよい
  let viewModPromise = null;
  function loadViewModule() {
    if (!viewModPromise) {
      viewModPromise = import('./render3d.js').catch((e) => {
        console.error('render3d の読み込みに失敗', e);
        viewModPromise = null; // 次回また試せるように
        throw e;
      });
    }
    return viewModPromise;
  }
  function viewLoadErrorText() {
    return location.protocol === 'file:'
      ? '3D描画を読み込めません。index.html を直接開かず、npm start のURL（http://localhost:3000）か RenderのURLから開いてください。'
      : '3D描画を読み込めませんでした。インターネット接続を確認して、ページを再読み込みしてください。';
  }

  // ===== サーバー接続（オンライン） =====
  let wakeTimer = null;
  let retryTimer = null;

  function setConn(status) {
    const c = $('#conn-status');
    c.classList.remove('ok', 'waking');
    if (status === 'ok') { c.textContent = '● サーバーに接続しました'; c.classList.add('ok'); }
    else if (status === 'waking') { c.textContent = 'サーバー起動中…最大1分ほどかかります'; c.classList.add('waking'); }
    else if (status === 'nofile') { c.textContent = 'オンライン対戦はサーバー経由で開いたときだけ使えます'; }
    else { c.textContent = '接続中…'; }
    // 起動中バナーはローカル対戦中は出さない
    $('#wake-banner').classList.toggle('hidden', status !== 'waking' || S.net === 'local');
    $('#btn-create').disabled = status !== 'ok';
    $('#btn-join').disabled = status !== 'ok';
  }

  function connect() {
    if (location.protocol === 'file:') { setConn('nofile'); return; }
    clearTimeout(retryTimer);
    setConn('connecting');
    // 2秒たっても繋がらなければ「起動中」表示（無料サーバーのスリープ明け）
    clearTimeout(wakeTimer);
    wakeTimer = setTimeout(() => { if (!S.connected) setConn('waking'); }, 2000);

    const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
    let ws;
    try { ws = new WebSocket(url); } catch (e) { retryTimer = setTimeout(connect, 3000); return; }
    S.ws = ws;

    ws.onopen = () => {
      S.connected = true;
      clearTimeout(wakeTimer);
      setConn('ok');
    };
    ws.onmessage = (e) => {
      if (S.net !== 'online') return; // ローカル対戦中はサーバーのメッセージを無視
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      handleMessage(m);
    };
    ws.onclose = () => {
      const wasInRoom = !!S.room && S.net === 'online';
      S.connected = false;
      S.ws = null;
      if (S.net === 'online') S.room = null;
      if (wasInRoom) {
        // MVPでは再接続しない → タイトルに戻す
        stopGameView();
        showScreen('title');
        toast('サーバーとの接続が切れました');
      }
      setConn('waking');
      retryTimer = setTimeout(connect, 2000);
    };
    ws.onerror = () => {};
  }

  function send(obj) {
    if (S.ws && S.ws.readyState === WebSocket.OPEN) S.ws.send(JSON.stringify(obj));
  }

  // 生存確認（Render のプロキシに接続を切られないようにする役目も兼ねる）
  setInterval(() => { if (S.connected) send({ t: 'ping', ct: Date.now() }); }, 5000);

  // ===== ローカル対戦（ブラウザの中で GameEngine を動かす） =====
  const Local = {
    engine: null,
    timer: null,
    start() {
      const o = S.localOpts;
      const players = [];
      const used = new Set();
      const freeColor = (wish) => {
        if (wish && !used.has(wish)) { used.add(wish); return wish; }
        const c = PQ.COLORS.find((x) => !used.has(x.id)).id;
        used.add(c);
        return c;
      };
      players.push({ id: 1, name: S.profile.name || 'プレイヤー1', color: freeColor(S.profile.color), hat: S.profile.hat, bot: false });
      if (o.humans === 2) players.push({ id: 2, name: 'プレイヤー2', color: freeColor(null), hat: 'bear', bot: false });
      const hats = PQ.HATS.filter((h) => h.id !== 'none');
      const botNames = PQ.BOT_NAMES.slice();
      while (players.length < Math.max(o.total, o.humans)) {
        players.push({
          id: players.length + 1,
          name: botNames.shift() || 'Bot',
          color: freeColor(null),
          hat: hats[Math.floor(Math.random() * hats.length)].id,
          bot: true,
        });
      }

      S.net = 'local';
      S.you = 1;
      S.controls = o.humans === 2 ? { 1: 'p1', 2: 'p2' } : { 1: 'any' };
      $('#wake-banner').classList.add('hidden');

      this.stop();
      this.engine = new PQ.GameEngine(players, {
        mode: o.mode,
        emit: (msg) => handleMessage(msg),
      });
      handleMessage({ t: 'game_start', mode: o.mode, players });
      this.engine.start(Date.now());
      this.timer = setInterval(() => { if (this.engine) this.engine.update(Date.now()); }, 50);
    },
    stop() {
      clearInterval(this.timer);
      this.timer = null;
      this.engine = null;
    },
    act(pid, act) {
      if (this.engine) this.engine.handleAction(pid, act, Date.now());
    },
  };

  // ゲーム中の入力を送る（オンラインはサーバーへ、ローカルはエンジンへ）
  function sendAct(pid, act) {
    if (S.net === 'local') Local.act(pid, act);
    else send(Object.assign({ t: 'act' }, act));
  }

  function leaveToTitle() {
    if (S.net === 'local') Local.stop();
    else send({ t: 'leave' });
    S.room = null;
    S.net = 'online';
    stopGameView();
    showScreen('title');
    setConn(S.connected ? 'ok' : (location.protocol === 'file:' ? 'nofile' : 'waking'));
  }

  // ===== 受け取ったメッセージの処理（オンライン・ローカル共通） =====
  function handleMessage(m) {
    switch (m.t) {
      case 'welcome':
        S.you = m.you;
        break;

      case 'error':
        Sfx.error();
        toast(m.msg || 'エラーが発生しました');
        if (m.code === 'room_closed') {
          S.room = null;
          stopGameView();
          showScreen('title');
        }
        break;

      case 'room': {
        const first = !S.room;
        const prevCount = S.room ? S.room.players.length : 0;
        S.room = m;
        S.controls = { [S.you]: 'any' };
        if (m.state === 'lobby') {
          if (S.screen !== 'lobby') { stopGameView(); showScreen('lobby'); }
          if (first || m.players.length > prevCount) Sfx.join();
          renderLobby();
        }
        break;
      }

      case 'game_start':
        startGameView(m);
        break;

      case 'state':
        onState(m);
        break;

      case 'ev':
        onEv(m);
        break;

      case 'mg_result':
        onMgResult(m);
        break;

      case 'game_over':
        onGameOver(m);
        break;

      case 'bot_takeover': {
        const p = G.st && G.st.players.find((x) => x.id === m.pid);
        toast(`${p ? p.name : 'プレイヤー'} が切断したため、Botが引き継ぎます`);
        break;
      }

      case 'pong':
        break;
    }
  }

  // ===== ロビー描画 =====
  function renderLobby() {
    const r = S.room;
    if (!r) return;
    const me = r.players.find((p) => p.id === S.you);
    const isHost = r.hostId === S.you;
    const humans = r.players.filter((p) => !p.bot);
    const readyN = humans.filter((p) => p.ready).length;
    const allReady = readyN === humans.length;

    $('#room-code').textContent = r.code;
    $('#version-pill').textContent = `Online • v${PQ.VERSION}`;
    $('#players-count').textContent = `プレイヤー (${r.players.length}/${PQ.MAX_PLAYERS})`;
    const rc = $('#ready-count');
    rc.textContent = `● 準備OK ${readyN}/${humans.length}`;
    rc.classList.toggle('all', allReady);

    const full = r.players.length >= PQ.MAX_PLAYERS;
    const st = $('#lobby-status');
    st.textContent = full ? '● 満員です' : '● 参加者を待っています…';
    st.classList.toggle('full', full);

    // --- プレイヤー一覧（4席） ---
    const list = $('#player-list');
    list.textContent = '';
    for (let i = 0; i < PQ.MAX_PLAYERS; i++) {
      const p = r.players[i];
      const row = el('div', 'player-row');
      if (!p) {
        row.classList.add('empty');
        row.textContent = r.settings.fillBots ? '空き席 — スタート時にBotが入ります' : '空き席 — 参加を待っています';
        list.appendChild(row);
        continue;
      }
      if (p.id === S.you) row.classList.add('me');
      row.appendChild(makeAvatar(p.color, p.hat, 56));

      const info = el('div', 'pinfo');
      const nm = el('div', 'pname');
      nm.appendChild(document.createTextNode((p.id === S.you ? 'あなた • ' : '') + p.name));
      if (p.id === r.hostId) nm.appendChild(el('span', 'badge host', 'HOST'));
      if (p.bot) nm.appendChild(el('span', 'badge bot', 'BOT'));
      info.appendChild(nm);
      info.appendChild(el('div', 'psub', `プレイヤー${i + 1} • ${p.bot ? 'Bot' : 'オンライン'}`));
      row.appendChild(info);

      if (p.id === S.you) {
        const b = el('button', 'ready-btn' + (p.ready ? ' on' : ''), p.ready ? '✔ READY' : 'READYにする');
        b.onclick = () => {
          if (!p.ready) Sfx.ready(); else Sfx.click();
          send({ t: 'ready', ready: !p.ready });
        };
        row.appendChild(b);
      } else {
        row.appendChild(el('div', 'ready-pill' + (p.ready ? ' on' : ''), p.ready ? '✔ READY' : '準備中…'));
      }
      list.appendChild(row);
    }

    // --- カスタマイズ欄 ---
    if (me) {
      drawAvatarInto($('#custom-avatar'), 150, me.color, me.hat);
      const nameInput = $('#lobby-name');
      if (document.activeElement !== nameInput) nameInput.value = me.name;

      const taken = new Set(r.players.filter((p) => p.id !== S.you).map((p) => p.color));
      const cl = $('#color-list');
      cl.textContent = '';
      for (const c of PQ.COLORS) {
        const b = el('button', 'color-dot' + (me.color === c.id ? ' sel' : ''));
        b.style.background = c.hex;
        b.title = c.name + (taken.has(c.id) ? '（使用中）' : '');
        b.setAttribute('aria-label', b.title);
        b.disabled = taken.has(c.id);
        b.onclick = () => {
          Sfx.click();
          S.profile.color = c.id; saveProfile();
          send({ t: 'profile', color: c.id });
        };
        cl.appendChild(b);
      }

      const hl = $('#hat-list');
      hl.textContent = '';
      for (const h of PQ.HATS) {
        const b = el('button', 'hat-chip' + (me.hat === h.id ? ' sel' : ''), (me.hat === h.id ? '✔ ' : '') + h.name);
        b.onclick = () => {
          Sfx.click();
          S.profile.hat = h.id; saveProfile();
          send({ t: 'profile', hat: h.id });
        };
        hl.appendChild(b);
      }
    }

    // --- モード・Bot設定（ホストだけ操作可） ---
    $$('.mode-btn').forEach((b) => {
      b.classList.toggle('sel', b.dataset.mode === r.settings.mode);
      b.disabled = !isHost;
    });
    $('#bot-fill').checked = r.settings.fillBots;
    $('#bot-fill').disabled = !isHost;

    // --- ホスト（ゲームマスター）設定（ステップ7） ---
    // 参加者にも内容が見えるように表示し、操作だけホストに限定する
    const gs = Object.assign(
      { rounds: 15, trophies: 3, startCoins: 10, botLevel: 'normal', bonus: true, miniGames: 5, mgEnabled: PQ.MINIGAMES.map((m) => m.id) },
      r.settings || {}
    );
    $$('#host-settings .chip-row').forEach((row) => {
      const key = row.dataset.set;
      row.querySelectorAll('button').forEach((b) => {
        const v = key === 'botLevel' ? b.dataset.val : Number(b.dataset.val);
        b.classList.toggle('sel', gs[key] === v);
        b.disabled = !isHost;
      });
    });
    const bonusEl = $('#set-bonus');
    bonusEl.checked = !!gs.bonus;
    bonusEl.disabled = !isHost;
    const mgList = $('#mg-set-list');
    mgList.textContent = '';
    for (const mg of PQ.MINIGAMES) {
      const label = el('label', 'mg-set-item');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = gs.mgEnabled.includes(mg.id);
      cb.disabled = !isHost;
      cb.onchange = () => {
        const checked = Array.from(mgList.querySelectorAll('input:checked')).map((x) => x.dataset.mgid);
        if (!checked.length) {
          // 最低1つは有効にする（サーバー側でも弾くが、画面上でも戻す）
          cb.checked = true;
          Sfx.error();
          toast('ミニゲームは最低1つ選んでね');
          return;
        }
        Sfx.click();
        send({ t: 'settings', mgEnabled: checked });
      };
      cb.dataset.mgid = mg.id;
      label.appendChild(cb);
      label.appendChild(document.createTextNode(mg.name));
      mgList.appendChild(label);
    }
    $('#settings-note').textContent = isHost ? 'ホストが変更できます' : '設定はホストが決めます（内容は全員に見えます）';

    // --- スタートボタン ---
    const total = r.settings.fillBots ? PQ.MAX_PLAYERS : r.players.length;
    let hint = '';
    let can = false;
    if (!isHost) hint = 'ホストがスタートするのを待っています';
    else if (!allReady) hint = '全員がREADYになるとスタートできます';
    else if (total < PQ.MIN_PLAYERS) hint = '2人以上必要です（Botで埋めるをONにしよう）';
    else { can = true; hint = '全員準備OK！スタートできます'; }
    $('#btn-start').disabled = !can;
    $('#start-hint').textContent = hint;
  }

  // ===== ローカル対戦の設定画面 =====
  function renderLocalSetup() {
    const o = S.localOpts;
    $$('#screen-local .chip-row').forEach((row) => {
      const key = row.dataset.opt;
      row.querySelectorAll('button').forEach((b) => {
        const v = key === 'mode' ? b.dataset.val : Number(b.dataset.val);
        b.classList.toggle('sel', o[key] === v);
      });
    });
  }

  /* =====================================================================
   * ゲーム画面（3D描画は render3d.js、HUD・入力・結果はHTML）
   * ===================================================================== */
  const G = {
    view: null,        // render3d の View
    viewReady: false,  // この試合用に reset 済みか
    st: null,          // 最新の state
    hudIds: '',        // HUDカードを作ったときのプレイヤー構成
    hudCards: {},      // pid → { card, coins, trophies, wins, order }
    promptKey: '', promptBtns: [], focus: 0, promptDeadline: 0, promptOwner: null,
    over: null,        // game_over の内容
    lastMgResult: null, // 直近の mg_result（ミニモードの途中経過表示の更新用。ステップ6）
    mgStandingsEl: null, // mg_result カード内の途中経過欄（state が届くたびに描き直す）
    uiRaf: 0,
  };

  /* =====================================================================
   * ミニゲーム入力（ステップ4）
   * ・移動：キーを押している間、120msごとに act {kind:'mg_input', dx, dy} を送る
   * ・連打：キーを押すたびに act {kind:'mg_input', tap:true} を送る（上限はサーバー側）
   * ・ローカル2人対戦では P1=WASD／P2=矢印、決定キーは P1=F／P2=K（従来の割り当てと同じ）
   * ===================================================================== */
  const MgInput = {
    keys: new Set(),
    touchDir: { dx: 0, dy: 0 },
    active() {
      return S.screen === 'game' && !!G.st && G.st.phase === 'minigame' && !!G.st.mg && G.st.mg.subphase === 'play';
    },
    // Object.entries で文字列化した pid を、state 上の実際の pid に戻す
    realPid(key) {
      const p = G.st && G.st.players.find((x) => String(x.id) === String(key));
      return p ? p.id : key;
    },
    dirFor(slot) {
      let dx = 0, dy = 0;
      const has = (c) => this.keys.has(c);
      if (slot === 'p1' || slot === 'any') {
        if (has('KeyA')) dx -= 1;
        if (has('KeyD')) dx += 1;
        if (has('KeyW')) dy -= 1;
        if (has('KeyS')) dy += 1;
      }
      if (slot === 'p2' || slot === 'any') {
        if (has('ArrowLeft')) dx -= 1;
        if (has('ArrowRight')) dx += 1;
        if (has('ArrowUp')) dy -= 1;
        if (has('ArrowDown')) dy += 1;
      }
      if (slot === 'any') { dx += this.touchDir.dx; dy += this.touchDir.dy; }
      const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      return { dx, dy };
    },
    tap(slot) {
      for (const [key, s] of Object.entries(S.controls)) {
        if (s === 'any' || s === slot) sendAct(this.realPid(key), { kind: 'mg_input', tap: true });
      }
    },
    // 方向を「1回押した」として送る（やじるしラッシュ用）
    dirPress(slot, dx, dy) {
      for (const [key, s] of Object.entries(S.controls)) {
        if (s === 'any' || s === slot) sendAct(this.realPid(key), { kind: 'mg_input', dx, dy });
      }
    },
  };

  // 移動入力の定期送信（ステップ7で120ms→50msに短縮し、動きの追従を滑らかにする。
  // 押していないときも止まるよう 0 を送り続ける。サーバーの40msg/秒制限には収まる）
  setInterval(() => {
    if (!MgInput.active() || !['bomb', 'ice', 'color', 'blade'].includes(G.st.mg.id)) return;
    for (const [key, slot] of Object.entries(S.controls)) {
      const d = MgInput.dirFor(slot);
      sendAct(MgInput.realPid(key), { kind: 'mg_input', dx: d.dx, dy: d.dy });
    }
  }, 50);

  const MG_MOVE_CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  // やじるしラッシュ用：キーと「担当・方向」の対応（P1=WASD／P2=矢印）
  const MG_ARROW_KEYS = {
    KeyW: ['p1', 0, -1], KeyS: ['p1', 0, 1], KeyA: ['p1', -1, 0], KeyD: ['p1', 1, 0],
    ArrowUp: ['p2', 0, -1], ArrowDown: ['p2', 0, 1], ArrowLeft: ['p2', -1, 0], ArrowRight: ['p2', 1, 0],
  };
  function mgKeyDown(e) {
    // やじるしラッシュでは方向キーを「押した方向」として1回ずつ送る（押しっぱなしの連続送信はしない）
    if (MgInput.active() && G.st.mg.id === 'arrow' && MG_ARROW_KEYS[e.code]) {
      e.preventDefault();
      if (!e.repeat) {
        const [slot, dx, dy] = MG_ARROW_KEYS[e.code];
        MgInput.dirPress(slot, dx, dy);
      }
      return;
    }
    if (MG_MOVE_CODES.includes(e.code)) {
      MgInput.keys.add(e.code);
      if (MgInput.active()) e.preventDefault();
    }
    if (e.repeat || !MgInput.active() || !['dig', 'stop'].includes(G.st.mg.id)) return;
    if (e.code === 'KeyF') MgInput.tap('p1');
    else if (e.code === 'KeyK') MgInput.tap('p2');
    else if (e.code === 'Space' || e.code === 'Enter') { MgInput.tap('any'); e.preventDefault(); }
  }
  function mgKeyUp(e) { MgInput.keys.delete(e.code); }
  window.addEventListener('keydown', mgKeyDown);
  window.addEventListener('keyup', mgKeyUp);
  window.addEventListener('blur', () => MgInput.keys.clear());

  // 3Dビューを用意する（1回だけ作って試合ごとに使い回す）
  function ensureView() {
    if (G.view) return Promise.resolve(G.view);
    return loadViewModule().then((mod) => {
      if (!G.view) G.view = mod.createView($('#game-canvas'), { onHop: () => Sfx.hop(), onBump: () => Sfx.bump() });
      return G.view;
    });
  }

  function startGameView(m) {
    // 結果画面（game_over）が出ている状態で game_start が来たら「再戦（もう1試合）」とみなす（ステップ6）
    const isRematch = !!G.over;
    if (isRematch) { Sfx.rematch(); toast('もう1試合スタート！'); } else Sfx.start();
    G.lastMgResult = null;
    G.st = null;
    G.over = null;
    G.promptKey = '';
    G.viewReady = false;
    G.hudIds = '';
    $('#hud-players').textContent = '';
    $('#hud-round').textContent = '';
    $('#hud-msg').classList.add('hidden');
    $('#prompt-box').classList.add('hidden');
    $('#mg-overlay').classList.add('hidden');
    $('#mg-hud').classList.add('hidden');
    $('#mg-controls').classList.add('hidden');
    $('#result-overlay').classList.add('hidden');
    $('#game-mode-label').textContent = (m.mode === 'mini' ? 'ミニゲームモード' : 'ボードモード') + (S.net === 'local' ? '（ローカル）' : '');
    $('#key-help').textContent = S.net === 'local' && S.localOpts.humans === 2
      ? 'P1：WASD で選択・F で決定　／　P2：矢印キーで選択・K で決定（マウス・タップもOK）　ホイールでズーム'
      : 'F・K・Enter・スペースで決定、WASD・矢印キーで選択（マウス・タップもOK）　ホイールでズーム';
    showScreen('game');

    const loading = $('#view-loading');
    loading.textContent = '3Dを読み込み中…';
    loading.classList.remove('hidden');
    ensureView().then((view) => {
      loading.classList.add('hidden');
      view.reset(m.players, m.mode);
      G.viewReady = true;
      if (G.st) view.setState(G.st);
      view.setActive(S.screen === 'game');
    }).catch(() => {
      loading.textContent = viewLoadErrorText();
    });

    if (!G.uiRaf) G.uiRaf = requestAnimationFrame(uiLoop);
  }

  function stopGameView() {
    if (G.view) G.view.setActive(false);
    G.viewReady = false;
    G.st = null;
    G.lastMgResult = null;
    G.mgStandingsEl = null;
    if (G.uiRaf) cancelAnimationFrame(G.uiRaf);
    G.uiRaf = 0;
    $('#prompt-box').classList.add('hidden');
    $('#mg-overlay').classList.add('hidden');
    $('#mg-hud').classList.add('hidden');
    $('#mg-controls').classList.add('hidden');
    $('#result-overlay').classList.add('hidden');
  }

  // 入力待ちの残り時間バー（HTML側の小さなループ）
  function uiLoop(now) {
    G.uiRaf = requestAnimationFrame(uiLoop);
    if (S.screen !== 'game') return;
    if (!$('#prompt-box').classList.contains('hidden')) {
      const left = Math.max(0, G.promptDeadline - now);
      $('#prompt-timer-bar').style.width = `${(left / R.PROMPT_MS) * 100}%`;
    }
  }

  function getPlayer(pid) {
    return G.st ? G.st.players.find((p) => p.id === pid) : null;
  }

  function setMsg(text) {
    if (!text) return;
    const m = $('#hud-msg');
    m.textContent = text;
    m.classList.remove('hidden');
    // アニメーションをやり直す
    m.style.animation = 'none';
    void m.offsetWidth;
    m.style.animation = '';
  }

  // --- プレイヤー情報カード（HTML） ---
  function renderHud(st) {
    const ids = st.players.map((p) => `${p.id}:${p.color}:${p.hat}`).join(',');
    const wrap = $('#hud-players');
    if (ids !== G.hudIds) {
      G.hudIds = ids;
      G.hudCards = {};
      wrap.textContent = '';
      for (const p of st.players) {
        const card = el('div', 'hud-card');
        card.style.setProperty('--pc', PQ.colorHex(p.color));
        card.appendChild(makeAvatar(p.color, p.hat, 40));
        const info = el('div', 'hud-info');
        const name = el('div', 'hud-name', p.name);
        const bot = el('span', 'hud-bot', 'BOT');
        name.appendChild(bot);
        info.appendChild(name);
        const stats = el('div', 'hud-stats');
        const coinWrap = el('span', '');
        coinWrap.appendChild(el('span', 'ic coin'));
        const coins = el('span', '', '0');
        coinWrap.appendChild(coins);
        const trWrap = el('span', '');
        trWrap.appendChild(el('span', 'ic trophy'));
        const trophies = el('span', '', '0');
        trWrap.appendChild(trophies);
        const wins = el('span', '', '');
        stats.append(coinWrap, trWrap, wins);
        info.appendChild(stats);
        // 所持アイテム（アイコン＋個数。シールド所持もここで分かる）
        const items = el('div', 'hud-items', '');
        info.appendChild(items);
        card.appendChild(info);
        const order = el('div', 'hud-order', '');
        card.appendChild(order);
        wrap.appendChild(card);
        G.hudCards[p.id] = { card, coins, trophies, wins, order, bot, coinWrap, trWrap, items };
      }
    }
    for (const p of st.players) {
      const h = G.hudCards[p.id];
      if (!h) continue;
      h.card.classList.toggle('turn', st.turn === p.id);
      h.bot.style.display = p.bot ? '' : 'none';
      if (st.mode === 'board') {
        h.coins.textContent = String(p.coins);
        h.trophies.textContent = String(p.trophies);
        h.wins.textContent = '';
        h.coinWrap.style.display = h.trWrap.style.display = '';
        h.order.textContent = `${st.order.indexOf(p.id) + 1}番`;
        // アイテムは種類ごとにまとめて「🥊×2」のように表示（シールドは防御中と分かるように枠色を付ける）
        const counts = {};
        for (const id of p.items || []) counts[id] = (counts[id] || 0) + 1;
        const parts = PQ.ITEMS.filter((i) => counts[i.id]).map((i) => `${i.icon}${counts[i.id] > 1 ? '×' + counts[i.id] : ''}`);
        h.items.textContent = parts.length ? parts.join(' ') : 'アイテムなし';
        h.items.title = PQ.ITEMS.filter((i) => counts[i.id]).map((i) => `${i.name}：${i.desc}`).join('\n');
        h.items.style.display = '';
      } else {
        h.coinWrap.style.display = h.trWrap.style.display = 'none';
        h.wins.textContent = `${p.mgWins}勝`;
        h.order.textContent = '';
        h.items.style.display = 'none';
      }
    }
    $('#hud-round').textContent = st.mode === 'board'
      ? `ラウンド ${st.round} / ${st.maxRounds}`
      : `ミニゲーム ${Math.min(st.mgIndex + 1, st.mgTotal)} / ${st.mgTotal}`;
  }

  // --- state を受け取ったとき ---
  function onState(st) {
    G.st = st;
    if (G.view && G.viewReady) G.view.setState(st);
    renderHud(st);
    if (st.phase !== 'minigame') $('#mg-overlay').classList.add('hidden');
    if (st.mg && st.mg.subphase === 'play') $('#mg-overlay').classList.add('hidden'); // プレイが始まったら紹介カードを消す
    renderMgHud(st);
    renderPromptUI();
    refreshMgStandings(); // mg_result の直後に届く state で途中経過を最新化する（ステップ6）
  }

  // --- ミニゲーム中のHUD（名前・残り時間・順位／深さ） ---
  function renderMgHud(st) {
    const mg = st.phase === 'minigame' ? st.mg : null;
    const show = !!mg && mg.subphase !== 'done';
    $('#mg-hud').classList.toggle('hidden', !show);
    $('#mg-controls').classList.toggle('hidden', !(mg && mg.subphase === 'play'));
    if (!show) return;
    const info = PQ.MINIGAMES.find((m) => m.id === mg.id);
    $('#mg-hud-title').textContent = info ? info.name : mg.id;
    const sec = Math.ceil(mg.timeLeft / 1000);
    let timeText = '';
    if (mg.subphase === 'intro') timeText = `あと ${sec} 秒でスタート`;
    else if (mg.id === 'dig') timeText = `のこり ${sec} 秒`;
    else if (mg.id === 'bomb') {
      const h = getPlayer(mg.holder);
      timeText = h ? `💣 ${h.name} が持っている！` : '';
    }
    else if (mg.id === 'ice') timeText = `のこり ${sec} 秒（盤が小さくなっていく！）`;
    else if (mg.id === 'color') {
      const c = PQ.MG_COLORS.find((x) => x.id === mg.target);
      timeText = mg.stage === 'fall' ? '床が落ちる…！' : `ラウンド${mg.round}：${c ? c.name : ''} の床へ！ あと ${sec} 秒`;
    }
    else if (mg.id === 'stop') timeText = '真ん中でボタンを押して止めよう！';
    else if (mg.id === 'arrow') timeText = `のこり ${sec} 秒　表示どおりに方向を入力！`;
    else if (mg.id === 'blade') timeText = `のこり ${sec} 秒　刃に当たらないように逃げろ！`;
    $('#mg-hud-time').textContent = timeText;
    // タッチボタンの表示名はゲームごとに変える（stop では「止める！」）
    $('#mg-act-btn').textContent = mg.id === 'stop' ? '止める！' : '連打！';
    // やじるしラッシュ：自分（操作対象）のシーケンスと進み具合を表示する
    const extra = $('#mg-hud-extra');
    extra.textContent = '';
    if (mg.id === 'arrow') {
      for (const mp of mg.players) {
        if (!(mp.id in S.controls) || !mp.seq) continue;
        const p = getPlayer(mp.id);
        const line = el('div', 'mg-seq-line');
        line.appendChild(el('span', 'mg-seq-name', `${p ? p.name : ''}：`));
        const glyph = { up: '↑', down: '↓', left: '←', right: '→' };
        mp.seq.forEach((d, i) => {
          const s = el('span', 'mg-seq-arrow' + (i < mp.seqIdx ? ' done' : i === mp.seqIdx ? ' now' : ''), glyph[d] || '?');
          line.appendChild(s);
        });
        extra.appendChild(line);
      }
    }
    const list = $('#mg-hud-list');
    list.textContent = '';
    const rows = mg.players.slice();
    if (mg.id === 'dig') rows.sort((a, b) => b.depth - a.depth);
    for (const mp of rows) {
      const p = getPlayer(mp.id);
      if (!p) continue;
      const row = el('div', 'mg-hud-row' + (mp.alive ? '' : ' out'));
      row.appendChild(el('span', 'mg-hud-name', p.name));
      let val;
      if (mg.id === 'dig') val = `深さ ${mp.depth}`;
      else if (mg.id === 'arrow') val = `${mp.done}本クリア`;
      else if (mg.id === 'stop') val = mp.flag ? `止めた（${mp.value > 0 ? '+' : ''}${mp.value}）` : 'まだ止めていない';
      else if (mg.id === 'color') {
        const c = PQ.MG_COLORS[mp.value];
        val = mp.alive ? `今：${c ? c.name : ''}の床` : '脱落';
      }
      else val = mp.alive ? (mp.hasBomb ? '💣' : '生存') : '脱落';
      row.appendChild(el('span', 'mg-hud-val', val));
      list.appendChild(row);
    }
  }

  // --- 演出イベント ---
  function onEv(e) {
    if (G.view && G.viewReady) G.view.playEvent(e);
    switch (e.type) {
      case 'dice':
        Sfx.dice();
        setTimeout(() => setMsg(e.text), R.DICE_MS - 150); // 目が止まってから表示
        break;
      case 'move':
        break;
      case 'turn':
        Sfx.turn();
        setMsg(e.text);
        break;
      case 'trophy':
        Sfx.trophy();
        setMsg(e.text);
        break;
      case 'event':
        Sfx.event();
        setMsg(e.text);
        break;
      case 'item_glove':
        Sfx.punch();
        setMsg(e.text);
        break;
      case 'item_bomb':
        Sfx.bomb();
        setMsg(e.text);
        break;
      case 'shield_block':
        Sfx.shield();
        setMsg(e.text);
        break;
      case 'item_get':
      case 'shop_buy':
        Sfx.itemGet();
        setMsg(e.text);
        break;
      case 'item_dice2':
        Sfx.itemGet();
        setMsg(e.text);
        break;
      case 'item_rocket':
        Sfx.start();
        setMsg(e.text);
        break;
      case 'item_swap':
        Sfx.event();
        setMsg(e.text);
        break;
      case 'order':
        // 手番順の決定（ミニゲーム順位／シャッフル）のお知らせ
        setMsg(e.text);
        break;
      case 'mg_intro':
        setMsg(e.text);
        showMgIntro(e.game);
        break;
      case 'mg_start':
        Sfx.start();
        $('#mg-overlay').classList.add('hidden');
        setMsg(e.text);
        break;
      case 'mg_explode':
        Sfx.bomb();
        setMsg(e.text);
        break;
      case 'mg_pass':
        setMsg(e.text);
        break;
      case 'mg_fall':
        Sfx.fall();
        setMsg(e.text);
        break;
      case 'mg_color':
        Sfx.reveal();
        setMsg(e.text);
        break;
      case 'mg_stop':
        Sfx.stopHit();
        setMsg(e.text);
        break;
      case 'mg_feint':
        Sfx.error();
        setMsg(e.text);
        break;
      default:
        setMsg(e.text);
    }
    // コイン増減の音（見た目の演出は3D側）
    if (e.deltas && e.type !== 'trophy') {
      if (e.deltas.some((d) => d.d > 0)) Sfx.coinUp();
      else if (e.deltas.some((d) => d.d < 0)) Sfx.coinDown();
    }
  }

  // --- 入力待ちボックス ---
  const KEY_HINT = {
    p1: 'A・D で選択 / F で決定',
    p2: '←・→ で選択 / K で決定',
    any: 'F・K・Enter で決定',
  };

  function renderPromptUI() {
    const box = $('#prompt-box');
    const pr = G.st && G.st.prompt;
    const owner = pr ? S.controls[pr.pid] : null;
    if (!pr || !owner || G.over) {
      box.classList.add('hidden');
      G.promptKey = '';
      G.promptBtns = [];
      return;
    }
    // 同じ手番でも「アイテム使用前／後」で中身が変わるので、options の中身もキーに含める
    const optSig = JSON.stringify(pr.options || {});
    const key = `${pr.pid}:${pr.kind}:${G.st.round}:${G.st.phase}:${optSig}`;
    G.promptDeadline = performance.now() + pr.timeLeft;
    if (key === G.promptKey && !box.classList.contains('hidden')) return; // 同じ入力待ちなら作り直さない
    G.promptKey = key;
    G.promptOwner = owner;

    const p = getPlayer(pr.pid);
    const textEl = $('#prompt-text');
    const btnsEl = $('#prompt-btns');
    textEl.textContent = '';
    btnsEl.textContent = '';

    let title = '';
    let buttons = [];
    if (pr.kind === 'roll') {
      title = `${p.name} の番：サイコロをふろう！`;
      // サイコロを振る前にアイテムを1つ使える（シールドは自動防御なのでここには出ない）
      for (const id of (pr.options.items || [])) {
        const info = PQ.itemInfo(id);
        if (info) buttons.push({ label: `${info.icon} ${info.name}を使う`, act: { kind: 'roll', use: id } });
      }
      buttons.push({ label: '🎲 サイコロをふる', act: { kind: 'roll' }, primary: true });
    } else if (pr.kind === 'target') {
      const info = PQ.itemInfo(pr.options.item);
      title = `${info ? info.icon + ' ' + info.name : 'アイテム'} を誰に使う？`;
      for (const tid of (pr.options.targets || [])) {
        const q = getPlayer(tid);
        if (!q) continue;
        const shield = (q.items || []).includes('shield') ? ' 🛡️' : '';
        buttons.push({ label: `${q.name}${shield}（${q.coins}コイン）`, act: { kind: 'target', target: tid } });
      }
      buttons.push({ label: 'やめる', act: { kind: 'target', cancel: true } });
    } else if (pr.kind === 'shop') {
      title = `ショップ：アイテムを買う？（所持 ${p.coins}コイン / アイテム ${p.items.length}/${R.ITEM_LIMIT}）`;
      for (const entry of (pr.options.items || [])) {
        const info = PQ.itemInfo(entry.id);
        if (!info) continue;
        buttons.push({
          label: `${info.icon} ${info.name} ${info.price}コイン`,
          act: { kind: 'shop', buy: info.id },
          disabled: !entry.canBuy, // コイン不足・所持上限の品は選べない
        });
      }
      buttons.push({ label: '買わない', act: { kind: 'shop', buy: null }, primary: true });
    } else if (pr.kind === 'trophy') {
      title = `コイン${pr.options.cost}枚でトロフィーと交換する？（所持 ${p.coins}枚）`;
      buttons = [
        { label: '🏆 交換する', act: { kind: 'trophy', buy: true }, primary: true },
        { label: 'やめておく', act: { kind: 'trophy', buy: false } },
      ];
    } else if (pr.kind === 'branch') {
      // 分岐マスでの進路選択（ステップ8）。先頭の候補が既定（時間切れでも先頭が選ばれる）
      title = `${p.name} の番：分かれ道！どっちへ進む？`;
      (pr.options.choices || []).forEach((c, i) => {
        buttons.push({ label: `➡ ${c.label}`, act: { kind: 'branch', to: c.to }, primary: i === 0 });
      });
    }
    textEl.appendChild(document.createTextNode(title));
    textEl.appendChild(el('small', '', KEY_HINT[owner]));

    // 無効なボタンは表示するが、キーボードのフォーカス対象からは外す
    G.promptBtns = [];
    let primaryIdx = 0;
    for (const b of buttons) {
      const btn = el('button', b.primary ? 'primary' : '', b.label);
      if (b.disabled) {
        btn.disabled = true;
      } else {
        btn.onclick = () => {
          Sfx.click();
          box.classList.add('hidden'); // 二重送信防止
          sendAct(pr.pid, b.act);
        };
        if (b.primary) primaryIdx = G.promptBtns.length;
        G.promptBtns.push(btn);
      }
      btnsEl.appendChild(btn);
    }
    G.focus = primaryIdx; // 最初は「本命」のボタン（サイコロ／買わない等）に合わせる
    updateFocus();
    box.classList.remove('hidden');
  }

  function updateFocus() {
    G.promptBtns.forEach((b, i) => b.classList.toggle('focus', i === G.focus));
  }

  // --- ミニモードの途中経過（ステップ6） ---
  // 現在の総合順位を「勝利数 → ポイント → コイン」の順（最終順位と同じ決め方）で並べる。同点は同順位
  function miniStandings() {
    if (!G.st) return [];
    const key = (p) => [p.mgWins, p.mgPoints, p.coins];
    const sorted = G.st.players.slice().sort((a, b) => {
      const A = key(a), B = key(b);
      for (let i = 0; i < 3; i++) if (A[i] !== B[i]) return B[i] - A[i];
      return 0;
    });
    let rank = 0;
    return sorted.map((p, i) => {
      if (i === 0 || key(sorted[i - 1]).join() !== key(p).join()) rank = i + 1;
      return { p, rank };
    });
  }

  // 総合順位の行を container に描く
  function fillStandings(container, heading) {
    container.textContent = '';
    container.appendChild(el('div', 'sub', heading));
    for (const { p, rank } of miniStandings()) {
      const row = el('div', 'rank-row' + (rank === 1 ? ' first' : ''));
      row.appendChild(el('div', 'rank-no', `${rank}位`));
      row.appendChild(makeAvatar(p.color, p.hat, 36));
      row.appendChild(el('div', 'rank-name', p.name + (p.bot ? '（Bot）' : '')));
      row.appendChild(el('div', 'rank-val', `${p.mgWins}勝`));
      row.appendChild(el('div', 'rank-stats', `ポイント${p.mgPoints}　コイン${p.coins}`));
      container.appendChild(row);
    }
  }

  // mg_result カード内の途中経過欄を、最新の state で描き直す
  function refreshMgStandings() {
    if (!G.mgStandingsEl || !G.lastMgResult || !G.st || G.st.mode !== 'mini') return;
    fillStandings(G.mgStandingsEl, `現在の総合順位（${Math.min(G.st.mgIndex + 1, G.st.mgTotal)} / ${G.st.mgTotal} 試合終了時点）`);
  }

  // --- ミニゲーム紹介表示 ---
  function showMgIntro(gid) {
    G.mgStandingsEl = null;
    const mg = PQ.MINIGAMES.find((m) => m.id === gid);
    const card = $('#mg-card');
    card.textContent = '';
    const head = G.st && G.st.mode === 'mini' ? `ミニゲーム ${G.st.mgIndex + 1} / ${G.st.mgTotal}` : 'ミニゲーム！';
    card.appendChild(el('h2', '', head));
    card.appendChild(el('div', 'mg-name', mg ? mg.name : gid));
    if (mg && mg.desc) {
      card.appendChild(el('div', 'sub', mg.desc));
      const howto = {
        bomb: '操作：WASD／矢印キーで移動（スマホは画面のボタン）',
        ice: '操作：WASD／矢印キーで移動（スマホは画面のボタン）。氷は滑るよ！',
        color: '操作：WASD／矢印キーで移動（スマホは画面のボタン）',
        dig: '操作：F／K／スペースを連打（スマホは連打ボタン）',
        stop: '操作：F／K／スペースを1回押す（スマホは「止める！」ボタン）',
        arrow: '操作：WASD／矢印キーで方向を入力（スマホは画面の方向ボタン）。間違えると最初から！',
        blade: '操作：WASD／矢印キーで移動（スマホは画面のボタン）。刃に触れたら脱落！',
      };
      card.appendChild(el('div', 'sub', howto[gid] || ''));
    }
    // ミニモードでは、2試合目以降の紹介カードに「ここまでの総合順位」も出す（ステップ6）
    if (G.st && G.st.mode === 'mini' && G.st.mgIndex > 0) {
      const box = el('div', '');
      fillStandings(box, `ここまでの総合順位（${G.st.mgIndex} / ${G.st.mgTotal} 試合終了）`);
      card.appendChild(box);
    }
    $('#mg-overlay').classList.remove('hidden');
    Sfx.event();
  }

  function onMgResult(m) {
    G.lastMgResult = m;
    G.mgStandingsEl = null;
    const card = $('#mg-card');
    card.textContent = '';
    const mg = PQ.MINIGAMES.find((x) => x.id === m.game);
    card.appendChild(el('h2', '', `${mg ? mg.name : ''} の結果`));
    if (m.stub) card.appendChild(el('div', 'sub', '（仮：ランダム順位）'));
    for (const r of m.ranking) {
      const p = getPlayer(r.id);
      if (!p) continue;
      const row = el('div', 'rank-row' + (r.rank === 1 ? ' first' : ''));
      row.appendChild(el('div', 'rank-no', `${r.rank}位`));
      row.appendChild(makeAvatar(p.color, p.hat, 40));
      row.appendChild(el('div', 'rank-name', p.name));
      if (G.st && G.st.mode === 'board') row.appendChild(el('div', 'rank-val', r.coins ? `コイン +${r.coins}` : '—'));
      else row.appendChild(el('div', 'rank-val', r.rank === 1 ? '1勝！' : ''));
      card.appendChild(row);
    }
    // ボードモードでは「次のラウンドの手番順はこの順位どおり」と知らせる（ステップ7）
    if (G.st && G.st.mode === 'board') {
      card.appendChild(el('div', 'sub', '次のラウンドは、この順位の順番で手番が進みます'));
    }
    // ミニモードでは結果の下に現在の総合順位も出す（直後に届く state で最新化される。ステップ6）
    if (G.st && G.st.mode === 'mini') {
      const box = el('div', '');
      card.appendChild(box);
      G.mgStandingsEl = box;
      refreshMgStandings();
    }
    $('#mg-overlay').classList.remove('hidden');
    Sfx.coinUp();
  }

  // --- 最終結果 ---
  function onGameOver(m) {
    G.over = m;
    G.mgStandingsEl = null;
    $('#prompt-box').classList.add('hidden');
    $('#mg-overlay').classList.add('hidden');
    Sfx.win();
    const card = $('#result-card');
    card.textContent = '';
    card.appendChild(el('h2', '', '🏆 結果発表 🏆'));
    const winner = m.ranking[0];
    card.appendChild(el('div', 'sub', `優勝は ${winner.name}！`));
    // 順位の決め方を内訳つきで明示する（ステップ6）
    card.appendChild(el('div', 'sub', m.mode === 'board'
      ? '順位は トロフィー → コイン → ミニゲーム勝利数 の順で決まります'
      : '順位は 勝利数 → ポイント（順位点） → コイン の順で決まります'));
    // ===== ボーナス表彰コーナー（ステップ7・ボードモード） =====
    if (m.mode === 'board' && m.awards && m.awards.length) {
      card.appendChild(el('div', 'sub', '🏆 ボーナス表彰（受賞者はトロフィー+1）'));
      const byId = {};
      for (const r of m.ranking) byId[r.id] = r;
      for (const a of m.awards) {
        const row = el('div', 'rank-row award-row');
        row.appendChild(el('div', 'rank-no', a.icon));
        const names = a.winners.map((id) => (byId[id] ? byId[id].name : '')).filter(Boolean).join('・');
        row.appendChild(el('div', 'rank-name', `${a.name}：${names}`));
        row.appendChild(el('div', 'rank-val', `${a.value}${a.unit}`));
        card.appendChild(row);
      }
    }
    for (const r of m.ranking) {
      const row = el('div', 'rank-row' + (r.rank === 1 ? ' first' : ''));
      row.appendChild(el('div', 'rank-no', `${r.rank}位`));
      row.appendChild(makeAvatar(r.color, r.hat, 44));
      row.appendChild(el('div', 'rank-name', r.name + (r.bot ? '（Bot）' : '')));
      if (m.mode === 'board') {
        row.appendChild(el('div', 'rank-val', `トロフィー${r.trophies}　コイン${r.coins}`));
        row.appendChild(el('div', 'rank-stats', `ミニゲーム ${r.mgWins}勝${r.bonus ? `　表彰+${r.bonus}` : ''}`));
      } else {
        // ミニモードの内訳：勝利数・ポイント・コインをすべて出す
        row.appendChild(el('div', 'rank-val', `${r.mgWins}勝`));
        row.appendChild(el('div', 'rank-stats', `ポイント${r.mgPoints}　コイン${r.coins}`));
      }
      card.appendChild(row);
    }

    const btns = el('div', 'result-btns');
    if (S.net === 'local') {
      const again = el('button', 'btn btn-primary', 'もう1試合');
      again.onclick = () => { Sfx.click(); Local.start(); };
      const back = el('button', 'btn btn-secondary', 'タイトルに戻る');
      back.onclick = () => { Sfx.click(); leaveToTitle(); };
      btns.append(again, back);
    } else if (S.room && S.room.hostId === S.you) {
      // オンラインの再戦はホスト方式（ステップ6）：ホストが押すと全員そのまま次の試合へ
      const again = el('button', 'btn btn-primary', 'もう1試合');
      again.onclick = () => { Sfx.click(); send({ t: 'rematch' }); };
      const lobby = el('button', 'btn btn-secondary', 'ロビーに戻る');
      lobby.onclick = () => { Sfx.click(); send({ t: 'to_lobby' }); };
      btns.append(again, lobby);
    } else {
      btns.append(el('div', 'note', 'ホストが「もう1試合」か「ロビーに戻る」を選ぶのを待っています'));
    }
    card.appendChild(btns);
    $('#result-overlay').classList.remove('hidden');
  }

  // ===== キーボード操作 =====
  // [担当, 動作]  p1: WASD + F ／ p2: 矢印 + K ／ any: Enter・スペース
  const KEYMAP = {
    KeyW: ['p1', 'prev'], KeyA: ['p1', 'prev'], KeyS: ['p1', 'next'], KeyD: ['p1', 'next'], KeyF: ['p1', 'ok'],
    ArrowUp: ['p2', 'prev'], ArrowLeft: ['p2', 'prev'], ArrowDown: ['p2', 'next'], ArrowRight: ['p2', 'next'], KeyK: ['p2', 'ok'],
    Enter: ['any', 'ok'], Space: ['any', 'ok'],
  };

  function onKeyDown(e) {
    if (S.screen !== 'game') return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const k = KEYMAP[e.code];
    if (!k) return;
    const [slot, action] = k;
    if ($('#prompt-box').classList.contains('hidden') || !G.promptBtns.length) return;
    const owner = G.promptOwner;
    // 担当外のキーは無視（ローカル2人対戦で相手の番を勝手に進めないため）
    const allowed = owner === 'any' || slot === owner;
    if (!allowed) return;
    e.preventDefault();
    if (action === 'prev') { G.focus = (G.focus - 1 + G.promptBtns.length) % G.promptBtns.length; updateFocus(); Sfx.click(); }
    else if (action === 'next') { G.focus = (G.focus + 1) % G.promptBtns.length; updateFocus(); Sfx.click(); }
    else if (action === 'ok' && !e.repeat) G.promptBtns[G.focus].click();
  }

  // ===== ボタン・入力のイベント =====
  function bindUI() {
    document.title = PQ.TITLE;
    $$('[data-title]').forEach((e) => { e.textContent = PQ.TITLE; });

    const nameInput = $('#name-input');
    nameInput.value = S.profile.name;
    nameInput.addEventListener('input', () => {
      S.profile.name = PQ.sanitizeName(nameInput.value, '');
      saveProfile();
    });

    const profileMsg = () => ({
      name: PQ.sanitizeName(nameInput.value, 'プレイヤー'),
      color: S.profile.color,
      hat: S.profile.hat,
    });

    $('#btn-create').onclick = () => {
      Sfx.click();
      S.net = 'online';
      send({ t: 'create_room', ...profileMsg() });
    };

    const codeInput = $('#code-input');
    codeInput.addEventListener('input', () => {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, PQ.ROOM_CODE_LENGTH);
    });
    const join = () => {
      const code = codeInput.value.trim();
      if (code.length !== PQ.ROOM_CODE_LENGTH) { Sfx.error(); toast('4文字のルームコードを入力してね'); return; }
      Sfx.click();
      S.net = 'online';
      send({ t: 'join_room', code, ...profileMsg() });
    };
    $('#btn-join').onclick = join;
    codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && S.connected) join(); });

    // ローカル対戦
    $('#btn-local').onclick = () => { Sfx.click(); renderLocalSetup(); showScreen('local'); };
    $$('#screen-local .chip-row').forEach((row) => {
      row.querySelectorAll('button').forEach((b) => {
        b.onclick = () => {
          Sfx.click();
          const key = row.dataset.opt;
          S.localOpts[key] = key === 'mode' ? b.dataset.val : Number(b.dataset.val);
          renderLocalSetup();
        };
      });
    });
    $('#btn-local-start').onclick = () => {
      S.profile.name = PQ.sanitizeName(nameInput.value, '');
      saveProfile();
      Local.start();
    };
    $('#btn-local-back').onclick = () => { Sfx.click(); showScreen('title'); };

    // ロビー
    $('#btn-leave').onclick = () => { Sfx.click(); leaveToTitle(); };

    $('#btn-copy').onclick = async () => {
      if (!S.room) return;
      try {
        await navigator.clipboard.writeText(S.room.code);
        Sfx.click();
        toast(`ルームコード ${S.room.code} をコピーしました`);
      } catch (e) {
        toast('コピーできませんでした。コードを直接伝えてね');
      }
    };

    // 名前変更（入力が止まって0.4秒後に送る）
    let nameTimer = null;
    $('#lobby-name').addEventListener('input', (e) => {
      clearTimeout(nameTimer);
      nameTimer = setTimeout(() => {
        const name = PQ.sanitizeName(e.target.value, '');
        if (!name) return;
        S.profile.name = name; saveProfile();
        $('#name-input').value = name;
        send({ t: 'profile', name });
      }, 400);
    });
    $('#lobby-name').addEventListener('blur', () => { setTimeout(renderLobby, 500); });

    $$('.mode-btn').forEach((b) => {
      b.onclick = () => { Sfx.click(); send({ t: 'settings', mode: b.dataset.mode }); };
    });
    $('#bot-fill').onchange = (e) => { Sfx.click(); send({ t: 'settings', fillBots: e.target.checked }); };

    // ホスト設定のチップとトグル（ステップ7）
    $$('#host-settings .chip-row').forEach((row) => {
      const key = row.dataset.set;
      row.querySelectorAll('button').forEach((b) => {
        b.onclick = () => {
          Sfx.click();
          const patch = {};
          patch[key] = key === 'botLevel' ? b.dataset.val : Number(b.dataset.val);
          send(Object.assign({ t: 'settings' }, patch));
        };
      });
    });
    $('#set-bonus').onchange = (e) => { Sfx.click(); send({ t: 'settings', bonus: e.target.checked }); };
    $('#btn-start').onclick = () => send({ t: 'start' });

    // ゲーム画面
    $('#btn-game-leave').onclick = () => {
      const msg = S.net === 'local'
        ? 'ゲームをやめてタイトルに戻りますか？'
        : 'ゲームを抜けますか？（あなたの席はBotが引き継ぎます）';
      if (G.over || confirm(msg)) { Sfx.click(); leaveToTitle(); }
    };

    window.addEventListener('keydown', onKeyDown);

    // ミニゲーム用タッチ操作（方向ボタン＋連打ボタン）
    $$('.mg-dir').forEach((b) => {
      const dx = Number(b.dataset.dx), dy = Number(b.dataset.dy);
      const on = (e) => {
        e.preventDefault();
        MgInput.touchDir = { dx, dy };
        b.classList.add('on');
        // やじるしラッシュでは、方向ボタンを「押した方向」として1回送る
        if (MgInput.active() && G.st.mg.id === 'arrow') MgInput.dirPress('any', dx, dy);
      };
      const off = () => {
        if (MgInput.touchDir.dx === dx && MgInput.touchDir.dy === dy) MgInput.touchDir = { dx: 0, dy: 0 };
        b.classList.remove('on');
      };
      b.addEventListener('pointerdown', on);
      b.addEventListener('pointerup', off);
      b.addEventListener('pointerleave', off);
      b.addEventListener('pointercancel', off);
    });
    $('#mg-act-btn').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Sfx.unlock();
      if (MgInput.active()) MgInput.tap('any');
    });
  }

  // ===== 起動 =====
  bindUI();
  drawTitleChars();
  connect();
  // 3D描画を先に読み込んでおく（失敗したらタイトル画面に案内を出す）
  loadViewModule().catch(() => {
    const v = $('#view-status');
    v.textContent = viewLoadErrorText();
    v.classList.add('waking');
  });
})();
