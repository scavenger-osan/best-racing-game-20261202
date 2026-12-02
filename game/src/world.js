// Race state coordinator: grid formation, 5-light start countdown with launch boost,
// fixed-step race simulation, live standings, and circuit layer caching.

import { CAR_CATALOG, RIVAL_ROSTER, createCarEntity } from './cars.js';
import { TRACK_LIST, bakeTrackLayers, buildCircuit, sampleAtArc } from './tracks.js';
import { resolveCarCollisions, stepCarPhysics, updateSlipstreamDrafting } from './physics.js';
import { updateAiDriver } from './ai.js';
import { createParticleSystem } from './particles.js';

export function createWorld(callbacks = {}) {
  const trackCache = new Map();
  const particles = createParticleSystem();

  const world = {
    selectedCarIndex: 0,
    selectedTrackIndex: 0,
    track: null,
    layers: null,
    skidCtx: null,
    cars: [],
    player: null,
    standings: [],
    particles,
    raceTime: 0,
    countdownTimer: 0,
    countdownLights: 0,
    countdownGoTimer: 0,
    calloutText: '',
    calloutTimer: 0,
  };

  function ensureTrack(index) {
    const idx = ((index % TRACK_LIST.length) + TRACK_LIST.length) % TRACK_LIST.length;
    world.selectedTrackIndex = idx;
    const def = TRACK_LIST[idx];
    if (!trackCache.has(def.id)) {
      const circuit = buildCircuit(def);
      const layers = bakeTrackLayers(circuit);
      trackCache.set(def.id, { circuit, layers });
    }
    const cached = trackCache.get(def.id);
    world.track = cached.circuit;
    world.layers = cached.layers;
    world.skidCtx = cached.layers.skidCanvas.getContext('2d');
  }

  function showCallout(text, duration = 1.6) {
    world.calloutText = text;
    world.calloutTimer = duration;
  }

  function clearSkids() {
    if (world.skidCtx) {
      world.skidCtx.clearRect(0, 0, world.layers.skidCanvas.width, world.layers.skidCanvas.height);
    }
  }

  function setupGrid(isTitleAttract = false) {
    ensureTrack(world.selectedTrackIndex);
    clearSkids();
    particles.clear();

    const playerSpec = CAR_CATALOG[world.selectedCarIndex];
    const cars = [];

    for (let i = 0; i < RIVAL_ROSTER.length; i += 1) {
      const rival = RIVAL_ROSTER[i];
      const spec = CAR_CATALOG.find((c) => c.silhouette === rival.silhouette) ?? CAR_CATALOG[i % CAR_CATALOG.length];
      cars.push(
        createCarEntity(spec, {
          id: `rival-${i}`,
          name: rival.name,
          number: rival.number,
          isPlayer: false,
          silhouette: rival.silhouette,
          primary: rival.primary,
          secondary: rival.secondary,
          aiPace: rival.pace,
        })
      );
    }

    const player = createCarEntity(playerSpec, {
      id: 'player',
      name: playerSpec.name,
      number: '01',
      isPlayer: true,
    });
    cars.push(player);

    // Position cars on staggered 2x3 grid behind start line (player in P6 slot at back-right)
    const track = world.track;
    for (let slot = 0; slot < cars.length; slot += 1) {
      const car = cars[slot];
      const arcOffset = isTitleAttract ? slot * 95 : -56 - Math.floor(slot / 2) * 66 - (slot % 2) * 24;
      const latOffset = isTitleAttract ? (slot % 2 === 0 ? -24 : 24) : (slot % 2 === 0 ? -34 : 34);
      const arc = ((arcOffset % track.totalLength) + track.totalLength) % track.totalLength;
      const pt = sampleAtArc(track, arc);
      car.x = pt.x + pt.nx * latOffset;
      car.y = pt.y + pt.ny * latOffset;
      car.angle = Math.atan2(pt.ty, pt.tx);
      car.vx = isTitleAttract ? pt.tx * 290 : 0;
      car.vy = isTitleAttract ? pt.ty * 290 : 0;
      car.speed = isTitleAttract ? 290 : 0;
      car.trackIndex = pt.index;
      car.arcS = arc;
      car.lateral = latOffset;
      car.lap = 1;
      car.maxCheckpoint = arcOffset < 0 ? -1 : 0;
      car.totalProgress = arcOffset < 0 ? arcOffset / track.totalLength : arc / track.totalLength;
      car.aiLaneOffset = (slot % 2 === 0 ? -1 : 1) * 20;
    }

    world.cars = cars;
    world.player = player;
    world.standings = [...cars];
    world.raceTime = 0;
    world.countdownTimer = 0;
    world.countdownLights = 1;
    world.countdownGoTimer = 0;
    world.calloutText = '';
    world.calloutTimer = 0;
  }

  function sortStandings() {
    world.standings = [...world.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.totalProgress - a.totalProgress;
    });
  }

  function handlePhysicsEvent(event, car, magnitude = 0) {
    if (event === 'apex') {
      showCallout('CLEAN APEX +EXIT', 1.2);
      if (callbacks.onBoost) callbacks.onBoost();
    } else if (event === 'scrape') {
      if (callbacks.onScrape) callbacks.onScrape(magnitude);
    } else if (event === 'lap') {
      if (car.isPlayer) {
        const finalLap = car.lap === world.track.laps;
        showCallout(finalLap ? 'FINAL LAP!' : `LAP ${car.lap}/${world.track.laps}`, 1.8);
        if (callbacks.onLap) callbacks.onLap(false);
      }
    } else if (event === 'finish') {
      if (car.isPlayer) {
        if (callbacks.onLap) callbacks.onLap(true);
        if (callbacks.onPlayerFinish) callbacks.onPlayerFinish();
      }
    }
  }

  function stepCountdown(dt, driveInput) {
    world.countdownTimer += dt;
    const prevLights = world.countdownLights;
    world.countdownLights = Math.min(5, 1 + Math.floor(world.countdownTimer / 0.52));
    if (world.countdownLights > prevLights && callbacks.onLight) {
      callbacks.onLight(false);
    }

    // Player can rev engine during countdown for launch boost timing
    const p = world.player;
    p.throttleInput = driveInput.throttle;
    p.rpm = Math.max(0.18, Math.min(0.96, p.rpm + (driveInput.throttle ? dt * 1.4 : -dt * 1.8)));

    if (world.countdownTimer >= 2.85) {
      world.countdownGoTimer = 1.1;
      if (driveInput.throttle > 0 && p.rpm > 0.58) {
        p.launchBoostTimer = 1.05;
        showCallout('PERFECT LAUNCH!', 1.5);
        if (callbacks.onBoost) callbacks.onBoost();
      } else {
        showCallout('LIGHTS OUT — GO!', 1.2);
      }
      if (callbacks.onLight) callbacks.onLight(true);
      return true; // transition to racing
    }
    return false;
  }

  function stepSimulation(dt, driveInput, isTitleAttract = false) {
    world.raceTime += dt;
    if (world.countdownGoTimer > 0) world.countdownGoTimer = Math.max(0, world.countdownGoTimer - dt);
    if (world.calloutTimer > 0) world.calloutTimer = Math.max(0, world.calloutTimer - dt);

    if (isTitleAttract) {
      updateAiDriver(world.player, world.cars, null, world.track, dt);
    } else if (!world.player.finished) {
      world.player.throttleInput = driveInput.throttle;
      world.player.brakeInput = driveInput.brake;
      world.player.steerInput = driveInput.steer;
      world.player.handbrakeInput = driveInput.handbrake;
    } else {
      updateAiDriver(world.player, world.cars, null, world.track, dt);
    }

    for (const car of world.cars) {
      if (!car.isPlayer) {
        updateAiDriver(car, world.cars, isTitleAttract ? null : world.player, world.track, dt);
      }
    }

    updateSlipstreamDrafting(world.cars, world.track);

    for (const car of world.cars) {
      stepCarPhysics(
        car,
        world.track,
        dt,
        world.raceTime,
        particles,
        world.skidCtx,
        isTitleAttract ? null : handlePhysicsEvent
      );
    }

    resolveCarCollisions(world.cars, particles, (mag) => {
      if (!isTitleAttract && callbacks.onScrape) callbacks.onScrape(mag);
    });

    particles.step(dt);
    sortStandings();
  }

  ensureTrack(0);
  setupGrid(true);

  return {
    world,
    ensureTrack,
    setupGrid,
    stepCountdown,
    stepSimulation,
    showCallout,
  };
}
