// Every pixel of Farlight Survey: the starfield, the procedurally drawn
// planets, the ship, the scan rings, and the whole interface. Nothing here
// loads an image or a font from anywhere: all art is canvas drawing.
import { VIEW_H, VIEW_W } from './config.js';
import {
  kindColor, scanRange, scannedCount, score, siteById, solNow, surveyableCount,
  timeLeft,
} from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const INK = '#e8eef8';
const MUTED = '#9fb0cc';
const LIME = '#b5e61d';
const AMBER = '#ffb347';
const RED = '#ff6a5e';
const PANEL = 'rgba(8, 13, 26, 0.78)';
const PANEL_LINE = 'rgba(120, 180, 255, 0.28)';

function bar(ctx, x, y, w, h, frac, color, label, value) {
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  ctx.fillStyle = INK;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 6, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(value, x + w - 6, y + h / 2 + 0.5);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const renderer = { buttons: [] };

  function camera(world) {
    const ship = world.ship;
    const x = Math.max(0, Math.min(4400 - VIEW_W, ship.x - VIEW_W / 2));
    const y = Math.max(0, Math.min(3200 - VIEW_H, ship.y - VIEW_H / 2));
    return { x, y };
  }

  function drawBackground(world, cam, t) {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, '#070b1a');
    g.addColorStop(0.55, '#0a1024');
    g.addColorStop(1, '#05070f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    for (const n of world.nebulae) {
      const sx = n.x - cam.x;
      const sy = n.y - cam.y;
      if (sx < -n.r || sx > VIEW_W + n.r || sy < -n.r || sy > VIEW_H + n.r) continue;
      const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r);
      rg.addColorStop(0, n.color + '2e');
      rg.addColorStop(1, n.color + '00');
      ctx.fillStyle = rg;
      ctx.fillRect(sx - n.r, sy - n.r, n.r * 2, n.r * 2);
    }
    for (const s of world.stars) {
      const par = 0.25 + s.layer * 0.25;
      const sx = s.x * par - cam.x * par;
      const sy = s.y * par - cam.y * par;
      const wx = ((sx % VIEW_W) + VIEW_W) % VIEW_W;
      const wy = ((sy % VIEW_H) + VIEW_H) % VIEW_H;
      const a = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.5 + s.tw));
      ctx.globalAlpha = a;
      ctx.fillStyle = s.layer === 2 ? '#cfe0ff' : '#8fa8d8';
      ctx.beginPath();
      ctx.arc(wx, wy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSite(world, site, cam, t) {
    const sx = site.x - cam.x;
    const sy = site.y - cam.y;
    if (sx < -140 || sx > VIEW_W + 140 || sy < -140 || sy > VIEW_H + 140) return;
    const color = kindColor(site.kind);
    const r = site.r;
    // Atmosphere glow.
    const glow = ctx.createRadialGradient(sx, sy, r * 0.7, sx, sy, r * 1.5);
    glow.addColorStop(0, color + '30');
    glow.addColorStop(1, color + '00');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
    // Body.
    const body = ctx.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.1, sx, sy, r);
    body.addColorStop(0, lighten(color, 0.55));
    body.addColorStop(0.6, color);
    body.addColorStop(1, shade(color, 0.45));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    // Bands on gas and storm worlds.
    if (site.bands > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.clip();
      for (let i = 0; i < site.bands; i += 1) {
        const by = sy - r + ((i + 0.5) / site.bands) * r * 2;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.14)';
        ctx.fillRect(sx - r, by - r * 0.09, r * 2, r * 0.18);
      }
      ctx.restore();
    }
    // Craters and surface marks.
    for (const f of site.features) {
      const fx = sx + Math.cos(f.a) * f.d;
      const fy = sy + Math.sin(f.a) * f.d;
      ctx.fillStyle = f.shade < 0 ? 'rgba(0,0,0,0.20)' : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(fx, fy, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ring for the giant and the hidden site.
    if (site.ring) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-0.35);
      ctx.strokeStyle = color + 'aa';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.7, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // Scan state ring.
    if (site.scanned) {
      ctx.strokeStyle = LIME;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(sx, sy, r + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (site.kind !== 'home') {
      ctx.strokeStyle = 'rgba(232,238,248,0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.arc(sx, sy, r + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // Home base marker.
    if (site.kind === 'home') {
      ctx.strokeStyle = '#7fd4a8';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - 12, sy - r - 34, 24, 10);
      ctx.fillStyle = '#7fd4a8';
      ctx.font = '700 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BASE', sx, sy - r - 28.5);
    }
    // Label.
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = INK;
    ctx.fillText(site.name, sx, sy + r + 12);
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillStyle = site.scanned ? LIME : MUTED;
    const status = site.kind === 'home' ? 'PORT MERIDIAN' : site.scanned ? (site.harvested ? 'SURVEYED + HAULED' : 'SURVEYED') : 'UNSCANNED';
    ctx.fillText(status, sx, sy + r + 28);
    // Scan channel ring.
    if (world.scan && world.scan.siteId === site.id) {
      const p = world.scan.progress;
      ctx.strokeStyle = LIME;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 20, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = LIME;
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SCANNING ' + Math.round(p * 100) + '%', sx, sy - r - 26);
    }
  }

  function drawShip(world, cam, t) {
    const ship = world.ship;
    const sx = ship.x - cam.x;
    const sy = ship.y - cam.y;
    // Trail.
    if (ship.trail.length > 1) {
      ctx.save();
      for (let i = 1; i < ship.trail.length; i += 1) {
        const a = (i / ship.trail.length) * 0.35;
        ctx.strokeStyle = `rgba(150, 200, 255, ${a})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ship.trail[i - 1].x - cam.x, ship.trail[i - 1].y - cam.y);
        ctx.lineTo(ship.trail[i].x - cam.x, ship.trail[i].y - cam.y);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(ship.angle);
    // Engine flame.
    if (ship.thrusting || ship.flame > 0.05) {
      const flick = 0.75 + 0.25 * Math.sin(t * 31);
      const len = (14 + 22 * ship.flame) * flick;
      const fg = ctx.createLinearGradient(-12, 0, -12 - len, 0);
      fg.addColorStop(0, 'rgba(255, 200, 90, 0.95)');
      fg.addColorStop(0.5, 'rgba(255, 120, 60, 0.7)');
      fg.addColorStop(1, 'rgba(255, 80, 40, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-12, -5);
      ctx.lineTo(-12 - len, 0);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fill();
    }
    // Hull: a slim survey dart, pale with a lime spine.
    ctx.fillStyle = '#dfe8f5';
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-8, -9);
    ctx.lineTo(-14, -4);
    ctx.lineTo(-14, 4);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a3a5a';
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-6, -5);
    ctx.lineTo(-6, 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = LIME;
    ctx.fillRect(-2, -1.5, 12, 3);
    ctx.fillStyle = '#7fd4ff';
    ctx.beginPath();
    ctx.arc(8, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Scan range ring, faint, while a scan is running.
    if (world.scan) {
      ctx.strokeStyle = 'rgba(181, 230, 29, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx, sy, scanRange(world), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawRoute(world, cam) {
    const ship = world.ship;
    const target = world.targetId ? siteById(world, world.targetId) : null;
    ctx.save();
    ctx.setLineDash([8, 7]);
    ctx.strokeStyle = 'rgba(181, 230, 29, 0.55)';
    ctx.lineWidth = 1.5;
    if (target) {
      ctx.beginPath();
      ctx.moveTo(ship.x - cam.x, ship.y - cam.y);
      ctx.lineTo(target.x - cam.x, target.y - cam.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = LIME;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(target.x - cam.x, target.y - cam.y, target.r + 16, 0, Math.PI * 2);
      ctx.stroke();
    } else if (world.waypoint) {
      ctx.beginPath();
      ctx.moveTo(ship.x - cam.x, ship.y - cam.y);
      ctx.lineTo(world.waypoint.x - cam.x, world.waypoint.y - cam.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const wx = world.waypoint.x - cam.x;
      const wy = world.waypoint.y - cam.y;
      ctx.strokeStyle = LIME;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(wx - 8, wy);
      ctx.lineTo(wx + 8, wy);
      ctx.moveTo(wx, wy - 8);
      ctx.lineTo(wx, wy + 8);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles(world, cam) {
    for (const p of world.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - cam.x, p.y - cam.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHud(world, screen) {
    const pad = 14;
    // Top bar.
    ctx.fillStyle = PANEL;
    ctx.strokeStyle = PANEL_LINE;
    ctx.lineWidth = 1;
    roundRect(ctx, pad, pad, VIEW_W - pad * 2, 52, 8);
    ctx.fill();
    ctx.stroke();
    bar(ctx, pad + 12, pad + 10, 220, 16, world.fuel / world.maxFuel, world.fuel < 20 ? RED : AMBER, 'FUEL', `${Math.ceil(world.fuel)} / ${world.maxFuel}`);
    bar(ctx, pad + 12, pad + 30, 220, 16, world.hull / world.maxHull, world.hull < 30 ? RED : '#7fd4a8', 'HULL', `${Math.ceil(world.hull)} / ${world.maxHull}`);
    ctx.fillStyle = INK;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`SALVAGE ${world.salvage}`, 268, pad + 18);
    ctx.fillStyle = LIME;
    ctx.fillText(`SURVEY ${world.survey}`, 268, pad + 38);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = '700 14px system-ui, sans-serif';
    const sol = solNow(world);
    ctx.fillText(`SOL ${sol} OF ${8}`, VIEW_W / 2, pad + 16);
    const left = timeLeft(world);
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillStyle = left < 60 ? RED : MUTED;
    ctx.fillText(`${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} LEFT`, VIEW_W / 2, pad + 36);
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText(`SITES ${scannedCount(world)} / ${surveyableCount(world)}`, VIEW_W - pad - 12, pad + 16);
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillStyle = MUTED;
    ctx.fillText(`SCORE ${score(world)}`, VIEW_W - pad - 12, pad + 36);

    // Target readout.
    const target = world.targetId ? siteById(world, world.targetId) : null;
    if (target && screen === SCREEN_PLAY) {
      const d = Math.hypot(target.x - world.ship.x, target.y - world.ship.y);
      const speed = Math.hypot(world.ship.vx, world.ship.vy);
      const eta = speed > 20 ? Math.ceil(d / speed) : null;
      const est = Math.ceil(d * 0.008);
      ctx.fillStyle = PANEL;
      roundRect(ctx, pad, 78, 300, 44, 8);
      ctx.fill();
      ctx.strokeStyle = PANEL_LINE;
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = LIME;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(`TARGET: ${target.name.toUpperCase()}`, pad + 12, 94);
      ctx.fillStyle = MUTED;
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(`${Math.round(d)}u away  ${eta === null ? 'stopped' : 'ETA ' + eta + 's'}  fuel about ${est}`, pad + 12, 112);
    }

    drawLog(world);
    drawMinimap(world);
    drawBanner(world);
    drawHints(world, screen);
  }

  function drawLog(world) {
    const x = VIEW_W - 316;
    const y = 78;
    const w = 302;
    const h = 246;
    ctx.fillStyle = PANEL;
    ctx.strokeStyle = PANEL_LINE;
    roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = LIME;
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('DISCOVERY LOG', x + 12, y + 10);
    ctx.fillStyle = MUTED;
    ctx.font = '600 11px system-ui, sans-serif';
    let ly = y + 32;
    const entries = world.log.slice(0, 9);
    for (const entry of entries) {
      const lines = wrapText(`SOL ${entry.sol}: ${entry.text}`, w - 24, '600 11px system-ui, sans-serif');
      ctx.fillStyle = MUTED;
      for (const line of lines) {
        if (ly > y + h - 14) break;
        ctx.fillText(line, x + 12, ly);
        ly += 13;
      }
      ly += 3;
      if (ly > y + h - 14) break;
    }
  }

  function drawMinimap(world) {
    const x = 14;
    const y = VIEW_H - 164;
    const w = 210;
    const h = 150;
    ctx.fillStyle = PANEL;
    ctx.strokeStyle = PANEL_LINE;
    roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = MUTED;
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('LANTERN REACH', x + 10, y + 8);
    const sx = (wx) => x + 10 + (wx / 4400) * (w - 20);
    const sy = (wy) => y + 24 + (wy / 3200) * (h - 34);
    for (const site of world.sites) {
      if (!site.revealed) continue;
      ctx.fillStyle = site.scanned ? LIME : kindColor(site.kind);
      ctx.beginPath();
      ctx.arc(sx(site.x), sy(site.y), site.kind === 'home' ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.save();
    ctx.translate(sx(world.ship.x), sy(world.ship.y));
    ctx.rotate(world.ship.angle);
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBanner(world) {
    const b = world.banner;
    if (!b) return;
    const a = b.t < 0.4 ? b.t / 0.4 : b.t > b.life - 0.8 ? Math.max(0, (b.life - b.t) / 0.8) : 1;
    ctx.save();
    ctx.globalAlpha = a;
    const w = 560;
    const x = (VIEW_W - w) / 2;
    const y = 132;
    ctx.fillStyle = 'rgba(8, 13, 26, 0.88)';
    ctx.strokeStyle = LIME;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, 64, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = LIME;
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(b.title, VIEW_W / 2, y + 10);
    ctx.fillStyle = INK;
    ctx.font = '600 12px system-ui, sans-serif';
    const lines = wrapText(b.text, w - 32, '600 12px system-ui, sans-serif');
    lines.slice(0, 2).forEach((line, i) => ctx.fillText(line, VIEW_W / 2, y + 34 + i * 15));
    ctx.restore();
  }

  function drawHints(world, screen) {
    if (screen !== SCREEN_PLAY) return;
    ctx.fillStyle = 'rgba(232, 238, 248, 0.75)';
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    let hint = 'WASD thrust  |  Click a site to set course  |  E scan  |  F dock  |  P pause';
    if (world.docked) hint = 'Docked. Click a base service below, or press F to undock.';
    if (world.scan) hint = 'Scanning. Hold still and hold E until the ring closes.';
    ctx.fillText(hint, 238, VIEW_H - 16);
  }

  function drawBasePanel(world) {
    renderer.buttons = [];
    if (world.docked !== 'meridian') return;
    const w = 560;
    const h = 132;
    const x = (VIEW_W - w) / 2;
    const y = VIEW_H - h - 40;
    ctx.fillStyle = 'rgba(8, 13, 26, 0.92)';
    ctx.strokeStyle = '#7fd4a8';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7fd4a8';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('PORT MERIDIAN SERVICES', x + 16, y + 12);
    ctx.fillStyle = MUTED;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.fillText(`Salvage on hand: ${world.salvage}`, x + 16, y + 34);
    const defs = [
      { id: 'refuel', label: 'REFUEL +40', cost: 10, ok: world.salvage >= 10 && world.fuel < world.maxFuel },
      { id: 'repair', label: 'REPAIR HULL', cost: 10, ok: world.salvage >= 10 && world.hull < world.maxHull },
      { id: 'tank', label: 'TANK +50', cost: 25, ok: !world.upgrades.tank && world.salvage >= 25 },
      { id: 'scanner', label: 'SCANNER 520', cost: 30, ok: !world.upgrades.scanner && world.salvage >= 30 },
      { id: 'plating', label: 'PLATING +40', cost: 20, ok: !world.upgrades.plating && world.salvage >= 20 },
    ];
    const bw = 96;
    const bh = 40;
    const gap = 8;
    defs.forEach((d, i) => {
      const bx = x + 16 + i * (bw + gap);
      const by = y + 58;
      ctx.fillStyle = d.ok ? 'rgba(181, 230, 29, 0.18)' : 'rgba(255,255,255,0.06)';
      ctx.strokeStyle = d.ok ? LIME : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1;
      roundRect(ctx, bx, by, bw, bh, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = d.ok ? INK : MUTED;
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(d.label, bx + bw / 2, by + 10);
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillText(d.cost + ' salvage', bx + bw / 2, by + 25);
      renderer.buttons.push({ id: d.id, x: bx, y: by, w: bw, h: bh, ok: d.ok });
    });
    ctx.fillStyle = MUTED;
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Click a service, or press F to undock and fly on.', x + 16, y + 110);
  }

  function drawTitle(world, best) {
    ctx.fillStyle = 'rgba(4, 6, 14, 0.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = LIME;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('A SURVEY OF THE LANTERN REACH', VIEW_W / 2, 150);
    ctx.fillStyle = INK;
    ctx.font = '800 64px system-ui, sans-serif';
    ctx.fillText('FARLIGHT SURVEY', VIEW_W / 2, 178);
    ctx.fillStyle = MUTED;
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText('Eleven charted sites. Eight sols. One small ship and a tank of fuel.', VIEW_W / 2, 258);
    ctx.fillText('Scan them all before the window closes, and haul what you can.', VIEW_W / 2, 282);
    ctx.fillStyle = INK;
    ctx.font = '700 18px system-ui, sans-serif';
    ctx.fillText('Press Enter or click to launch', VIEW_W / 2, 350);
    ctx.fillStyle = MUTED;
    ctx.font = '600 13px system-ui, sans-serif';
    const lines = [
      'WASD or arrows: thrust (drift is real, plan your burns)',
      'Click a planet: set course, with distance and fuel estimate',
      'Hold E near a site: scan it for survey points',
      'F near a site, flying slow: dock and haul salvage',
      'Dock at Port Meridian: refuel, repair, buy a bigger tank or a longer scanner',
      'B: fire the distress beacon once, if fuel runs dry far from home',
    ];
    lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 408 + i * 22));
    if (best > 0) {
      ctx.fillStyle = LIME;
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.fillText(`Best score so far: ${best}`, VIEW_W / 2, 556);
    }
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(4, 6, 14, 0.66)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText('PAUSED', VIEW_W / 2, 300);
    ctx.fillStyle = MUTED;
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('Press P or Enter to keep flying', VIEW_W / 2, 360);
  }

  function drawOver(world) {
    ctx.fillStyle = 'rgba(4, 6, 14, 0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const w = 620;
    const h = 400;
    const x = (VIEW_W - w) / 2;
    const y = (VIEW_H - h) / 2;
    ctx.fillStyle = 'rgba(8, 13, 26, 0.95)';
    ctx.strokeStyle = world.status === 'won' ? LIME : RED;
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = world.status === 'won' ? LIME : RED;
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.fillText(world.outcome, VIEW_W / 2, y + 24);
    ctx.fillStyle = INK;
    ctx.font = '600 15px system-ui, sans-serif';
    const verdict = world.status === 'won'
      ? 'The Reach is mapped. The survey board is already asking for the next one.'
      : world.outcome === 'STRANDED'
        ? 'The Lantern drifts, tanks dry, far from any friendly dock.'
        : world.outcome === 'OUT OF TIME'
          ? 'The window closed with sites still uncharted.'
          : 'The hull gave out under the Reach.';
    ctx.fillText(verdict, VIEW_W / 2, y + 72);
    const rows = [
      ['Sites surveyed', `${scannedCount(world)} of ${surveyableCount(world)}`],
      ['Survey points', `${world.survey}`],
      ['Salvage hauled', `${world.salvage}`],
      ['Distance flown', `${Math.round(world.stats.distance)}u`],
      ['Final score', `${score(world)}`],
    ];
    ctx.textAlign = 'left';
    rows.forEach((row, i) => {
      const ry = y + 116 + i * 28;
      ctx.fillStyle = MUTED;
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText(row[0], x + 60, ry);
      ctx.fillStyle = INK;
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(row[1], x + w - 60, ry);
      ctx.textAlign = 'left';
    });
    ctx.fillStyle = MUTED;
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.fillText('Last log entries:', x + 60, y + 268);
    let logY = y + 290;
    world.log.slice(0, 3).forEach((entry) => {
      const lines = wrapText(`SOL ${entry.sol}: ${entry.text}`, w - 120, '600 12px system-ui, sans-serif');
      for (const line of lines.slice(0, 2)) {
        ctx.fillText(line, x + 60, logY);
        logY += 16;
      }
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = LIME;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('Press R to fly again', VIEW_W / 2, y + 352);
  }

  function wrapText(text, maxWidth, font) {
    ctx.save();
    ctx.font = font;
    const words = text.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    ctx.restore();
    return lines;
  }

  function lighten(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, ((n >> 16) & 255) + 255 * amt);
    const g = Math.min(255, ((n >> 8) & 255) + 255 * amt);
    const b = Math.min(255, (n & 255) + 255 * amt);
    return `rgb(${r | 0}, ${g | 0}, ${b | 0})`;
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.max(0, ((n >> 16) & 255) * amt);
    const g = Math.max(0, ((n >> 8) & 255) * amt);
    const b = Math.max(0, (n & 255) * amt);
    return `rgb(${r | 0}, ${g | 0}, ${b | 0})`;
  }

  function draw(world, screen, best) {
    const t = world.time;
    const cam = camera(world);
    drawBackground(world, cam, t);
    for (const site of world.sites) {
      if (site.revealed) drawSite(world, site, cam, t);
    }
    drawRoute(world, cam);
    drawShip(world, cam, t);
    drawParticles(world, cam);
    drawHud(world, screen);
    if (screen === SCREEN_PLAY && world.docked === 'meridian') drawBasePanel(world);
    if (screen === SCREEN_TITLE) drawTitle(world, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawOver(world);
  }

  return { draw, renderer, camera };
}
