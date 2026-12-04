// Screenshot scenes behind ?shot=start|play|scan|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot (fly to the nearest unscanned site, scan it, land to haul,
// refuel at base when the tank runs low), so every frame is what a real game
// looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import {
  buyUpgrade, refuelAtBase, repairAtBase, resetWorld, scannedCount, siteById,
  stepWorld, surveyableCount,
} from './world.js';
import { shipSpeed } from './ship.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 45;
const SCAN_LIMIT_SECONDS = 150;
const END_LIMIT_SECONDS = 400;
const SAMPLE = 1 / 30;
const SHIP_MAX_SPEED = 300;

// Desired velocity toward a point, slowing as it arrives, then the thrust
// direction that closes the gap between current and desired velocity.
function steerInput(world, tx, ty) {
  const ship = world.ship;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 8) return { tx: 0, ty: 0 };
  const desiredSpeed = Math.min(SHIP_MAX_SPEED, dist * 0.6);
  const dvx = (dx / dist) * desiredSpeed - ship.vx;
  const dvy = (dy / dist) * desiredSpeed - ship.vy;
  const mag = Math.hypot(dvx, dvy);
  if (mag < 40) return { tx: 0, ty: 0 };
  return { tx: dvx / mag, ty: dvy / mag };
}

function nearestSite(world, predicate) {
  let best = null;
  let bestD = Infinity;
  for (const site of world.sites) {
    if (!site.revealed || !predicate(site)) continue;
    const d = Math.hypot(site.x - world.ship.x, site.y - world.ship.y);
    if (d < bestD) {
      best = site;
      bestD = d;
    }
  }
  return best;
}

function nearDock(world, site) {
  const d = Math.hypot(site.x - world.ship.x, site.y - world.ship.y) - site.r;
  return d < 34 && shipSpeed(world.ship) < 55;
}

// One autopilot decision per step. Returns the input object stepWorld expects.
export function autopilot(world) {
  const input = { tx: 0, ty: 0, scan: false, dock: false, beacon: false };
  const ship = world.ship;

  // Docked: do the base business, then leave.
  if (world.docked) {
    if (world.docked === 'meridian') {
      if (!world.upgrades.tank && world.salvage >= 25) buyUpgrade(world, 'tank');
      if (!world.upgrades.scanner && world.salvage >= 30) buyUpgrade(world, 'scanner');
      if (world.hull < 60 && world.salvage >= 10) repairAtBase(world);
      if (world.fuel < world.maxFuel - 10 && world.salvage >= 10) refuelAtBase(world);
    }
    input.dock = true;
    return input;
  }

  const home = siteById(world, 'meridian');
  const scanGoal = nearestSite(world, (s) => !s.scanned && s.kind !== 'home');
  const haulGoal = nearestSite(world, (s) => s.scanned && !s.harvested && s.kind !== 'home');
  // Fly the nearer job: a haul close by beats a scan far away, so the run
  // interleaves scanning and landing instead of saving every landing for last.
  let goal = null;
  let goalKind = null;
  if (scanGoal && haulGoal) {
    const ds = Math.hypot(scanGoal.x - ship.x, scanGoal.y - ship.y);
    const dh = Math.hypot(haulGoal.x - ship.x, haulGoal.y - ship.y);
    if (dh < ds * 0.7) {
      goal = haulGoal;
      goalKind = 'haul';
    } else {
      goal = scanGoal;
      goalKind = 'scan';
    }
  } else if (scanGoal) {
    goal = scanGoal;
    goalKind = 'scan';
  } else if (haulGoal) {
    goal = haulGoal;
    goalKind = 'haul';
  }
  world.targetId = goal ? goal.id : null;
  world.waypoint = null;

  // Fuel check: if the tank cannot cover the trip plus a reserve, go home.
  if (goal && goal.id !== 'meridian') {
    const d = Math.hypot(goal.x - ship.x, goal.y - ship.y);
    const need = d * 0.008 + 25;
    if (world.fuel < need && home) {
      const homeD = Math.hypot(home.x - ship.x, home.y - ship.y);
      if (homeD > 120) {
        return { ...steerInput(world, home.x, home.y - home.r - 30), scan: false, dock: nearDock(world, home), beacon: false };
      }
    }
  }
  if (world.fuel < 12 && !world.beaconUsed && world.salvage >= 30) input.beacon = true;

  if (!goal) {
    // Everything surveyed and hauled: head home and wait for the win.
    if (home) {
      return { ...steerInput(world, home.x, home.y - home.r - 30), scan: false, dock: nearDock(world, home), beacon: false };
    }
    return input;
  }

  const dist = Math.hypot(goal.x - ship.x, goal.y - ship.y) - goal.r;
  const speed = shipSpeed(ship);

  // In scan range of an unscanned site: brake and hold the scan.
  if (goalKind === 'scan' && dist < 280 && dist > -10) {
    if (speed > 40) {
      const mag = Math.hypot(ship.vx, ship.vy);
      return { tx: -ship.vx / mag, ty: -ship.vy / mag, scan: false, dock: false, beacon: false };
    }
    return { tx: 0, ty: 0, scan: true, dock: false, beacon: false };
  }
  // Close and slow: dock and haul.
  if (dist < 34 && speed < 55) {
    input.dock = true;
    return input;
  }
  // Otherwise fly to a point just off the site so the approach stays clean
  // and the ship arrives inside docking range.
  const aimX = goal.x;
  const aimY = goal.y - goal.r - 20;
  return { ...steerInput(world, aimX, aimY), scan: false, dock: false, beacon: false };
}

/**
 * Set `world` to the named scene (start, play, scan or end; any other name is
 * start) and return the screen to draw over it.
 */
export function stageShot(name, world) {
  resetWorld(world);
  const idle = { tx: 0, ty: 0, scan: false, dock: false, beacon: false };
  if (name !== 'play' && name !== 'scan' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      stepWorld(world, STEP, idle);
    }
    return { screen: SCREEN_TITLE };
  }
  if (name === 'scan') {
    const scansBefore = world.stats.scans;
    let done = false;
    for (let index = 0; index < SCAN_LIMIT_SECONDS / SAMPLE; index += 1) {
      stepWorld(world, SAMPLE, autopilot(world));
      if (world.status !== 'playing') break;
      if (world.stats.scans > scansBefore) {
        done = true;
        break;
      }
    }
    // A few more steps so the discovery banner is up and the particles show.
    if (done) {
      for (let index = 0; index < 15; index += 1) {
        stepWorld(world, SAMPLE, idle);
      }
    }
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    for (let index = 0; index < END_LIMIT_SECONDS / SAMPLE; index += 1) {
      stepWorld(world, SAMPLE, autopilot(world));
      if (world.status !== 'playing') break;
    }
    return { screen: world.status === 'playing' ? SCREEN_PLAY : SCREEN_OVER };
  }
  for (let index = 0; index < PLAY_SECONDS / SAMPLE; index += 1) {
    stepWorld(world, SAMPLE, autopilot(world));
    if (world.status !== 'playing') break;
  }
  return { screen: world.status === 'playing' ? SCREEN_PLAY : SCREEN_OVER };
}

export function shotSummary(world) {
  return {
    scanned: scannedCount(world),
    surveyable: surveyableCount(world),
    status: world.status,
  };
}
