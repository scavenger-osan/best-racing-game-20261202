// 2D arcade-simulation vehicle dynamics: weight transfer, understeer when entering corners too hot,
// braking-early apex exit boost, handbrake drifting, slipstream drafting, and collision/lap handling.

import { projectToTrack } from './tracks.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function stepCarPhysics(car, track, dt, raceTime, particles, skidCtx, onEvent) {
  const prevX = car.x;
  const prevY = car.y;

  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  let forwardSpeed = car.vx * cos + car.vy * sin;
  let lateralSpeed = -car.vx * sin + car.vy * cos;

  const stats = car.stats;
  const speedRatio = clamp(Math.abs(forwardSpeed) / stats.topSpeed, 0, 1.25);

  // Track surface state from previous projection
  const offTrack = Math.abs(car.lateral) > track.halfWidth + 4;
  const onCurb = Math.abs(car.lateral) >= track.halfWidth - 13 && Math.abs(car.lateral) <= track.halfWidth + 4;
  car.offTrack = offTrack;
  car.onCurb = onCurb;

  // Steering authority drops slightly when diving too fast into a tight corner (rewards braking early!)
  const understeerPenalty = forwardSpeed > stats.topSpeed * 0.72 && !car.handbrakeInput ? 0.78 : 1.0;
  const steerFactor = clamp(Math.abs(forwardSpeed) / 75, 0.15, 1.0) * understeerPenalty;
  const reverseSign = forwardSpeed < -12 ? -1 : 1;
  const yawTarget = car.steerInput * stats.steerRate * steerFactor * reverseSign;
  car.angularVel += (yawTarget - car.angularVel) * Math.min(1, dt * 13);
  car.angle = wrapAngle(car.angle + car.angularVel * dt);
  car.steerVisual += (car.steerInput - car.steerVisual) * Math.min(1, dt * 15);

  // Boost multipliers: launch boost, slipstream drafting, clean apex exit
  if (car.launchBoostTimer > 0) car.launchBoostTimer = Math.max(0, car.launchBoostTimer - dt);
  if (car.apexTimer > 0) car.apexTimer = Math.max(0, car.apexTimer - dt);
  if (car.scrapeFlash > 0) car.scrapeFlash = Math.max(0, car.scrapeFlash - dt);

  const accelMult =
    (car.launchBoostTimer > 0 ? 1.24 : 1.0) *
    (car.apexTimer > 0 ? 1.1 : 1.0) *
    (car.isPlayer ? 1.0 : car.aiPace);
  const topSpeedMult =
    (car.drafting ? 1.07 : 1.0) *
    (car.apexTimer > 0 ? 1.04 : 1.0) *
    (car.launchBoostTimer > 0 ? 1.06 : 1.0) *
    (car.isPlayer ? 1.0 : car.aiPace) *
    (offTrack ? stats.offroadGrip : 1.0);

  const effectiveTop = stats.topSpeed * topSpeedMult;

  if (car.throttleInput > 0) {
    const torqueCurve = 1.18 - 0.52 * clamp(forwardSpeed / effectiveTop, 0, 1);
    forwardSpeed += car.throttleInput * stats.accel * torqueCurve * accelMult * dt;
  }

  if (car.brakeInput > 0) {
    if (forwardSpeed > 18) {
      forwardSpeed -= car.brakeInput * stats.brakePower * dt;
    } else {
      forwardSpeed -= car.brakeInput * stats.accel * 0.48 * dt;
      forwardSpeed = Math.max(forwardSpeed, -145);
    }
  }

  // Rolling drag and aero drag
  const drag = offTrack ? 1.45 - stats.offroadGrip * 0.55 : 0.36;
  forwardSpeed *= Math.max(0, 1 - drag * dt);
  if (forwardSpeed > effectiveTop) {
    forwardSpeed += (effectiveTop - forwardSpeed) * Math.min(1, dt * 3.5);
  }

  // Lateral tire friction (handbrake & high cornering load trigger controllable drift)
  const baseGrip = car.handbrakeInput ? stats.driftGrip : stats.lateralGrip;
  const surfaceGrip = offTrack ? baseGrip * 0.62 : baseGrip;
  lateralSpeed *= Math.exp(-surfaceGrip * dt);

  const newCos = Math.cos(car.angle);
  const newSin = Math.sin(car.angle);
  car.vx = forwardSpeed * newCos - lateralSpeed * newSin;
  car.vy = forwardSpeed * newSin + lateralSpeed * newCos;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Slip & drift detection
  const slip = Math.abs(lateralSpeed);
  car.slipAngle = Math.atan2(lateralSpeed, Math.max(30, Math.abs(forwardSpeed)));
  car.drifting = car.speed > 130 && (slip > 52 || (car.handbrakeInput && Math.abs(car.steerInput) > 0.2));

  // Gearbox & RPM simulation for HUD & Audio
  const spdFrac = clamp(car.speed / stats.topSpeed, 0, 1.08);
  const gearCount = 6;
  const gearFloat = spdFrac * gearCount;
  car.gear = clamp(Math.floor(gearFloat) + 1, 1, gearCount);
  const inGearFrac = gearFloat - Math.floor(gearFloat);
  car.rpm = clamp(0.24 + inGearFrac * 0.68 + car.throttleInput * 0.08, 0.16, 1.0);

  // Project back onto circuit spline
  const proj = projectToTrack(track, car.x, car.y, car.trackIndex);
  const prevProgress = proj.s / track.totalLength;
  const oldProgress = car.arcS / track.totalLength;

  // Checkpoints (quarters of track) to prevent shortcutting and ensure real lap completion.
  // A car starting behind the start line begins with maxCheckpoint === -1 so crossing the
  // start line on lap 1 starts Lap 1 cleanly instead of counting a fake 0.5s lap.
  if (oldProgress > 0.85 && prevProgress < 0.15 && car.maxCheckpoint === -1) {
    car.maxCheckpoint = 0;
    car.lapStartTime = raceTime;
  } else if (prevProgress > 0.18 && prevProgress < 0.42 && car.maxCheckpoint === 0) {
    car.maxCheckpoint = 1;
  } else if (prevProgress > 0.42 && prevProgress < 0.68 && car.maxCheckpoint === 1) {
    car.maxCheckpoint = 2;
  } else if (prevProgress > 0.68 && prevProgress < 0.92 && car.maxCheckpoint === 2) {
    car.maxCheckpoint = 3;
  }

  // Lap finish line crossing
  if (oldProgress > 0.85 && prevProgress < 0.15 && car.maxCheckpoint === 3 && !car.finished) {
    const lapTime = raceTime - car.lapStartTime;
    car.lastLapTime = lapTime;
    if (lapTime < car.bestLapTime) car.bestLapTime = lapTime;
    car.lapStartTime = raceTime;
    car.maxCheckpoint = 0;

    if (car.lap >= track.laps) {
      car.finished = true;
      car.finishTime = raceTime;
      if (onEvent) onEvent('finish', car);
      if (particles && car.isPlayer) particles.emitConfetti(car.x, car.y, 44);
    } else {
      car.lap += 1;
      if (onEvent) onEvent('lap', car);
    }
  }

  car.trackIndex = proj.index;
  car.arcS = proj.s;
  car.lateral = proj.lateral;
  const lapBase = car.maxCheckpoint === -1 ? -1 : car.lap - 1;
  car.totalProgress = car.finished ? track.laps : lapBase + prevProgress;

  // Reward clean apex cornering (hitting inside curb smoothly at cornering speed without braking hard late)
  const insideSide = proj.curvature > 0 ? 1 : -1;
  const nearInsideApex =
    Math.abs(proj.curvature) > 0.0028 &&
    proj.lateral * insideSide > track.halfWidth * 0.36 &&
    proj.lateral * insideSide < track.halfWidth * 0.96 &&
    car.speed > 190 &&
    car.speed < stats.topSpeed * 0.84 &&
    car.brakeInput < 0.25 &&
    car.apexTimer === 0;
  if (nearInsideApex) {
    car.apexTimer = 0.72;
    if (car.isPlayer && onEvent) onEvent('apex', car);
  }

  // Barrier collision along outer boundary
  const barrierLimit = track.halfWidth + 20;
  if (Math.abs(proj.lateral) > barrierLimit) {
    const sign = proj.lateral > 0 ? 1 : -1;
    const pen = Math.abs(proj.lateral) - barrierLimit;
    car.x -= proj.nx * sign * pen;
    car.y -= proj.ny * sign * pen;
    car.lateral = sign * barrierLimit;

    const vn = car.vx * proj.nx + car.vy * proj.ny;
    if (vn * sign > 0) {
      car.vx -= proj.nx * vn * 1.32;
      car.vy -= proj.ny * vn * 1.32;
      car.vx *= 0.86;
      car.vy *= 0.86;
      if (Math.abs(vn) > 55) {
        car.scrapeFlash = 0.28;
        if (particles) {
          particles.emitSparks(
            car.x + proj.nx * sign * (car.width * 0.45),
            car.y + proj.ny * sign * (car.width * 0.45),
            -proj.nx * sign,
            -proj.ny * sign,
            9
          );
        }
        if (onEvent && car.isPlayer) onEvent('scrape', car, Math.abs(vn));
      }
    }
  }

  // Tire skid marks, drift smoke, gravel dust, and exhaust visuals
  if (particles && (car.drifting || (car.brakeInput > 0.4 && car.speed > 175))) {
    const rearOff = -car.length * 0.38;
    const trackHalf = car.width * 0.36;
    for (const side of [-1, 1]) {
      const wx1 = prevX + cos * rearOff - sin * trackHalf * side;
      const wy1 = prevY + sin * rearOff + cos * trackHalf * side;
      const wx2 = car.x + newCos * rearOff - newSin * trackHalf * side;
      const wy2 = car.y + newSin * rearOff + newCos * trackHalf * side;
      particles.paintSkid(skidCtx, track.bounds, wx1, wy1, wx2, wy2, car.drifting ? 0.36 : 0.24, 3.2);
      if (Math.random() < (car.drifting ? 0.55 : 0.25)) {
        particles.emitSmoke(wx2, wy2, -car.vx * 0.08, -car.vy * 0.08, offTrack ? '#d6b68c' : '#e2e8f0');
      }
    }
  } else if (particles && offTrack && car.speed > 110 && Math.random() < 0.35) {
    particles.emitSmoke(
      car.x - newCos * car.length * 0.4,
      car.y - newSin * car.length * 0.4,
      -car.vx * 0.1,
      -car.vy * 0.1,
      '#c2956b'
    );
  }

  if (particles && (car.launchBoostTimer > 0 || car.apexTimer > 0.35) && Math.random() < 0.45) {
    particles.emitExhaust(
      car.x - newCos * (car.length * 0.52),
      car.y - newSin * (car.length * 0.52),
      -newCos * 95,
      -newSin * 95,
      true
    );
  }
}

export function resolveCarCollisions(cars, particles, onPlayerBump) {
  for (let i = 0; i < cars.length; i += 1) {
    const a = cars[i];
    const ra = (a.width + a.length) * 0.27;
    for (let j = i + 1; j < cars.length; j += 1) {
      const b = cars[j];
      const rb = (b.width + b.length) * 0.27;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = ra + rb;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist || distSq < 1e-4) continue;

      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      const totalMass = a.stats.mass + b.stats.mass;
      const shareA = b.stats.mass / totalMass;
      const shareB = a.stats.mass / totalMass;

      a.x -= nx * overlap * shareA;
      a.y -= ny * overlap * shareA;
      b.x += nx * overlap * shareB;
      b.y += ny * overlap * shareB;

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const relN = rvx * nx + rvy * ny;
      if (relN < 0) {
        const restitution = 0.42;
        const jImp = (-(1 + restitution) * relN) / (1 / a.stats.mass + 1 / b.stats.mass);
        a.vx -= (jImp / a.stats.mass) * nx;
        a.vy -= (jImp / a.stats.mass) * ny;
        b.vx += (jImp / b.stats.mass) * nx;
        b.vy += (jImp / b.stats.mass) * ny;

        if (Math.abs(relN) > 45) {
          a.scrapeFlash = 0.22;
          b.scrapeFlash = 0.22;
          if (particles) {
            particles.emitSparks((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, -ny, nx, 7);
          }
          if (onPlayerBump && (a.isPlayer || b.isPlayer)) {
            onPlayerBump(Math.abs(relN));
          }
        }
      }
    }
  }
}

export function updateSlipstreamDrafting(cars, track) {
  for (let i = 0; i < cars.length; i += 1) {
    const car = cars[i];
    car.drafting = false;
    if (car.speed < 210 || car.finished) continue;
    for (let j = 0; j < cars.length; j += 1) {
      if (i === j) continue;
      const lead = cars[j];
      let ds = lead.arcS - car.arcS;
      if (ds < 0) ds += track.totalLength;
      if (ds > 22 && ds < 155 && Math.abs(lead.lateral - car.lateral) < 26) {
        car.drafting = true;
        break;
      }
    }
  }
}
