// Emberfall Vale — boot and the game loop. Wires input, sound and the
// renderer to the world, and honours the ?shot= and ?autotest=1 modes the
// maker uses for screenshots and self-tests.
import { VIEW } from './config.js';
import { attachInput, createInput, refreshMove } from './input.js';
import { createAudio, sfx, toggleMute, unlockAudio, updateFireSound } from './audio.js';
import { RECIPES, WORLD } from './config.js';
import { craft, createWorld, eat, isNight, stepWorld } from './world.js';
import { drawGameOver, drawHUD, drawPaused, drawTitle, drawWorld } from './render.js';
import { stageShot } from './shots.js';
import { reportAutotest, runAutotest } from './autotest.js';

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '1') || 1;
const shotName = params.get('shot');
const autotest = params.get('autotest') === '1';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

let state;
let craftOpen = false;
let viewW = VIEW.width;
let viewH = VIEW.height;

if (shotName) {
  // A staged scene: the world is played forward by the autopilot, then one
  // frame is drawn and the loop never starts — the screenshot is deterministic.
  const staged = stageShot(shotName, seed);
  state = staged.state;
  craftOpen = staged.craftOpen;
  viewW = VIEW.width;
  viewH = VIEW.height;
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;
  drawWorld(ctx, state, viewW, viewH);
  drawHUD(ctx, state, viewW, viewH, craftOpen);
  document.title = `Emberfall Vale — ${shotName}`;
} else {
  state = createWorld(seed);
  const input = createInput();
  const audio = createAudio();
  let last = performance.now();
  let dayChime = state.day;
  const setAim = (sx, sy) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = canvas.clientWidth;
    const vh = canvas.clientHeight;
    const scale = Math.min(vw / VIEW.width, vh / VIEW.height);
    const ox = (vw - VIEW.width * scale) / 2;
    const oy = (vh - VIEW.height * scale) / 2;
    const wx = (sx - ox) / scale;
    const wy = (sy - oy) / scale;
    // Convert view coordinates to world coordinates through the camera.
    const camX = Math.max(0, Math.min(WORLD.width - VIEW.width, state.player.x - VIEW.width / 2));
    const camY = Math.max(0, Math.min(WORLD.height - VIEW.height, state.player.y - VIEW.height / 2));
    input.aimX = camX + wx;
    input.aimY = camY + wy;
    input.aimAngle = Math.atan2(input.aimY - state.player.y, input.aimX - state.player.x);
  };

  attachInput(input, canvas, {
    setAim,
    onKey: (code) => {
      unlockAudio(audio);
      if (state.screen === 'title' && (code === 'Enter' || code === 'Space')) {
        state.screen = 'play';
        say('The vale is yours. Gather before dark.');
        return;
      }
      if (state.screen === 'play') {
        if (code === 'KeyC') {
          craftOpen = !craftOpen;
          return;
        }
        if (code === 'KeyP') {
          state.paused = !state.paused;
          return;
        }
        if (code === 'KeyM') {
          const muted = toggleMute(audio);
          say(muted ? 'Sound off.' : 'Sound on.');
          return;
        }
        if (code === 'KeyE') {
          if (state.inventory.meal > 0 && state.player.hunger < 60) {
            if (eat(state, 'meal')) sfx.eat(audio);
          } else if (eat(state, 'berry')) {
            sfx.eat(audio);
          }
          return;
        }
        if (craftOpen && /^Digit[1-5]$/.test(code)) {
          const recipe = RECIPES[Number(code.slice(5)) - 1];
          if (recipe && craft(state, recipe.id)) sfx.craft(audio);
          else sfx.denied(audio);
          return;
        }
      }
      if (state.over && code === 'KeyR') {
        restart();
      }
    },
    onClick: (sx, sy) => {
      unlockAudio(audio);
      if (state.screen === 'title') {
        state.screen = 'play';
        say('The vale is yours. Gather before dark.');
        return;
      }
      if (state.screen !== 'play' || state.paused || state.over) return;
      setAim(sx, sy);
      if (craftOpen) {
        // Clicking a recipe row in the craft panel crafts it.
        const pw = 340;
        const ph = 66 + RECIPES.length * 56;
        const px = viewW - pw - 16;
        const py = 60;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const vw = canvas.clientWidth;
        const vh = canvas.clientHeight;
        const scale = Math.min(vw / VIEW.width, vh / VIEW.height);
        const ox = (vw - VIEW.width * scale) / 2;
        const oy = (vh - VIEW.height * scale) / 2;
        const wx = (sx - ox) / scale;
        const wy = (sy - oy) / scale;
        if (wx >= px && wx <= px + pw && wy >= py + 58 && wy <= py + ph) {
          const idx = Math.floor((wy - (py + 58)) / 56);
          const recipe = RECIPES[idx];
          if (recipe) {
            if (craft(state, recipe.id)) sfx.craft(audio);
            else sfx.denied(audio);
          }
          return;
        }
      }
      input.attack = true;
    },
  });

  function say(text) {
    state.message = text;
    state.messageUntil = state.time + 4;
    state.log.push({ at: state.time, text });
    if (statusEl) statusEl.textContent = text;
  }

  function restart() {
    state = createWorld(seed);
    state.screen = 'play';
    craftOpen = false;
    dayChime = 1;
    say('A new dawn, a new chance. Gather before dark.');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    // Letterbox the 1280x800 view into the window, keeping the game's own
    // coordinates everywhere the renderer and the HUD use them.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
    const scale = Math.min(canvas.clientWidth / VIEW.width, canvas.clientHeight / VIEW.height) * dpr;
    const ox = (canvas.width - VIEW.width * scale) / 2;
    const oy = (canvas.height - VIEW.height * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#11141b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    viewW = VIEW.width;
    viewH = VIEW.height;

    if (state.screen === 'title') {
      drawTitle(ctx, state, viewW, viewH);
      return;
    }
    if (state.paused) {
      drawWorld(ctx, state, viewW, viewH);
      drawHUD(ctx, state, viewW, viewH, craftOpen);
      drawPaused(ctx, viewW, viewH);
      return;
    }
    if (!state.over) {
      const wasGathering = input.gather;
      const hadTarget = !!state.player.gatherTarget;
      const events = stepWorld(state, dt, {
        mx: input.mx,
        my: input.my,
        gather: input.gather,
        attack: input.attackQueued || input.attack,
        aimAngle: input.aimAngle,
      });
      input.attackQueued = false;
      input.attack = false;
      if (input.gather && state.player.gatherTarget && !hadTarget) sfx.chop(audio);
      if (wasGathering && state.player.gatherTarget && state.player.gatherProgress === 0 && hadTarget) sfx.pickup(audio);
      if (events & 2 && state.day !== dayChime) {
        dayChime = state.day;
        sfx.dawn(audio);
      }
      if (isNight(state.timeOfDay) && !state._duskPlayed) {
        state._duskPlayed = true;
        sfx.dusk(audio);
      }
      if (!isNight(state.timeOfDay)) state._duskPlayed = false;
      const nearFire = state.campfires.some((f) => Math.hypot(f.x - state.player.x, f.y - state.player.y) < 320);
      updateFireSound(audio, nearFire);
      if (state.player.hurtFlash > 0.4) sfx.hurt(audio);
    }
    drawWorld(ctx, state, viewW, viewH);
    drawHUD(ctx, state, viewW, viewH, craftOpen);
    if (state.over) drawGameOver(ctx, state, viewW, viewH);
  }

  window.addEventListener('resize', fitCanvas);
  fitCanvas();
  requestAnimationFrame(frame);
}

if (autotest) {
  const result = runAutotest();
  reportAutotest(result);
  document.title = `AUTOTEST ${result.passed}/${result.passed + result.failed}`;
}
