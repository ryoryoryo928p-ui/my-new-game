// ゲームの土台：毎フレーム update → draw を繰り返す
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const player = { x: 220, y: 140, size: 40, speed: 200, color: '#f5a97f' };
const keys = {};
let target = null; // タップ先

window.addEventListener('keydown', (e) => { keys[e.key] = true; });
window.addEventListener('keyup', (e) => { keys[e.key] = false; });
canvas.addEventListener('pointerdown', (e) => {
  const rect = canvas.getBoundingClientRect();
  target = {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height),
  };
});

function update(dt) {
  let dx = 0;
  let dy = 0;
  if (keys.ArrowLeft) dx -= 1;
  if (keys.ArrowRight) dx += 1;
  if (keys.ArrowUp) dy -= 1;
  if (keys.ArrowDown) dy += 1;

  if (dx || dy) {
    target = null;
  } else if (target) {
    const tx = target.x - (player.x + player.size / 2);
    const ty = target.y - (player.y + player.size / 2);
    const dist = Math.hypot(tx, ty);
    if (dist < 4) target = null;
    else { dx = tx / dist; dy = ty / dist; }
  }

  player.x += dx * player.speed * dt;
  player.y += dy * player.speed * dt;
  player.x = Math.max(0, Math.min(canvas.width - player.size, player.x));
  player.y = Math.max(0, Math.min(canvas.height - player.size, player.y));
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = player.color;
  ctx.fillRect(player.x, player.y, player.size, player.size);
}

let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
