// Match state. One clear job: teams, formations, the clock, the score, the
// state machine (title -> play -> goal -> play -> fulltime) and stamina.
// Physics lives in physics.js, decisions in ai.js.
import { CONFIG } from './config.js';
import { makeRandom, range } from './random.js';
import { clamp, dribbleBall, goalMouth } from './physics.js';

const P = CONFIG.pitch;

// Formation slots as fractions of the pitch (x: 0 = own goal, 1 = enemy goal).
// Each side is mirrored: home attacks right, away attacks left.
const FORMATION = [
  { role: 'GK', x: 0.04, y: 0.5 },
  { role: 'DF', x: 0.28, y: 0.26 },
  { role: 'DF', x: 0.28, y: 0.74 },
  { role: 'FW', x: 0.58, y: 0.3 },
  { role: 'FW', x: 0.58, y: 0.7 },
];

export function makePlayer(team, index, slot) {
  return {
    team,
    index,
    role: slot.role,
    number: index + 1,
    x: 0,
    y: 0,
    face: team === 'home' ? 0 : Math.PI,
    stamina: 100,
    stagger: 0,
    tackleTimer: 0,
    homeX: 0, // formation anchor, used by the AI
    homeY: 0,
  };
}

export function makeWorld(seed) {
  const random = makeRandom(seed);
  const players = [];
  for (const team of ['home', 'away']) {
    FORMATION.forEach((slot, i) => {
      players.push(makePlayer(team, i, slot));
    });
  }
  const world = {
    seed,
    random,
    players,
    ball: { x: P.x + P.w / 2, y: P.y + P.h / 2, vx: 0, vy: 0, lastKick: null },
    state: 'title', // title | play | goal | fulltime
    stateTimer: 0,
    clock: CONFIG.matchSeconds,
    score: { home: 0, away: 0 },
    carrier: null,
    controlled: null, // the home outfielder the human drives
    goalScorer: null,
    lastGoalTeam: null,
    crowdEnergy: 0, // 0..1, jumps after a goal
    confetti: [],
    goalFlash: 0,
    shots: { home: 0, away: 0 },
    passes: { home: 0, away: 0 },
    message: '',
    kickoffTeam: 'home',
  };
  placeKickoff(world, 'home');
  world.controlled = players.find((p) => p.team === 'home' && p.role === 'FW' && p.index === 3);
  return world;
}

function placePlayerAt(world, player, fx, fy) {
  const dir = player.team === 'home' ? 1 : -1;
  const x = dir > 0 ? P.x + fx * P.w : P.x + P.w - fx * P.w;
  player.x = x;
  player.y = P.y + fy * P.h;
  player.homeX = x;
  player.homeY = player.y;
  player.face = dir > 0 ? 0 : Math.PI;
  player.stamina = Math.max(player.stamina, 60);
  player.stagger = 0;
}

// Line both teams up for kickoff. `team` takes the kickoff. Everyone starts in
// their own half (opponents outside the centre circle), as in real soccer,
// so the kickoff taker gets a first touch instead of an instant press.
export function placeKickoff(world, team) {
  world.kickoffTeam = team;
  for (const p of world.players) {
    const slot = FORMATION[p.index];
    let fx = Math.min(slot.x, 0.42);
    let fy = slot.y;
    if (p.role === 'FW' && p.index === 3 && p.team === team) {
      // The kickoff taker stands beside the ball.
      fx = 0.47;
      fy = 0.46;
    }
    if (p.role === 'FW' && p.index === 4 && p.team === team) {
      fx = 0.47;
      fy = 0.56;
    }
    placePlayerAt(world, p, fx, fy);
  }
  world.ball.x = P.x + P.w / 2;
  world.ball.y = P.y + P.h / 2;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.carrier = null;
  world.controlled = world.players.find(
    (p) => p.team === 'home' && p.role === 'FW' && p.index === (team === 'home' ? 3 : 4),
  );
  world.message = '';
}

// The goal a team attacks: home attacks the right goal, away the left.
export function attackGoal(team) {
  const mouth = goalMouth();
  return team === 'home'
    ? { x: P.x + P.w, y: mouth.cy }
    : { x: P.x, y: mouth.cy };
}

export function opponentGoalX(team) {
  return team === 'home' ? P.x + P.w : P.x;
}

export function ownGoalX(team) {
  return team === 'home' ? P.x : P.x + P.w;
}

export function teammates(world, team) {
  return world.players.filter((p) => p.team === team);
}

export function opponents(world, team) {
  return world.players.filter((p) => p.team !== team);
}

export function goalkeeper(world, team) {
  return world.players.find((p) => p.team === team && p.role === 'GK');
}

// Score a goal for `team`, start the celebration, and queue the restart.
export function scoreGoal(world, team) {
  world.score[team] += 1;
  world.lastGoalTeam = team;
  world.goalScorer = world.carrier;
  world.state = 'goal';
  world.stateTimer = CONFIG.goalPause;
  world.crowdEnergy = 1;
  world.goalFlash = 1;
  world.carrier = null;
  spawnConfetti(world);
}

function spawnConfetti(world) {
  const goalX = world.lastGoalTeam === 'home' ? P.x + P.w : P.x;
  const colors = ['#ffd23e', '#ffffff', '#2f7fe0', '#e04a3a', '#7ee081'];
  world.confetti = [];
  for (let i = 0; i < 90; i++) {
    world.confetti.push({
      x: goalX + range(world.random, -30, 30),
      y: P.y + P.h / 2 + range(world.random, -70, 70),
      vx: range(world.random, -160, 160),
      vy: range(world.random, -260, -40),
      size: range(world.random, 3, 7),
      color: colors[Math.floor(world.random() * colors.length)],
      rot: range(world.random, 0, Math.PI * 2),
      spin: range(world.random, -6, 6),
      life: range(world.random, 0.9, 1.6),
    });
  }
}

export function updateConfetti(world, dt) {
  for (const c of world.confetti) {
    c.life -= dt;
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 420 * dt;
    c.rot += c.spin * dt;
  }
  world.confetti = world.confetti.filter((c) => c.life > 0 && c.y < P.y + P.h + 40);
}

// Drain or restore stamina for one player.
export function updateStamina(player, sprinting, dt) {
  if (sprinting && player.stamina > 1) {
    player.stamina = Math.max(0, player.stamina - CONFIG.sprintDrain * dt);
  } else {
    player.stamina = Math.min(100, player.stamina + CONFIG.staminaRegen * dt);
  }
  if (player.stagger > 0) player.stagger -= dt;
  if (player.tackleTimer > 0) player.tackleTimer -= dt;
}

// Effective speed for a player: sprinting is faster but costs stamina; a tired
// player (under 25 stamina) drags.
export function playerSpeed(player, sprinting) {
  const tired = player.stamina < 25 ? 0.78 : 1;
  if (player.stagger > 0) return CONFIG.walkSpeed * 0.45;
  return (sprinting && player.stamina > 1 ? CONFIG.sprintSpeed : CONFIG.walkSpeed) * tired;
}

// Switch control to the home outfielder nearest the ball.
export function autoSwitchControl(world) {
  const outfield = world.players.filter((p) => p.team === 'home' && p.role !== 'GK');
  let best = null;
  let bestD = Infinity;
  for (const p of outfield) {
    const d = Math.hypot(p.x - world.ball.x, p.y - world.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) world.controlled = best;
}

// Tick the match clock. Returns true when time runs out.
export function tickClock(world, dt) {
  if (world.state !== 'play') return false;
  world.clock -= dt;
  if (world.clock <= 0) {
    world.clock = 0;
    world.state = 'fulltime';
    world.stateTimer = 0;
    world.carrier = null;
    return true;
  }
  return false;
}

export function clockText(world) {
  const total = Math.max(0, Math.ceil(world.clock));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function scoreText(world) {
  return `${world.score.home} - ${world.score.away}`;
}

// Keep the ball glued to its carrier while dribbling.
export function carryBall(world) {
  if (world.carrier) dribbleBall(world.carrier, world.ball);
}

export function clampAllPlayers(world) {
  for (const p of world.players) clamp(p);
}

// Keep players from standing on top of each other. An exact overlap has no
// push direction, so split the pair along the x-axis by index parity: without
// this, a presser can land on the carrier's exact spot and stay stacked with
// them, and the loose-ball check then hands the ball to whichever team sits
// first in the players array on every exact tie.
export function separatePlayers(world) {
  const ps = world.players;
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const b = ps[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = CONFIG.playerRadius * 2 - 2;
      if (d < min) {
        const nx = d > 0.01 ? dx / d : (i % 2 === 0 ? 1 : -1);
        const ny = d > 0.01 ? dy / d : 0;
        const push = (min - d) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}
