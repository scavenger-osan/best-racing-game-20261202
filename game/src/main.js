// Boot entrypoint and fixed-timestep main loop coordinating title/garage, start countdown,
// active racing, pause, finish screen, Web Audio, and Playwright screenshot mode.

import { CAR_CATALOG } from './cars.js';
import { TRACK_LIST } from './tracks.js';
import { createInputHandler } from './input.js';
import { createAudioEngine } from './audio.js';
import { createRenderer } from './renderer.js';
import { createWorld } from './world.js';
import { HUD_RECTS } from './hud.js';
import { stageScreenshotScene } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const input = createInputHandler(canvas);
const audio = createAudioEngine();
const renderer = createRenderer(canvas);

let screen = 'title';

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

const controller = createWorld({
  onLight: (go) => audio.playLightBeep(go),
  onBoost: () => audio.playBoost(),
  onScrape: (mag) => {
    audio.playScrape();
    renderer.addShake(Math.min(10, 3 + mag * 0.03));
  },
  onLap: (isFinish) => audio.playLap(isFinish),
  onPlayerFinish: () => {
    screen = 'finished';
    const rank = controller.world.standings.indexOf(controller.world.player) + 1;
    announce(`Checkered flag! Finished P${rank}.`);
  },
});

function hitRect(pt, rect) {
  return pt.x >= rect.x && pt.x <= rect.x + rect.w && pt.y >= rect.y && pt.y <= rect.y + rect.h;
}

function beginRace() {
  audio.unlock();
  controller.setupGrid(false);
  const p = controller.world.player;
  renderer.snapCamera(p.x + 120, p.y, 1.05);
  screen = 'countdown';
  announce(`Starting race on ${controller.world.track.name}.`);
}

function returnToGarage() {
  controller.setupGrid(true);
  screen = 'title';
  announce('Garage and circuit selection.');
}

function handleActions() {
  const presses = input.consumeKeyPresses();
  const click = input.consumeClick();
  const { world } = controller;

  if (click) {
    audio.unlock();
    if (screen === 'racing' || screen === 'countdown') {
      if (hitRect(click, HUD_RECTS.muteBtn)) {
        audio.setMuted(!audio.isMuted());
      }
    } else if (screen === 'title') {
      for (const rect of HUD_RECTS.cars) {
        if (hitRect(click, rect)) world.selectedCarIndex = rect.index;
      }
      for (const rect of HUD_RECTS.tracks) {
        if (hitRect(click, rect)) {
          controller.ensureTrack(rect.index);
          controller.setupGrid(true);
        }
      }
      if (hitRect(click, HUD_RECTS.startBtn)) beginRace();
    } else if (screen === 'finished') {
      if (hitRect(click, HUD_RECTS.replayBtn)) beginRace();
      else if (hitRect(click, HUD_RECTS.garageBtn)) returnToGarage();
    }
  }

  for (const code of presses) {
    audio.unlock();
    if (code === 'KeyM') {
      audio.setMuted(!audio.isMuted());
    } else if (screen === 'title') {
      if (code === 'Digit1') world.selectedCarIndex = 0;
      else if (code === 'Digit2') world.selectedCarIndex = 1;
      else if (code === 'Digit3') world.selectedCarIndex = 2;
      else if (code === 'KeyQ' || code === 'ArrowLeft' || code === 'KeyA') {
        controller.ensureTrack((world.selectedTrackIndex + TRACK_LIST.length - 1) % TRACK_LIST.length);
        controller.setupGrid(true);
      } else if (code === 'KeyE' || code === 'ArrowRight' || code === 'KeyD') {
        controller.ensureTrack((world.selectedTrackIndex + 1) % TRACK_LIST.length);
        controller.setupGrid(true);
      } else if (code === 'Space' || code === 'Enter') {
        beginRace();
      }
    } else if (screen === 'racing' || screen === 'countdown') {
      if (code === 'KeyP' || code === 'Escape') {
        screen = 'paused';
        announce('Paused.');
      } else if (code === 'KeyR') {
        beginRace();
      }
    } else if (screen === 'paused') {
      if (code === 'KeyP' || code === 'Escape' || code === 'Space') {
        screen = 'racing';
        announce('Resumed.');
      } else if (code === 'KeyR') {
        beginRace();
      } else if (code === 'KeyG') {
        returnToGarage();
      }
    } else if (screen === 'finished') {
      if (code === 'Space' || code === 'Enter' || code === 'KeyR') {
        beginRace();
      } else if (code === 'KeyG') {
        returnToGarage();
      }
    }
  }
}

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');

if (shotParam) {
  screen = stageScreenshotScene(shotParam, controller, renderer);
  let frames = 0;
  function renderShotFrame() {
    renderer.draw(controller.world, screen, audio.isMuted());
    frames += 1;
    if (frames < 2) requestAnimationFrame(renderShotFrame);
    else window.__shotReady = true;
  }
  requestAnimationFrame(renderShotFrame);
} else {
  let accumulator = 0;
  let lastTime = performance.now();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'racing') {
      screen = 'paused';
      announce('Paused.');
    }
  });

  announce('Solara Apex ready. Choose your car and circuit.');

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(MAX_FRAME, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += elapsed;

    handleActions();
    const drive = input.readDrive();

    while (accumulator >= STEP) {
      if (screen === 'title') {
        controller.stepSimulation(STEP, drive, true);
        renderer.updateCamera(controller.world, screen, STEP);
      } else if (screen === 'countdown') {
        const go = controller.stepCountdown(STEP, drive);
        renderer.updateCamera(controller.world, screen, STEP);
        if (go) screen = 'racing';
      } else if (screen === 'racing' || screen === 'finished') {
        controller.stepSimulation(STEP, drive, false);
        renderer.updateCamera(controller.world, screen, STEP);
      }
      accumulator -= STEP;
    }

    const p = controller.world.player;
    audio.updateEngine(
      p.rpm,
      p.throttleInput,
      p.drifting ? 1 : 0,
      screen === 'countdown' || screen === 'racing'
    );

    renderer.draw(controller.world, screen, audio.isMuted());
  }

  requestAnimationFrame(frame);
}
