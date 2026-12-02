// Circuit definitions, Catmull-Rom closed spline builder, curvature/braking-board placement,
// nearest-point track projection, and procedural surface baking onto an offscreen canvas.

export const TRACK_LIST = [
  {
    id: 'solara-coast',
    name: 'Solara Coast GP',
    tagline: 'Sunlit coastal sweeps & heavy Turn 1 hairpin',
    theme: 'coast',
    halfWidth: 78,
    laps: 3,
    palette: {
      ground: '#214d31',
      groundAlt: '#1b4129',
      water: '#0f5e87',
      sand: '#d4b886',
      runoff: '#596370',
      asphalt: '#2b313d',
      asphaltStripe: '#343b49',
      curbA: '#e11d48',
      curbB: '#f8fafc',
      barrierA: '#ef4444',
      barrierB: '#f1f5f9',
      line: '#cbd5e1',
      ambientDark: 0,
    },
    points: [
      [-360, 460], [0, 460], [420, 460], [740, 390],
      [880, 140], [720, -110], [420, -120], [270, 30],
      [120, -140], [340, -420], [180, -590], [-200, -560],
      [-430, -340], [-390, -100], [-680, -30], [-870, 170],
      [-740, 410],
    ],
  },
  {
    id: 'basalt-mesa',
    name: 'Basalt Mesa',
    tagline: 'Red-rock switchbacks & late-apex canyon drops',
    theme: 'mesa',
    halfWidth: 76,
    laps: 3,
    palette: {
      ground: '#7f3e27',
      groundAlt: '#68301c',
      water: '#502315',
      sand: '#b56d45',
      runoff: '#8c5338',
      asphalt: '#363237',
      asphaltStripe: '#403b41',
      curbA: '#f59e0b',
      curbB: '#1e293b',
      barrierA: '#f97316',
      barrierB: '#fef3c7',
      line: '#e2e8f0',
      ambientDark: 0,
    },
    points: [
      [-340, 460], [60, 460], [460, 460], [790, 360],
      [860, 80], [560, 10], [520, -200], [820, -340],
      [660, -580], [220, -550], [40, -280], [-200, -260],
      [-350, -540], [-710, -490], [-860, -190], [-560, 20],
      [-760, 250], [-660, 440],
    ],
  },
  {
    id: 'harbor-volt',
    name: 'Harbor Volt',
    tagline: 'Twilight dockland 90° chicanes & glowing apexes',
    theme: 'harbor',
    halfWidth: 74,
    laps: 3,
    palette: {
      ground: '#162030',
      groundAlt: '#111927',
      water: '#071324',
      sand: '#223047',
      runoff: '#2c394f',
      asphalt: '#1e2534',
      asphaltStripe: '#262f42',
      curbA: '#06b6d4',
      curbB: '#f8fafc',
      barrierA: '#22d3ee',
      barrierB: '#0f172a',
      line: '#94a3b8',
      ambientDark: 0.24,
    },
    points: [
      [-340, 460], [40, 460], [440, 460], [780, 410],
      [840, 150], [540, 110], [520, -140], [830, -190],
      [800, -510], [360, -550], [110, -490], [60, -230],
      [-230, -230], [-270, -520], [-730, -490], [-810, -170],
      [-510, 40], [-800, 220], [-720, 440],
    ],
  },
];

const UNIFORM_SAMPLES = 480;
const WORLD_PAD = 360;

function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

function createTrackRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function buildCircuit(trackDef) {
  const pts = trackDef.points;
  const count = pts.length;
  const raw = [];
  const subSteps = 28;
  for (let i = 0; i < count; i += 1) {
    const p0 = pts[(i - 1 + count) % count];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % count];
    const p3 = pts[(i + 2) % count];
    for (let s = 0; s < subSteps; s += 1) {
      raw.push(catmullRomPoint(p0, p1, p2, p3, s / subSteps));
    }
  }

  const cumLen = [0];
  let totalLength = 0;
  for (let i = 1; i <= raw.length; i += 1) {
    const prev = raw[i - 1];
    const curr = raw[i % raw.length];
    totalLength += Math.hypot(curr[0] - prev[0], curr[1] - prev[1]);
    cumLen.push(totalLength);
  }

  const samples = [];
  let rawIdx = 0;
  for (let i = 0; i < UNIFORM_SAMPLES; i += 1) {
    const targetS = (i / UNIFORM_SAMPLES) * totalLength;
    while (rawIdx < raw.length - 1 && cumLen[rawIdx + 1] < targetS) rawIdx += 1;
    const segLen = Math.max(1e-6, cumLen[rawIdx + 1] - cumLen[rawIdx]);
    const alpha = (targetS - cumLen[rawIdx]) / segLen;
    const a = raw[rawIdx];
    const b = raw[(rawIdx + 1) % raw.length];
    samples.push({
      s: targetS,
      x: a[0] + (b[0] - a[0]) * alpha,
      y: a[1] + (b[1] - a[1]) * alpha,
      tx: 1,
      ty: 0,
      nx: 0,
      ny: 1,
      curvature: 0,
      halfWidth: trackDef.halfWidth,
    });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < UNIFORM_SAMPLES; i += 1) {
    const prev = samples[(i - 2 + UNIFORM_SAMPLES) % UNIFORM_SAMPLES];
    const curr = samples[i];
    const next = samples[(i + 2) % UNIFORM_SAMPLES];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.max(1e-6, Math.hypot(dx, dy));
    curr.tx = dx / len;
    curr.ty = dy / len;
    curr.nx = -curr.ty;
    curr.ny = curr.tx;
    if (curr.x < minX) minX = curr.x;
    if (curr.y < minY) minY = curr.y;
    if (curr.x > maxX) maxX = curr.x;
    if (curr.y > maxY) maxY = curr.y;
  }

  for (let i = 0; i < UNIFORM_SAMPLES; i += 1) {
    const prev = samples[(i - 4 + UNIFORM_SAMPLES) % UNIFORM_SAMPLES];
    const next = samples[(i + 4) % UNIFORM_SAMPLES];
    const cross = prev.tx * next.ty - prev.ty * next.tx;
    const stepDist = (8 / UNIFORM_SAMPLES) * totalLength;
    samples[i].curvature = cross / Math.max(1, stepDist);
  }

  // Place start line on the main south straight (nearest to [0, 460])
  let startIndex = 0;
  let bestDist = Infinity;
  for (let i = 0; i < UNIFORM_SAMPLES; i += 1) {
    const d = Math.hypot(samples[i].x - 0, samples[i].y - 460);
    if (d < bestDist) {
      bestDist = d;
      startIndex = i;
    }
  }

  // Rotate samples so index 0 is the start/finish line!
  const ordered = [];
  const ds = totalLength / UNIFORM_SAMPLES;
  for (let i = 0; i < UNIFORM_SAMPLES; i += 1) {
    const src = samples[(startIndex + i) % UNIFORM_SAMPLES];
    ordered.push({ ...src, s: i * ds, index: i });
  }

  // Detect major braking zones for corner markers (150m / 100m / 50m boards)
  const brakingBoards = [];
  let lastZoneIdx = -40;
  for (let i = 20; i < UNIFORM_SAMPLES - 12; i += 1) {
    if (Math.abs(ordered[i].curvature) > 0.0044 && i - lastZoneIdx > 32) {
      lastZoneIdx = i;
      const side = ordered[i].curvature > 0 ? -1 : 1;
      const offsets = [
        { back: 18, label: '150' },
        { back: 12, label: '100' },
        { back: 6, label: '50' },
      ];
      for (const off of offsets) {
        const idx = (i - off.back + UNIFORM_SAMPLES) % UNIFORM_SAMPLES;
        const pt = ordered[idx];
        brakingBoards.push({
          x: pt.x + pt.nx * side * (pt.halfWidth + 24),
          y: pt.y + pt.ny * side * (pt.halfWidth + 24),
          angle: Math.atan2(pt.ty, pt.tx),
          label: off.label,
        });
      }
    }
  }

  // Procedural scenery props placed safely clear of the road
  const rng = createTrackRng(trackDef.id.length * 9173 + 1337);
  const props = [];
  const bounds = {
    minX: minX - WORLD_PAD,
    minY: minY - WORLD_PAD,
    maxX: maxX + WORLD_PAD,
    maxY: maxY + WORLD_PAD,
    width: maxX - minX + WORLD_PAD * 2,
    height: maxY - minY + WORLD_PAD * 2,
  };

  for (let attempt = 0; attempt < 260; attempt += 1) {
    const px = bounds.minX + 60 + rng() * (bounds.width - 120);
    const py = bounds.minY + 60 + rng() * (bounds.height - 120);
    let nearest = Infinity;
    for (let i = 0; i < UNIFORM_SAMPLES; i += 3) {
      const d = Math.hypot(px - ordered[i].x, py - ordered[i].y);
      if (d < nearest) nearest = d;
    }
    if (nearest > trackDef.halfWidth + 68 && nearest < trackDef.halfWidth + 320) {
      props.push({
        x: px,
        y: py,
        radius: 16 + rng() * 20,
        variant: rng(),
        angle: rng() * Math.PI * 2,
      });
    }
  }

  // Grandstands beside the start/finish straight
  const grandstands = [];
  for (const offset of [-130, 120]) {
    const idx = (offset < 0 ? UNIFORM_SAMPLES - 14 : 12) % UNIFORM_SAMPLES;
    const pt = ordered[idx];
    grandstands.push({
      x: pt.x - pt.nx * (pt.halfWidth + 62),
      y: pt.y - pt.ny * (pt.halfWidth + 62),
      angle: Math.atan2(pt.ty, pt.tx),
      width: 170,
      depth: 44,
    });
  }

  return {
    ...trackDef,
    samples: ordered,
    totalLength,
    ds,
    bounds,
    brakingBoards,
    props,
    grandstands,
  };
}

export function projectToTrack(track, x, y, hintIndex = -1) {
  const samples = track.samples;
  const count = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex >= 0 && hintIndex < count) {
    for (let delta = -26; delta <= 26; delta += 1) {
      const idx = (hintIndex + delta + count) % count;
      const dx = x - samples[idx].x;
      const dy = y - samples[idx].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
    if (bestDistSq > 260 * 260) {
      bestDistSq = Infinity;
    }
  }

  if (bestDistSq === Infinity) {
    for (let i = 0; i < count; i += 1) {
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
  }

  const s = samples[bestIdx];
  const dx = x - s.x;
  const dy = y - s.y;
  const along = dx * s.tx + dy * s.ty;
  const lateral = dx * s.nx + dy * s.ny;
  let arcS = s.s + along;
  if (arcS < 0) arcS += track.totalLength;
  if (arcS >= track.totalLength) arcS -= track.totalLength;

  return {
    index: bestIdx,
    s: arcS,
    progress: arcS / track.totalLength,
    lateral,
    tx: s.tx,
    ty: s.ty,
    nx: s.nx,
    ny: s.ny,
    curvature: s.curvature,
    halfWidth: s.halfWidth,
  };
}

export function sampleAtArc(track, arcS) {
  const len = track.totalLength;
  const wrapped = ((arcS % len) + len) % len;
  const fIdx = (wrapped / len) * track.samples.length;
  const i0 = Math.floor(fIdx) % track.samples.length;
  const i1 = (i0 + 1) % track.samples.length;
  const t = fIdx - Math.floor(fIdx);
  const a = track.samples[i0];
  const b = track.samples[i1];
  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const tLen = Math.max(1e-6, Math.hypot(tx, ty));
  return {
    index: i0,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx: tx / tLen,
    ty: ty / tLen,
    nx: -ty / tLen,
    ny: tx / tLen,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    halfWidth: a.halfWidth,
  };
}

function strokeClosedSpline(ctx, samples, offsetFn) {
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i += 1) {
    const pt = samples[i % samples.length];
    const off = offsetFn ? offsetFn(pt, i) : 0;
    const x = pt.x + pt.nx * off;
    const y = pt.y + pt.ny * off;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function bakeTrackLayers(track) {
  const { width, height, minX, minY } = track.bounds;
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = Math.ceil(width);
  baseCanvas.height = Math.ceil(height);
  const ctx = baseCanvas.getContext('2d');

  const skidCanvas = document.createElement('canvas');
  skidCanvas.width = baseCanvas.width;
  skidCanvas.height = baseCanvas.height;

  ctx.save();
  ctx.translate(-minX, -minY);

  // Terrain backdrop
  ctx.fillStyle = track.palette.ground;
  ctx.fillRect(minX, minY, width, height);

  // Subtle terrain contour bands / water bay
  if (track.theme === 'coast') {
    ctx.fillStyle = track.palette.water;
    ctx.beginPath();
    ctx.ellipse(980, -340, 440, 360, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = track.palette.sand;
    ctx.lineWidth = 28;
    ctx.stroke();
  } else if (track.theme === 'harbor') {
    ctx.fillStyle = track.palette.water;
    ctx.fillRect(minX, minY, width, 240);
    ctx.fillRect(minX + width - 250, minY, 250, height);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 8;
    ctx.strokeRect(minX + 18, minY + 240, width - 268, height - 258);
  } else {
    ctx.fillStyle = track.palette.groundAlt;
    for (let i = 0; i < 6; i += 1) {
      ctx.beginPath();
      ctx.ellipse(-700 + i * 290, -480 + (i % 2) * 860, 210, 130, 0.25 * i, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Outer runoff / gravel trap shoulder
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  strokeClosedSpline(ctx, track.samples);
  ctx.strokeStyle = track.palette.runoff;
  ctx.lineWidth = track.halfWidth * 2 + 44;
  ctx.stroke();

  // Outer safety barrier border
  strokeClosedSpline(ctx, track.samples);
  ctx.strokeStyle = track.palette.barrierB;
  ctx.lineWidth = track.halfWidth * 2 + 30;
  ctx.stroke();

  // Alternating barrier segments
  ctx.setLineDash([28, 28]);
  ctx.strokeStyle = track.palette.barrierA;
  ctx.lineWidth = track.halfWidth * 2 + 30;
  ctx.stroke();
  ctx.setLineDash([]);

  // Main asphalt road surface
  strokeClosedSpline(ctx, track.samples);
  ctx.strokeStyle = track.palette.asphalt;
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke();

  // Subtle inner racing groove darkening
  strokeClosedSpline(ctx, track.samples);
  ctx.strokeStyle = track.palette.asphaltStripe;
  ctx.lineWidth = track.halfWidth * 1.1;
  ctx.stroke();

  // Apex curbs on corners
  for (let i = 0; i < track.samples.length; i += 1) {
    const a = track.samples[i];
    const b = track.samples[(i + 1) % track.samples.length];
    if (Math.abs(a.curvature) < 0.0022) continue;
    const side = a.curvature > 0 ? 1 : -1;
    const off = side * (a.halfWidth - 6);
    ctx.strokeStyle = i % 2 === 0 ? track.palette.curbA : track.palette.curbB;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(a.x + a.nx * off, a.y + a.ny * off);
    ctx.lineTo(b.x + b.nx * off, b.y + b.ny * off);
    ctx.stroke();
  }

  // Edge track lines
  for (const edgeSide of [-1, 1]) {
    strokeClosedSpline(ctx, track.samples, (pt) => edgeSide * (pt.halfWidth - 3));
    ctx.strokeStyle = track.palette.line;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Subtle dashed centerline on straights
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.setLineDash([18, 26]);
  strokeClosedSpline(ctx, track.samples);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Pit lane apron near start/finish straight
  const pitA = track.samples[track.samples.length - 18];
  const pitB = track.samples[18];
  ctx.save();
  ctx.strokeStyle = '#3f4859';
  ctx.lineWidth = 28;
  ctx.beginPath();
  ctx.moveTo(pitA.x + pitA.nx * (pitA.halfWidth + 14), pitA.y + pitA.ny * (pitA.halfWidth + 14));
  ctx.lineTo(pitB.x + pitB.nx * (pitB.halfWidth + 14), pitB.y + pitB.ny * (pitB.halfWidth + 14));
  ctx.stroke();
  ctx.restore();

  // Checkered start/finish line + starting grid boxes
  const start = track.samples[0];
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(Math.atan2(start.ty, start.tx));

  const cols = 4;
  const rows = 12;
  const cellW = 7;
  const cellH = (start.halfWidth * 2 - 12) / rows;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(
        -cols * cellW * 0.5 + c * cellW,
        -(start.halfWidth - 6) + r * cellH,
        cellW,
        cellH + 0.5
      );
    }
  }

  // Grid slot markings behind the line
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 2.5;
  for (let slot = 0; slot < 6; slot += 1) {
    const gx = -56 - Math.floor(slot / 2) * 66 - (slot % 2) * 24;
    const gy = (slot % 2 === 0 ? -1 : 1) * 34;
    ctx.beginPath();
    ctx.moveTo(gx - 12, gy - 16);
    ctx.lineTo(gx + 14, gy - 16);
    ctx.lineTo(gx + 14, gy + 16);
    ctx.lineTo(gx - 12, gy + 16);
    ctx.stroke();
  }
  ctx.restore();

  // Grandstands
  for (const stand of track.grandstands) {
    ctx.save();
    ctx.translate(stand.x, stand.y);
    ctx.rotate(stand.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(-stand.width / 2 + 6, -stand.depth / 2 + 6, stand.width, stand.depth);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-stand.width / 2, -stand.depth / 2, stand.width, stand.depth);
    const tierColors = ['#e11d48', '#f59e0b', '#38bdf8', '#f8fafc'];
    for (let tier = 0; tier < 4; tier += 1) {
      ctx.fillStyle = tierColors[tier];
      ctx.fillRect(-stand.width / 2 + 8, -stand.depth / 2 + 5 + tier * 9, stand.width - 16, 5);
    }
    ctx.restore();
  }

  // Braking distance marker boards (150 / 100 / 50)
  for (const board of track.brakingBoards) {
    ctx.save();
    ctx.translate(board.x, board.y);
    const uprightAngle = Math.cos(board.angle) < 0 ? board.angle + Math.PI : board.angle;
    ctx.rotate(uprightAngle);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-14, -9, 28, 18);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-14, -9, 28, 18);
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(board.label, 0, 1);
    ctx.restore();
  }

  // Trackside scenery props (trees, boulders, shipping containers)
  for (const prop of track.props) {
    ctx.save();
    ctx.translate(prop.x, prop.y);
    ctx.rotate(prop.angle);
    if (track.theme === 'coast') {
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.beginPath();
      ctx.arc(5, 5, prop.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prop.variant > 0.5 ? '#15803d' : '#166534';
      ctx.beginPath();
      ctx.arc(0, 0, prop.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(-3, -3, prop.radius * 0.62, 0, Math.PI * 2);
      ctx.fill();
    } else if (track.theme === 'mesa') {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(5, 5, prop.radius * 1.1, prop.radius * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = prop.variant > 0.4 ? '#9a4f33' : '#57362b';
      ctx.beginPath();
      ctx.ellipse(0, 0, prop.radius * 1.1, prop.radius * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const w = prop.radius * 2.1;
      const h = prop.radius * 0.95;
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(-w / 2 + 5, -h / 2 + 5, w, h);
      ctx.fillStyle = prop.variant > 0.6 ? '#0e7490' : prop.variant > 0.3 ? '#be123c' : '#334155';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }

  ctx.restore();

  return { baseCanvas, skidCanvas };
}
