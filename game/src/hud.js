// Edge-anchored racing HUD, minimap, start-lights gantry bar, garage/track selector overlay,
// pause dialog, and race finish podium standings. Designed to keep the road clear.

import { CAR_CATALOG, renderCar } from './cars.js';
import { TRACK_LIST } from './tracks.js';

export const HUD_RECTS = {
  cars: [],
  tracks: [],
  startBtn: { x: 460, y: 600, w: 360, h: 52 },
  replayBtn: { x: 420, y: 564, w: 210, h: 48 },
  garageBtn: { x: 650, y: 564, w: 210, h: 48 },
  muteBtn: { x: 1214, y: 18, w: 48, h: 28 },
};

export function formatRaceTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--.--';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const whole = Math.floor(rem);
  const hundredths = Math.floor((rem - whole) * 100);
  return `${mins}:${String(whole).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function drawRoundedPanel(ctx, x, y, w, h, r, fill = 'rgba(11, 17, 30, 0.80)', stroke = 'rgba(148, 163, 184, 0.28)') {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMinimap(ctx, world, x, y, w, h) {
  drawRoundedPanel(ctx, x, y, w, h, 12);
  const track = world.track;
  const { minX, minY, width, height } = track.bounds;
  const pad = 16;
  const scale = Math.min((w - pad * 2) / width, (h - pad * 2) / height);
  const ox = x + (w - width * scale) * 0.5 - minX * scale;
  const oy = y + (h - height * scale) * 0.5 - minY * scale;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= track.samples.length; i += 4) {
    const pt = track.samples[i % track.samples.length];
    const px = pt.x * scale + ox;
    const py = pt.y * scale + oy;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Start line tick
  const s0 = track.samples[0];
  ctx.fillStyle = '#facc15';
  ctx.fillRect(s0.x * scale + ox - 3, s0.y * scale + oy - 3, 6, 6);

  // Cars on minimap
  for (const car of world.cars) {
    const cx = car.x * scale + ox;
    const cy = car.y * scale + oy;
    if (car.isPlayer) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      ctx.fillStyle = car.primary;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSpeedometer(ctx, player, x, y, w, h) {
  drawRoundedPanel(ctx, x, y, w, h, 14);
  const kmh = Math.round((player.speed / player.stats.topSpeed) * player.stats.displayTopKmh);
  const cx = x + 68;
  const cy = y + 66;
  const radius = 44;
  const startA = Math.PI * 0.78;
  const sweep = Math.PI * 1.44;

  ctx.save();
  // Arc background
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startA, startA + sweep);
  ctx.stroke();

  // RPM arc fill
  const rpmEnd = startA + sweep * Math.max(0.04, Math.min(1, player.rpm));
  ctx.strokeStyle = player.rpm > 0.85 ? '#f43f5e' : player.rpm > 0.65 ? '#f59e0b' : '#38bdf8';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startA, rpmEnd);
  ctx.stroke();

  // Digital speed & gear
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(kmh), cx, cy - 2);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('KM/H', cx, cy + 20);

  // Gear box
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.roundRect(x + 128, y + 20, 62, 42, 8);
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.fillText('GEAR', x + 159, y + 32);
  ctx.fillStyle = '#facc15';
  ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(`G${player.gear}`, x + 159, y + 50);

  // Dynamic status pills (DRIFT / DRAFT / APEX)
  const badges = [];
  if (player.drifting) badges.push({ text: 'DRIFT', color: '#f59e0b' });
  if (player.drafting) badges.push({ text: 'DRAFT', color: '#38bdf8' });
  if (player.apexTimer > 0) badges.push({ text: 'APEX+', color: '#4ade80' });
  if (player.launchBoostTimer > 0) badges.push({ text: 'LAUNCH', color: '#f43f5e' });

  for (let i = 0; i < Math.min(2, badges.length); i += 1) {
    const b = badges[i];
    const by = y + 72 + i * 22;
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.roundRect(x + 128, by, 62, 18, 5);
    ctx.fill();
    ctx.fillStyle = '#090f1d';
    ctx.font = '800 10px system-ui, sans-serif';
    ctx.fillText(b.text, x + 159, by + 9.5);
  }
  ctx.restore();
}

function drawRaceHud(ctx, world, audioMuted) {
  const player = world.player;
  const standings = world.standings;
  const rank = standings.indexOf(player) + 1;

  // Top-left: Position + Lap + Live Callout
  drawRoundedPanel(ctx, 18, 16, 250, 66, 12);
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('POS', 34, 34);
  ctx.fillStyle = rank === 1 ? '#facc15' : '#f8fafc';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText(`${rank}`, 34, 58);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(`/${world.cars.length}`, 56, 61);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.beginPath();
  ctx.moveTo(106, 28);
  ctx.lineTo(106, 70);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('LAP', 124, 34);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 28px system-ui, sans-serif';
  ctx.fillText(`${Math.min(player.lap, world.track.laps)}`, 124, 58);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(`/${world.track.laps}`, 144, 61);

  // Gap to car ahead
  const aheadCar = rank > 1 ? standings[rank - 2] : standings[1];
  if (aheadCar) {
    const gapSec = ((aheadCar.totalProgress - player.totalProgress) * world.track.totalLength) / 420;
    const gapLabel = rank === 1 ? `LEAD +${Math.abs(gapSec).toFixed(2)}s` : `GAP -${Math.abs(gapSec).toFixed(2)}s`;
    ctx.fillStyle = rank === 1 ? '#4ade80' : '#fbbf24';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillText(gapLabel, 174, 58);
  }
  ctx.restore();

  // Top-right: Race time + Best lap + Mute pill
  drawRoundedPanel(ctx, 976, 16, 286, 66, 12);
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('RACE TIME', 994, 34);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText(formatRaceTime(world.raceTime), 994, 57);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('BEST LAP', 1122, 34);
  ctx.fillStyle = '#4ade80';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText(formatRaceTime(player.bestLapTime), 1122, 57);

  // Mute button
  ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
  ctx.beginPath();
  ctx.roundRect(1214, 22, 36, 22, 6);
  ctx.fill();
  ctx.fillStyle = audioMuted ? '#f87171' : '#38bdf8';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(audioMuted ? 'MUTE' : 'SFX', 1232, 33);
  ctx.restore();

  // Bottom-left minimap & bottom-right speedometer
  drawMinimap(ctx, world, 18, 558, 172, 144);
  drawSpeedometer(ctx, player, 1056, 580, 206, 122);

  // Brief unobtrusive callout banner at top-center (off the road!)
  if (world.calloutTimer > 0 && world.calloutText) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, world.calloutTimer * 2);
    drawRoundedPanel(ctx, 490, 20, 300, 36, 18, 'rgba(15, 23, 42, 0.88)', '#facc15');
    ctx.fillStyle = '#facc15';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(world.calloutText, 640, 38);
    ctx.restore();
  }
}

function drawCountdownOverlay(ctx, world) {
  const lightsLit = world.countdownLights;
  const goFlash = world.countdownGoTimer > 0;
  drawRoundedPanel(ctx, 455, 22, 370, 82, 14, 'rgba(9, 14, 26, 0.92)', 'rgba(248, 250, 252, 0.28)');
  ctx.save();
  for (let i = 0; i < 5; i += 1) {
    const lx = 505 + i * 67;
    const ly = 54;
    const lit = !goFlash && i < lightsLit;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(lx, ly, 16, 0, Math.PI * 2);
    ctx.fill();

    if (goFlash) {
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(lx, ly, 12, 0, Math.PI * 2);
      ctx.fill();
    } else if (lit) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(lx, ly, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(lx, ly, 20, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(lx, ly, 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = goFlash ? '#4ade80' : '#f8fafc';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(goFlash ? 'LIGHTS OUT — GO!' : 'HOLD THROTTLE [W / ↑] TO REV LAUNCH', 640, 89);
  ctx.restore();
}

function drawStatBar(ctx, x, y, label, value, color) {
  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y);
  ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.fillRect(x + 48, y - 6, 108, 6);
  ctx.fillStyle = color;
  ctx.fillRect(x + 48, y - 6, (108 * value) / 100, 6);
}

function drawTitleGarage(ctx, world) {
  // Top title ribbon keeping live racing visible below and around!
  drawRoundedPanel(ctx, 290, 26, 700, 84, 16, 'rgba(10, 16, 30, 0.88)', 'rgba(56, 189, 248, 0.45)');
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 36px system-ui, sans-serif';
  ctx.fillText('SOLARA APEX', 640, 56);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('ORIGINAL CIRCUIT CHAMPIONSHIP  ·  BRAKE EARLY FOR CLEAN APEX EXIT', 640, 88);

  // Car selection cards (Left column)
  HUD_RECTS.cars = [];
  for (let i = 0; i < CAR_CATALOG.length; i += 1) {
    const spec = CAR_CATALOG[i];
    const x = 48;
    const y = 148 + i * 144;
    const w = 310;
    const h = 130;
    const selected = i === world.selectedCarIndex;
    HUD_RECTS.cars.push({ x, y, w, h, index: i });
    drawRoundedPanel(
      ctx,
      x,
      y,
      w,
      h,
      14,
      selected ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.78)',
      selected ? '#38bdf8' : 'rgba(148, 163, 184, 0.24)'
    );

    // Mini vector preview of the car silhouette
    ctx.save();
    ctx.translate(x + 62, y + 66);
    ctx.scale(1.65, 1.65);
    renderCar(
      ctx,
      {
        x: 0,
        y: 0,
        angle: -0.25,
        steerVisual: 0.25,
        brakeInput: 0,
        scrapeFlash: 0,
        silhouette: spec.silhouette,
        primary: spec.primary,
        secondary: spec.secondary,
        length: spec.length,
        width: spec.width,
      },
      0
    );
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = selected ? '#38bdf8' : '#f8fafc';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(spec.name, x + 124, y + 26);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(spec.classLabel, x + 124, y + 43);

    drawStatBar(ctx, x + 124, y + 66, 'SPD', spec.stats.bars.speed, '#f43f5e');
    drawStatBar(ctx, x + 124, y + 83, 'ACC', spec.stats.bars.accel, '#facc15');
    drawStatBar(ctx, x + 124, y + 100, 'GRP', spec.stats.bars.grip, '#4ade80');
    drawStatBar(ctx, x + 124, y + 117, 'DRF', spec.stats.bars.drift, '#38bdf8');
  }

  // Track selection cards (Right column)
  HUD_RECTS.tracks = [];
  for (let i = 0; i < TRACK_LIST.length; i += 1) {
    const tr = TRACK_LIST[i];
    const x = 922;
    const y = 148 + i * 144;
    const w = 310;
    const h = 130;
    const selected = i === world.selectedTrackIndex;
    HUD_RECTS.tracks.push({ x, y, w, h, index: i });
    drawRoundedPanel(
      ctx,
      x,
      y,
      w,
      h,
      14,
      selected ? 'rgba(15, 23, 42, 0.94)' : 'rgba(15, 23, 42, 0.78)',
      selected ? '#facc15' : 'rgba(148, 163, 184, 0.24)'
    );

    // Smooth Catmull-Rom track shape thumbnail
    const pts = tr.points;
    const smooth = [];
    for (let k = 0; k < pts.length; k += 1) {
      const p0 = pts[(k - 1 + pts.length) % pts.length];
      const p1 = pts[k];
      const p2 = pts[(k + 1) % pts.length];
      const p3 = pts[(k + 2) % pts.length];
      for (let s = 0; s < 5; s += 1) {
        const t = s / 5;
        const t2 = t * t;
        const t3 = t2 * t;
        smooth.push([
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
        ]);
      }
    }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of smooth) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const sc = Math.min(82 / (maxX - minX), 82 / (maxY - minY));
    const ox = x + 56 - ((minX + maxX) * 0.5) * sc;
    const oy = y + 66 - ((minY + maxY) * 0.5) * sc;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let k = 0; k < smooth.length; k += 1) {
      const px = smooth[k][0] * sc + ox;
      const py = smooth[k][1] * sc + oy;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = tr.palette.curbA;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.fillStyle = selected ? '#facc15' : '#f8fafc';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(tr.name, x + 114, y + 34);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(`${tr.laps} LAPS`, x + 114, y + 54);
    ctx.fillStyle = '#94a3b8';
    const words = tr.tagline.split(' ');
    const mid = Math.ceil(words.length / 2);
    ctx.fillText(words.slice(0, mid).join(' '), x + 114, y + 80);
    ctx.fillText(words.slice(mid).join(' '), x + 114, y + 96);
  }

  // Bottom Start Race button & controls hint
  const btn = HUD_RECTS.startBtn;
  drawRoundedPanel(ctx, btn.x, btn.y, btn.w, btn.h, 26, '#0ea5e9', '#bae6fd');
  ctx.fillStyle = '#09111e';
  ctx.font = '900 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START RACE  [SPACE / CLICK]', btn.x + btn.w * 0.5, btn.y + btn.h * 0.5);

  drawRoundedPanel(ctx, 370, 662, 540, 34, 17, 'rgba(10, 16, 30, 0.85)', 'rgba(148, 163, 184, 0.24)');
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText('W/↑ Throttle  ·  S/↓ Brake  ·  A/D or ←/→ Steer  ·  SPACE Drift  ·  1-3 Car  ·  Q/E Track', 640, 679);
  ctx.restore();
}

function drawPausedOverlay(ctx) {
  drawRoundedPanel(ctx, 430, 260, 420, 190, 16, 'rgba(10, 16, 30, 0.92)', '#38bdf8');
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText('RACE PAUSED', 640, 315);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('Press P to Resume  ·  R to Restart  ·  G for Garage', 640, 368);
  ctx.restore();
}

function drawFinishOverlay(ctx, world) {
  const standings = world.standings;
  const playerRank = standings.indexOf(world.player) + 1;
  drawRoundedPanel(ctx, 310, 108, 660, 524, 18, 'rgba(10, 16, 30, 0.92)', playerRank <= 3 ? '#facc15' : '#38bdf8');

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = playerRank === 1 ? '#facc15' : '#38bdf8';
  ctx.font = '900 13px system-ui, sans-serif';
  ctx.fillText(`${world.track.name.toUpperCase()}  ·  CHECKERED FLAG`, 640, 142);

  const ordinal = playerRank === 1 ? '1ST PLACE VICTORY!' : playerRank === 2 ? '2ND PLACE PODIUM!' : playerRank === 3 ? '3RD PLACE PODIUM!' : `FINISHED P${playerRank}`;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.fillText(ordinal, 640, 180);

  // Standings table
  const leaderTime = standings[0].finishTime > 0 ? standings[0].finishTime : world.raceTime;
  for (let i = 0; i < standings.length; i += 1) {
    const car = standings[i];
    const ry = 228 + i * 52;
    const isP = car.isPlayer;
    drawRoundedPanel(
      ctx,
      344,
      ry,
      592,
      44,
      10,
      isP ? 'rgba(14, 165, 233, 0.24)' : 'rgba(30, 41, 59, 0.72)',
      isP ? '#38bdf8' : 'rgba(148, 163, 184, 0.16)'
    );

    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? '#facc15' : '#cbd5e1';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillText(`P${i + 1}`, 364, ry + 22);

    ctx.fillStyle = car.primary;
    ctx.fillRect(408, ry + 13, 10, 18);

    ctx.fillStyle = isP ? '#ffffff' : '#e2e8f0';
    ctx.font = isP ? '800 15px system-ui, sans-serif' : '700 14px system-ui, sans-serif';
    ctx.fillText(isP ? `YOU (${car.name})` : `${car.name} #${car.number}`, 430, ry + 22);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(`BEST ${formatRaceTime(car.bestLapTime)}`, 776, ry + 22);

    const remainingSec = ((world.track.laps - car.totalProgress) * world.track.totalLength) / Math.max(220, car.speed || 380);
    const estFinish = car.finished ? car.finishTime : world.raceTime + Math.max(0.05, remainingSec);
    const gap = Math.max(0, estFinish - leaderTime);
    ctx.fillStyle = i === 0 ? '#4ade80' : '#f8fafc';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(i === 0 ? formatRaceTime(leaderTime) : `+${gap.toFixed(2)}s`, 918, ry + 22);
  }

  const rBtn = HUD_RECTS.replayBtn;
  const gBtn = HUD_RECTS.garageBtn;
  drawRoundedPanel(ctx, rBtn.x, rBtn.y, rBtn.w, rBtn.h, 24, '#facc15', '#fef08a');
  drawRoundedPanel(ctx, gBtn.x, gBtn.y, gBtn.w, gBtn.h, 24, '#1e293b', '#64748b');

  ctx.textAlign = 'center';
  ctx.fillStyle = '#090f1d';
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText('RACE AGAIN  [SPACE]', rBtn.x + rBtn.w * 0.5, rBtn.y + rBtn.h * 0.5);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText('GARAGE  [G]', gBtn.x + gBtn.w * 0.5, gBtn.y + gBtn.h * 0.5);
  ctx.restore();
}

export function drawHud(ctx, world, screen, audioMuted) {
  if (screen === 'title') {
    drawTitleGarage(ctx, world);
    return;
  }
  drawRaceHud(ctx, world, audioMuted);
  if (screen === 'countdown') drawCountdownOverlay(ctx, world);
  else if (screen === 'paused') drawPausedOverlay(ctx);
  else if (screen === 'finished') drawFinishOverlay(ctx, world);
}
