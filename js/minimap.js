// 左上の地図。歩いて見たところだけが少しずつ描かれていく。
// 小さい地図と、大きい地図（部屋の名前つき）を切りかえられる。仲間は色つきの三角で、いつも出る。
export function createMinimap(level, cv) {
  const SMALL = 2, BIG = 10, W = level.W, H = level.H;
  let fl = 0, F = level.floors[0];   // いま描いている階（自分のいる階だけを出す）
  let S = SMALL, big = false;
  const g = cv.getContext('2d');
  const seen = new Uint8Array(W * H);
  const resize = () => { S = big ? BIG : SMALL; cv.width = W * S; cv.height = F.h * S; };
  resize();
  function setBig(v) {
    big = v; resize();
    // 大きい地図は、画面いっぱいに（縦横の比率はそのまま）
    cv.style.width = v ? Math.floor(Math.min(innerWidth * 0.94, innerHeight * 0.84 * W / F.h)) + 'px' : '';
  }

  function reveal(px, pz, rad) {
    for (let y = Math.floor(pz - rad); y <= pz + rad; y++) for (let x = Math.floor(px - rad); x <= px + rad; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if ((x + 0.5 - px) ** 2 + (y + 0.5 - pz) ** 2 > rad * rad) continue;
      seen[y * W + x] = 1;
    }
  }
  function arrow(x, z, ang, size, fill, edge) {
    g.save(); g.translate(x * S, z * S); g.rotate(ang);
    g.fillStyle = fill; g.beginPath(); g.moveTo(0, -size * 1.4); g.lineTo(size, size); g.lineTo(-size, size); g.closePath(); g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = big ? 2 : 1; g.stroke(); }
    g.restore();
  }

  function draw(P, extra) {
    const room = level.roomAt(P.x, P.z);
    reveal(P.x, P.z, 3.2);
    if (room && room.type !== 'stairs') for (let y = room.y - 1; y <= room.y + room.h; y++) for (let x = room.x - 1; x <= room.x + room.w; x++) if (x >= 0 && y >= 0 && x < W && y < H) seen[y * W + x] = 1;
    const f = level.floorOf(P.z);
    if (f !== fl) { fl = f; F = level.floors[f]; setBig(big); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.translate(0, -F.y0 * S);
    for (let y = F.y0; y < F.y0 + F.h; y++) for (let x = 0; x < W; x++) {
      if (!seen[y * W + x]) continue;
      const c = level.at(x, y);
      g.fillStyle = c === '#' ? '#4a4d55' : c === 'W' ? '#3a5a8a' : c === 'D' ? '#b08850' : c === 'L' ? '#a04040' : c === 'E' ? '#40a070' : c === 'S' || c === 's' ? '#777' : '#1d2026';
      g.fillRect(x * S, y * S, S, S);
    }
    // 大きい地図：行ったことのある部屋の名前
    if (big) {
      g.font = `bold ${S * 1.7}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const r of level.map.rooms || []) {
        if (r.floor !== fl) continue;
        let any = false;   // 部屋のどこか1マスでも見えていたら、名前を出す
        for (let y = r.y; y < r.y + r.h && !any; y++) for (let x = r.x; x < r.x + r.w; x++) if (seen[y * W + x]) { any = true; break; }
        if (!any) continue;
        const tx = (r.x + r.w / 2) * S, ty = (r.y + r.h / 2) * S;
        g.lineWidth = 4; g.strokeStyle = '#000d'; g.strokeText(r.name, tx, ty);
        g.fillStyle = '#e6e0cc'; g.fillText(r.name, tx, ty);
      }
    }
    // 下足室（出口）は、緑の枠でいつも分かるように
    for (const r of level.map.rooms || []) {
      if (r.floor !== fl || r.type !== 'entrance') continue;
      g.strokeStyle = '#50d890'; g.lineWidth = Math.max(1, S * 0.3); g.strokeRect(r.x * S, r.y * S, r.w * S, r.h * S);
      g.fillStyle = '#50d890'; g.font = `bold ${big ? S * 1.7 : 9}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('出口', (r.x + r.w / 2) * S, (r.y + r.h - (big ? 1.5 : 2.5)) * S);
    }
    // 開発者モード：ロッカーの場所
    if (extra?.hides) { g.fillStyle = '#7fd0ff'; for (const h of level.hides) if (level.floorOf(h.z) === fl) g.fillRect(h.x * S - 2, h.z * S - 2, 4, 4); }
    // 仲間（色つきの三角。倒れている人は赤くふちどる）
    let away = 0;
    for (const e of extra?.foes || []) {   // 見張り：近くの影法師
      if (level.floorOf(e.z) !== fl) continue;
      g.fillStyle = '#ff3030'; g.beginPath(); g.arc(e.x * S, e.z * S, Math.max(3, S * 0.5), 0, 7); g.fill();
    }
    for (const f of extra?.friends || []) {
      const ff = level.floorOf(f.z);
      if (ff !== fl) {   // 別の階にいる仲間は、右上に色と階だけ
        const u = big ? 16 : 9, x = cv.width - u * 3.4, y = F.y0 * S + 3 + away++ * (u + 3);
        g.fillStyle = f.down ? '#ff3030' : f.color; g.fillRect(x, y, u, u);
        g.fillStyle = '#fff'; g.font = `bold ${u}px sans-serif`; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(level.floors[ff].label, x + u + 2, y);
        continue;
      }
      const ang = Math.atan2(f.fx || 0, -(f.fz || 0));
      arrow(f.x, f.z, ang, big ? 7 : 3.6, f.color, f.down ? '#ff3030' : '#fff');
    }
    // 自分（向きつき）
    arrow(P.x, P.z, -P.yaw, big ? 7 : 3.6, '#ffd76a', big ? '#000' : null);
    return room;
  }
  return { draw, seen, setBig };
}
