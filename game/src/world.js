// Emberfall Vale — the world and its rules. Pure state plus step(): given a
// slice of time and the player's input, advance everything one tick. The
// renderer and the screenshot stager both drive the game through this file,
// so a staged shot plays by the same rules a human does.
import { DAY_LENGTH, EAT, ITEMS, LIGHT, NODES, PHASES, PLAYER, RECIPES, WEATHER, WORLD, WOLF } from './config.js';
import { makeRng, pick, randInt, randomPoint } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_OVER = 1;
export const EVENT_DAY = 2;

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Fresh state for a new run. `seed` fixes the world layout and the weather. */
export function createWorld(seed = 1) {
  const rng = makeRng(seed);
  const state = {
    seed,
    rng,
    time: 0, // seconds since the run started
    timeOfDay: 0.02, // just after dawn on day one
    day: 1,
    screen: 'title',
    paused: false,
    over: false,
    overReason: '',
    player: {
      x: WORLD.width / 2,
      y: WORLD.height / 2,
      facing: 0, // radians, where the player looks
      moving: false,
      health: PLAYER.maxHealth,
      hunger: PLAYER.maxHunger,
      swing: 0, // attack swing timer, counts down
      swingAngle: 0,
      attackCooldown: 0,
      gatherProgress: 0,
      gatherTarget: null,
      hurtFlash: 0,
      steps: 0,
    },
    inventory: { wood: 0, stone: 0, berry: 2, fiber: 0, meat: 0, meal: 0 },
    tools: { axe: false, torch: false, spear: false },
    nodes: [],
    campfires: [],
    wolves: [],
    particles: [],
    floats: [], // floating pickup / damage texts
    rain: 0, // seconds of rain left
    rainNext: randInt(rng, 45, 120),
    stats: { gathered: 0, crafted: 0, wolvesDriven: 0, wolvesSlain: 0, eaten: 0, daysLived: 0 },
    message: '',
    messageUntil: 0,
    log: [],
  };
  for (const [kind, spec] of Object.entries(NODES)) {
    for (let i = 0; i < spec.count; i += 1) {
      state.nodes.push(makeNode(state, kind, spec));
    }
  }
  return state;
}

function makeNode(state, kind, spec) {
  const p = randomPoint(state.rng, WORLD.width, WORLD.height, 70);
  return {
    kind,
    x: p.x,
    y: p.y,
    hp: spec.hp,
    maxHp: spec.hp,
    alive: true,
    respawnIn: 0,
    sway: state.rng() * TAU, // phase for the idle sway
    variant: Math.floor(state.rng() * 3),
  };
}

export function phaseName(timeOfDay) {
  for (const p of PHASES) {
    if (timeOfDay >= p.from && timeOfDay < p.to) return p.name;
  }
  return 'Night';
}

export function isNight(timeOfDay) {
  return timeOfDay >= 0.65;
}

/** 0 at noon, 1 at the middle of the night — how dark the world is. */
export function darknessAt(timeOfDay) {
  if (timeOfDay < 0.55) return 0;
  if (timeOfDay < 0.65) return (timeOfDay - 0.55) / 0.1 * 0.45;
  if (timeOfDay < 0.8) return 0.45 + ((timeOfDay - 0.65) / 0.15) * (LIGHT.nightDarkness - 0.45);
  if (timeOfDay < 0.95) return LIGHT.nightDarkness;
  return LIGHT.nightDarkness - ((timeOfDay - 0.95) / 0.05) * LIGHT.nightDarkness;
}

export function say(state, text) {
  state.message = text;
  state.messageUntil = state.time + 4;
  state.log.push({ at: state.time, text });
}

export function addFloat(state, x, y, text, color) {
  state.floats.push({ x, y, text, color, life: 1.2 });
}

function burst(state, x, y, color, count, speed) {
  for (let i = 0; i < count; i += 1) {
    const a = state.rng() * TAU;
    const v = speed * (0.4 + state.rng() * 0.8);
    state.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + state.rng() * 0.4, max: 0.9, color, size: 2 + state.rng() * 3 });
  }
}

function nearestNode(state, kind) {
  let best = null;
  let bestD = Infinity;
  for (const n of state.nodes) {
    if (!n.alive || (kind && n.kind !== kind)) continue;
    const d = dist(state.player, n);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best ? { node: best, d: bestD } : null;
}

function nearestCampfire(state, x, y, range) {
  let best = null;
  let bestD = Infinity;
  for (const f of state.campfires) {
    const d = Math.hypot(f.x - x, f.y - y);
    if (d < range && d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

export function canAfford(state, cost) {
  return Object.entries(cost).every(([item, n]) => (state.inventory[item] ?? 0) >= n);
}

export function recipeAvailable(state, recipe) {
  if (recipe.id === 'meal' && !nearestCampfire(state, state.player.x, state.player.y, 260)) return false;
  if (recipe.id === 'axe' && state.tools.axe) return false;
  if (recipe.id === 'torch' && state.tools.torch) return false;
  if (recipe.id === 'spear' && state.tools.spear) return false;
  return true;
}

/** Craft a recipe by id. Returns true when it was made. */
export function craft(state, id) {
  const recipe = RECIPES.find((r) => r.id === id);
  if (!recipe || !recipeAvailable(state, recipe) || !canAfford(state, recipe.cost)) return false;
  for (const [item, n] of Object.entries(recipe.cost)) state.inventory[item] -= n;
  state.stats.crafted += 1;
  if (id === 'campfire') {
    const a = state.player.facing;
    const fx = clamp(state.player.x + Math.cos(a) * 70, 60, WORLD.width - 60);
    const fy = clamp(state.player.y + Math.sin(a) * 70, 60, WORLD.height - 60);
    state.campfires.push({ x: fx, y: fy, lit: true, born: state.time });
    burst(state, fx, fy, '#ff9a3c', 16, 90);
    say(state, 'Campfire lit — its light keeps the wolves back.');
  } else if (id === 'axe') {
    state.tools.axe = true;
    say(state, 'Stone Axe crafted — gathering is twice as fast.');
  } else if (id === 'torch') {
    state.tools.torch = true;
    say(state, 'Torch lit — you carry light into the dark.');
  } else if (id === 'spear') {
    state.tools.spear = true;
    say(state, 'Spear crafted — longer reach, harder hits.');
  } else if (id === 'meal') {
    state.inventory.meal += 1;
    say(state, 'Roast Meal ready — hearty food for a hard night.');
  }
  return true;
}

/** Eat one item from the inventory. Returns true when something was eaten. */
export function eat(state, item) {
  if ((state.inventory[item] ?? 0) <= 0) return false;
  const gain = EAT[item];
  if (!gain) return false;
  if (state.player.hunger >= PLAYER.maxHunger && item !== 'meal') {
    say(state, 'Already full — save it for later.');
    return false;
  }
  state.inventory[item] -= 1;
  state.player.hunger = clamp(state.player.hunger + gain, 0, PLAYER.maxHunger);
  state.stats.eaten += 1;
  addFloat(state, state.player.x, state.player.y - 26, `+${gain} food`, '#8fd97a');
  return true;
}

function gatherTick(state, dt, input) {
  const p = state.player;
  const found = nearestNode(state, null);
  p.gatherTarget = null;
  if (!input.gather || !found || found.d >= PLAYER.gatherRange) {
    p.gatherProgress = 0;
    return;
  }
  const node = found.node;
  p.gatherTarget = node;
  const spec = NODES[node.kind];
  const rate = state.tools.axe ? 2 : 1;
  p.gatherProgress += dt * rate;
  p.facing = Math.atan2(node.y - p.y, node.x - p.x);
  // A little shake of chips while working the node.
  if (state.rng() < dt * 6) {
    burst(state, node.x, node.y, node.kind === 'tree' ? '#7a9a4a' : '#c9c2b4', 2, 40);
  }
  const need = 0.9; // seconds of work per hit
  if (p.gatherProgress < need) return;
  p.gatherProgress = 0;
  node.hp -= 1;
  const amount = spec.amount + (state.tools.axe && (node.kind === 'tree' || node.kind === 'rock') ? 1 : 0);
  state.inventory[spec.yield] += amount;
  state.stats.gathered += amount;
  addFloat(state, node.x, node.y - 24, `+${amount} ${ITEMS[spec.yield].name}`, ITEMS[spec.yield].color);
  if (node.hp <= 0) {
    node.alive = false;
    node.respawnIn = spec.respawn;
    burst(state, node.x, node.y, '#e8dcc0', 10, 70);
  }
}

function attackTick(state, dt, input) {
  const p = state.player;
  p.attackCooldown = Math.max(0, p.attackCooldown - dt);
  p.swing = Math.max(0, p.swing - dt);
  if (!input.attack || p.attackCooldown > 0) return;
  p.attackCooldown = PLAYER.attackCooldown;
  p.swing = 0.28;
  p.swingAngle = input.aimAngle ?? p.facing;
  p.facing = p.swingAngle;
  const range = PLAYER.attackRange + (state.tools.spear ? 34 : 0);
  const damage = PLAYER.baseDamage + (state.tools.spear ? 15 : 0);
  let hitAny = false;
  for (const w of state.wolves) {
    if (w.hp <= 0) continue;
    const d = dist(p, w);
    if (d > range + WOLF.radius) continue;
    const ang = Math.atan2(w.y - p.y, w.x - p.x);
    let diff = Math.abs(ang - p.swingAngle);
    if (diff > Math.PI) diff = TAU - diff;
    if (diff > PLAYER.attackArc / 2 + 0.35) continue;
    w.hp -= damage;
    w.flee = 0.9; // knocked back, keeps its distance a moment
    const ka = Math.atan2(w.y - p.y, w.x - p.x);
    w.x += Math.cos(ka) * 26;
    w.y += Math.sin(ka) * 26;
    addFloat(state, w.x, w.y - 24, `-${damage}`, '#ff6a5a');
    burst(state, w.x, w.y, '#c94a3a', 6, 80);
    hitAny = true;
    if (w.hp <= 0) {
      state.stats.wolvesSlain += 1;
      state.inventory.meat += 1;
      addFloat(state, w.x, w.y - 40, '+1 Raw Meat', ITEMS.meat.color);
      say(state, 'Wolf driven off — it left meat behind. Cook it at a campfire.');
    }
  }
  if (!hitAny) burst(state, p.x + Math.cos(p.swingAngle) * 50, p.y + Math.sin(p.swingAngle) * 50, '#d8d2c4', 3, 50);
}

function wolfTick(state, dt) {
  const p = state.player;
  const night = isNight(state.timeOfDay);
  // Spawn: at night, up to 1 + days wolves, trickling in from the dark edge.
  const want = night ? Math.min(1 + state.day, 5) : 0;
  const alive = state.wolves.filter((w) => w.hp > 0).length;
  if (alive < want && state.rng() < dt * 0.5) {
    const a = state.rng() * TAU;
    const r = 620 + state.rng() * 160;
    state.wolves.push({
      x: clamp(p.x + Math.cos(a) * r, 40, WORLD.width - 40),
      y: clamp(p.y + Math.sin(a) * r, 40, WORLD.height - 40),
      hp: WOLF.hp,
      attackCooldown: 0,
      flee: 0,
      growlIn: 1 + state.rng() * 2,
      phase: state.rng() * TAU,
    });
    say(state, night ? 'Something moves in the dark…' : 'A wolf circles at the treeline.');
  }
  for (const w of state.wolves) {
    if (w.hp <= 0) continue;
    w.attackCooldown = Math.max(0, w.attackCooldown - dt);
    w.flee = Math.max(0, w.flee - dt);
    w.growlIn -= dt;
    const d = dist(p, w);
    const fire = nearestCampfire(state, w.x, w.y, WOLF.fearRadius);
    if (fire && !w.drivenCounted) {
      // A wolf that comes up against the firelight and turns away: driven off.
      w.drivenCounted = true;
      state.stats.wolvesDriven += 1;
    }
    let mx = 0;
    let my = 0;
    if (w.flee > 0 || fire) {
      // Flee: away from the player, or away from the fire that scares it.
      const from = fire ?? p;
      const a = Math.atan2(w.y - from.y, w.x - from.x);
      mx = Math.cos(a);
      my = Math.sin(a);
    } else if (d < WOLF.chaseRange) {
      const a = Math.atan2(p.y - w.y, p.x - w.x);
      mx = Math.cos(a);
      my = Math.sin(a);
      // A wolf that closes in while a fire burns nearby breaks off instead.
      if (fire && d < WOLF.fearRadius + 60) {
        mx = -mx;
        my = -my;
      }
    } else {
      // Lurk: slow circle at the edge of sight.
      const a = Math.atan2(w.y - p.y, w.x - p.x) + 0.35 * dt;
      const orbit = WOLF.chaseRange * 0.9;
      const tx = p.x + Math.cos(a) * orbit;
      const ty = p.y + Math.sin(a) * orbit;
      const dd = Math.hypot(tx - w.x, ty - w.y);
      if (dd > 4) {
        mx = (tx - w.x) / dd;
        my = (ty - w.y) / dd;
      }
    }
    const speed = WOLF.speed * (night ? 1 : 0.75);
    w.x = clamp(w.x + mx * speed * dt, 30, WORLD.width - 30);
    w.y = clamp(w.y + my * speed * dt, 30, WORLD.height - 30);
    if (d < WOLF.attackRange + PLAYER.radius && w.attackCooldown <= 0 && w.flee <= 0 && !fire) {
      w.attackCooldown = WOLF.attackCooldown;
      p.health -= WOLF.damage;
      p.hurtFlash = 0.5;
      addFloat(state, p.x, p.y - 30, `-${WOLF.damage}`, '#ff6a5a');
      burst(state, p.x, p.y, '#c94a3a', 8, 90);
      say(state, 'A wolf bites you! Drive it off — or get to your fire.');
      if (p.health <= 0) {
        p.health = 0;
        state.over = true;
        state.overReason = `Torn down by wolves on the night of day ${state.day}.`;
      }
    }
  }
  // Prune the dead and the far-gone; count a wolf driven off once, when it leaves.
  state.wolves = state.wolves.filter((w) => {
    if (w.hp > 0) return true;
    return false;
  });
}

function weatherTick(state, dt) {
  state.rainNext -= dt;
  if (state.rain > 0) {
    state.rain -= dt;
  } else if (state.rainNext <= 0) {
    state.rain = randInt(state.rng, WEATHER.rainMin, WEATHER.rainMax);
    state.rainNext = randInt(state.rng, 90, 220);
    say(state, 'Rain sweeps in over the vale.');
  }
}

/** Advance the world `dt` seconds with the given input. Returns an event mask. */
export function stepWorld(state, dt, input) {
  if (state.over || state.paused || state.screen !== 'play') return EVENT_NONE;
  const p = state.player;
  let events = EVENT_NONE;
  state.time += dt;
  const prevDayPart = state.timeOfDay;
  state.timeOfDay = (state.timeOfDay + dt / DAY_LENGTH) % 1;
  if (state.timeOfDay < prevDayPart) {
    state.day += 1;
    state.stats.daysLived = state.day - 1;
    events |= EVENT_DAY;
    say(state, `Day ${state.day} dawns — the vale stirs again.`);
  }

  // Movement.
  let mx = input.mx ?? 0;
  let my = input.my ?? 0;
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  p.moving = len > 0.1;
  if (p.moving) {
    p.x = clamp(p.x + mx * PLAYER.speed * dt, 30, WORLD.width - 30);
    p.y = clamp(p.y + my * PLAYER.speed * dt, 30, WORLD.height - 30);
    p.facing = Math.atan2(my, mx);
    p.steps += dt * 9;
  }
  if (input.aimAngle !== undefined && input.aimAngle !== null) p.facing = input.aimAngle;
  p.hurtFlash = Math.max(0, p.hurtFlash - dt);

  // Hunger, starvation, slow healing while fed.
  p.hunger = clamp(p.hunger - PLAYER.hungerPerSecond * dt, 0, PLAYER.maxHunger);
  if (p.hunger <= 0) {
    p.health -= PLAYER.starveDamagePerSecond * dt;
    if (state.rng() < dt * 0.25) say(state, 'Starving — find berries, or hunt.');
  } else if (p.hunger > 60 && p.health < PLAYER.maxHealth) {
    p.health = clamp(p.health + PLAYER.healPerSecond * dt, 0, PLAYER.maxHealth);
  }
  if (p.health <= 0) {
    p.health = 0;
    state.over = true;
    state.overReason = p.hunger <= 0
      ? `Starved on day ${state.day}, alone in the vale.`
      : `Your strength gave out on day ${state.day}.`;
    return EVENT_OVER;
  }

  gatherTick(state, dt, input);
  attackTick(state, dt, input);
  wolfTick(state, dt);
  weatherTick(state, dt);

  // Nodes regrow where they fell.
  for (const n of state.nodes) {
    if (!n.alive) {
      n.respawnIn -= dt;
      if (n.respawnIn <= 0) {
        const p2 = randomPoint(state.rng, WORLD.width, WORLD.height, 70);
        n.x = p2.x;
        n.y = p2.y;
        n.hp = n.maxHp;
        n.alive = true;
      }
    }
  }

  // Particles and floating texts age out.
  for (const pt of state.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= 1 - 2.4 * dt;
    pt.vy *= 1 - 2.4 * dt;
    pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const f of state.floats) {
    f.y -= 34 * dt;
    f.life -= dt;
  }
  state.floats = state.floats.filter((f) => f.life > 0);

  if (state.over) return events | EVENT_OVER;
  return events;
}

/** Names of the items the player currently holds, for the HUD hotbar. */
export function hotbarItems(state) {
  return ['wood', 'stone', 'berry', 'fiber', 'meat', 'meal']
    .filter((id) => (state.inventory[id] ?? 0) > 0 || id === 'berry')
    .map((id) => ({ id, name: ITEMS[id].name, count: state.inventory[id] ?? 0, color: ITEMS[id].color }));
}
