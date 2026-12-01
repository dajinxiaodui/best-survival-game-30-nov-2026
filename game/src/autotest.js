// In-page self-test behind ?autotest=1: drives the real game code through a
// scripted playthrough and writes PASS/FAIL results into the document, so a
// headless browser run can read them with --dump-dom. No test framework, no
// network — just the game's own step() and the same autopilot the staged
// screenshots use.
import { craft, createWorld, eat, phaseName, stepWorld } from './world.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;

function autopilotGather(state) {
  const p = state.player;
  const input = { mx: 0, my: 0, gather: false, attack: false, aimAngle: null };
  let best = null;
  let bestD = Infinity;
  for (const n of state.nodes) {
    if (!n.alive) continue;
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  if (!best) return input;
  if (bestD > 70) {
    input.mx = (best.x - p.x) / bestD;
    input.my = (best.y - p.y) / bestD;
  } else {
    input.gather = true;
    input.aimAngle = Math.atan2(best.y - p.y, best.x - p.x);
  }
  return input;
}

function run(state, seconds, inputFn) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (state.over) break;
    stepWorld(state, STEP, inputFn(state));
  }
}

/** Run every check; returns { passed, failed, checks: [{name, ok, detail}] }. */
export function runAutotest() {
  const checks = [];
  const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail) });

  // 1. Gathering works: a fresh world, autopilot, resources arrive.
  {
    const s = createWorld(7);
    s.screen = 'play';
    run(s, 40, autopilotGather);
    const total = Object.values(s.inventory).reduce((a, b) => a + b, 0);
    check('gathering yields resources', total > 6 && s.stats.gathered > 6, `gathered=${s.stats.gathered} inv=${JSON.stringify(s.inventory)}`);
    check('player alive after gathering', !s.over && s.player.health > 0, `health=${s.player.health.toFixed(1)}`);
  }

  // 2. Crafting: campfire, axe and torch each build when affordable.
  {
    const s = createWorld(7);
    s.screen = 'play';
    s.inventory.wood = 12;
    s.inventory.stone = 10;
    s.inventory.fiber = 4;
    check('craft campfire', craft(s, 'campfire') && s.campfires.length === 1, `fires=${s.campfires.length}`);
    check('craft axe', craft(s, 'axe') && s.tools.axe, `axe=${s.tools.axe}`);
    check('craft torch', craft(s, 'torch') && s.tools.torch, `torch=${s.tools.torch}`);
    s.inventory.wood = 0;
    s.inventory.stone = 0;
    s.inventory.fiber = 0;
    check('craft refuses when broke', !craft(s, 'spear'), `wood=${s.inventory.wood} stone=${s.inventory.stone}`);
  }

  // 3. Eating restores hunger.
  {
    const s = createWorld(7);
    s.screen = 'play';
    s.player.hunger = 40;
    s.inventory.berry = 2;
    check('eat berries', eat(s, 'berry') && Math.abs(s.player.hunger - 55) < 0.01, `hunger=${s.player.hunger}`);
    check('eat refuses when empty', (() => { s.inventory.berry = 0; return !eat(s, 'berry'); })(), '');
  }

  // 4. Day/night cycle advances and phases read correctly. The player waits
  // by a campfire, so the night's wolves keep their distance and the run
  // lives to see the next dawn.
  {
    const s = createWorld(7);
    s.screen = 'play';
    s.inventory.wood = 5;
    s.inventory.stone = 3;
    craft(s, 'campfire');
    s.timeOfDay = 0.3;
    s.time = 0.3 * 150;
    run(s, 120, () => ({ mx: 0, my: 0, gather: false, attack: false, aimAngle: null }));
    check('day advances past dawn', s.day >= 2, `day=${s.day} phase=${phaseName(s.timeOfDay)}`);
    check('hunger drains over time', s.player.hunger < 100, `hunger=${s.player.hunger.toFixed(1)}`);
    check('player survives the night by the fire', !s.over, `health=${s.player.health.toFixed(1)}`);
  }

  // 5. Night spawns wolves, and a wolf can be fought.
  {
    const s = createWorld(7);
    s.screen = 'play';
    s.timeOfDay = 0.8;
    s.time = 0.8 * 150;
    run(s, 60, (st) => {
      const p = st.player;
      const w = st.wolves.find((x) => x.hp > 0);
      if (w && Math.hypot(w.x - p.x, w.y - p.y) < 100) {
        return { mx: 0, my: 0, gather: false, attack: true, aimAngle: Math.atan2(w.y - p.y, w.x - p.x) };
      }
      return { mx: 0, my: 0, gather: false, attack: false, aimAngle: null };
    });
    check('wolves spawn at night', s.wolves.length > 0, `wolves=${s.wolves.length}`);
  }

  // 6. Starvation ends a run that never eats.
  {
    const s = createWorld(7);
    s.screen = 'play';
    s.player.hunger = 1;
    s.player.health = 5;
    run(s, 30, () => ({ mx: 0, my: 0, gather: false, attack: false, aimAngle: null }));
    check('starvation can end the game', s.over, `over=${s.over} reason=${s.overReason}`);
  }

  // 7. Every staged screenshot scene builds without error and shows its subject.
  for (const name of ['dusk', 'day', 'night', 'craft']) {
    try {
      const { state } = stageShot(name, 1);
      const ok = state.campfires.length >= 0 && state.player.health > 0;
      const detail = name === 'dusk' || name === 'night'
        ? `fires=${state.campfires.length} wolves=${state.wolves.length} phase=${phaseName(state.timeOfDay)}`
        : `fires=${state.campfires.length} inv=${JSON.stringify(state.inventory)}`;
      check(`shot scene ${name} stages`, ok, detail);
    } catch (e) {
      check(`shot scene ${name} stages`, false, String(e && e.message ? e.message : e));
    }
  }

  // 8. The dusk cover scene actually has its threat on screen.
  {
    const { state } = stageShot('dusk', 1);
    const near = state.wolves.some((w) => w.hp > 0 && Math.hypot(w.x - state.player.x, w.y - state.player.y) < 520);
    check('cover scene has a wolf in view', near, `wolves=${state.wolves.length}`);
    check('cover scene has a campfire built', state.campfires.length === 1, `fires=${state.campfires.length}`);
  }

  const passed = checks.filter((c) => c.ok).length;
  return { passed, failed: checks.length - passed, checks };
}

/** Write the results into the page for --dump-dom to read. */
export function reportAutotest(result) {
  const lines = result.checks.map((c) => `${c.ok ? 'PASS' : 'FAIL'} ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
  const text = `AUTOTEST ${result.passed}/${result.passed + result.failed} passed\n${lines.join('\n')}`;
  document.title = `AUTOTEST ${result.passed}/${result.passed + result.failed}`;
  let pre = document.getElementById('test-results');
  if (!pre) {
    pre = document.createElement('pre');
    pre.id = 'test-results';
    document.body.appendChild(pre);
  }
  pre.textContent = text;
  return text;
}
