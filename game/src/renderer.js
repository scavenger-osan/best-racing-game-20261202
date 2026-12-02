// Main 2D canvas renderer: speed-adaptive camera with look-ahead & scrape shake, baked circuit
// layers, overhead start/finish gantry, depth-ordered cars, speed lines, and edge HUD.

import { renderCar } from './cars.js';
import { drawHud } from './hud.js';

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 440, zoom: 1.05, shake: 0 };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT);
    view.x = (width - VIEW_WIDTH * view.scale) * 0.5;
    view.y = (height - VIEW_HEIGHT * view.scale) * 0.5;
  }

  function addShake(amount) {
    camera.shake = Math.min(12, Math.max(camera.shake, amount));
  }

  function snapCamera(targetX, targetY, zoom = 1.02) {
    camera.x = targetX;
    camera.y = targetY;
    camera.zoom = zoom;
    camera.shake = 0;
  }

  function updateCamera(world, screen, dt) {
    const focus = world.player;
    const lookAhead = screen === 'title' ? 75 : Math.min(130, focus.speed * 0.24);
    const tx = focus.x + Math.cos(focus.angle) * lookAhead;
    const ty = focus.y + Math.sin(focus.angle) * lookAhead;
    const speedRatio = Math.min(1, focus.speed / focus.stats.topSpeed);
    const targetZoom = screen === 'title' ? 0.88 : 1.12 - speedRatio * 0.20;

    const lerp = Math.min(1, dt * 6.5);
    camera.x += (tx - camera.x) * lerp;
    camera.y += (ty - camera.y) * lerp;
    camera.zoom += (targetZoom - camera.zoom) * Math.min(1, dt * 3.5);
    camera.shake = Math.max(0, camera.shake - dt * 26);
  }

  function drawStartGantry(ctxRef, track) {
    const s0 = track.samples[0];
    ctxRef.save();
    ctxRef.translate(s0.x, s0.y);
    ctxRef.rotate(Math.atan2(s0.ty, s0.tx));

    const span = track.halfWidth * 2 + 26;
    // Shadow cast onto tarmac
    ctxRef.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctxRef.fillRect(-10, -span * 0.5 + 8, 28, span);

    // Side pylons
    ctxRef.fillStyle = '#0f172a';
    ctxRef.fillRect(-14, -span * 0.5 - 6, 28, 12);
    ctxRef.fillRect(-14, span * 0.5 - 6, 28, 12);

    // Overhead banner bridge
    ctxRef.fillStyle = '#1e293b';
    ctxRef.fillRect(-12, -span * 0.5, 24, span);
    ctxRef.strokeStyle = '#38bdf8';
    ctxRef.lineWidth = 2;
    ctxRef.strokeRect(-12, -span * 0.5, 24, span);

    ctxRef.save();
    ctxRef.rotate(-Math.PI * 0.5);
    ctxRef.fillStyle = '#f8fafc';
    ctxRef.font = '900 13px system-ui, sans-serif';
    ctxRef.textAlign = 'center';
    ctxRef.textBaseline = 'middle';
    ctxRef.fillText('SOLARA APEX', 0, 0);
    ctxRef.restore();

    ctxRef.restore();
  }

  function drawSpeedLines(ctxRef, player) {
    const ratio = player.speed / player.stats.topSpeed;
    if (ratio < 0.76 && player.launchBoostTimer <= 0) return;
    const intensity = Math.min(1, (ratio - 0.72) * 3.2 + (player.launchBoostTimer > 0 ? 0.5 : 0));
    ctxRef.save();
    ctxRef.strokeStyle = `rgba(224, 242, 254, ${0.18 * intensity})`;
    ctxRef.lineWidth = 2;
    const cx = VIEW_WIDTH * 0.5;
    const cy = VIEW_HEIGHT * 0.5;
    const phase = (performance.now() * 0.015) % 1;
    for (let i = 0; i < 22; i += 1) {
      const ang = (i / 22) * Math.PI * 2 + (i % 2) * 0.08;
      const r0 = 430 + ((i * 53 + phase * 180) % 140);
      const r1 = r0 + 55 + intensity * 75;
      ctxRef.beginPath();
      ctxRef.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 0.62);
      ctxRef.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.62);
      ctxRef.stroke();
    }
    ctxRef.restore();
  }

  function drawPlayerMarker(ctxRef, player) {
    ctxRef.save();
    ctxRef.translate(player.x, player.y - 26);
    ctxRef.fillStyle = '#38bdf8';
    ctxRef.beginPath();
    ctxRef.moveTo(0, 6);
    ctxRef.lineTo(-6, -4);
    ctxRef.lineTo(6, -4);
    ctxRef.closePath();
    ctxRef.fill();
    ctxRef.strokeStyle = '#0f172a';
    ctxRef.lineWidth = 1.5;
    ctxRef.stroke();
    ctxRef.restore();
  }

  function draw(world, screen, audioMuted) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.clip();

    // World camera transform
    const shakeX = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake : 0;
    const shakeY = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake : 0;

    ctx.save();
    ctx.translate(VIEW_WIDTH * 0.5 + shakeX, VIEW_HEIGHT * 0.5 + shakeY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    const track = world.track;
    const { minX, minY, width, height } = track.bounds;

    // Terrain outer fill so ultra-wide camera zoom never clips
    ctx.fillStyle = track.palette.ground;
    ctx.fillRect(minX - 600, minY - 600, width + 1200, height + 1200);

    // Baked circuit & persistent skid layer
    ctx.drawImage(world.layers.baseCanvas, minX, minY);
    ctx.drawImage(world.layers.skidCanvas, minX, minY);

    // Cars
    for (const car of world.cars) {
      renderCar(ctx, car, track.palette.ambientDark);
    }

    // Particles (smoke, sparks, exhaust, confetti)
    world.particles.render(ctx);

    // Overhead Start/Finish Gantry (renders above cars passing beneath!)
    drawStartGantry(ctx, track);

    if (screen !== 'title') {
      drawPlayerMarker(ctx, world.player);
    }

    ctx.restore();

    // Twilight atmosphere overlay on night harbor circuit
    if (track.palette.ambientDark > 0) {
      const vig = ctx.createRadialGradient(
        VIEW_WIDTH * 0.5,
        VIEW_HEIGHT * 0.5,
        140,
        VIEW_WIDTH * 0.5,
        VIEW_HEIGHT * 0.5,
        740
      );
      vig.addColorStop(0, 'rgba(7, 19, 36, 0.02)');
      vig.addColorStop(1, `rgba(4, 10, 22, ${track.palette.ambientDark * 1.4})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }

    if (screen === 'racing' || screen === 'title') {
      drawSpeedLines(ctx, world.player);
    }

    drawHud(ctx, world, screen, audioMuted);
    ctx.restore();
  }

  resize();
  window.addEventListener('resize', resize);

  return { updateCamera, snapCamera, addShake, draw };
}
