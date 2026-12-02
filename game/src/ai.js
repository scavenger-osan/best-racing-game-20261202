// AI race drivers: curvature-based corner braking, apex line selection, collision-free
// lateral overtaking, and subtle pack cohesion so races remain competitive across all laps.

import { sampleAtArc } from './tracks.js';

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function updateAiDriver(car, allCars, player, track, dt) {
  if (car.finished) {
    car.throttleInput = 0;
    car.brakeInput = 0.4;
    car.steerInput = 0;
    car.handbrakeInput = false;
    return;
  }

  // Subtle pack cohesion against player so races stay close and exciting
  if (player && !player.finished && !car.lockPace) {
    const gapLaps = car.totalProgress - player.totalProgress;
    if (gapLaps < -0.09) car.aiPace = Math.min(1.035, car.aiPace + dt * 0.12);
    else if (gapLaps > 0.08) car.aiPace = Math.max(0.92, car.aiPace - dt * 0.14);
  }

  car.aiLaneTimer -= dt;
  if (car.aiLaneTimer <= 0) {
    car.aiLaneTimer = 0.18 + Math.random() * 0.18;
    // Check if another car is blocking ahead or side-by-side
    let blocked = false;
    let blockSide = 0;
    for (const other of allCars) {
      if (other === car) continue;
      let ds = other.arcS - car.arcS;
      if (ds < -track.totalLength * 0.5) ds += track.totalLength;
      if (ds > -10 && ds < 135 && Math.abs(other.lateral - car.lateral) < 38) {
        blocked = true;
        blockSide = other.lateral >= car.lateral ? -1 : 1;
        break;
      }
    }
    if (blocked) {
      car.aiLaneOffset = blockSide * (track.halfWidth * 0.58);
    } else {
      const ahead = sampleAtArc(track, car.arcS + 145);
      if (Math.abs(ahead.curvature) > 0.0024) {
        const hashBias = ((car.number.charCodeAt(0) % 3) - 1) * 12;
        car.aiLaneOffset = (ahead.curvature > 0 ? 1 : -1) * (track.halfWidth * 0.40) + hashBias;
      } else {
        const hashLane = ((car.number.charCodeAt(0) % 5) - 2) * 14;
        car.aiLaneOffset += (hashLane - car.aiLaneOffset) * 0.35;
      }
    }
  }

  const lookDist = Math.max(58, Math.min(130, car.speed * 0.32));
  const targetPt = sampleAtArc(track, car.arcS + lookDist);
  const tx = targetPt.x + targetPt.nx * car.aiLaneOffset;
  const ty = targetPt.y + targetPt.ny * car.aiLaneOffset;

  const desiredAngle = Math.atan2(ty - car.y, tx - car.x);
  const angleErr = wrapAngle(desiredAngle - car.angle);
  car.steerInput = Math.max(-1, Math.min(1, angleErr * 2.6));

  // Scan upcoming curvature for realistic early braking
  let maxCurv = 0;
  for (const dist of [55, 110, 175, 240]) {
    const s = sampleAtArc(track, car.arcS + dist);
    const c = Math.abs(s.curvature);
    if (c > maxCurv) maxCurv = c;
  }

  const targetSpeed =
    maxCurv > 0.0046
      ? car.stats.topSpeed * 0.62
      : maxCurv > 0.0026
      ? car.stats.topSpeed * 0.80
      : car.stats.topSpeed * 1.03;

  if (car.speed > targetSpeed + 22) {
    car.throttleInput = 0;
    car.brakeInput = Math.min(1, (car.speed - targetSpeed) / 110);
  } else {
    car.throttleInput = 1;
    car.brakeInput = 0;
  }
  car.handbrakeInput = false;
}
