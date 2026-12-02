// Car specifications, AI rival roster, and distinct silhouette vector rendering with
// wheel turn angles, brake lights, headlights, drop shadows, and damage/scrape flash.

export const CAR_CATALOG = [
  {
    id: 'kestrel-fv8',
    name: 'Kestrel F-V8',
    classLabel: 'Open-Wheel Formula',
    silhouette: 'formula',
    length: 44,
    width: 22,
    primary: '#0ea5e9',
    secondary: '#a3e635',
    number: '01',
    stats: {
      topSpeed: 382,       // ~304 km/h display
      accel: 275,
      brakePower: 430,
      steerRate: 3.25,
      lateralGrip: 9.4,
      driftGrip: 4.4,
      offroadGrip: 0.54,
      mass: 0.92,
      displayTopKmh: 304,
      bars: { speed: 78, accel: 88, grip: 96, drift: 70 },
    },
  },
  {
    id: 'vipera-gtr',
    name: 'Vipera GT-R',
    classLabel: 'Endurance GT Coupe',
    silhouette: 'gt',
    length: 46,
    width: 23,
    primary: '#f43f5e',
    secondary: '#fef3c7',
    number: '01',
    stats: {
      topSpeed: 416,       // ~332 km/h display
      accel: 255,
      brakePower: 375,
      steerRate: 2.8,
      lateralGrip: 8.0,
      driftGrip: 3.8,
      offroadGrip: 0.64,
      mass: 1.08,
      displayTopKmh: 332,
      bars: { speed: 98, accel: 82, grip: 80, drift: 84 },
    },
  },
  {
    id: 'bramble-rs4',
    name: 'Bramble RS-4',
    classLabel: 'Widebody Rally-Cross',
    silhouette: 'rally',
    length: 40,
    width: 25,
    primary: '#f59e0b',
    secondary: '#1e293b',
    number: '01',
    stats: {
      topSpeed: 394,       // ~314 km/h display
      accel: 305,
      brakePower: 410,
      steerRate: 3.1,
      lateralGrip: 8.4,
      driftGrip: 3.3,
      offroadGrip: 0.88,
      mass: 1.02,
      displayTopKmh: 314,
      bars: { speed: 84, accel: 95, grip: 86, drift: 96 },
    },
  },
];

export const RIVAL_ROSTER = [
  { name: 'M. Vance', number: '12', silhouette: 'gt', primary: '#e2e8f0', secondary: '#0284c7', pace: 1.012 },
  { name: 'K. Takahashi', number: '07', silhouette: 'formula', primary: '#fb923c', secondary: '#18181b', pace: 1.004 },
  { name: 'L. Moreau', number: '23', silhouette: 'rally', primary: '#10b981', secondary: '#ecfdf5', pace: 0.996 },
  { name: 'S. Lindqvist', number: '88', silhouette: 'gt', primary: '#a855f7', secondary: '#fde047', pace: 0.988 },
  { name: 'R. Delgado', number: '44', silhouette: 'formula', primary: '#38bdf8', secondary: '#f43f5e', pace: 0.980 },
];

export function createCarEntity(spec, options) {
  return {
    id: options.id,
    name: options.name,
    number: options.number ?? spec.number,
    isPlayer: Boolean(options.isPlayer),
    silhouette: options.silhouette ?? spec.silhouette,
    primary: options.primary ?? spec.primary,
    secondary: options.secondary ?? spec.secondary,
    length: spec.length,
    width: spec.width,
    stats: spec.stats,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    angularVel: 0,
    steerVisual: 0,
    throttleInput: 0,
    brakeInput: 0,
    steerInput: 0,
    handbrakeInput: false,
    speed: 0,
    rpm: 0.18,
    gear: 1,
    drifting: false,
    slipAngle: 0,
    onCurb: false,
    offTrack: false,
    drafting: false,
    apexTimer: 0,
    launchBoostTimer: 0,
    scrapeFlash: 0,
    trackIndex: 0,
    arcS: 0,
    lateral: 0,
    lap: 1,
    maxCheckpoint: 0,
    totalProgress: 0,
    finished: false,
    finishTime: 0,
    lapStartTime: 0,
    lastLapTime: 0,
    bestLapTime: Infinity,
    aiPace: options.aiPace ?? 1.0,
    aiLaneOffset: options.aiLaneOffset ?? 0,
    aiLaneTimer: 0,
  };
}

function drawWheel(ctx, x, y, w, h, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = '#475569';
  ctx.fillRect(-w / 4, -h / 3, w / 2, (h * 2) / 3);
  ctx.restore();
}

export function renderCar(ctx, car, ambientDark = 0) {
  const halfL = car.length * 0.5;
  const halfW = car.width * 0.5;
  const steer = car.steerVisual * 0.42;

  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);

  // Headlight cones in twilight mode
  if (ambientDark > 0.05) {
    const beam = ctx.createLinearGradient(halfL, 0, halfL + 175, 0);
    beam.addColorStop(0, 'rgba(224, 242, 254, 0.36)');
    beam.addColorStop(1, 'rgba(224, 242, 254, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(halfL - 2, -halfW * 0.65);
    ctx.lineTo(halfL + 175, -halfW * 2.5);
    ctx.lineTo(halfL + 175, halfW * 2.5);
    ctx.lineTo(halfL - 2, halfW * 0.65);
    ctx.closePath();
    ctx.fill();
  }

  // Ground drop shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  ctx.ellipse(-2, 4, halfL + 3, halfW + 2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (car.silhouette === 'formula') {
    // Wishbone suspension arms
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(halfL * 0.45, -halfW - 2);
    ctx.lineTo(halfL * 0.45, halfW + 2);
    ctx.moveTo(-halfL * 0.62, -halfW - 2);
    ctx.lineTo(-halfL * 0.62, halfW + 2);
    ctx.stroke();

    // Exposed open wheels
    drawWheel(ctx, halfL * 0.48, -halfW - 2, 9, 5, steer);
    drawWheel(ctx, halfL * 0.48, halfW + 2, 9, 5, steer);
    drawWheel(ctx, -halfL * 0.62, -halfW - 2, 10, 6, 0);
    drawWheel(ctx, -halfL * 0.62, halfW + 2, 10, 6, 0);

    // Sculpted needle nose + sidepods
    ctx.fillStyle = car.primary;
    ctx.beginPath();
    ctx.moveTo(halfL + 3, 0);
    ctx.lineTo(halfL * 0.45, -4);
    ctx.lineTo(halfL * 0.1, -halfW * 0.8);
    ctx.lineTo(-halfL * 0.72, -halfW * 0.72);
    ctx.lineTo(-halfL * 0.86, -4);
    ctx.lineTo(-halfL * 0.86, 4);
    ctx.lineTo(-halfL * 0.72, halfW * 0.72);
    ctx.lineTo(halfL * 0.1, halfW * 0.8);
    ctx.lineTo(halfL * 0.45, 4);
    ctx.closePath();
    ctx.fill();

    // Front multi-plane wing
    ctx.fillStyle = car.secondary;
    ctx.fillRect(halfL - 2, -halfW - 2, 5, car.width + 4);

    // Sidepod vents
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-4, -halfW * 0.65, 11, 3);
    ctx.fillRect(-4, halfW * 0.65 - 3, 11, 3);

    // Open cockpit & helmet
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(-2, 0, 7, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car.secondary;
    ctx.beginPath();
    ctx.arc(-2, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Rear wing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-halfL - 2, -halfW - 1, 6, car.width + 2);
    ctx.fillStyle = car.secondary;
    ctx.fillRect(-halfL - 1, -halfW - 1, 2.5, car.width + 2);
  } else if (car.silhouette === 'rally') {
    // Rally wheels tucked inside widebody arches
    drawWheel(ctx, halfL * 0.56, -halfW + 1, 9, 4.5, steer);
    drawWheel(ctx, halfL * 0.56, halfW - 1, 9, 4.5, steer);
    drawWheel(ctx, -halfL * 0.56, -halfW + 1, 9, 4.5, 0);
    drawWheel(ctx, -halfL * 0.56, halfW - 1, 9, 4.5, 0);

    // Boxy widebody chassis
    ctx.fillStyle = car.primary;
    ctx.beginPath();
    ctx.roundRect(-halfL, -halfW, car.length, car.width, 5);
    ctx.fill();

    // Flared wheel arches
    ctx.fillStyle = car.secondary;
    ctx.fillRect(halfL * 0.34, -halfW - 1.5, 11, 3);
    ctx.fillRect(halfL * 0.34, halfW - 1.5, 11, 3);
    ctx.fillRect(-halfL * 0.74, -halfW - 1.5, 11, 3);
    ctx.fillRect(-halfL * 0.74, halfW - 1.5, 11, 3);

    // Hood contrast & quad rally lamp pod
    ctx.fillStyle = car.secondary;
    ctx.fillRect(halfL * 0.25, -halfW * 0.62, halfL * 0.6, car.width * 0.62);
    ctx.fillStyle = '#fef08a';
    for (const ly of [-5, -1.8, 1.8, 5]) {
      ctx.beginPath();
      ctx.arc(halfL - 1, ly, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Windshield + cabin + roof scoop
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-halfL * 0.45, -halfW * 0.74, halfL * 0.82, car.width * 0.74, 3);
    ctx.fill();
    ctx.fillStyle = car.primary;
    ctx.fillRect(-halfL * 0.32, -halfW * 0.58, halfL * 0.48, car.width * 0.58);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-1, -3, 6, 6);

    // Chunky rear roof spoiler
    ctx.fillStyle = car.secondary;
    ctx.fillRect(-halfL - 1, -halfW * 0.88, 6, car.width * 0.88);
  } else {
    // Sleek Endurance GT Coupe
    drawWheel(ctx, halfL * 0.58, -halfW + 1, 9, 4.5, steer);
    drawWheel(ctx, halfL * 0.58, halfW - 1, 9, 4.5, steer);
    drawWheel(ctx, -halfL * 0.56, -halfW + 1, 9.5, 4.5, 0);
    drawWheel(ctx, -halfL * 0.56, halfW - 1, 9.5, 4.5, 0);

    // Front aerodynamic splitter
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(halfL + 3, -halfW * 0.72);
    ctx.lineTo(halfL + 4, 0);
    ctx.lineTo(halfL + 3, halfW * 0.72);
    ctx.lineTo(halfL - 3, halfW * 0.92);
    ctx.lineTo(halfL - 3, -halfW * 0.92);
    ctx.closePath();
    ctx.fill();

    // Sculpted GT body
    ctx.fillStyle = car.primary;
    ctx.beginPath();
    ctx.roundRect(-halfL, -halfW, car.length, car.width, [6, 9, 9, 6]);
    ctx.fill();

    // Twin racing stripes
    ctx.fillStyle = car.secondary;
    ctx.fillRect(-halfL + 2, -4.2, car.length - 4, 2.8);
    ctx.fillRect(-halfL + 2, 1.4, car.length - 4, 2.8);

    // Teardrop glasshouse canopy
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(-2, 0, halfL * 0.44, halfW * 0.64, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = car.primary;
    ctx.beginPath();
    ctx.ellipse(-4, 0, halfL * 0.24, halfW * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Swan-neck GT rear wing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-halfL - 2, -halfW * 0.96, 5.5, car.width * 0.96);
    ctx.fillStyle = car.secondary;
    ctx.fillRect(-halfL - 1.5, -halfW * 0.96, 2, car.width * 0.96);
  }

  // Headlight accents
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(halfL - 2, -halfW * 0.68, 2.5, 4);
  ctx.fillRect(halfL - 2, halfW * 0.68 - 4, 2.5, 4);

  // Glowing brake tail lights (clearly visible when braking or drifting!)
  const braking = car.brakeInput > 0.15;
  ctx.fillStyle = braking ? '#ff1e42' : '#7f1d1d';
  ctx.fillRect(-halfL, -halfW * 0.72, 2.6, 4.5);
  ctx.fillRect(-halfL, halfW * 0.72 - 4.5, 2.6, 4.5);

  if (braking) {
    ctx.save();
    ctx.globalAlpha = 0.48;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(-halfL - 1, -halfW * 0.56, 7, 0, Math.PI * 2);
    ctx.arc(-halfL - 1, halfW * 0.56, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Scrape impact flash
  if (car.scrapeFlash > 0) {
    ctx.fillStyle = `rgba(253, 224, 71, ${Math.min(0.65, car.scrapeFlash * 2)})`;
    ctx.beginPath();
    ctx.roundRect(-halfL, -halfW, car.length, car.width, 5);
    ctx.fill();
  }

  ctx.restore();
}
