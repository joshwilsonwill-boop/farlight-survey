// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play,
// paused and game over.
//
// ?seed=N fixes the sector. ?shot=start|play|scan|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP, VIEW_H, VIEW_W } from './config.js';
import { createRandom } from './random.js';
import {
  buyUpgrade, createWorld, refuelAtBase, repairAtBase, resetWorld, snapshot,
  stepWorld, undock,
} from './world.js';
import {
  ACTION_BEACON, ACTION_CONFIRM, ACTION_DOCK, ACTION_PAUSE, ACTION_RESTART,
  createInput,
} from './input.js';
import {
  createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE,
} from './render.js';
import { autopilot, stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
// The drawing buffer is exactly the view size, so one canvas pixel is one
// screen pixel at the 1280x720 window the screenshots are taken in.
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const view = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

// Exposed for playtesting from the console: snapshot the state, or drive the
// autopilot forward a number of seconds without the live loop.
window.__game = {
  world,
  snapshot: () => snapshot(world),
  screen: () => currentScreen,
  start: () => startGame(),
  camera: () => view.camera(world),
  actions: { refuelAtBase, repairAtBase, buyUpgrade, undock },
  driveAuto(seconds) {
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i += 1) {
      stepWorld(world, STEP, autopilot(world));
      if (world.status !== 'playing') break;
    }
    view.draw(world, currentScreen, best);
    return snapshot(world);
  },
};

let currentScreen = SCREEN_TITLE;
let best = readBest();

function runShot(name) {
  const scene = stageShot(name, world);
  currentScreen = scene.screen;
  if (scene.screen === SCREEN_OVER) best = Math.max(best, snapshot(world).score);
  let painted = 0;
  function paint() {
    view.draw(world, scene.screen, best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    resetWorld(world);
    accumulator = 0;
    currentScreen = SCREEN_PLAY;
    announce('Playing. Survey every site before sol 8 ends.');
  }

  function endGame() {
    currentScreen = SCREEN_OVER;
    const finalScore = snapshot(world).score;
    if (finalScore > best) {
      best = finalScore;
      saveBest(best);
    }
    announce(`${world.outcome}. Score ${finalScore}. Best ${best}.`);
  }

  function handleClick(click) {
    if (!click) return;
    if (currentScreen === SCREEN_TITLE) {
      startGame();
      return;
    }
    if (currentScreen !== SCREEN_PLAY) return;
    // Base service buttons first.
    if (world.docked === 'meridian') {
      for (const button of view.renderer.buttons) {
        if (click.x >= button.x && click.x <= button.x + button.w && click.y >= button.y && click.y <= button.y + button.h) {
          if (!button.ok) return;
          if (button.id === 'refuel') refuelAtBase(world);
          else if (button.id === 'repair') repairAtBase(world);
          else buyUpgrade(world, button.id);
          return;
        }
      }
    }
    // Otherwise the click is a nav order: a site becomes the target, empty
    // space becomes a waypoint.
    const cam = view.camera(world);
    const wx = click.x + cam.x;
    const wy = click.y + cam.y;
    for (const site of world.sites) {
      if (!site.revealed) continue;
      if (Math.hypot(site.x - wx, site.y - wy) < site.r + 24) {
        world.targetId = site.id;
        world.waypoint = null;
        announce(`Course set for ${site.name}.`);
        return;
      }
    }
    world.targetId = null;
    world.waypoint = { x: wx, y: wy };
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && (currentScreen === SCREEN_TITLE || currentScreen === SCREEN_OVER)) {
      startGame();
    } else if (actions & ACTION_PAUSE && currentScreen === SCREEN_PLAY) {
      currentScreen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && currentScreen === SCREEN_PAUSED) {
      currentScreen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_RESTART && (currentScreen === SCREEN_OVER || currentScreen === SCREEN_PAUSED)) startGame();
    if (currentScreen === SCREEN_PLAY) {
      if (actions & ACTION_DOCK) pendingDock = true;
      if (actions & ACTION_BEACON) pendingBeacon = true;
    }
    handleClick(input.takeClick());
  }

  let pendingDock = false;
  let pendingBeacon = false;

  function step() {
    const dir = input.direction();
    const stepInput = {
      tx: dir.tx,
      ty: dir.ty,
      scan: input.scanHeld(),
      dock: pendingDock,
      beacon: pendingBeacon,
    };
    pendingDock = false;
    pendingBeacon = false;
    const events = stepWorld(world, STEP, stepInput);
    if (world.status !== 'playing') endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (currentScreen === SCREEN_TITLE) {
      // The title screen shows the sector at rest; the clock does not run
      // until launch, so the deadline is never eaten before the game starts.
      accumulator = 0;
    } else if (currentScreen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        step();
        accumulator -= STEP;
        if (currentScreen !== SCREEN_PLAY) break;
      }
    } else {
      accumulator = 0;
    }
    view.draw(world, currentScreen, best);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && currentScreen === SCREEN_PLAY) {
      currentScreen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Farlight Survey. Press Enter or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
