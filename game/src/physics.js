// Ball and player physics. One clear job: move things, bounce the ball off the
// walls, detect goals, and resolve player-ball contact. No match rules here.
import { CONFIG } from './config.js';

const P = CONFIG.pitch;

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// Goal mouth spans the middle of each end line.
export function goalMouth() {
  const cy = P.y + P.h / 2;
  return { top: cy - CONFIG.goalWidth / 2, bottom: cy + CONFIG.goalWidth / 2, cy };
}

// Move the ball one step. Returns 'home' | 'away' | null when a goal is scored:
// 'home' means the home team scored (ball crossed the away goal line).
export function stepBall(ball, dt, onBounce) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.kickGrace > 0) ball.kickGrace = Math.max(0, ball.kickGrace - dt);
  const damp = Math.exp(-CONFIG.ballFriction * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  if (Math.hypot(ball.vx, ball.vy) < 4) {
    ball.vx = 0;
    ball.vy = 0;
  }
  const mouth = goalMouth();
  const r = CONFIG.ballRadius;

  // Goal check first: the ball's centre over the line inside the mouth.
  if (ball.x < P.x && ball.y > mouth.top && ball.y < mouth.bottom) {
    return 'away'; // crossed the home (left) goal line: away scores
  }
  if (ball.x > P.x + P.w && ball.y > mouth.top && ball.y < mouth.bottom) {
    return 'home'; // crossed the away (right) goal line: home scores
  }

  // Top and bottom walls always bounce.
  if (ball.y - r < P.y) {
    ball.y = P.y + r;
    ball.vy = Math.abs(ball.vy) * 0.72;
    if (onBounce) onBounce();
  } else if (ball.y + r > P.y + P.h) {
    ball.y = P.y + P.h - r;
    ball.vy = -Math.abs(ball.vy) * 0.72;
    if (onBounce) onBounce();
  }
  // End walls bounce outside the goal mouth; the mouth is open to the goal box.
  if (ball.x - r < P.x) {
    if (ball.y > mouth.top && ball.y < mouth.bottom) {
      // Inside the mouth channel: let it travel into the goal box; the goal
      // check above catches a full crossing, the back net stops it.
      if (ball.x - r < P.x - CONFIG.goalDepth) {
        ball.x = P.x - CONFIG.goalDepth + r;
        ball.vx = Math.abs(ball.vx) * 0.3;
      }
    } else {
      ball.x = P.x + r;
      ball.vx = Math.abs(ball.vx) * 0.72;
      if (onBounce) onBounce();
    }
  } else if (ball.x + r > P.x + P.w) {
    if (ball.y > mouth.top && ball.y < mouth.bottom) {
      if (ball.x + r > P.x + P.w + CONFIG.goalDepth) {
        ball.x = P.x + P.w + CONFIG.goalDepth - r;
        ball.vx = -Math.abs(ball.vx) * 0.3;
      }
    } else {
      ball.x = P.x + P.w - r;
      ball.vx = -Math.abs(ball.vx) * 0.72;
      if (onBounce) onBounce();
    }
  }
  return null;
}

// Keep a player inside the pitch (goalkeepers may step into the goal box).
export function clampPlayer(player) {
  const r = CONFIG.playerRadius;
  player.x = clamp(player.x, P.x + r * 0.4, P.x + P.w - r * 0.4);
  player.y = clamp(player.y, P.y + r * 0.4, P.y + P.h - r * 0.4);
}

// Move a player toward a target point at a given speed.
export function moveToward(player, tx, ty, speed, dt) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return 0;
  const step = Math.min(d, speed * dt);
  player.x += (dx / d) * step;
  player.y += (dy / d) * step;
  player.face = Math.atan2(dy, dx);
  return d;
}

// A loose ball touching a player is trapped: it slows and sticks to them.
// The player who just kicked it is exempt for a moment, so a shot or pass
// never staggers its own kicker.
export function trapBall(player, ball, speedAtStart) {
  if (ball.lastKicker === player && (ball.kickGrace || 0) > 0) return false;
  const d = dist(player.x, player.y, ball.x, ball.y);
  if (d < CONFIG.playerRadius + CONFIG.ballRadius + 4) {
    // Judge against the speed snapshotted before the trap loop, not the
    // live speed: the first trapper damps the ball, and letting that decide
    // whether the next player traps or staggers would hand the advantage
    // to whichever team is checked first in the players array.
    const speed = speedAtStart !== undefined ? speedAtStart : Math.hypot(ball.vx, ball.vy);
    // A keeper gets a glove on anything under 950; an outfielder only
    // traps a pass or a soft shot, and a hard ball staggers them instead.
    const trapLimit = player.role === 'GK' ? 760 : 700;
    if (speed < trapLimit) {
      // A pass or a soft shot is trapped: kill most of its pace so the
      // carrier check can pick it up on the next frame.
      ball.vx *= 0.15;
      ball.vy *= 0.15;
      return true;
    }
    // A hard ball knocks the player off balance briefly instead.
    player.stagger = Math.max(player.stagger || 0, 0.25);
  }
  return false;
}

// Who currently has the ball: the closest player within control range of a
// slow ball, or null while it is loose.
export function ballCarrier(players, ball) {
  let best = null;
  let bestD = CONFIG.playerRadius + CONFIG.ballRadius + 14;
  for (const p of players) {
    if (p.stagger > 0) continue;
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (!best) return null;
  if (Math.hypot(ball.vx, ball.vy) > 430) return null;
  return best;
}

// Kick the ball from a player toward a point with a given power.
export function kickBall(ball, fromX, fromY, toX, toY, power) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const d = Math.hypot(dx, dy) || 1;
  const speed = Math.min(power, CONFIG.ballMaxSpeed);
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.x = fromX + (dx / d) * (CONFIG.playerRadius + CONFIG.ballRadius + 2);
  ball.y = fromY + (dy / d) * (CONFIG.playerRadius + CONFIG.ballRadius + 2);
  ball.lastKick = { x: fromX, y: fromY };
  ball.kickGrace = 0.3;
}

// While dribbling, the ball rides just ahead of its carrier.
export function dribbleBall(player, ball) {
  const fx = Math.cos(player.face);
  const fy = Math.sin(player.face);
  ball.x = player.x + fx * CONFIG.dribbleOffset;
  ball.y = player.y + fy * CONFIG.dribbleOffset;
  ball.vx = 0;
  ball.vy = 0;
}
