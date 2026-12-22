// 体力と、倒れたとき。プレイヤー個人の状態（P.hp, P.life）だけを扱う。
// ・怪異に触れられると、体力（ハート）が1つ減る。そのあと少しの間は無敵。
// ・体力がなくなると倒れる：床に倒れた視点になり、動けず、怪異にも無視される。
// ・倒れたあとの決まり（rule）は2つ用意してある。
//    solo … 一人用。少し待つと「やり直す」が出て、スタート地点から起き上がる（今はこれ）。
//    team … マルチ用。仲間が近くで助け起こすと、その場で起き上がる（revive）。時間内に来なければ solo と同じ。
//   マルチにしたら rule を 'team' にして、仲間の「助け起こす」操作から revive() を呼ぶだけでよい。
//   マルチで時間内に助けが来なければ「幽霊」になる（life: 'ghost'）。復活はせず、壁を抜けて仲間を見て回る。
export function createLife(P, hooks) {
  const MAX = 3;
  Object.assign(P, { hp: MAX, hpMax: MAX, life: 'ok', downT: 0, invulnT: 0 });
  const opt = { rule: 'solo', godMode: false, bleedOut: 30, soloWait: 2.5 };

  function damage(n = 1, from = '') {
    if (P.life !== 'ok' || P.invulnT > 0 || opt.godMode) return false;
    P.hp = Math.max(0, P.hp - n);
    P.invulnT = 1.5;
    hooks.onHurt?.(P.hp, from);
    if (P.hp <= 0) down();
    return true;
  }
  function down() {
    if (P.life !== 'ok') return;
    if (P.hiding) hooks.onForceExitHide?.();
    P.life = 'down'; P.downT = 0; P.hp = 0;
    hooks.onDown?.();
  }
  // 仲間に助け起こされる（マルチ用。今は開発者モードから試せる）
  function revive(by = 'friend') {
    if (P.life !== 'down') return;
    P.life = 'ok'; P.hp = 1; P.invulnT = 2;
    hooks.onRevive?.(by);
  }
  // スタート地点から起き上がる（一人用）
  function respawn() {
    if (P.life === 'ok') return;
    P.life = 'ok'; P.hp = MAX; P.invulnT = 2;
    hooks.onRespawn?.();
  }
  // 幽霊になる（倒れたまま時間切れになった人だけ）
  function ghost() {
    if (P.life !== 'down') return;
    P.life = 'ghost';
    hooks.onGhost?.();
  }
  // 外へ出た人（先に脱出のとき）も、幽霊と同じように見て回るだけになる
  function leave() {
    if (P.life === 'ghost') return;
    if (P.hiding) hooks.onForceExitHide?.();
    P.life = 'ghost';
    hooks.onGhost?.();
  }
  function heal(n = MAX) { P.hp = Math.min(MAX, P.hp + n); }

  function update(dt) {
    if (P.invulnT > 0) P.invulnT -= dt;
    if (P.life !== 'down') return;
    P.downT += dt;
    // team：時間切れまで仲間を待つ。solo：少し待ったら「やり直す」を出す
    const wait = opt.rule === 'team' ? opt.bleedOut : opt.soloWait;
    hooks.onDownTick?.(P.downT, wait, opt.rule);
  }
  return { opt, damage, down, revive, respawn, ghost, leave, heal, update, MAX };
}
