// 役目分担・秘密ミッション・点数。数字はすべて仮で、直すときはこのファイルだけでよい。
// world.roles / world.missions / world.stats / world.results は、部屋を作った人（ひとり用は自分）が書く。
export const ROLES = {
  key: { name: '鍵係', desc: '鍵や電池が近いと、音と表示で知らせる' },
  light: { name: '光係', desc: '電池が長もちして、影法師を早く消せる' },
  medic: { name: '救護係', desc: '助け起こしが早い。保健室でハートを回復できる' },
  watch: { name: '見張り', desc: '影法師の方向とロッカーが、地図に出る' },
};
export const ROLE_KEYS = Object.keys(ROLES);
export const EFFECT = {
  senseRange: 4.8,       // 鍵係：知らせる距離（m）
  drainCut: 0.5,         // 光係：電池のへりを、この割合だけ減らす
  burnBoost: 1.0,        // 光係：影法師がくずれる速さを、この分だけ上げる（1.0 で2倍）
  reviveCut: 0.5,        // 救護係：助け起こしの時間を、この割合だけ短くする
  nurseUses: 2,          // 救護係：保健室で回復できる回数
  watchRange: 10,        // 見張り：影法師が地図に出る距離（m）
};
export const SCORE = { escape: 100, mission: 300, revive: 150, give: 80, heal: 60, key: 50, kill: 30, battery: 20,
  keyBonus: 50, lightBonus: 15, medicBonus: 50, watchBonus: 150, betrayFirst: 500, betrayAbandon: 250, spot: 100 };
export const BETRAY = {
  first: { name: '先に脱出', text: '玄関の鍵を自分で使って、仲間を待たずに外へ出る' },
  abandon: { name: '見すてる', text: '倒れた仲間に近づかず、助けないまま脱出する（投票でバレたら失敗）' },
};
export const RULE = { dealAfter: 5, chance: 0.5, earlySec: 30, voteSec: 25, outRange: 2.2 };

export const MISSIONS = {
  storage: { text: '倉庫に、いちばん最初に入る' },
  kills: { text: '影法師を自分で5体消す', need: 5 },
  nobattery: { text: '予備の電池を使わずに脱出する' },
  revive: { text: '仲間を2回助け起こす', need: 2, multi: true },
  last: { text: 'しんがり：脱出のとき、玄関からいちばん遠くにいる', multi: true },
  broadcast: { text: '放送室で放送を流す' },
  nurse: { text: '保健室で回復する', medic: true },
};

// その役目の力（1：自分の役目　0.5：だれもその役目でない　0：ほかの人の役目）
export function strength(world, id, role) {
  const r = world.roles || {};
  if (r[id] === role) return 1;
  return Object.values(r).includes(role) ? 0 : 0.5;
}
export const freeRole = (roles) => ROLE_KEYS.find((k) => !Object.values(roles).includes(k)) || null;

export function bump(world, id, key, n = 1) {
  const s = ((world.stats ||= {})[id] ||= {});
  s[key] = (s[key] || 0) + n;
}

// ミッションを配る（人どうしでかぶらない）。新しく入った人の分だけ足す
export function deal(world, ids, multi) {
  world.missions ||= {};
  for (const id of ids) {
    if (world.missions[id]) continue;
    const used = Object.values(world.missions);
    const pool = Object.keys(MISSIONS).filter((k) => !used.includes(k) && (multi || !MISSIONS[k].multi) && (!MISSIONS[k].medic || strength(world, id, 'medic') > 0));
    world.missions[id] = pool[Math.floor(Math.random() * pool.length)];
  }
}

// 裏切り札を配る。setting：'random' | 'none' | 'on'。人が2人以上のときだけ
export const activeTraitor = (world) => (world.traitor && !world.traitor.quit ? world.traitor : null);
export function dealTraitor(world, ids, setting) {
  world.betrayal = ids.length >= 2 && setting !== 'none';
  const yes = world.betrayal && (setting === 'on' || Math.random() < RULE.chance);
  world.traitor = yes ? { id: ids[Math.floor(Math.random() * ids.length)], kind: Math.random() < 0.5 ? 'first' : 'abandon', quit: false } : null;
}
// 「見すてる」の判定に使う記録
export function watchTraitor(world, states) {
  const t = activeTraitor(world), me = t && states.find((p) => p.id === t.id);
  if (!me) return;
  const others = states.filter((p) => p.id !== t.id);
  if (others.some((p) => p.down)) world.flags.otherDown = true;
  if (!me.down && others.some((p) => p.down && !p.ghost && Math.hypot(p.x - me.x, p.z - me.z) < 2.5)) world.flags.nearDown = true;
  if (me.hidden && !me.ghost && others.some((p) => !p.down && world.enemies.some((e) => e.aware && Math.hypot(e.x - p.x, e.z - p.z) < 6))) world.flags.hidWhile = true;
}
export function addLog(world, text) { (world.log ||= []).push({ t: Math.floor(world.time), text }); if (world.log.length > 40) world.log.shift(); }

// いまの進み具合（画面の左に出す）
export function progress(world, id) {
  const bt = activeTraitor(world);
  if (bt?.id === id) return `【裏切り：${BETRAY[bt.kind].name}】${BETRAY[bt.kind].text}`;
  const k = world.missions?.[id], m = MISSIONS[k], s = world.stats?.[id] || {};
  if (!m) return '';
  const count = k === 'kills' ? s.kills : k === 'revive' ? s.revives : null;
  if (m.need) return `${m.text}（${Math.min(count || 0, m.need)}/${m.need}）`;
  const done = (k === 'storage' && world.flags.firstStorage === id) || (k === 'broadcast' && s.broadcast) || (k === 'nurse' && s.heals);
  return m.text + (done ? '　✓' : '');
}

// 脱出したときの結果。states：人のプレイヤーの状態（脱出した瞬間のもの）
export function results(world, states, exit, votes = {}) {
  const far = (p) => Math.hypot(p.x - exit.x, p.z - exit.y);
  const early = world.flags.early, bt = activeTraitor(world);
  const escaped = (p) => !early || !!early.out[p.id];
  const against = bt ? Object.entries(votes).filter(([v, to]) => v !== bt.id && to === bt.id).length : 0;
  const caught = !!bt && !early && against > (states.length - 1) / 2;
  const living = states.filter((p) => !p.ghost);
  const last = states.length > 1 && living.length ? living.reduce((a, b) => (far(b) > far(a) ? b : a)).id : null;
  const noDown = states.every((p) => !world.stats?.[p.id]?.downs);
  const list = states.map((p) => {
    const s = world.stats?.[p.id] || {}, role = world.roles?.[p.id] || null, k = world.missions?.[p.id];
    const traitor = bt?.id === p.id;
    let done = k === 'storage' ? world.flags.firstStorage === p.id : k === 'kills' ? (s.kills || 0) >= 5 : k === 'nobattery' ? escaped(p) && !p.usedBat
      : k === 'revive' ? (s.revives || 0) >= 2 : k === 'last' ? last === p.id : k === 'broadcast' ? !!s.broadcast : k === 'nurse' ? !!s.heals : false;
    const n = (key) => s[key] || 0;
    if (traitor) done = bt.kind === 'first' ? early?.by === p.id
      : !s.revives && !world.flags.nearDown && !!(world.flags.otherDown || world.flags.hidWhile) && !caught;
    const bonus = !done ? 0 : traitor ? (bt.kind === 'first' ? SCORE.betrayFirst : SCORE.betrayAbandon) : SCORE.mission;
    const vote = votes[p.id], spotted = !!bt && !traitor && vote === bt.id;
    const titles = [];
    if (traitor) titles.push(caught ? 'バレた' : done ? '裏切り成功' : '裏切り失敗');
    if (spotted) titles.push('見抜いた');
    if (!bt && vote && vote !== 'none') titles.push('疑い深い');
    if (!escaped(p)) titles.push('取り残された');
    let score = (escaped(p) ? SCORE.escape : 0) + bonus + (spotted ? SCORE.spot : 0) + n('revives') * SCORE.revive + n('gives') * SCORE.give + n('heals') * SCORE.heal
      + n('keys') * SCORE.key + n('kills') * SCORE.kill + (p.bat || 0) * SCORE.battery;
    if (role === 'key') score += n('keys') * SCORE.keyBonus;
    if (role === 'light') score += n('kills') * SCORE.lightBonus;
    if (role === 'medic') score += (n('revives') + n('heals')) * SCORE.medicBonus;
    if (role === 'watch' && noDown) score += SCORE.watchBonus;
    return { id: p.id, name: p.name || '', role, mission: k, betray: traitor ? bt.kind : null, titles, done, score, revives: n('revives'), kills: n('kills') };
  });
  return list.sort((a, b) => b.score - a.score);
}
