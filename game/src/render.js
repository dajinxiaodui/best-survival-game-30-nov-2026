// Emberfall Vale — everything drawn: the world, the night and its lights,
// the weather, and the HUD in the same painted style as the world.
import { ITEMS, LIGHT, NODES, PLAYER, RECIPES, WORLD, WOLF } from './config.js';
import { canAfford, darknessAt, isNight, phaseName, recipeAvailable } from './world.js';

const TAU = Math.PI * 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Camera: follows the player, clamped so it never shows past the world's edge. */
export function cameraFor(state, viewW, viewH) {
  const p = state.player;
  return {
    x: clamp(p.x - viewW / 2, 0, Math.max(0, WORLD.width - viewW)),
    y: clamp(p.y - viewH / 2, 0, Math.max(0, WORLD.height - viewH)),
  };
}

function drawGround(ctx, cam, viewW, viewH, state) {
  // Meadow base with a slow mottling of darker grass.
  ctx.fillStyle = '#5d7a3d';
  ctx.fillRect(cam.x, cam.y, viewW, viewH);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cam.x, cam.y, viewW, viewH);
  ctx.clip();
  for (let i = 0; i < 90; i += 1) {
    const gx = ((i * 379) % WORLD.width);
    const gy = ((i * 557) % WORLD.height);
    if (gx < cam.x - 90 || gx > cam.x + viewW + 90 || gy < cam.y - 90 || gy > cam.y + viewH + 90) continue;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(70, 100, 45, 0.35)' : 'rgba(140, 165, 80, 0.25)';
    ctx.beginPath();
    ctx.ellipse(gx, gy, 60 + (i % 5) * 14, 40 + (i % 4) * 10, (i % 7) * 0.4, 0, TAU);
    ctx.fill();
  }
  // A worn dirt path across the vale, where the wayfarer first woke.
  ctx.strokeStyle = 'rgba(178, 148, 100, 0.5)';
  ctx.lineWidth = 46;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(120, WORLD.height - 160);
  ctx.bezierCurveTo(700, WORLD.height - 420, 1500, 500, WORLD.width - 140, 260);
  ctx.stroke();
  ctx.restore();
  // World edge: a ring of dark pines so the vale feels enclosed.
  ctx.strokeStyle = '#3c5a2e';
  ctx.lineWidth = 34;
  ctx.strokeRect(8, 8, WORLD.width - 16, WORLD.height - 16);
}

function drawTree(ctx, n, t) {
  const sway = Math.sin(t * 0.9 + n.sway) * 3;
  const r = NODES.tree.radius;
  ctx.fillStyle = '#6b4a2a';
  ctx.fillRect(n.x - 5, n.y - 6, 10, 22);
  const greens = ['#3f6b2f', '#4d7a35', '#35602a'];
  const g = greens[n.variant];
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(n.x + sway, n.y - 26, r + 6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = n.variant === 1 ? '#5d8a3e' : '#46702f';
  ctx.beginPath();
  ctx.arc(n.x + sway - 10, n.y - 14, r - 4, 0, TAU);
  ctx.arc(n.x + sway + 11, n.y - 16, r - 6, 0, TAU);
  ctx.fill();
  if (n.hp < n.maxHp) {
    ctx.fillStyle = 'rgba(20, 20, 20, 0.55)';
    ctx.fillRect(n.x - 18, n.y - 58, 36, 5);
    ctx.fillStyle = '#e8c85a';
    ctx.fillRect(n.x - 18, n.y - 58, 36 * (n.hp / n.maxHp), 5);
  }
}

function drawRock(ctx, n) {
  ctx.fillStyle = '#8b939e';
  ctx.beginPath();
  ctx.ellipse(n.x, n.y, NODES.rock.radius, NODES.rock.radius - 6, -0.3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#aab2bd';
  ctx.beginPath();
  ctx.ellipse(n.x - 5, n.y - 6, 12, 8, -0.3, 0, TAU);
  ctx.fill();
  if (n.hp < n.maxHp) {
    ctx.fillStyle = 'rgba(20, 20, 20, 0.55)';
    ctx.fillRect(n.x - 18, n.y - 34, 36, 5);
    ctx.fillStyle = '#e8c85a';
    ctx.fillRect(n.x - 18, n.y - 34, 36 * (n.hp / n.maxHp), 5);
  }
}

function drawBush(ctx, n, t) {
  const sway = Math.sin(t * 1.4 + n.sway) * 2;
  ctx.fillStyle = '#2f5c28';
  ctx.beginPath();
  ctx.arc(n.x + sway, n.y - 6, 18, 0, TAU);
  ctx.arc(n.x + sway - 12, n.y, 12, 0, TAU);
  ctx.arc(n.x + sway + 12, n.y, 12, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#d84a6b';
  for (let i = 0; i < 5; i += 1) {
    const bx = n.x + sway + Math.cos(i * 1.9 + n.variant) * 11;
    const by = n.y - 6 + Math.sin(i * 1.9 + n.variant) * 8;
    ctx.beginPath();
    ctx.arc(bx, by, 3.2, 0, TAU);
    ctx.fill();
  }
}

function drawGrass(ctx, n, t) {
  const sway = Math.sin(t * 1.8 + n.sway) * 4;
  ctx.strokeStyle = '#c9b458';
  ctx.lineWidth = 2;
  for (let i = -1; i <= 1; i += 1) {
    ctx.beginPath();
    ctx.moveTo(n.x + i * 6, n.y);
    ctx.quadraticCurveTo(n.x + i * 6 + sway, n.y - 10, n.x + i * 6 + sway * 1.6, n.y - 16);
    ctx.stroke();
  }
}

function drawNode(ctx, n, t) {
  if (!n.alive) return;
  if (n.kind === 'tree') drawTree(ctx, n, t);
  else if (n.kind === 'rock') drawRock(ctx, n);
  else if (n.kind === 'bush') drawBush(ctx, n, t);
  else drawGrass(ctx, n, t);
}

function drawCampfire(ctx, f, state) {
  const t = state.time;
  const flick = Math.sin(t * 11 + f.x) * 0.5 + Math.sin(t * 23 + f.y) * 0.3;
  ctx.fillStyle = '#7d838d';
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * TAU;
    ctx.beginPath();
    ctx.arc(f.x + Math.cos(a) * 22, f.y + Math.sin(a) * 14, 6, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#4a3220';
  ctx.beginPath();
  ctx.ellipse(f.x, f.y + 4, 16, 7, 0, 0, TAU);
  ctx.fill();
  // Flame: three layered tongues that never sit still.
  const flame = (scale, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(f.x - 9 * scale, f.y + 2);
    ctx.quadraticCurveTo(f.x - 10 * scale, f.y - 22 * scale + flick * 3, f.x + flick * 2, f.y - 30 * scale + flick * 2);
    ctx.quadraticCurveTo(f.x + 10 * scale, f.y - 20 * scale - flick * 2, f.x + 9 * scale, f.y + 2);
    ctx.closePath();
    ctx.fill();
  };
  flame(1, '#ff7a26');
  flame(0.62, '#ffb03c');
  flame(0.34, '#ffe08a');
  // Embers rising off the fire.
  ctx.fillStyle = 'rgba(255, 170, 60, 0.8)';
  for (let i = 0; i < 5; i += 1) {
    const rise = ((t * 26 + i * 37) % 60);
    ctx.fillRect(f.x - 8 + ((i * 13) % 16), f.y - 10 - rise, 2.5, 2.5);
  }
}

function drawPlayer(ctx, state) {
  const p = state.player;
  const bob = p.moving ? Math.sin(p.steps) * 2 : Math.sin(state.time * 2) * 1;
  ctx.save();
  ctx.translate(p.x, p.y + bob * 0.4);
  if (p.hurtFlash > 0) {
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(state.time * 30);
  }
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 15, 6, 0, 0, TAU);
  ctx.fill();
  // Cloak: a wayfarer's teal cloak, hood up.
  ctx.fillStyle = '#2e6f6a';
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.quadraticCurveTo(13, -6, 12, 12);
  ctx.quadraticCurveTo(0, 17, -12, 12);
  ctx.quadraticCurveTo(-13, -6, 0, -14);
  ctx.fill();
  ctx.fillStyle = '#35907f';
  ctx.beginPath();
  ctx.arc(0, -12, 9, 0, TAU);
  ctx.fill();
  // Face in shadow under the hood, looking where the player looks.
  const fx = Math.cos(p.facing) * 3;
  const fy = Math.sin(p.facing) * 3;
  ctx.fillStyle = '#e8c9a0';
  ctx.beginPath();
  ctx.arc(fx, -11 + fy * 0.5, 5.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(fx - 2, -12 + fy * 0.5, 1.1, 0, TAU);
  ctx.arc(fx + 2, -12 + fy * 0.5, 1.1, 0, TAU);
  ctx.fill();
  // Equipped tool in hand.
  const hx = Math.cos(p.facing) * 16;
  const hy = Math.sin(p.facing) * 14;
  if (state.tools.spear) {
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx - Math.cos(p.facing) * 14, hy - Math.sin(p.facing) * 14);
    ctx.lineTo(hx + Math.cos(p.facing) * 16, hy + Math.sin(p.facing) * 16);
    ctx.stroke();
    ctx.fillStyle = '#c8ccd2';
    ctx.beginPath();
    ctx.moveTo(hx + Math.cos(p.facing) * 24, hy + Math.sin(p.facing) * 24);
    ctx.lineTo(hx + Math.cos(p.facing + 2.6) * 8, hy + Math.sin(p.facing + 2.6) * 8);
    ctx.lineTo(hx + Math.cos(p.facing - 2.6) * 8, hy + Math.sin(p.facing - 2.6) * 8);
    ctx.closePath();
    ctx.fill();
  } else if (state.tools.axe) {
    ctx.strokeStyle = '#8a6a3a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx + Math.cos(p.facing) * 12, hy + Math.sin(p.facing) * 12);
    ctx.stroke();
    ctx.fillStyle = '#9aa3ad';
    ctx.fillRect(hx + Math.cos(p.facing) * 10 - 4, hy + Math.sin(p.facing) * 10 - 4, 9, 8);
  }
  if (state.tools.torch) {
    ctx.fillStyle = '#ffb03c';
    ctx.beginPath();
    ctx.arc(hx - 14, hy - 6, 4, 0, TAU);
    ctx.fill();
  }
  // Attack swing arc.
  if (p.swing > 0) {
    const prog = 1 - p.swing / 0.28;
    const a0 = p.swingAngle - PLAYER.attackArc / 2 + prog * PLAYER.attackArc;
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER.attackRange * 0.8, a0 - 0.5, a0 + 0.5);
    ctx.stroke();
  }
  // Gather progress ring over the node being worked.
  if (p.gatherTarget) {
    const n = p.gatherTarget;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(n.x, n.y - 30, 13, -Math.PI / 2, -Math.PI / 2 + TAU * (p.gatherProgress / 0.9));
    ctx.stroke();
  }
  ctx.restore();
}

function drawWolf(ctx, w, state) {
  const t = state.time + w.phase;
  const run = Math.sin(t * 10) * 3;
  ctx.save();
  ctx.translate(w.x, w.y);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 10, 16, 6, 0, 0, TAU);
  ctx.fill();
  const dir = Math.atan2(state.player.y - w.y, state.player.x - w.x);
  ctx.rotate(dir);
  ctx.fillStyle = '#6a6f78';
  ctx.beginPath();
  ctx.ellipse(0, 0, 20, 11, 0, 0, TAU); // body
  ctx.fill();
  ctx.beginPath();
  ctx.arc(18, 0, 9, 0, TAU); // head
  ctx.fill();
  ctx.beginPath(); // ears
  ctx.moveTo(14, -8);
  ctx.lineTo(17, -15);
  ctx.lineTo(20, -7);
  ctx.closePath();
  ctx.moveTo(20, 7);
  ctx.lineTo(23, 14);
  ctx.lineTo(26, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#565b64'; // tail
  ctx.beginPath();
  ctx.ellipse(-20, run * 0.4, 10, 4, 0.5, 0, TAU);
  ctx.fill();
  // Legs, mid-stride.
  ctx.strokeStyle = '#565b64';
  ctx.lineWidth = 3;
  for (const [lx, ph] of [[-10, 0], [10, Math.PI]]) {
    const s = Math.sin(t * 10 + ph) * 4;
    ctx.beginPath();
    ctx.moveTo(lx, 6);
    ctx.lineTo(lx + s, 13);
    ctx.stroke();
  }
  // Eyes: pale at day, glowing at night.
  ctx.fillStyle = isNight(state.timeOfDay) ? '#ffd94a' : '#e8e4d8';
  ctx.beginPath();
  ctx.arc(21, -3.5, 1.8, 0, TAU);
  ctx.arc(21, 3.5, 1.8, 0, TAU);
  ctx.fill();
  // Health bar when hurt.
  if (w.hp < WOLF.hp) {
    ctx.rotate(-dir);
    ctx.fillStyle = 'rgba(20, 20, 20, 0.6)';
    ctx.fillRect(-18, -26, 36, 5);
    ctx.fillStyle = '#e05a4a';
    ctx.fillRect(-18, -26, 36 * (w.hp / WOLF.hp), 5);
  }
  ctx.restore();
}

function drawParticles(ctx, state) {
  for (const pt of state.particles) {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
}

function drawFloats(ctx, state) {
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px system-ui, sans-serif';
  for (const f of state.floats) {
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

/** Night darkness with holes of warm light cut out around the player and fires. */
function drawLighting(ctx, cam, viewW, viewH, state) {
  const dark = darknessAt(state.timeOfDay);
  if (dark <= 0.01) return;
  const light = document.createElement('canvas');
  light.width = viewW;
  light.height = viewH;
  const lctx = light.getContext('2d');
  lctx.fillStyle = `rgba(8, 10, 34, ${dark})`;
  lctx.fillRect(0, 0, viewW, viewH);
  lctx.globalCompositeOperation = 'destination-out';
  const hole = (wx, wy, radius, strength) => {
    const x = wx - cam.x;
    const y = wy - cam.y;
    if (x < -radius || x > viewW + radius || y < -radius || y > viewH + radius) return;
    const g = lctx.createRadialGradient(x, y, radius * 0.15, x, y, radius);
    g.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.fillStyle = g;
    lctx.beginPath();
    lctx.arc(x, y, radius, 0, TAU);
    lctx.fill();
  };
  const rainDim = state.rain > 0 ? 0.85 : 1;
  hole(state.player.x, state.player.y, (state.tools.torch ? LIGHT.torch : LIGHT.player) * rainDim, 0.96);
  for (const f of state.campfires) {
    const flick = 1 + Math.sin(state.time * 9 + f.x) * 0.06;
    hole(f.x, f.y, LIGHT.campfire * flick, 0.98);
  }
  ctx.drawImage(light, 0, 0);
  // Warm tint inside the lit circle, so firelight reads as firelight.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const f of state.campfires) {
    const x = f.x - cam.x;
    const y = f.y - cam.y;
    const g = ctx.createRadialGradient(x, y, 4, x, y, 120);
    g.addColorStop(0, 'rgba(255, 150, 50, 0.20)');
    g.addColorStop(1, 'rgba(255, 150, 50, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 120, y - 120, 240, 240);
  }
  ctx.restore();
}

function drawRain(ctx, cam, viewW, viewH, state) {
  if (state.rain <= 0) return;
  ctx.strokeStyle = 'rgba(180, 200, 230, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 90; i += 1) {
    const x = cam.x + ((i * 173 + state.time * 420) % (viewW + 80)) - 40;
    const y = cam.y + ((i * 251 + state.time * 640) % (viewH + 80)) - 40;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 6, y + 16);
  }
  ctx.stroke();
}

/**
 * Eyes in the dark: after the night overlay, each wolf's eyes glow where it
 * stands, so the threat reads even outside the firelight. The glow is
 * strongest at deep night and fades to nothing by day.
 */
function drawWolfEyes(ctx, cam, viewW, viewH, state) {
  const dark = darknessAt(state.timeOfDay);
  if (dark < 0.15) return;
  const p = state.player;
  for (const w of state.wolves) {
    if (w.hp <= 0) continue;
    const x = w.x - cam.x;
    const y = w.y - cam.y;
    if (x < -30 || x > viewW + 30 || y < -30 || y > viewH + 30) continue;
    const dir = Math.atan2(p.y - w.y, p.x - w.x);
    const ex = Math.cos(dir);
    const ey = Math.sin(dir);
    const px = -ey;
    const py = ex;
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 26);
    glow.addColorStop(0, `rgba(255, 217, 74, ${0.35 * dark})`);
    glow.addColorStop(1, 'rgba(255, 217, 74, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 217, 74, ${0.55 + 0.45 * dark})`;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(x + ex * 18 + px * 3.5 * s, y + ey * 18 + py * 3.5 * s, 2.6, 0, TAU);
      ctx.fill();
    }
  }
}

/** The world itself, without HUD. */
export function drawWorld(ctx, state, viewW, viewH) {
  const cam = cameraFor(state, viewW, viewH);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawGround(ctx, cam, viewW, viewH, state);
  // Draw order: nodes and fires sorted by y, so nearer things overlap farther ones.
  const drawables = [];
  for (const n of state.nodes) if (n.alive) drawables.push({ y: n.y, draw: () => drawNode(ctx, n, state.time) });
  for (const f of state.campfires) drawables.push({ y: f.y, draw: () => drawCampfire(ctx, f, state) });
  for (const w of state.wolves) if (w.hp > 0) drawables.push({ y: w.y, draw: () => drawWolf(ctx, w, state) });
  drawables.push({ y: state.player.y, draw: () => drawPlayer(ctx, state) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();
  drawParticles(ctx, state);
  drawFloats(ctx, state);
  ctx.restore();
  drawLighting(ctx, cam, viewW, viewH, state);
  drawRain(ctx, cam, viewW, viewH, state);
  drawWolfEyes(ctx, cam, viewW, viewH, state);
  if (state.player.hurtFlash > 0) {
    ctx.fillStyle = `rgba(200, 30, 20, ${state.player.hurtFlash * 0.35})`;
    ctx.fillRect(0, 0, viewW, viewH);
  }
}

// ---- HUD ----

function bar(ctx, x, y, w, h, frac, fill, label, text) {
  ctx.fillStyle = 'rgba(10, 14, 10, 0.72)';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#2a2f26';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 6, y + h - 5);
  ctx.textAlign = 'right';
  ctx.fillText(text, x + w - 6, y + h - 5);
}

export function drawHUD(ctx, state, viewW, viewH, craftOpen) {
  const p = state.player;
  ctx.save();
  // Top-left: health and hunger.
  bar(ctx, 16, 16, 240, 20, p.health / PLAYER.maxHealth, '#c94a3a', '♥ Health', `${Math.ceil(p.health)}`);
  bar(ctx, 16, 42, 240, 20, p.hunger / PLAYER.maxHunger, '#e8a34c', '🍖 Hunger', `${Math.ceil(p.hunger)}`);
  if (p.hunger < 25) {
    ctx.fillStyle = p.hunger < 25 && Math.sin(state.time * 6) > 0 ? '#ffb03c' : 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Hungry! Eat berries (E) or cook a meal.', 16, 82);
  }
  // Top-centre: day and time dial.
  const cx = viewW / 2;
  ctx.fillStyle = 'rgba(10, 14, 10, 0.72)';
  ctx.beginPath();
  ctx.arc(cx, 34, 26, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#e8dcc0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, 34, 26, 0, TAU);
  ctx.stroke();
  const ang = -Math.PI / 2 + state.timeOfDay * TAU;
  ctx.strokeStyle = '#ffd94a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, 34);
  ctx.lineTo(cx + Math.cos(ang) * 20, 34 + Math.sin(ang) * 20);
  ctx.stroke();
  ctx.fillStyle = '#ffd94a';
  ctx.beginPath();
  ctx.arc(cx + Math.cos(ang) * 20, 34 + Math.sin(ang) * 20, 4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Day ${state.day} — ${phaseName(state.timeOfDay)}`, cx, 78);
  if (state.rain > 0) {
    ctx.fillStyle = '#b8c8e8';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('🌧 Rain', cx, 98);
  }
  // Top-right: tools owned.
  const tools = [];
  if (state.tools.axe) tools.push('🪓 Axe');
  if (state.tools.torch) tools.push('🔥 Torch');
  if (state.tools.spear) tools.push('🔱 Spear');
  if (tools.length > 0) {
    ctx.fillStyle = 'rgba(10, 14, 10, 0.72)';
    ctx.fillRect(viewW - 16 - tools.join('  ').length * 8 - 16, 16, tools.join('  ').length * 8 + 16, 26);
    ctx.fillStyle = '#fff';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(tools.join('   '), viewW - 24, 34);
  }
  // Bottom-centre: inventory hotbar.
  const items = ['wood', 'stone', 'berry', 'fiber', 'meat', 'meal'];
  const slot = 64;
  const slotH = 66;
  const totalW = items.length * slot + (items.length - 1) * 6;
  let sx = (viewW - totalW) / 2;
  const sy = viewH - 86;
  ctx.textAlign = 'center';
  for (const id of items) {
    const count = state.inventory[id] ?? 0;
    ctx.fillStyle = 'rgba(10, 14, 10, 0.78)';
    ctx.fillRect(sx, sy, slot, slotH);
    ctx.strokeStyle = count > 0 ? ITEMS[id].color : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, slot - 2, slotH - 2);
    ctx.fillStyle = ITEMS[id].color;
    ctx.beginPath();
    ctx.arc(sx + slot / 2, sy + 18, 10, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(`${count}`, sx + slot / 2, sy + 44);
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(ITEMS[id].name, sx + slot / 2, sy + 60);
    sx += slot + 6;
  }
  // Controls hint, top-left under the bars.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('WASD move · hold click / Space to gather · click to attack · E eat · C craft · P pause · M mute', 16, 100);
  // Objective / message line above the hotbar.
  const msg = state.time < state.messageUntil ? state.message : objectiveLine(state);
  if (msg) {
    ctx.fillStyle = 'rgba(10, 14, 10, 0.72)';
    const w = ctx.measureText(msg).width + 24;
    ctx.fillRect((viewW - w) / 2, sy - 34, w, 24);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(msg, viewW / 2, sy - 17);
  }
  if (craftOpen) drawCraftPanel(ctx, state, viewW, viewH);
  ctx.restore();
}

function objectiveLine(state) {
  if (state.campfires.length === 0) return 'Gather 5 wood + 3 stone, then press C to build a campfire before night.';
  if (!state.tools.axe) return 'Craft a Stone Axe (C) to gather faster.';
  if (isNight(state.timeOfDay)) return 'Night — stay in the firelight. Wolves fear the flame.';
  return `Survive the vale — day ${state.day}. Gather, craft, eat.`;
}

function drawCraftPanel(ctx, state, viewW, viewH) {
  const pw = 340;
  const ph = 66 + RECIPES.length * 56;
  const px = viewW - pw - 16;
  const py = 60;
  ctx.fillStyle = 'rgba(12, 16, 12, 0.92)';
  ctx.fillRect(px, py, pw, ph);
  ctx.strokeStyle = '#e8c85a';
  ctx.lineWidth = 2;
  ctx.strokeRect(px, py, pw, ph);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Craft  (C to close)', px + 14, py + 26);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('Click a recipe, or press its number key.', px + 14, py + 44);
  let y = py + 58;
  RECIPES.forEach((r, i) => {
    const ok = canAfford(state, r.cost) && recipeAvailable(state, r);
    const cost = Object.entries(r.cost).map(([k, n]) => `${n} ${ITEMS[k].name}`).join(' + ');
    ctx.fillStyle = ok ? 'rgba(232, 200, 90, 0.16)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(px + 8, y, pw - 16, 48);
    ctx.fillStyle = ok ? '#fff' : 'rgba(255,255,255,0.55)';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText(`${i + 1} · ${r.name}`, px + 16, y + 18);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = ok ? '#ffd94a' : 'rgba(255,255,255,0.45)';
    ctx.fillText(cost, px + 16, y + 36);
    ctx.textAlign = 'right';
    ctx.fillStyle = ok ? '#8fd97a' : '#c96a5a';
    ctx.fillText(ok ? '✓ ready' : '—', px + pw - 18, y + 18);
    ctx.textAlign = 'left';
    y += 56;
  });
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('Roast Meal needs a campfire nearby.', px + 14, py + ph - 10);
}

export function drawTitle(ctx, state, viewW, viewH) {
  drawWorld(ctx, state, viewW, viewH);
  ctx.fillStyle = 'rgba(8, 12, 20, 0.62)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb03c';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText('EMBERFALL VALE', viewW / 2, viewH / 2 - 120);
  ctx.fillStyle = '#ffe9b0';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('A survival game — one wayfarer, one vale, one long night at a time.', viewW / 2, viewH / 2 - 78);
  ctx.fillStyle = '#fff';
  ctx.font = '16px system-ui, sans-serif';
  const lines = [
    'You woke on the forest floor with nothing but the clothes on your back.',
    'Gather wood, stone, berries and fiber. Build a campfire before dark.',
    'Wolves hunt at night — firelight is the only thing they fear.',
    'Eat to stay alive. Survive as many days as you can.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, viewW / 2, viewH / 2 - 30 + i * 26));
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Click or press Enter to begin', viewW / 2, viewH / 2 + 130);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('WASD move · hold click / Space gather · click attack · E eat berries · C craft · P pause', viewW / 2, viewH / 2 + 162);
}

export function drawGameOver(ctx, state, viewW, viewH) {
  drawWorld(ctx, state, viewW, viewH);
  ctx.fillStyle = 'rgba(10, 6, 6, 0.72)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e05a4a';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('The vale claims another', viewW / 2, viewH / 2 - 90);
  ctx.fillStyle = '#fff';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText(state.overReason, viewW / 2, viewH / 2 - 48);
  const s = state.stats;
  ctx.font = '16px system-ui, sans-serif';
  const rows = [
    `Days survived: ${state.day}`,
    `Resources gathered: ${s.gathered}`,
    `Things crafted: ${s.crafted}`,
    `Wolves slain: ${s.wolvesSlain}`,
  ];
  rows.forEach((r, i) => ctx.fillText(r, viewW / 2, viewH / 2 + i * 28));
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Press R to try again', viewW / 2, viewH / 2 + 150);
}

export function drawPaused(ctx, viewW, viewH) {
  ctx.fillStyle = 'rgba(8, 12, 20, 0.55)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText('Paused', viewW / 2, viewH / 2);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('Press P to carry on', viewW / 2, viewH / 2 + 36);
}
