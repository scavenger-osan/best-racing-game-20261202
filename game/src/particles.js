// Ring-buffer particle system (drift smoke, scrape sparks, exhaust flames, gravel dust,
// finish confetti) plus persistent rubber skid marks painted onto the track skid layer.

const MAX_PARTICLES = 380;

export function createParticleSystem() {
  const pool = [];
  for (let i = 0; i < MAX_PARTICLES; i += 1) {
    pool.push({
      active: false,
      kind: 'smoke',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      grow: 0,
      life: 0,
      maxLife: 1,
      color: '#ffffff',
      alpha: 1,
    });
  }
  let cursor = 0;

  function clear() {
    for (let i = 0; i < MAX_PARTICLES; i += 1) pool[i].active = false;
  }

  function spawn(kind, x, y, vx, vy, size, grow, maxLife, color, alpha) {
    const p = pool[cursor];
    cursor = (cursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.grow = grow;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.alpha = alpha;
  }

  function emitSmoke(x, y, vx, vy, tint = 'rgba(226, 232, 240, 1)') {
    spawn('smoke', x, y, vx, vy, 5 + Math.random() * 4, 22, 0.52 + Math.random() * 0.25, tint, 0.42);
  }

  function emitSparks(x, y, nx, ny, count = 8) {
    for (let i = 0; i < count; i += 1) {
      const spread = (Math.random() - 0.5) * 2.2;
      const spd = 110 + Math.random() * 210;
      const cos = Math.cos(spread);
      const sin = Math.sin(spread);
      const vx = (nx * cos - ny * sin) * spd;
      const vy = (nx * sin + ny * cos) * spd;
      const color = i % 2 === 0 ? '#fde047' : '#fb923c';
      spawn('spark', x, y, vx, vy, 2.2, -1.5, 0.22 + Math.random() * 0.18, color, 0.95);
    }
  }

  function emitExhaust(x, y, vx, vy, boost = false) {
    spawn(
      'flame',
      x,
      y,
      vx,
      vy,
      boost ? 6.5 : 4.2,
      boost ? 10 : 4,
      boost ? 0.24 : 0.14,
      boost ? '#38bdf8' : '#fb923c',
      0.85
    );
  }

  function emitConfetti(x, y, count = 36) {
    const colors = ['#f43f5e', '#facc15', '#38bdf8', '#4ade80', '#a855f7'];
    for (let i = 0; i < count; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 240;
      spawn(
        'confetti',
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        4 + Math.random() * 3,
        0,
        1.1 + Math.random() * 0.8,
        colors[i % colors.length],
        0.95
      );
    }
  }

  function paintSkid(skidCtx, trackBounds, x1, y1, x2, y2, alpha = 0.34, width = 3.6) {
    if (!skidCtx) return;
    skidCtx.save();
    skidCtx.translate(-trackBounds.minX, -trackBounds.minY);
    skidCtx.strokeStyle = `rgba(15, 23, 42, ${alpha})`;
    skidCtx.lineWidth = width;
    skidCtx.lineCap = 'round';
    skidCtx.beginPath();
    skidCtx.moveTo(x1, y1);
    skidCtx.lineTo(x2, y2);
    skidCtx.stroke();
    skidCtx.restore();
  }

  function step(dt) {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.size = Math.max(0.8, p.size + p.grow * dt);
    }
  }

  function render(ctx) {
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = pool[i];
      if (!p.active) continue;
      const ratio = p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = p.alpha * ratio;
      if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      } else if (p.kind === 'confetti') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 8);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  return { clear, emitSmoke, emitSparks, emitExhaust, emitConfetti, paintSkid, step, render };
}
