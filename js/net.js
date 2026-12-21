// マルチの通信（PeerJS）。部屋を作った人（親）がまん中で、ほかの人（子）は親とだけつながる。
// 親：世界（world）を動かして全員に配る。子：自分の位置などを親に送り、扉や拾うなどは親に頼む。
const PREFIX = 'haikou-mng-';                 // ほかのアプリと部屋の名前がかぶらないように
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // まぎらわしい字（I,O,0,1）は使わない
export const MAX_PLAYERS = 4;
// 確認用：URL に ?peer=localhost:9000 を付けると、手元の PeerServer を使う（ふだんは PeerJS の無料サーバー）
const OPT = (() => {
  const q = new URLSearchParams(location.search).get('peer');
  if (!q) return {};
  const [host, port] = q.split(':');
  return { host, port: +port || 9000, path: '/', secure: false };
})();

export const netAvailable = () => typeof window.Peer === 'function' && typeof window.RTCPeerConnection === 'function';
const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
export const cleanCode = (s) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

function wrap(peer) {
  const handlers = {};
  const net = {
    peer, id: null, code: null, role: null, conns: new Map(),   // 親：子の id → つながり
    on(t, fn) { handlers[t] = fn; return net; },
    emit(t, ...a) { handlers[t]?.(...a); },
    close() { try { peer.destroy(); } catch { /* もう閉じている */ } },
  };
  return net;
}

// 部屋を作る：使われていない部屋コードが見つかるまで試す
export function hostRoom() {
  return new Promise((resolve, reject) => {
    let tries = 0;
    const attempt = () => {
      const code = newCode();
      const peer = new window.Peer(PREFIX + code, OPT);
      peer.on('open', () => {
        const net = wrap(peer);
        Object.assign(net, { id: 'h', code, role: 'host' });
        peer.on('connection', (conn) => {
          conn.on('open', () => {
            if (net.conns.size >= MAX_PLAYERS - 1) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
            const id = ['g1', 'g2', 'g3'].find((x) => !net.conns.has(x));   // あいている番号（服の色）を使う
            conn._pid = id; net.conns.set(id, conn);
            net.emit('join', id, conn);
          });
          conn.on('data', (m) => { if (conn._pid) net.emit('msg', conn._pid, m); });
          const gone = () => { if (conn._pid && net.conns.delete(conn._pid)) net.emit('leave', conn._pid); };
          conn.on('close', gone); conn.on('error', gone);
        });
        peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* つながり直せないときはそのまま */ } });
        net.send = (id, m) => { const c = net.conns.get(id); if (c && c.open) c.send(m); };
        net.broadcast = (m) => { for (const c of net.conns.values()) if (c.open) c.send(m); };
        resolve(net);
      });
      peer.on('error', (e) => {
        peer.destroy();
        if (e.type === 'unavailable-id' && ++tries < 5) attempt();
        else reject(e);
      });
    };
    attempt();
  });
}

// 部屋に入る：親から「ようこそ」が届いたら、つながったことにする
export function joinRoom(code) {
  return new Promise((resolve, reject) => {
    const peer = new window.Peer(OPT);
    let done = false;
    const fail = (why) => { if (done) return; done = true; peer.destroy(); reject(new Error(why)); };
    const timer = setTimeout(() => fail('timeout'), 15000);
    peer.on('error', (e) => fail(e.type === 'peer-unavailable' ? 'notfound' : (e.type || 'error')));
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      const net = wrap(peer);
      Object.assign(net, { code, role: 'guest', conn });
      net.send = (m) => { if (conn.open) conn.send(m); };
      conn.on('data', (m) => {
        if (!done) {
          if (m.t === 'full') { fail('full'); return; }
          if (m.t === 'welcome' || m.t === 'lobby') { done = true; clearTimeout(timer); net.id = m.id; resolve({ net, first: m }); }
          return;
        }
        net.emit('msg', m);
      });
      conn.on('close', () => { if (done) net.emit('lost'); else fail('closed'); });
      conn.on('error', () => { if (done) net.emit('lost'); else fail('error'); });
    });
  });
}
