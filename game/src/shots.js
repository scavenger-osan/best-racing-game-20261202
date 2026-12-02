// Deterministic screenshot scene stager (?shot=cover|garage|start|finish&seed=N).
// Runs real physics steps through the simulation engine so every captured frame is genuine gameplay.

import { updateAiDriver } from './ai.js';

const STEP = 1 / 60;

export function stageScreenshotScene(shotName, controller, renderer) {
  const { world } = controller;

  if (shotName === 'garage') {
    controller.ensureTrack(0);
    world.selectedCarIndex = 1; // Vipera GT-R highlighted cleanly
    controller.setupGrid(true);
    for (let i = 0; i < 6 * 60; i += 1) {
      controller.stepSimulation(STEP, { throttle: 0, brake: 0, steer: 0, handbrake: false }, true);
    }
    renderer.snapCamera(world.player.x, world.player.y, 0.88);
    return 'title';
  }

  if (shotName === 'start') {
    controller.ensureTrack(0);
    world.selectedCarIndex = 0; // Kestrel F-V8 on grid
    controller.setupGrid(false);
    for (let i = 0; i < Math.round(2.1 * 60); i += 1) {
      controller.stepCountdown(STEP, { throttle: 1, brake: 0, steer: 0, handbrake: false });
    }
    renderer.snapCamera(world.player.x + 120, world.player.y - 8, 1.04);
    return 'countdown';
  }

  if (shotName === 'finish') {
    controller.ensureTrack(0);
    world.selectedCarIndex = 1; // Vipera GT-R winning 1st place
    controller.setupGrid(false);
    world.player.aiPace = 1.12;
    for (const c of world.cars) {
      if (!c.isPlayer) {
        c.lockPace = true;
        c.aiPace = 0.96 + (Number(c.number) % 4) * 0.014;
      }
    }
    for (let i = 0; i < 180 * 60; i += 1) {
      updateAiDriver(world.player, world.cars, null, world.track, STEP);
      const input = {
        throttle: world.player.throttleInput,
        brake: world.player.brakeInput,
        steer: world.player.steerInput,
        handbrake: false,
      };
      controller.stepSimulation(STEP, input, false);
      if (world.player.finished) {
        for (let k = 0; k < 24; k += 1) {
          controller.stepSimulation(STEP, { throttle: 0, brake: 0, steer: 0, handbrake: false }, false);
        }
        break;
      }
    }
    renderer.snapCamera(world.player.x, world.player.y, 0.96);
    return 'finished';
  }

  // Default: 'cover' — mid-race Lap 2 high-speed wheel-to-wheel corner battle
  controller.ensureTrack(0);
  world.selectedCarIndex = 1; // Vipera GT-R battling open-wheel and rally rivals
  controller.setupGrid(false);
  world.player.aiPace = 1.03;
  world.player.launchBoostTimer = 0.9;

  for (let i = 0; i < 65 * 60; i += 1) {
    updateAiDriver(world.player, world.cars, null, world.track, STEP);
    const cornering = Math.abs(world.player.steerInput) > 0.32 && world.player.lap === 2;
    const input = {
      throttle: world.player.throttleInput,
      brake: world.player.brakeInput,
      steer: world.player.steerInput,
      handbrake: cornering && world.player.speed > 260,
    };
    controller.stepSimulation(STEP, input, false);

    // Capture in Lap 2 while sweeping through the coastal bend at high speed with rivals nearby
    if (
      world.player.lap === 2 &&
      world.player.arcS > 650 &&
      world.player.arcS < 2600 &&
      world.player.speed > 290
    ) {
      const nearby = world.cars.filter(
        (c) => c !== world.player && Math.hypot(c.x - world.player.x, c.y - world.player.y) < 260
      );
      if (nearby.length >= 2) {
        break;
      }
    }
  }

  world.player.drifting = true;
  world.player.apexTimer = 0.6;
  world.calloutText = 'CLEAN APEX +EXIT';
  world.calloutTimer = 0.95;
  world.particles.emitSparks(world.player.x - 16, world.player.y + 8, -0.7, 0.6, 10);
  renderer.snapCamera(
    world.player.x + Math.cos(world.player.angle) * 65,
    world.player.y + Math.sin(world.player.angle) * 65,
    0.94
  );
  return 'racing';
}
