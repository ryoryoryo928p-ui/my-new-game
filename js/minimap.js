// 左上の地図。歩いて見たところだけが少しずつ描かれていく。
export function createMinimap(level, cv) {
  const S = 3, W = level.W, H = level.H;
  cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d');
  const seen = new Uint8Array(W * H);

  function reveal(px, pz, rad) {
    for (let y = Math.floor(pz - rad); y <= pz + rad; y++) for (let x = Math.floor(px - rad); x <= px + rad; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if ((x + 0.5 - px) ** 2 + (y + 0.5 - pz) ** 2 > rad * rad) continue;
      // 今いる部屋のマスはまとめて見えたことにする
      seen[y * W + x] = 1;
    }
  }

  function draw(P, extra) {
    const room = level.roomAt(P.x, P.z);
    reveal(P.x, P.z, 3.2);
    if (room && room.type !== 'stairs') for (let y = room.y - 1; y <= room.y + room.h; y++) for (let x = room.x - 1; x <= room.x + room.w; x++) if (x >= 0 && y >= 0 && x < W && y < H) seen[y * W + x] = 1;
    g.clearRect(0, 0, cv.width, cv.height);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!seen[y * W + x]) continue;
      const c = level.at(x, y);
      g.fillStyle = c === '#' ? '#4a4d55' : c === 'W' ? '#3a5a8a' : c === 'D' ? '#b08850' : c === 'L' ? '#a04040' : c === 'E' ? '#40a070' : c === 'S' ? '#777' : '#1d2026';
      g.fillRect(x * S, y * S, S, S);
    }
    // 開発者モード：ロッカーの場所
    if (extra?.hides) { g.fillStyle = '#7fd0ff'; for (const h of level.hides) g.fillRect(h.x * S - 2, h.z * S - 2, 4, 4); }
    // 自分（向きつき）
    g.save();
    g.translate(P.x * S, P.z * S); g.rotate(-P.yaw);
    g.fillStyle = '#ffd76a';
    g.beginPath(); g.moveTo(0, -5); g.lineTo(3.5, 3.5); g.lineTo(-3.5, 3.5); g.closePath(); g.fill();
    g.restore();
    return room;
  }
  return { draw, seen };
}
