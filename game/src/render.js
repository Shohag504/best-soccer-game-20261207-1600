// All drawing. One clear job: turn the world state into a picture on the canvas.
// No game logic here beyond reading the world.
import { CONFIG } from './config.js';
import { clockText, scoreText } from './world.js';
import { goalMouth } from './physics.js';

const P = CONFIG.pitch;
const C = CONFIG.canvasWidth;
const H = CONFIG.canvasHeight;

// Crowd dots, laid out once from a fixed seed so the stands look the same
// every frame. Each dot knows its seat and its jump phase.
const CROWD = (() => {
  let seed = 20261207;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const dots = [];
  const palette = ['#ffd23e', '#ff8a5c', '#7ee081', '#8ecbff', '#ff6b9d', '#e8e8e8', '#c9a86a'];
  // Top and bottom stands.
  for (let x = 14; x < C - 14; x += 13) {
    for (let y = 12; y < 66; y += 13) dots.push({ x: x + rnd() * 6, y: y + rnd() * 5, c: palette[Math.floor(rnd() * palette.length)], ph: rnd() * 6.28 });
    for (let y = H - 62; y < H - 10; y += 13) dots.push({ x: x + rnd() * 6, y: y + rnd() * 5, c: palette[Math.floor(rnd() * palette.length)], ph: rnd() * 6.28 });
  }
  // Side stands.
  for (let y = 100; y < H - 100; y += 13) {
    for (let x = 12; x < 82; x += 13) dots.push({ x: x + rnd() * 6, y: y + rnd() * 5, c: palette[Math.floor(rnd() * palette.length)], ph: rnd() * 6.28 });
    for (let x = C - 82; x < C - 12; x += 13) dots.push({ x: x + rnd() * 6, y: y + rnd() * 5, c: palette[Math.floor(rnd() * palette.length)], ph: rnd() * 6.28 });
  }
  return dots;
})();

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStands(ctx, world, time) {
  ctx.fillStyle = '#1d2b45';
  ctx.fillRect(0, 0, C, H);
  // Stand tiers.
  ctx.fillStyle = '#26395c';
  ctx.fillRect(0, 0, C, 76);
  ctx.fillRect(0, H - 76, C, 76);
  ctx.fillRect(0, 76, 88, H - 152);
  ctx.fillRect(C - 88, 76, 88, H - 152);
  // Crowd.
  const jump = world.crowdEnergy;
  for (const d of CROWD) {
    const lift = jump > 0.02 ? Math.abs(Math.sin(time * 9 + d.ph)) * 7 * jump : 0;
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y - lift, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Advertising boards between stands and pitch.
  ctx.fillStyle = '#0f1830';
  ctx.fillRect(P.x - 8, P.y - 8, P.w + 16, 4);
  ctx.fillRect(P.x - 8, P.y + P.h + 4, P.w + 16, 4);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('KICKOFF CLASH  •  MAKE.FUN  •  AZURE vs CRIMSON', C / 2, P.y + P.h + 15);
}

function drawPitch(ctx) {
  // Mowing stripes.
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3da33d' : '#359636';
    ctx.fillRect(P.x + (i * P.w) / stripes, P.y, P.w / stripes + 1, P.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(P.x, P.y, P.w, P.h);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(P.x + P.w / 2, P.y);
  ctx.lineTo(P.x + P.w / 2, P.y + P.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(P.x + P.w / 2, P.y + P.h / 2, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(P.x + P.w / 2, P.y + P.h / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes, six-yard boxes, spots and corner arcs.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? P.x : P.x + P.w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + dir * 150), P.y + 104, 150, P.h - 208);
    ctx.strokeRect(Math.min(x0, x0 + dir * 62), P.y + 178, 62, P.h - 356);
    ctx.beginPath();
    ctx.arc(x0 + dir * 108, P.y + P.h / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    for (const cy of [P.y, P.y + P.h]) {
      ctx.beginPath();
      ctx.arc(x0, cy, 18, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI);
      ctx.stroke();
    }
  }
}

function drawGoals(ctx) {
  const mouth = goalMouth();
  for (const side of [0, 1]) {
    const x0 = side === 0 ? P.x - CONFIG.goalDepth : P.x + P.w;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(x0, mouth.top, CONFIG.goalDepth, CONFIG.goalWidth);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(x0, mouth.top, CONFIG.goalDepth, CONFIG.goalWidth);
    // Net mesh.
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let gx = x0 + 6; gx < x0 + CONFIG.goalDepth; gx += 6) {
      ctx.beginPath();
      ctx.moveTo(gx, mouth.top);
      ctx.lineTo(gx, mouth.bottom);
      ctx.stroke();
    }
    for (let gy = mouth.top + 8; gy < mouth.bottom; gy += 8) {
      ctx.beginPath();
      ctx.moveTo(x0, gy);
      ctx.lineTo(x0 + CONFIG.goalDepth, gy);
      ctx.stroke();
    }
    // Posts.
    ctx.fillStyle = '#ff5a4e';
    ctx.fillRect(side === 0 ? P.x - 4 : P.x + P.w - 2, mouth.top - 4, 6, 8);
    ctx.fillRect(side === 0 ? P.x - 4 : P.x + P.w - 2, mouth.bottom - 4, 6, 8);
  }
}

function drawPlayers(ctx, world) {
  for (const p of world.players) {
    const team = p.team === 'home' ? CONFIG.home : CONFIG.away;
    const isControlled = world.controlled === p && world.state === 'play';
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 9, 12, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled-player ring.
    if (isControlled) {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, CONFIG.playerRadius + 6, 0, Math.PI * 2);
      ctx.stroke();
      // Direction arrow.
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(p.face) * 26, p.y + Math.sin(p.face) * 26);
      ctx.lineTo(p.x + Math.cos(p.face + 2.6) * 18, p.y + Math.sin(p.face + 2.6) * 18);
      ctx.lineTo(p.x + Math.cos(p.face - 2.6) * 18, p.y + Math.sin(p.face - 2.6) * 18);
      ctx.closePath();
      ctx.fill();
    }
    // Kit.
    ctx.fillStyle = team.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, CONFIG.playerRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (p.role === 'GK') {
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.arc(p.x, p.y, CONFIG.playerRadius - 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Number.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y + 0.5);
    // Stamina arc for the controlled player.
    if (isControlled) {
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, CONFIG.playerRadius + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = p.stamina > 25 ? '#7ee081' : '#ff5a4e';
      ctx.beginPath();
      ctx.arc(p.x, p.y, CONFIG.playerRadius + 10, -Math.PI / 2, -Math.PI / 2 + (p.stamina / 100) * Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawBall(ctx, world) {
  const b = world.ball;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(b.x + 2, b.y + 5, 8, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, b.y, CONFIG.ballRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#222222';
  ctx.beginPath();
  ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(b.x - 4.5, b.y - 3.5, 1.4, 0, Math.PI * 2);
  ctx.arc(b.x + 4.5, b.y - 3.5, 1.4, 0, Math.PI * 2);
  ctx.arc(b.x, b.y + 5, 1.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawConfetti(ctx, world) {
  for (const c of world.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawScoreboard(ctx, world) {
  const w = 430;
  const x = C / 2 - w / 2;
  const y = 10;
  ctx.fillStyle = 'rgba(10,16,32,0.92)';
  roundRect(ctx, x, y, w, 52, 10);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = CONFIG.home.color;
  ctx.fillText(CONFIG.home.name, x + 78, y + 27);
  ctx.fillStyle = CONFIG.away.color;
  ctx.fillText(CONFIG.away.name, x + w - 78, y + 27);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(scoreText(world), C / 2, y + 27);
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText(clockText(world), C / 2, y + 47);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#bcd0ff';
  ctx.textAlign = 'left';
  ctx.fillText('KICKOFF CLASH', 16, 26);
  ctx.textAlign = 'right';
  ctx.fillText(world.state === 'fulltime' ? 'FULL TIME' : '2:00 MATCH', C - 16, 26);
}

function drawHints(ctx, world) {
  // A clean control strip along the bottom, so the stamina bar and the
  // control hints never sit on top of the crowd dots.
  ctx.fillStyle = '#1d2b45';
  ctx.fillRect(0, H - 48, C, 48);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const p = world.controlled;
  const stamina = p ? Math.round(p.stamina) : 100;
  ctx.fillText(`STAMINA ${stamina}`, 16, H - 34);
  ctx.fillStyle = '#2c2c2c';
  roundRect(ctx, 16, H - 26, 150, 10, 5);
  ctx.fill();
  ctx.fillStyle = stamina > 25 ? '#7ee081' : '#ff5a4e';
  roundRect(ctx, 16, H - 26, Math.max(6, (150 * stamina) / 100), 10, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.textAlign = 'right';
  ctx.fillText('Move WASD / Arrows  •  SPACE shoot  •  X / Click pass  •  SHIFT sprint  •  M mute', C - 16, H - 22);
}

function banner(ctx, title, sub, color) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(8,12,26,0.72)';
  ctx.fillRect(0, H / 2 - 92, C, 184);
  ctx.fillStyle = color;
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 18;
  ctx.fillText(title, C / 2, H / 2 - 22);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(sub, C / 2, H / 2 + 52);
  ctx.restore();
}

function drawTitle(ctx, world, time) {
  ctx.fillStyle = 'rgba(8,12,26,0.66)';
  ctx.fillRect(0, 0, C, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 74px system-ui, sans-serif';
  ctx.fillText('KICKOFF CLASH', C / 2, 190);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('AZURE  vs  CRIMSON  —  5-a-side, 2:00 on the clock', C / 2, 258);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#cfe0ff';
  ctx.fillText('Move with WASD or arrows — SPACE to shoot, X or click to pass, SHIFT to sprint.', C / 2, 312);
  ctx.fillText('Your ringed player switches to the Azure player nearest the ball.', C / 2, 344);
  ctx.fillText('Outrun the press, pick a pass, and beat the keeper. First to the final whistle wins.', C / 2, 376);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 26px system-ui, sans-serif';
  const blink = Math.floor(time * 2) % 2 === 0;
  if (blink) ctx.fillText('Press ENTER to kick off', C / 2, 452);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('An original game — no licensed teams, no borrowed art.', C / 2, 500);
}

function drawFullTime(ctx, world, time) {
  ctx.fillStyle = 'rgba(8,12,26,0.72)';
  ctx.fillRect(0, 0, C, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const { home, away } = world.score;
  const result = home > away ? 'AZURE WIN!' : away > home ? 'CRIMSON WIN!' : 'IT’S A DRAW!';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('FULL TIME', C / 2, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(`${CONFIG.home.name}  ${home}  —  ${away}  ${CONFIG.away.name}`, C / 2, 292);
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillStyle = home === away ? '#cfe0ff' : '#7ee081';
  ctx.fillText(result, C / 2, 352);
  ctx.font = '19px system-ui, sans-serif';
  ctx.fillStyle = '#cfe0ff';
  ctx.fillText(`Shots  AZU ${world.shots.home} – ${world.shots.away} CRI      Passes  AZU ${world.passes.home} – ${world.passes.away} CRI`, C / 2, 408);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 24px system-ui, sans-serif';
  const blink = Math.floor(time * 2) % 2 === 0;
  if (blink) ctx.fillText('Press R for a rematch', C / 2, 470);
}

export function drawWorld(ctx, world, time) {
  drawStands(ctx, world, time);
  drawPitch(ctx);
  drawGoals(ctx);
  drawPlayers(ctx, world);
  drawBall(ctx, world);
  drawConfetti(ctx, world);
  if (world.goalFlash > 0) {
    ctx.fillStyle = `rgba(255,210,62,${0.16 * world.goalFlash})`;
    ctx.fillRect(0, 0, C, H);
  }
  drawScoreboard(ctx, world);
  if (world.state === 'play' || world.state === 'goal') drawHints(ctx, world);
  if (world.state === 'goal') {
    const scorer = world.lastGoalTeam === 'home' ? CONFIG.home.name : CONFIG.away.name;
    banner(ctx, 'GOAL!', `${scorer} score — ${scoreText(world)}`, '#ffd23e');
  } else if (world.state === 'title') {
    drawTitle(ctx, world, time);
  } else if (world.state === 'fulltime') {
    drawFullTime(ctx, world, time);
  }
}
