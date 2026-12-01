// Emberfall Vale — tuning constants. One place for every number the game
// balances on, so a balance pass never has to hunt through the logic.
export const VIEW = { width: 1280, height: 800 };
export const WORLD = { width: 2600, height: 1800 };

export const DAY_LENGTH = 150; // seconds per full day/night cycle
// timeOfDay runs 0..1. Dawn 0.00, day 0.05..0.55, dusk 0.55..0.65, night 0.65..1.00.
export const PHASES = [
  { name: 'Dawn', from: 0.0, to: 0.05 },
  { name: 'Day', from: 0.05, to: 0.55 },
  { name: 'Dusk', from: 0.55, to: 0.65 },
  { name: 'Night', from: 0.65, to: 1.0 },
];

export const PLAYER = {
  radius: 16,
  speed: 175, // px per second
  gatherRange: 96,
  attackRange: 78,
  attackArc: 1.9, // radians of the swing arc
  attackCooldown: 0.45,
  baseDamage: 10,
  maxHealth: 100,
  maxHunger: 100,
  hungerPerSecond: 100 / 260, // empty stomach after ~4m20s without food
  starveDamagePerSecond: 3,
  healPerSecond: 1.2, // slow regen while well fed
};

export const NODES = {
  tree: { count: 64, hp: 3, yield: 'wood', amount: 2, respawn: 70, radius: 26 },
  rock: { count: 26, hp: 4, yield: 'stone', amount: 2, respawn: 90, radius: 22 },
  bush: { count: 22, hp: 2, yield: 'berry', amount: 3, respawn: 55, radius: 20 },
  grass: { count: 46, hp: 1, yield: 'fiber', amount: 2, respawn: 35, radius: 14 },
};

export const ITEMS = {
  wood: { name: 'Wood', color: '#b07a3e' },
  stone: { name: 'Stone', color: '#9aa3ad' },
  berry: { name: 'Berries', color: '#d84a6b' },
  fiber: { name: 'Fiber', color: '#c9b458' },
  meat: { name: 'Raw Meat', color: '#c96a5a' },
  meal: { name: 'Roast Meal', color: '#e8a34c' },
};

// Crafting recipes: cost in inventory, effect, and what the player needs.
export const RECIPES = [
  {
    id: 'campfire',
    name: 'Campfire',
    cost: { wood: 5, stone: 3 },
    hint: 'Light, warmth and safety — wolves keep their distance.',
    requires: null,
  },
  {
    id: 'axe',
    name: 'Stone Axe',
    cost: { wood: 2, stone: 2 },
    hint: 'Gather twice as fast and +1 yield from trees and rocks.',
    requires: null,
  },
  {
    id: 'torch',
    name: 'Torch',
    cost: { wood: 2, fiber: 1 },
    hint: 'Carry light with you through the night.',
    requires: null,
  },
  {
    id: 'spear',
    name: 'Spear',
    cost: { wood: 3, stone: 2 },
    hint: 'Longer reach, 25 damage. Wolves think twice.',
    requires: null,
  },
  {
    id: 'meal',
    name: 'Roast Meal',
    cost: { berry: 3, meat: 1 },
    hint: 'Needs a campfire nearby. Restores 55 hunger.',
    requires: 'campfire',
  },
];

export const WOLF = {
  radius: 18,
  hp: 30,
  speed: 132,
  chaseRange: 520,
  attackRange: 40,
  damage: 8,
  attackCooldown: 1.1,
  fearRadius: 175, // stays this far from a lit campfire
};

export const LIGHT = {
  player: 150,
  torch: 260,
  campfire: 300,
  nightDarkness: 0.86, // overlay alpha at deepest night
};

export const EAT = {
  berry: 15, // hunger restored by eating raw berries
  meal: 55,
  meatRaw: 5, // raw meat is barely food; cook it
};

export const WEATHER = {
  rainChancePerSecond: 0.004,
  rainMin: 18,
  rainMax: 42,
};
