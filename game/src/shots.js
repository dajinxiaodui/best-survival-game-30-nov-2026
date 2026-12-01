// Staged screenshot scenes behind ?shot=dusk|day|night|craft.
// Each one plays the real rules forward from a fresh world for a fixed
// number of steps, steered by a simple autopilot (walk to the nearest useful
// node, gather it, craft when able), so every frame is what a real game
// looks like and the same seed always gives the same frame.
import { craft, createWorld, stepWorld } from './world.js';

const STEP = 1 / 60;
const NO_INPUT = { mx: 0, my: 0, gather: false, attack: false, aimAngle: null };

function nearestUsefulNode(state, kinds) {
  let best = null;
  let bestD = Infinity;
  for (const n of state.nodes) {
    if (!n.alive || !kinds.includes(n.kind)) continue;
    const d = Math.hypot(n.x - state.player.x, n.y - state.player.y);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best ? { node: best, d: bestD } : null;
}

/**
 * One autopilot tick: walk toward the nearest node of the wanted kinds and
 * gather it, craft a campfire as soon as it is affordable, and swing at any
 * wolf that gets close. Returns the input for this step.
 */
function autopilot(state, kinds) {
  const p = state.player;
  const input = { mx: 0, my: 0, gather: false, attack: false, aimAngle: null };
  // A wolf in reach: fight it.
  let wolf = null;
  let wolfD = Infinity;
  for (const w of state.wolves) {
    if (w.hp <= 0) continue;
    const d = Math.hypot(w.x - p.x, w.y - p.y);
    if (d < wolfD) {
      wolfD = d;
      wolf = w;
    }
  }
  if (wolf && wolfD < 110) {
    input.aimAngle = Math.atan2(wolf.y - p.y, wolf.x - p.x);
    input.attack = true;
    return input;
  }
  // Craft a campfire the moment the pockets allow it.
  if (state.campfires.length === 0) {
    const before = state.campfires.length;
    craft(state, 'campfire');
    if (state.campfires.length > before) return input;
  }
  // Else gather: nearest tree or rock first, then bush, then grass.
  const found = nearestUsefulNode(state, kinds);
  if (!found) return input;
  const { node, d } = found;
  if (d > 70) {
    input.mx = (node.x - p.x) / d;
    input.my = (node.y - p.y) / d;
  } else {
    input.gather = true;
    input.aimAngle = Math.atan2(node.y - p.y, node.x - p.x);
  }
  return input;
}

function runFor(state, seconds, kinds, stopWhen) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (state.over) break;
    if (stopWhen && stopWhen(state)) break;
    stepWorld(state, STEP, autopilot(state, kinds));
  }
  return state;
}

function gift(state, items) {
  for (const [id, n] of Object.entries(items)) state.inventory[id] = n;
}

/**
 * Set `state` to the named scene and return what the page should show:
 * the screen to draw and whether the craft panel is open.
 * Scenes:
 *   dusk  — a campfire built, a wolf closing in at dusk, full HUD (the cover)
 *   day   — mid-morning, chopping a tree, berries in the pocket
 *   night — deep night, torch lit, two wolves in the firelight's edge
 *   craft — day, pockets full, the craft panel open over a built campfire
 */
export function stageShot(name, seed = 1) {
  const state = createWorld(seed);
  state.screen = 'play';
  if (name === 'day') {
    // Stop mid-swing: the player at a tree with the gather ring showing.
    runFor(state, 40, ['tree', 'bush'], (s) => s.time > 10 && !!s.player.gatherTarget && s.player.gatherProgress > 0.15);
    return { state, craftOpen: false };
  }
  if (name === 'night') {
    gift(state, { wood: 8, stone: 6, fiber: 4, berry: 6 });
    runFor(state, 20, ['tree', 'rock'], (s) => s.campfires.length > 0);
    craft(state, 'torch');
    craft(state, 'axe');
    // Fast-forward to deep night with the fire already burning, then hold
    // still by the fire so the wolves come into view.
    state.timeOfDay = 0.82;
    state.time = 0.82 * 150;
    runFor(state, 26, [], (s) => s.wolves.some((w) => w.hp > 0 && Math.hypot(w.x - s.player.x, w.y - s.player.y) < 260));
    return { state, craftOpen: false };
  }
  if (name === 'craft') {
    gift(state, { wood: 14, stone: 10, fiber: 6, berry: 9, meat: 2 });
    runFor(state, 18, ['tree', 'rock'], (s) => s.campfires.length > 0);
    state.timeOfDay = 0.3;
    state.time = 0.3 * 150;
    return { state, craftOpen: true };
  }
  // dusk (default, and the cover): a full day's work behind the player.
  gift(state, { wood: 6, stone: 4, fiber: 3, berry: 5 });
  runFor(state, 30, ['tree', 'rock', 'bush'], (s) => s.campfires.length > 0);
  craft(state, 'axe');
  state.timeOfDay = 0.58;
  state.time = 0.58 * 150;
  // Stand by the fire as the dark closes in, so the wolf comes to the player.
  runFor(state, 30, [], (s) => s.wolves.some((w) => w.hp > 0 && Math.hypot(w.x - s.player.x, w.y - s.player.y) < 260));
  return { state, craftOpen: false };
}

/** The shot names and their public file names, in dossier order. */
export const SHOTS = [
  { name: '1-dusk.jpg', query: '?shot=dusk&seed=1' },
  { name: '2-day.jpg', query: '?shot=day&seed=1' },
  { name: '3-night.jpg', query: '?shot=night&seed=1' },
  { name: '4-craft.jpg', query: '?shot=craft&seed=1' },
];
