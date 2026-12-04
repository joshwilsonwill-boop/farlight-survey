// The sector, its sites, and the rules of the survey: fuel, hull, salvage,
// survey points, the sol clock, scanning, docking, upgrades, and the win and
// loss conditions. The world knows nothing about the canvas; render.js draws it.
import {
  BEACON_COST, BEACON_FUEL, DEADLINE_SOL, DOCK_MAX_SPEED, DOCK_RANGE,
  EVENT_BEACON, EVENT_DOCKED, EVENT_HARVEST, EVENT_HAZARD, EVENT_LOST,
  EVENT_LOW_FUEL, EVENT_NONE, EVENT_REVEAL, EVENT_SCAN_DONE, EVENT_WON,
  FUEL_DOCK_COST, FUEL_REFUEL_AMOUNT, FUEL_REFUEL_PRICE, FUEL_SCAN_COST,
  FUEL_START, FUEL_THRUST_DRAIN, HULL_START, SCAN_RANGE, SCAN_RANGE_UPGRADED,
  SCAN_SECONDS, SOL_SECONDS, UPGRADE_PLATING_COST, UPGRADE_PLATING_REPAIR,
  UPGRADE_SCANNER_COST, UPGRADE_TANK_BONUS, UPGRADE_TANK_COST, WORLD_H,
  WORLD_W,
} from './config.js';
import { clampToWorld, createShip, distanceTo, shipSpeed, stepShip } from './ship.js';

// Every site in the Lantern Reach. Kinds decide what a scan is worth, what a
// landing yields, and what it costs. Names and fiction are original.
const SITE_DEFS = [
  { id: 'meridian', name: 'Meridian Prime', kind: 'home', x: 520, y: 1600, r: 64, survey: 0, salvage: 0, hazard: 0, blurb: 'Home port. Port Meridian refuels and repairs here.' },
  { id: 'vost', name: 'Vost', kind: 'barren', x: 940, y: 880, r: 42, survey: 6, salvage: 12, hazard: 0, blurb: 'Cracked plains, old mining cuts. Easy salvage, thin science.' },
  { id: 'pell', name: 'Pell', kind: 'ice', x: 1290, y: 2140, r: 46, survey: 8, salvage: 18, hazard: 0, blurb: 'A frozen ocean under a white crust. Water ice, worth hauling.' },
  { id: 'korvane', name: 'Korvane', kind: 'storm', x: 1720, y: 720, r: 54, survey: 10, salvage: 25, hazard: 14, blurb: 'A storm world. Landing strips the hull, but the wrecks pay well.' },
  { id: 'tessell', name: 'Tessell', kind: 'garden', x: 1920, y: 1820, r: 58, survey: 15, salvage: 10, hazard: 0, blurb: 'Green belts and slow rivers. The survey board wants this one.' },
  { id: 'emberfall', name: 'Emberfall', kind: 'relic', x: 2320, y: 2520, r: 48, survey: 12, salvage: 30, hazard: 0, blurb: 'Glass ruins in a dead sea. Someone built here, long ago.' },
  { id: 'mire', name: 'Mire', kind: 'derelict', x: 2620, y: 1120, r: 50, survey: 8, salvage: 40, hazard: 4, blurb: 'A freighter graveyard in low orbit. Rich pickings, sharp edges.' },
  { id: 'halcyon', name: 'Halcyon Deep', kind: 'gas', x: 3120, y: 620, r: 78, survey: 10, salvage: 15, hazard: 0, blurb: 'A banded giant. Scoop the upper clouds, mind the winds.' },
  { id: 'aurel', name: 'Aurel', kind: 'anomaly', x: 3320, y: 1920, r: 44, survey: 14, salvage: 20, hazard: 0, blurb: 'A signal with no source. It points further out, to the north.' },
  { id: 'nix', name: 'Nix Hollow', kind: 'vent', x: 3620, y: 2620, r: 46, survey: 8, salvage: 0, hazard: 0, blurb: 'A vent in the hollow moon breathes fuel vapor. Land and fill the tanks.' },
  { id: 'caldera', name: 'Caldera', kind: 'storm', x: 3920, y: 1320, r: 56, survey: 10, salvage: 25, hazard: 14, blurb: 'Volcanoes under a black sky. The ash hides good metal.' },
  { id: 'ivo', name: 'Ivo', kind: 'garden', x: 4120, y: 2240, r: 60, survey: 15, salvage: 10, hazard: 0, blurb: 'The far garden. Reaching it proves the route is real.' },
  { id: 'choir', name: 'The Hollow Choir', kind: 'hidden', x: 4160, y: 420, r: 46, survey: 20, salvage: 50, hazard: 0, hidden: true, blurb: 'A ring of silent stones, humming one low note. The find of the survey.' },
];

const KIND_COLORS = {
  home: '#7fd4a8', barren: '#b09a7a', ice: '#9fd8e8', storm: '#e08a5a',
  garden: '#8fd47a', relic: '#d8c06a', derelict: '#b8a8c8', gas: '#e8b06a',
  anomaly: '#e88ad8', hidden: '#c8a8ff', vent: '#7ad4c8',
};

export function kindColor(kind) {
  return KIND_COLORS[kind] ?? '#c8c8c8';
}

export function createWorld(random) {
  const world = {
    random,
    ship: createShip(520, 1480),
    sites: [],
    stars: [],
    nebulae: [],
    log: [],
    time: 0,
    fuel: FUEL_START,
    maxFuel: FUEL_START,
    hull: HULL_START,
    maxHull: HULL_START,
    salvage: 0,
    survey: 0,
    status: 'playing',
    outcome: '',
    scan: null,
    docked: null,
    targetId: null,
    waypoint: null,
    banner: null,
    beaconUsed: false,
    upgrades: { tank: false, scanner: false, plating: false },
    stats: { scanned: 0, harvested: 0, distance: 0, scans: 0 },
    lowFuelWarned: false,
    particles: [],
  };
  buildSector(world);
  return world;
}

function buildSector(world) {
  const random = world.random;
  for (const def of SITE_DEFS) {
    const site = { ...def, scanned: false, harvested: false, revealed: !def.hidden };
    site.features = [];
    const count = site.kind === 'gas' ? 7 : random.int(3, 6);
    for (let i = 0; i < count; i += 1) {
      site.features.push({
        a: random.range(0, Math.PI * 2),
        d: random.range(0.15, 0.8) * site.r,
        r: random.range(3, Math.max(4, site.r * 0.16)),
        shade: random.range(-0.25, 0.25),
      });
    }
    site.bands = site.kind === 'gas' || site.kind === 'storm' ? random.int(4, 6) : 0;
    site.ring = site.kind === 'gas' || site.kind === 'hidden';
    world.sites.push(site);
  }
  for (let layer = 0; layer < 3; layer += 1) {
    for (let i = 0; i < 130; i += 1) {
      world.stars.push({
        x: random.range(0, WORLD_W), y: random.range(0, WORLD_H),
        r: random.range(0.6, 1.6 + layer * 0.5),
        tw: random.range(0, Math.PI * 2),
        layer,
      });
    }
  }
  const nebulaColors = ['#2a3a6a', '#4a2a5a', '#1a4a4a', '#5a3a2a'];
  for (let i = 0; i < 9; i += 1) {
    world.nebulae.push({
      x: random.range(200, WORLD_W - 200), y: random.range(200, WORLD_H - 200),
      r: random.range(260, 520), color: nebulaColors[i % nebulaColors.length],
    });
  }
  world.log.push({ sol: 1, text: 'Departed Port Meridian. Survey the Reach before sol 8 ends.' });
  world.log.push({ sol: 1, text: 'Orders: scan every charted site. Land to haul salvage. Mind fuel.' });
}

export function siteById(world, id) {
  return world.sites.find((s) => s.id === id) ?? null;
}

export function visibleSites(world) {
  return world.sites.filter((s) => s.revealed);
}

export function scanRange(world) {
  return world.upgrades.scanner ? SCAN_RANGE_UPGRADED : SCAN_RANGE;
}

export function solNow(world) {
  return Math.min(DEADLINE_SOL, 1 + Math.floor(world.time / SOL_SECONDS));
}

export function timeLeft(world) {
  return Math.max(0, DEADLINE_SOL * SOL_SECONDS - world.time);
}

export function scannedCount(world) {
  return world.sites.filter((s) => s.scanned && s.kind !== 'home').length;
}

export function surveyableCount(world) {
  return world.sites.filter((s) => s.revealed && s.kind !== 'home').length;
}

export function addLog(world, text) {
  world.log.unshift({ sol: solNow(world), text });
  if (world.log.length > 40) world.log.length = 40;
}

export function setBanner(world, title, text) {
  world.banner = { title, text, t: 0, life: 4 };
}

function burst(world, x, y, color, n) {
  for (let i = 0; i < n; i += 1) {
    const a = world.random.range(0, Math.PI * 2);
    const sp = world.random.range(40, 160);
    world.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: world.random.range(0.5, 1.2), max: 1.2, color, r: world.random.range(1.5, 3.5) });
  }
}

export function resetWorld(world) {
  const fresh = createWorld(world.random);
  for (const key of Object.keys(fresh)) world[key] = fresh[key];
  world.random = fresh.random;
}

// One fixed step of the survey. Input: {tx, ty, scan, dock, beacon}.
// Returns a bitmask of events for the main loop.
export function stepWorld(world, dt, input) {
  if (world.status !== 'playing') return EVENT_NONE;
  let events = EVENT_NONE;
  world.time += dt;
  const ship = world.ship;
  const prevX = ship.x;
  const prevY = ship.y;
  const speed = world.docked
    ? stepShip(ship, dt, 0, 0, world.fuel)
    : stepShip(ship, dt, input.tx, input.ty, world.fuel);
  clampToWorld(ship, WORLD_W, WORLD_H);
  world.stats.distance += Math.hypot(ship.x - prevX, ship.y - prevY);

  if (ship.thrusting && world.fuel > 0) {
    world.fuel = Math.max(0, world.fuel - FUEL_THRUST_DRAIN * dt);
    if (world.fuel < 20 && !world.lowFuelWarned) {
      world.lowFuelWarned = true;
      events |= EVENT_LOW_FUEL;
      addLog(world, 'Fuel low. Head for Port Meridian or a vent site.');
    }
    if (world.random.chance(dt * 20)) {
      world.particles.push({
        x: ship.x - Math.cos(ship.angle) * 16, y: ship.y - Math.sin(ship.angle) * 16,
        vx: -Math.cos(ship.angle) * 60 + world.random.range(-20, 20),
        vy: -Math.sin(ship.angle) * 60 + world.random.range(-20, 20),
        life: 0.5, max: 0.5, color: '#ffb347', r: 2,
      });
    }
  }
  if (world.fuel <= 0) world.lowFuelWarned = true;

  // Docked ships stay put at their site.
  if (world.docked) {
    const site = siteById(world, world.docked);
    if (site) {
      ship.x = site.x;
      ship.y = site.y - site.r - 24;
      ship.vx = 0;
      ship.vy = 0;
    }
  }

  // Scanning: hold E near an unscanned site to run the scan channel.
  if (input.scan && !world.docked) {
    const site = nearestScannable(world);
    if (site) {
      if (!world.scan || world.scan.siteId !== site.id) {
        world.scan = { siteId: site.id, progress: 0 };
      }
      world.scan.progress += dt / SCAN_SECONDS;
      if (world.scan.progress >= 1) {
        events |= finishScan(world, site);
        world.scan = null;
      }
    } else {
      world.scan = null;
    }
  } else {
    world.scan = null;
  }

  // Docking: F near a site, slow, with fuel to spare.
  if (input.dock) {
    if (world.docked) {
      undock(world);
    } else {
      const site = nearestDockable(world);
      if (site) {
        events |= dockAt(world, site);
      }
    }
  }

  // Emergency beacon: one use, costs salvage, buys fuel.
  if (input.beacon && !world.beaconUsed && world.salvage >= BEACON_COST && world.fuel < 30) {
    world.beaconUsed = true;
    world.salvage -= BEACON_COST;
    world.fuel = Math.min(world.maxFuel, world.fuel + BEACON_FUEL);
    events |= EVENT_BEACON;
    addLog(world, `Distress beacon fired. A hauler drops ${BEACON_FUEL} fuel, minus ${BEACON_COST} salvage.`);
    setBanner(world, 'BEACON ANSWERED', 'A passing hauler drops a fuel pod. One use only.');
  }

  if (world.banner) {
    world.banner.t += dt;
    if (world.banner.t > world.banner.life) world.banner = null;
  }
  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const p = world.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) world.particles.splice(i, 1);
  }

  // Loss checks: hull gone, stranded, or the clock ran out.
  if (world.hull <= 0) {
    world.status = 'lost';
    world.outcome = 'SHIP LOST';
    world.banner = null;
    addLog(world, 'Hull failure. The Lantern goes dark over the Reach.');
    return events | EVENT_LOST;
  }
  if (world.fuel <= 0 && speed < 12 && !world.docked) {
    const home = siteById(world, 'meridian');
    if (!home || distanceTo(ship, home.x, home.y) > 500) {
      world.status = 'lost';
      world.outcome = 'STRANDED';
      world.banner = null;
      addLog(world, 'Out of fuel, out of reach. The survey ends adrift.');
      return events | EVENT_LOST;
    }
  }
  if (world.time >= DEADLINE_SOL * SOL_SECONDS) {
    world.status = 'lost';
    world.outcome = 'OUT OF TIME';
    world.banner = null;
    addLog(world, 'Sol 8 ends. The survey window closes with sites uncharted.');
    return events | EVENT_LOST;
  }
  return events;
}

function nearestScannable(world) {
  let best = null;
  let bestD = Infinity;
  for (const site of world.sites) {
    if (!site.revealed || site.scanned || site.kind === 'home') continue;
    const d = distanceTo(world.ship, site.x, site.y) - site.r;
    if (d < scanRange(world) && d < bestD) {
      best = site;
      bestD = d;
    }
  }
  return best;
}

function nearestDockable(world) {
  let best = null;
  let bestD = Infinity;
  for (const site of world.sites) {
    if (!site.revealed) continue;
    const d = distanceTo(world.ship, site.x, site.y) - site.r;
    if (d < DOCK_RANGE && shipSpeed(world.ship) < DOCK_MAX_SPEED && d < bestD) {
      best = site;
      bestD = d;
    }
  }
  return best;
}

function finishScan(world, site) {
  site.scanned = true;
  world.survey += site.survey;
  world.stats.scanned += 1;
  world.stats.scans += 1;
  world.fuel = Math.max(0, world.fuel - FUEL_SCAN_COST);
  let events = EVENT_SCAN_DONE;
  burst(world, site.x, site.y, '#b5e61d', 18);
  addLog(world, `Scanned ${site.name}. ${site.blurb} Survey +${site.survey}.`);
  setBanner(world, `DISCOVERED: ${site.name.toUpperCase()}`, site.blurb);
  if (site.kind === 'anomaly') {
    const choir = siteById(world, 'choir');
    if (choir && !choir.revealed) {
      choir.revealed = true;
      events |= EVENT_REVEAL;
      addLog(world, 'The Aurel signal resolves: a new site is charted far north. The Hollow Choir.');
      setBanner(world, 'NEW SITE CHARTED', 'The Hollow Choir, far north. The richest find of the survey.');
    }
  }
  if (scannedCount(world) >= surveyableCount(world)) {
    world.status = 'won';
    world.outcome = 'SURVEY COMPLETE';
    world.banner = null;
    addLog(world, 'Every charted site surveyed. The Reach is mapped. Fly home a hero.');
    events |= EVENT_WON;
  }
  return events;
}

function dockAt(world, site) {
  world.docked = site.id;
  world.ship.vx = 0;
  world.ship.vy = 0;
  world.fuel = Math.max(0, world.fuel - FUEL_DOCK_COST);
  let events = EVENT_DOCKED;
  if (site.kind === 'home') {
    addLog(world, 'Docked at Port Meridian. Refuel, repair and upgrade here.');
    setBanner(world, 'PORT MERIDIAN', 'Docked. Refuel and upgrades are open.');
    return events;
  }
  if (!site.harvested) {
    site.harvested = true;
    world.salvage += site.salvage;
    world.stats.harvested += 1;
    let text = `Landed on ${site.name}. Salvage +${site.salvage}.`;
    if (site.kind === 'vent') {
      world.fuel = Math.min(world.maxFuel, world.fuel + 45);
      text = `Landed on ${site.name}. A fuel vent fills the tanks +45.`;
    }
    if (site.hazard > 0) {
      world.hull = Math.max(0, world.hull - site.hazard);
      text += ` Hull -${site.hazard} from the landing.`;
      events |= EVENT_HAZARD;
    }
    addLog(world, text);
    setBanner(world, `LANDED: ${site.name.toUpperCase()}`, text);
    burst(world, site.x, site.y, '#ffd76a', 22);
    events |= EVENT_HARVEST;
  } else {
    addLog(world, `Docked at ${site.name}. Nothing left to haul here.`);
  }
  return events;
}

export function undock(world) {
  const site = world.docked ? siteById(world, world.docked) : null;
  world.docked = null;
  if (site) {
    world.ship.y = site.y - site.r - 30;
    world.ship.vy = -30;
  }
}

export function refuelAtBase(world) {
  if (world.docked !== 'meridian') return false;
  if (world.salvage < FUEL_REFUEL_PRICE) return false;
  if (world.fuel >= world.maxFuel) return false;
  world.salvage -= FUEL_REFUEL_PRICE;
  world.fuel = Math.min(world.maxFuel, world.fuel + FUEL_REFUEL_AMOUNT);
  addLog(world, `Refuelled at Port Meridian: +${FUEL_REFUEL_AMOUNT} fuel for ${FUEL_REFUEL_PRICE} salvage.`);
  return true;
}

export function repairAtBase(world) {
  if (world.docked !== 'meridian') return false;
  if (world.hull >= world.maxHull) return false;
  const cost = 10;
  if (world.salvage < cost) return false;
  world.salvage -= cost;
  world.hull = world.maxHull;
  addLog(world, `Hull patched at Port Meridian for ${cost} salvage.`);
  return true;
}

export function buyUpgrade(world, which) {
  if (world.docked !== 'meridian') return false;
  if (which === 'tank' && !world.upgrades.tank && world.salvage >= UPGRADE_TANK_COST) {
    world.salvage -= UPGRADE_TANK_COST;
    world.upgrades.tank = true;
    world.maxFuel += UPGRADE_TANK_BONUS;
    world.fuel = Math.min(world.maxFuel, world.fuel + UPGRADE_TANK_BONUS);
    addLog(world, 'Fitted an extended tank. Max fuel +50.');
    return true;
  }
  if (which === 'scanner' && !world.upgrades.scanner && world.salvage >= UPGRADE_SCANNER_COST) {
    world.salvage -= UPGRADE_SCANNER_COST;
    world.upgrades.scanner = true;
    addLog(world, 'Fitted a long-range scanner. Scan range now 520.');
    return true;
  }
  if (which === 'plating' && !world.upgrades.plating && world.salvage >= UPGRADE_PLATING_COST) {
    world.salvage -= UPGRADE_PLATING_COST;
    world.upgrades.plating = true;
    world.maxHull += UPGRADE_PLATING_REPAIR;
    world.hull = world.maxHull;
    addLog(world, 'Fitted ablative plating. Max hull +40, hull restored.');
    return true;
  }
  return false;
}

export function score(world) {
  return world.survey + Math.floor(world.salvage / 2);
}

export function snapshot(world) {
  return {
    status: world.status,
    outcome: world.outcome,
    fuel: Math.round(world.fuel * 10) / 10,
    maxFuel: world.maxFuel,
    hull: Math.round(world.hull),
    salvage: world.salvage,
    survey: world.survey,
    score: score(world),
    sol: solNow(world),
    timeLeft: Math.round(timeLeft(world)),
    scanned: scannedCount(world),
    surveyable: surveyableCount(world),
    harvested: world.stats.harvested,
    docked: world.docked,
    ship: { x: Math.round(world.ship.x), y: Math.round(world.ship.y), speed: Math.round(shipSpeed(world.ship)) },
    log: world.log.length,
    banner: world.banner ? world.banner.title : null,
  };
}
