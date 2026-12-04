// Tuning for Farlight Survey. One sol is 40 real seconds; the mission ends at
// the end of sol 8, so the whole survey must fit inside 320 seconds of flight.
export const STEP = 1 / 60;
export const BEST_KEY = 'farlight-best';
export const WORLD_W = 4400;
export const WORLD_H = 3200;
export const VIEW_W = 1280;
export const VIEW_H = 720;

export const SOL_SECONDS = 40;
export const DEADLINE_SOL = 8;

export const SHIP_ACCEL = 340;
export const SHIP_MAX_SPEED = 300;
export const SHIP_DRAG = 0.22;
export const SHIP_RADIUS = 14;

export const FUEL_START = 100;
export const FUEL_THRUST_DRAIN = 2.1;
export const FUEL_SCAN_COST = 1;
export const FUEL_DOCK_COST = 2;
export const FUEL_PER_SALVAGE = 2; // 1 salvage buys 2 fuel at Port Meridian
export const FUEL_REFUEL_PRICE = 10; // salvage for a 40 fuel fill at base
export const FUEL_REFUEL_AMOUNT = 40;

export const SCAN_RANGE = 300;
export const SCAN_RANGE_UPGRADED = 520;
export const SCAN_SECONDS = 2.5;
export const DOCK_RANGE = 34;
export const DOCK_MAX_SPEED = 60;

export const HULL_START = 100;
export const BEACON_COST = 30;
export const BEACON_FUEL = 35;

export const UPGRADE_TANK_COST = 25;
export const UPGRADE_TANK_BONUS = 50;
export const UPGRADE_SCANNER_COST = 30;
export const UPGRADE_PLATING_COST = 20;
export const UPGRADE_PLATING_REPAIR = 40;

// Bit flags returned by world.step so the main loop can announce events.
export const EVENT_NONE = 0;
export const EVENT_SCAN_DONE = 1;
export const EVENT_HARVEST = 2;
export const EVENT_DOCKED = 4;
export const EVENT_HAZARD = 8;
export const EVENT_REVEAL = 16;
export const EVENT_WON = 32;
export const EVENT_LOST = 64;
export const EVENT_LOW_FUEL = 128;
export const EVENT_BEACON = 256;
