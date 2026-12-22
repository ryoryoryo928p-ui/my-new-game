// タイトル画面：ロゴ → ソロ／マルチ／スキン → （ソロ）ステージ選択 ／（マルチ）ロビー。
// 選んだら { mode, stage, map, net, welcome } を返す。
import { STAGES, GAME_TITLE } from './stages.js';
import { loadStageMap } from './floors.js';
import * as SND from './sound.js';
import { netAvailable, hostRoom, joinRoom, cleanCode, MAX_PLAYERS } from './net.js';
import { PLAYER_COLORS } from './others.js';
import { openSettings } from './settings.js';
import { cleanName, myName, setMyName } from './name.js';
import { PARTS, mySkin, setMySkin, drawPerson } from './skin.js';
import { ROLES, ROLE_KEYS, freeRole } from './missions.js';

const $ = (id) => document.getElementById(id);
const PAGES_URL = 'https://ryoryoryo928p-ui.github.io/my-new-game/';

export function runTitle({ canContinue }) {
  const maps = {};   // 選ぶ前にマップを読み込んでおく（選んですぐ始められるように）
  STAGES.filter(s => s.ready).forEach(s => { maps[s.id] = loadStageMap(s); });
  const mapOf = (s) => maps[s.id] || (maps[s.id] = loadStageMap(s));

  return new Promise((resolve) => {
    const show = (id) => {
      document.querySelectorAll('#start .scr').forEach(el => el.classList.toggle('on', el.id === id));
    };
    const soon = (el) => {
      el.classList.add('shake');
      const t = el.querySelector('small');
      if (t) t.textContent = '準備中';
      setTimeout(() => el.classList.remove('shake'), 400);
    };
    let finished = false;
    const done = (v) => { if (finished) return; finished = true; SND.initSound(); resolve(v); };

    // ロゴ：どこかを押すとメニューへ
    for (const el of document.querySelectorAll('#start .logo')) el.textContent = GAME_TITLE;
    show('s-logo');
    $('s-logo').onclick = () => { SND.initSound(); show('s-menu'); };

    // メニュー
    $('m-cont').style.display = canContinue ? '' : 'none';
    $('m-cont').onclick = () => done({ mode: 'continue' });
    $('m-solo').onclick = () => show('s-stage');
    const drawSkin = () => {
      for (const [id, back] of [['sk-front', false], ['sk-back', true]]) { const g = $(id).getContext('2d'); g.clearRect(0, 0, 16, 32); g.drawImage(drawPerson(PLAYER_COLORS.h, back, false, null, mySkin()), 0, 0); }
      $('sk-parts').replaceChildren(...PARTS.map((part, i) => {
        const b = document.createElement('button'), n = Number(mySkin()[i]);
        b.textContent = `${part.name}：${part.list[n]}`;
        b.onclick = () => { const s = [...mySkin()]; s[i] = String((n + 1) % part.list.length); setMySkin(s.join('')); drawSkin(); SND.click(); };
        return b;
      }));
    };
    $('m-skin').onclick = () => { drawSkin(); show('s-skin'); };
    $('m-set').onclick = () => openSettings();
    $('m-multi').classList.remove('dim');
    $('m-multi').onclick = () => {
      $('mu-msg').innerHTML = netAvailable() ? '' : `この画面では、マルチの通信が使えない。<br><a href="${PAGES_URL}" target="_blank" rel="noopener">GitHubのページ</a>で開いてな`;
      show('s-multi');
    };

    // ソロのステージ選択
    const cards = (box, onPick, isOn) => {
      box.innerHTML = '';
      STAGES.forEach((s) => {
        const b = document.createElement('button');
        b.className = 'stage' + (s.ready ? '' : ' locked') + (isOn && isOn(s) ? ' sel' : '');
        b.innerHTML = `<span>${s.name}</span><small>${s.sub}</small>`;
        b.onclick = () => { if (!s.ready) { soon(b); return; } onPick(s, b); };
        box.appendChild(b);
      });
    };
    // ボットの仲間の人数（押すたびに 0→1→2→3→0）
    let botN = 0;
    const botLabel = (n) => `ボットの仲間：${n}人`;
    $('solo-bot').textContent = botLabel(0);
    $('solo-bot').onclick = () => { botN = (botN + 1) % 4; $('solo-bot').textContent = botLabel(botN); };
    // 一人用の役目（なし：全部の役目が半分の強さ）
    let soloRole = null;
    const roleLabel = (r) => `役目：${r ? ROLES[r].name : 'なし（全部すこしずつ）'}`;
    $('solo-role').textContent = roleLabel(null);
    $('solo-role').onclick = () => { soloRole = ROLE_KEYS[ROLE_KEYS.indexOf(soloRole) + 1] || null; $('solo-role').textContent = roleLabel(soloRole); };
    cards($('stagelist'), (s) => done({ mode: 'solo', stage: s, map: mapOf(s), bots: botN, roles: soloRole ? { me: soloRole } : {} }));
    let roles = {}, setting = 'random';
    const SETTINGS = { random: 'ランダム', none: '裏切りなし', on: '裏切りあり' };
    // 次の、ほかの人が使っていない役目
    const nextRole = (id) => {
      const i = ROLE_KEYS.indexOf(roles[id]);
      for (let k = 1; k <= ROLE_KEYS.length; k++) { const r = ROLE_KEYS[(i + k) % ROLE_KEYS.length]; if (!Object.entries(roles).some(([o, v]) => o !== id && v === r)) return r; }
      return roles[id];
    };
    const setRole = (id, r) => { if (ROLES[r] && !Object.entries(roles).some(([o, v]) => o !== id && v === r)) roles[id] = r; };
    $('lb-role').onclick = () => {
      if (!net) return;
      if (net.role === 'host') { setRole('h', nextRole('h')); drawLobby(); sendLobby(); }
      else net.send({ t: 'role', role: nextRole(myId) });
    };
    $('lb-mission').onclick = () => { setting = { random: 'none', none: 'on', on: 'random' }[setting]; drawLobby(); sendLobby(); };
    let lobbyBots = 0;
    const botsNow = () => Math.min(lobbyBots, MAX_PLAYERS - players.length);
    $('lb-bot').onclick = () => { lobbyBots = (botsNow() + 1) % (MAX_PLAYERS - players.length + 1); drawLobby(); sendLobby(); };

    // ---- マルチのロビー ----
    let net = null, lobbyStage = STAGES.find(s => s.ready), players = [], myId = null, busy = false;
    let names = {};   // 番号 → その人の名前（親がまとめて、ロビーの知らせで配る）
    const inputs = [...document.querySelectorAll('.nameinput')];
    const sendName = () => {
      if (!net || finished) return;
      if (net.role === 'host') { names.h = myName(); drawLobby(); sendLobby(); }
      else { names[myId] = myName(); drawLobby(); net.send({ t: 'name', name: myName() }); }
    };
    for (const el of inputs) {
      el.value = myName();
      el.addEventListener('input', (e) => { if (e.isComposing) return; setMyName(el.value); sendName(); });
      el.addEventListener('compositionend', () => { setMyName(el.value); sendName(); });
      el.addEventListener('change', () => { setMyName(el.value); for (const o of inputs) o.value = myName(); sendName(); });
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.blur(); e.stopPropagation(); });
    }
    const leave = (msg) => {
      if (net) { try { if (net.role === 'host') net.broadcast({ t: 'bye' }); else net.send({ t: 'bye' }); } catch { /* もう切れている */ } setTimeout(() => net && net.close(), 100); }
      setTimeout(() => { net = null; }, 120);
      $('mu-msg').textContent = msg || '';
      show('s-multi');
    };
    function drawLobby() {
      const host = net?.role === 'host';
      $('lb-code').textContent = net?.code || '----';
      const slots = [];
      for (let i = 0; i < MAX_PLAYERS; i++) {
        const id = players[i];
        const b = i - players.length;
        if (!id && b >= 0 && b < botsNow()) { slots.push(`<li><i style="background:${PLAYER_COLORS['b' + (b + 1)]}"></i><span>ボット${b + 1}</span></li>`); continue; }
        if (!id) { slots.push('<li class="empty"><i></i><span>あき</span></li>'); continue; }
        const label = (cleanName(names[id]) || (id === 'h' ? '部屋を作った人' : 'なかま' + id.slice(1))) + (id === myId ? '（あなた）' : '');
        slots.push(`<li><i style="background:${PLAYER_COLORS[id] || '#888'}"></i><span>${label}${ROLES[roles[id]] ? '　' + ROLES[roles[id]].name : ''}</span></li>`);
      }
      $('lb-players').innerHTML = slots.join('');
      $('lb-count').textContent = `${players.length + botsNow()} / ${MAX_PLAYERS}人`;
      document.getElementById('s-lobby').classList.toggle('host', host);
      if (host) cards($('lb-stages'), (s) => { lobbyStage = s; drawLobby(); sendLobby(); }, (s) => s === lobbyStage);
      $('lb-bot').textContent = 'ボット：' + botsNow() + '人';
      $('lb-role').textContent = '役目：' + (ROLES[roles[myId]]?.name || '—') + '（押して変える）';
      $('lb-roledesc').textContent = ROLES[roles[myId]]?.desc || '';
      $('lb-mission').textContent = '個人ミッション：' + SETTINGS[setting];
      $('lb-mission-g').textContent = '個人ミッション：' + (SETTINGS[setting] || '');
      $('lb-stage').textContent = lobbyStage ? lobbyStage.name : '';
    }
    const lobbyMsg = () => ({ t: 'lobby', players, names, roles, setting, bots: botsNow(), stage: lobbyStage?.id });
    const sendLobby = () => { if (net?.role === 'host') for (const id of net.conns.keys()) net.send(id, { ...lobbyMsg(), id }); };

    $('mu-host').onclick = async () => {
      if (!netAvailable()) return soon($('mu-host'));
      if (busy) return;
      busy = true; $('mu-msg').textContent = '部屋を作っている……';
      try {
        net = await hostRoom();
        myId = 'h'; players = ['h']; lobbyBots = 0; roles = { h: ROLE_KEYS[0] }; names = { h: myName() };
        net.on('join', (id) => { roles[id] ||= freeRole(roles); players = ['h', ...net.conns.keys()]; drawLobby(); sendLobby(); SND.click(); });
        net.on('leave', (id) => { delete names[id]; delete roles[id]; players = ['h', ...net.conns.keys()]; drawLobby(); sendLobby(); });
        net.on('msg', (id, m) => { if (m.t === 'role') { setRole(id, m.role); drawLobby(); sendLobby(); } if (m.t === 'name') { names[id] = cleanName(m.name); drawLobby(); sendLobby(); } if (m.t === 'bye') { net.conns.get(id)?.close(); if (net.conns.delete(id)) net.emit('leave', id); } });
        $('mu-msg').textContent = ''; $('lb-msg').textContent = '';
        drawLobby(); show('s-lobby');
      } catch (e) { $('mu-msg').textContent = '部屋を作れなかった（' + (e.type || e.message) + '）'; }
      busy = false;
    };
    $('lb-start').onclick = () => {
      if (net?.role !== 'host' || !lobbyStage) return;
      done({ mode: 'host', stage: lobbyStage, map: mapOf(lobbyStage), net, bots: botsNow(), roles: { ...roles }, setting });
    };
    $('lb-leave').onclick = () => leave('');
    $('lb-copy').onclick = async () => {
      const code = net?.code; if (!code) return;
      try { await navigator.clipboard.writeText(code); $('lb-copy').textContent = 'コピーした'; }
      catch { const r = document.createRange(); r.selectNodeContents($('lb-code')); getSelection().removeAllRanges(); getSelection().addRange(r); $('lb-copy').textContent = '選んだ'; }
      setTimeout(() => { $('lb-copy').textContent = 'コピー'; }, 1500);
    };

    $('mu-join').onclick = () => { if (!netAvailable()) return soon($('mu-join')); $('j-msg').textContent = ''; show('s-join'); setTimeout(() => $('code').focus(), 50); };
    const startGuest = (m) => {
      const st = STAGES.find(s => s.id === m.stage);
      if (!st) { leave('このステージはまだ遊べない'); return; }
      done({ mode: 'guest', stage: st, map: mapOf(st), net, welcome: m });
    };
    const join = async () => {
      const code = cleanCode($('code').value);
      if (code.length !== 4 || busy) { soon($('j-go')); return; }
      busy = true; $('j-msg').textContent = 'つないでいる……';
      try {
        const r = await joinRoom(code);
        net = r.net; myId = r.first.id; net.id = myId;
        $('j-msg').textContent = '';
        if (r.first.t === 'welcome') { startGuest(r.first); return; }   // もう始まっている部屋：そのまま入る
        const onLobby = (m) => { players = m.players || []; names = m.names || {}; roles = m.roles || {}; setting = m.setting || 'random'; lobbyBots = m.bots || 0; lobbyStage = STAGES.find(s => s.id === m.stage) || lobbyStage; drawLobby(); };
        onLobby(r.first);
        net.send({ t: 'name', name: myName() });
        net.on('msg', (m) => {
          if (m.t === 'lobby') onLobby(m);
          else if (m.t === 'welcome') startGuest(m);
          else if (m.t === 'bye') leave('部屋がなくなった');
        });
        net.on('lost', () => { if (!finished) leave('部屋とのつながりが切れた'); });
        $('lb-msg').textContent = '';
        show('s-lobby');
      } catch (e) {
        const why = e.message;
        $('j-msg').textContent = why === 'notfound' ? 'その部屋が見つからない' : why === 'full' ? '部屋がいっぱい（4人まで）' : why === 'timeout' ? 'つながらなかった。もう一回ためしてな' : 'つながらなかった（' + why + '）';
      }
      busy = false;
    };
    $('j-go').onclick = join;
    $('code').addEventListener('input', () => { $('code').value = cleanCode($('code').value); });
    $('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); e.stopPropagation(); });

    document.querySelectorAll('#start .back[data-to]').forEach(el => { el.onclick = () => show(el.dataset.to); });
    // Esc で一つ戻る（ロビーでは戻らない：抜けるボタンで）
    addEventListener('keydown', (e) => {
      if (!document.body.classList.contains('title') || e.code !== 'Escape') return;
      const on = document.querySelector('#start .scr.on .back[data-to]');
      if (on) on.click();
    });
  });
}
