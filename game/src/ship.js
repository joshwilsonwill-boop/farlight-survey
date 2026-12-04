// Ship physics: thrust in screen directions, light drag so the drift is visible,
// a speed cap, and a nose that swings toward the direction of travel.
import { SHIP_ACCEL, SHIP_DRAG, SHIP_MAX_SPEED } from './config.js';

export function createShip(x, y) {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    thrusting: false,
    thrustX: 0,
    thrustY: 0,
    flame: 0,
    trail: [],
  };
}

export function stepShip(ship, dt, tx, ty, fuel) {
  const wantX = tx;
  const wantY = ty;
  const mag = Math.hypot(wantX, wantY);
  ship.thrusting = false;
  ship.thrustX = 0;
  ship.thrustY = 0;
  if (mag > 0.01 && fuel > 0) {
    const nx = wantX / Math.max(1, mag);
    const ny = wantY / Math.max(1, mag);
    ship.vx += nx * SHIP_ACCEL * dt;
    ship.vy += ny * SHIP_ACCEL * dt;
    ship.thrusting = true;
    ship.thrustX = nx;
    ship.thrustY = ny;
    ship.flame = Math.min(1, ship.flame + dt * 6);
  } else {
    ship.flame = Math.max(0, ship.flame - dt * 5);
  }
  const drag = Math.exp(-SHIP_DRAG * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP_MAX_SPEED) {
    ship.vx = (ship.vx / speed) * SHIP_MAX_SPEED;
    ship.vy = (ship.vy / speed) * SHIP_MAX_SPEED;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  if (speed > 24) {
    const target = Math.atan2(ship.vy, ship.vx);
    let diff = target - ship.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    ship.angle += diff * Math.min(1, dt * 8);
  }
  ship.trail.push({ x: ship.x, y: ship.y });
  if (ship.trail.length > 26) ship.trail.shift();
  return speed;
}

export function shipSpeed(ship) {
  return Math.hypot(ship.vx, ship.vy);
}

export function clampToWorld(ship, w, h) {
  if (ship.x < 20) { ship.x = 20; ship.vx = Math.abs(ship.vx) * 0.4; }
  if (ship.x > w - 20) { ship.x = w - 20; ship.vx = -Math.abs(ship.vx) * 0.4; }
  if (ship.y < 20) { ship.y = 20; ship.vy = Math.abs(ship.vy) * 0.4; }
  if (ship.y > h - 20) { ship.y = h - 20; ship.vy = -Math.abs(ship.vy) * 0.4; }
}

export function distanceTo(ship, x, y) {
  return Math.hypot(x - ship.x, y - ship.y);
}
