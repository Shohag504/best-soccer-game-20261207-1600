// AI decisions. One clear job: decide what each non-controlled player does.
// Two-phase update: thinkPlayer only READS the world and returns an action
// (a move, a kick, or both); stepAI applies every player's action afterwards.
// Because no decision sees another player's move from the same frame, the
// order players think in cannot favour either team.
import { CONFIG } from './config.js';
import {
  attackGoal,
  goalkeeper,
  opponents,
  ownGoalX,
  teammates,
  updateStamina,
} from './world.js';
import { clamp, dist, kickBall, moveToward } from './physics.js';

const P = CONFIG.pitch;

// Pick the teammate in the best passing lane from `player`: prefer forward
// progress, open space, and a clear line (no opponent within 26px of the lane).
// With { short: true } (a goalkeeper playing out) prefer a close, safe
// pass over a long forward one.
export function bestPassTarget(world, player, opts) {
  const short = !!(opts && opts.short);
  const mates = teammates(world, player.team).filter(
    (m) => m !== player && m.role !== 'GK',
  );
  const attackX = attackGoal(player.team).x;
  const forward = player.team === 'home' ? 1 : -1;
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const progress = (m.x - player.x) * forward;
    const d = dist(player.x, player.y, m.x, m.y);
    if (d < 40) continue;
    let blocked = 0;
    for (const o of opponents(world, player.team)) {
      // Distance from the opponent to the pass line segment.
      const t = clamp(
        ((o.x - player.x) * (m.x - player.x) + (o.y - player.y) * (m.y - player.y)) / (d * d),
        0,
        1,
      );
      const px = player.x + (m.x - player.x) * t;
      const py = player.y + (m.y - player.y) * t;
      if (dist(o.x, o.y, px, py) < 30) blocked += 1;
    }
    const goalPull = Math.abs(m.x - attackX) < 260 ? 25 : 0;
    const score = short
      ? progress * 0.3 - d * 0.35 - blocked * 60
      : progress * 0.9 - d * 0.12 - blocked * 60 + goalPull;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// Should this carrier shoot? Close to goal, roughly central, with a lane.
export function shouldShoot(world, player) {
  const goal = attackGoal(player.team);
  const d = dist(player.x, player.y, goal.x, goal.y);
  if (d > CONFIG.aiShootRange) return false;
  const central = Math.abs(player.y - goal.y) < 190;
  return central || d < 150;
}

// Aim a shot: pick a corner of the goal, away from the keeper.
export function shootTarget(world, player) {
  const goal = attackGoal(player.team);
  const keeper = goalkeeper(world, player.team === 'home' ? 'away' : 'home');
  const mouthTop = goal.y - CONFIG.goalWidth / 2 + 30;
  const mouthBottom = goal.y + CONFIG.goalWidth / 2 - 30;
  const aimY = keeper.y < goal.y ? mouthBottom : mouthTop;
  return { x: goal.x, y: aimY };
}

// One AI decision for a single player. Reads the world as it stands at the
// start of the frame and returns an action; it moves nobody and kicks
// nothing. Only the player's own stamina and timers change here.
export function thinkPlayer(world, player, dt) {
  const ball = world.ball;
  if (player.settleTimer > 0) player.settleTimer -= dt;
  const isCarrier = world.carrier === player;
  const ballLoose = !world.carrier;
  const teamHasBall = world.carrier && world.carrier.team === player.team;
  const ballDist = dist(player.x, player.y, ball.x, ball.y);

  if (player.role === 'GK') {
    return thinkKeeper(world, player, dt);
  }

  if (isCarrier) {
    // With the ball: drive at goal, pass if pressed, shoot in range.
    const goal = attackGoal(player.team);
    const nearestFoe = nearestOpponent(world, player);
    const foeDist = nearestFoe ? dist(player.x, player.y, nearestFoe.x, nearestFoe.y) : 999;
    // Sprint for open space, jog when a defender is on your shoulder.
    const sprinting = foeDist > 120 && player.stamina > 1;
    updateStamina(player, sprinting, dt);
    if (shouldShoot(world, player)) {
      const target = shootTarget(world, player);
      const shotDist = dist(player.x, player.y, goal.x, goal.y);
      // A point-blank shot under pressure is rushed: the aim can stray wide.
      if (shotDist < 160) target.y += (world.random() - 0.5) * 70;
      // Power varies with distance: a long shot needs everything, a close
      // one can be placed — and only a full-power shot beats the keeper's
      // gloves outright.
      const shotPower = 720 + world.random() * 130;
      return { kick: { x: target.x, y: target.y, power: shotPower, kind: 'shoot' } };
    }
    // A first touch is sacred: no forced pass until the receiver settles.
    if (foeDist < CONFIG.aiPassPressure && (player.settleTimer || 0) <= 0) {
      const target = bestPassTarget(world, player);
      if (target) {
        return { kick: { x: target.x, y: target.y, power: CONFIG.kickPower, kind: 'pass' } };
      }
    }
    // Dribble toward goal, veering away from the nearest opponent.
    let tx = goal.x;
    let ty = goal.y;
    if (nearestFoe && foeDist < 90) {
      ty += player.y < nearestFoe.y ? -70 : 70;
    }
    const goalDist = dist(player.x, player.y, goal.x, goal.y);
    const boxedIn = goalDist < 220 ? 0.88 : 1;
    const dribbleSpeed = (sprinting ? CONFIG.sprintSpeed * 0.95 : CONFIG.walkSpeed * 0.98) * boxedIn;
    return { move: { x: tx, y: ty, speed: dribbleSpeed } };
  }

  if (teamHasBall) {
    // Off the ball, our team has it: make a run into space ahead of the ball.
    const carrier = world.carrier;
    const forward = player.team === 'home' ? 1 : -1;
    const spreadY = player.homeY + (player.index % 2 === 0 ? -46 : 46);
    const tx = clamp(
      carrier.x + forward * 150,
      P.x + 60,
      P.x + P.w - 60,
    );
    const ty = clamp(spreadY, P.y + 50, P.y + P.h - 50);
    // Stay onside-ish: do not camp ahead of the ball by too much.
    const runX = player.team === 'home' ? Math.min(tx, ball.x + 190) : Math.max(tx, ball.x - 190);
    updateStamina(player, false, dt);
    return { move: { x: runX, y: ty, speed: CONFIG.walkSpeed * 0.88 } };
  }

  // Defending: the nearest outfielders press the ball, the rest goal-side —
  // and in the final third a second defender presses too, so an attack
  // usually ends in a tackle, not a point-blank shot. But when the opposing
  // goalkeeper has the ball, nobody presses: camping on the keeper traps
  // every distribution at point-blank range and the game stalls.
  const carrier = world.carrier;
  if (carrier && carrier.role === 'GK') {
    const ownX = ownGoalX(player.team);
    const gx = player.homeX * 0.55 + ownX * 0.45;
    const gy = clamp(ball.y * 0.35 + player.homeY * 0.65, P.y + 40, P.y + P.h - 40);
    updateStamina(player, false, dt);
    return { move: { x: gx, y: gy, speed: CONFIG.walkSpeed * 0.85 } };
  }
  const mates = teammates(world, player.team).filter((m) => m.role !== 'GK');
  const ordered = [...mates].sort((a, b) => {
    const da = ballLoose ? dist(a.x, a.y, ball.x, ball.y) : dist(a.x, a.y, carrier.x, carrier.y);
    const db = ballLoose ? dist(b.x, b.y, ball.x, ball.y) : dist(b.x, b.y, carrier.x, carrier.y);
    return da - db;
  });
  const presser = ordered[0];
  const ownGoalDist = Math.abs(ball.x - ownGoalX(player.team));
  const secondPresser = ownGoalDist < 300 ? ordered[1] : null;
  if (player === presser || player === secondPresser) {
    const tx = ballLoose ? ball.x : carrier.x;
    const ty = ballLoose ? ball.y : carrier.y;
    const chaseDist = dist(player.x, player.y, tx, ty);
    // Sprint only once close enough to matter; jog in from distance so the
    // carrier can actually reach the box sometimes.
    const chaseSpeed = chaseDist < 260 ? CONFIG.sprintSpeed * 1.08 : CONFIG.walkSpeed * 0.95;
    updateStamina(player, chaseDist < 260, dt);
    const action = { move: { x: tx, y: ty, speed: chaseSpeed } };
    // Tackle when in range — never the goalkeeper, who is protected once
    // they have the ball.
    if (!ballLoose && carrier.role !== 'GK' && ballDist < CONFIG.tackleRange && player.tackleTimer <= 0) {
      player.tackleTimer = CONFIG.tackleCooldown;
      action.kick = { kind: 'tackle' };
    }
    return action;
  }
  // Goal-side marking: between the ball and our own goal, near formation spot.
  const ownX = ownGoalX(player.team);
  const gx = player.homeX * 0.55 + ownX * 0.45;
  const gy = clamp(ball.y * 0.35 + player.homeY * 0.65, P.y + 40, P.y + P.h - 40);
  updateStamina(player, false, dt);
  return { move: { x: gx, y: gy, speed: CONFIG.walkSpeed * 0.85 } };
}

function nearestOpponent(world, player) {
  let best = null;
  let bestD = Infinity;
  for (const o of opponents(world, player.team)) {
    const d = dist(player.x, player.y, o.x, o.y);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

function thinkKeeper(world, keeper, dt) {
  const ball = world.ball;
  const ownX = ownGoalX(keeper.team);
  const mouth = { cy: P.y + P.h / 2 };
  const dir = keeper.team === 'home' ? 1 : -1;
  const lineX = ownX + dir * CONFIG.keeperLine;
  const ballClose = Math.abs(ball.x - ownX) < CONFIG.keeperRushRange;
  const ballLoose = !world.carrier;

  // With the ball: distribute to an open teammate after a first touch.
  if (world.carrier === keeper) {
    if ((keeper.settleTimer || 0) <= 0) {
      const target = bestPassTarget(world, keeper, { short: true });
      if (target) {
        updateStamina(keeper, false, dt);
        return { kick: { x: target.x, y: target.y, power: CONFIG.kickPower, kind: 'pass' } };
      }
    }
    updateStamina(keeper, false, dt);
    return null;
  }

  // Dive: a fast ball heading for our goal gets an intercept run at the line —
  // but only once it is close (a reaction window), and the read is never
  // perfect, so a well-placed shot still beats the keeper.
  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  const towardOwn =
    (keeper.team === 'home' && ball.vx < -100) || (keeper.team === 'away' && ball.vx > 100);
  if (ballLoose && ballSpeed > 500 && towardOwn && ball.vx !== 0) {
    const t = (ownX - ball.x) / ball.vx;
    if (t > 0 && t < 0.7) {
      const readError = (world.random() - 0.5) * 44;
      const iy = clamp(
        ball.y + ball.vy * t + readError,
        mouth.cy - CONFIG.goalWidth / 2 + 6,
        mouth.cy + CONFIG.goalWidth / 2 - 6,
      );
      updateStamina(keeper, false, dt);
      return { move: { x: lineX, y: iy, speed: CONFIG.keeperSpeed * 1.5 } };
    }
  }

  if (ballLoose && ballClose && Math.abs(ball.y - mouth.cy) < CONFIG.goalWidth) {
    // Rush a loose ball in the box.
    updateStamina(keeper, false, dt);
    return { move: { x: ball.x, y: ball.y, speed: CONFIG.keeperSpeed } };
  }
  // Shuffle along the line tracking the ball's angle.
  updateStamina(keeper, false, dt);
  const trackY = clamp(
    mouth.cy + (ball.y - mouth.cy) * 0.42,
    mouth.cy - CONFIG.goalWidth / 2 + 8,
    mouth.cy + CONFIG.goalWidth / 2 - 8,
  );
  // Step out a little when the ball is near.
  const depth = clamp(120 - Math.abs(ball.x - ownX) * 0.25, 0, 60);
  return { move: { x: lineX + dir * depth, y: trackY, speed: CONFIG.keeperSpeed } };
}

// Apply one decided kick. Movements are applied by stepAI before any kick,
// so a kick always leaves from the player's post-move spot. A kick is
// skipped when the game has moved on (the ball changed hands mid-frame).
// Returns the kind of kick applied, for sound hooks, or null.
export function applyAction(world, player, action) {
  if (!action || !action.kick) return null;
  const ball = world.ball;
  const kick = action.kick;
  if (kick.kind === 'tackle') {
    const carrier = world.carrier;
    if (!carrier || carrier.team === player.team || carrier.role === 'GK') return null;
    if (dist(player.x, player.y, carrier.x, carrier.y) > CONFIG.tackleRange + 12) return null;
    if (world.random() < 0.55) {
      // Win the ball: poke it loose ahead.
      const dir = player.team === 'home' ? 1 : -1;
      kickBall(ball, player.x, player.y, player.x + dir * 120, player.y + (world.random() - 0.5) * 120, 300);
      ball.lastKicker = player;
      world.carrier = null;
      return 'tackle';
    }
    return null;
  }
  // A pass, shot or distribution needs the ball at the kicker's feet.
  if (world.carrier !== player) return null;
  kickBall(ball, player.x, player.y, kick.x, kick.y, kick.power);
  ball.lastKicker = player;
  world.carrier = null;
  if (kick.kind === 'shoot') {
    world.shots[player.team] += 1;
    player.shootFlash = 0.25;
  } else {
    world.passes[player.team] += 1;
  }
  return kick.kind;
}

// One full AI step for every player except `exclude` (the human's player):
// decide all actions from the same frozen world, apply all moves, then all
// kicks. Returns the kinds of kicks applied, for sound hooks.
export function stepAI(world, dt, exclude) {
  // Alternate which team thinks first each frame, so no side keeps the
  // small edge of deciding (and drawing random numbers) before the other.
  world.frame = (world.frame || 0) + 1;
  const order = world.frame % 2 === 0 ? world.players : [...world.players].reverse();
  const decided = [];
  for (const p of order) {
    if (p === exclude) continue;
    decided.push([p, thinkPlayer(world, p, dt)]);
  }
  for (const [p, a] of decided) {
    if (a && a.move) moveToward(p, a.move.x, a.move.y, a.move.speed, dt);
  }
  // Kicks apply in two passes: the carrier's kick (shoot, pass or
  // distribution) first, then tackles. A shot decided in the same frame as
  // a tackle gets off — otherwise whichever team happens to sit first in
  // the players array would win every same-frame duel, and the whole match
  // would tilt that way.
  const kinds = [];
  for (const [p, a] of decided) {
    if (a && a.kick && a.kick.kind !== 'tackle') {
      const kind = applyAction(world, p, a);
      if (kind) kinds.push(kind);
    }
  }
  for (const [p, a] of decided) {
    if (a && a.kick && a.kick.kind === 'tackle') {
      const kind = applyAction(world, p, a);
      if (kind) kinds.push(kind);
    }
  }
  return kinds;
}
