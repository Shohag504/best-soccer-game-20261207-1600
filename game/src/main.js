// Game loop and wiring. One clear job: read input, drive the human player, run
// the AI, step physics and the clock, and draw. Match rules live in world.js,
// decisions in ai.js, physics in physics.js, drawing in render.js.
import { CONFIG } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import {
  autoSwitchControl,
  carryBall,
  clampAllPlayers,
  makeWorld,
  placeKickoff,
  playerSpeed,
  scoreGoal,
  separatePlayers,
  tickClock,
  updateConfetti,
  updateStamina,
} from './world.js';
import { stepAI, bestPassTarget, shootTarget } from './ai.js';
import {
  ballCarrier,
  clamp,
  dist,
  dribbleBall,
  kickBall,
  moveToward,
  stepBall,
  trapBall,
} from './physics.js';
import { drawWorld } from './render.js';
import { worldForShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || 7);

// ---- screenshot mode: pose the world once and draw it, no loop ----
if (shot) {
  const world = worldForShot(shot, seed);
  drawWorld(ctx, world, 1.25);
} else {
  startGame();
}

function startGame() {
  let world = makeWorld(7);
  let last = performance.now();
  let time = 0;
  let charge = 0; // seconds Space has been held, for a charged shot
  let charging = false;

  function restartMatch() {
    world = makeWorld(world.seed + 1);
    world.state = 'play';
    audio.whistle(false);
  }

  function humanShoot(power) {
    const target = shootTarget(world, world.controlled);
    kickBall(world.ball, world.controlled.x, world.controlled.y, target.x, target.y, power);
    world.ball.lastKicker = world.controlled;
    world.shots.home += 1;
    world.controlled.stamina = Math.max(0, world.controlled.stamina - CONFIG.staminaShootCost);
    world.carrier = null;
    audio.kick(power / CONFIG.ballMaxSpeed);
  }

  function humanPass() {
    const p = world.controlled;
    let target = null;
    if (input.mouse.inside) {
      // Pass to the teammate nearest the mouse pointer.
      let bestD = 120;
      for (const m of world.players) {
        if (m.team !== 'home' || m === p || m.role === 'GK') continue;
        const d = dist(m.x, m.y, input.mouse.x, input.mouse.y);
        if (d < bestD) {
          bestD = d;
          target = m;
        }
      }
    }
    if (!target) target = bestPassTarget(world, p);
    if (!target) return;
    kickBall(world.ball, p.x, p.y, target.x, target.y, CONFIG.kickPower);
    world.ball.lastKicker = p;
    world.passes.home += 1;
    p.stamina = Math.max(0, p.stamina - CONFIG.staminaPassCost);
    world.carrier = null;
    audio.pass();
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    // True on the frame the match kicks off from the title screen: a Space
    // press that starts the match must not also start a charged shot.
    let justStarted = false;

    // ---- global keys ----
    if (input.wasPressed('KeyM')) {
      const muted = audio.toggleMute();
      world.message = muted ? 'Sound off' : 'Sound on';
    }
    if (world.state === 'title' && (input.wasPressed('Enter') || input.wasPressed('Space'))) {
      audio.unlock();
      audio.click();
      placeKickoff(world, 'home');
      world.state = 'play';
      justStarted = true;
      audio.whistle(false);
    } else if (world.state === 'fulltime' && (input.wasPressed('KeyR') || input.wasPressed('Enter'))) {
      restartMatch();
    }

    if (world.state === 'play') {
      // ---- clock ----
      if (tickClock(world, dt)) {
        audio.whistle(true);
      }

      // ---- human player ----
      // The human always drives the home player with the ball.
      if (world.carrier && world.carrier.team === 'home') world.controlled = world.carrier;
      const me = world.controlled;
      if (me && world.carrier !== me) autoSwitchControl(world);
      const controlled = world.controlled;
      const move = input.moveVector();
      const wantSprint = input.sprinting();
      const sprinting = wantSprint && (move.x !== 0 || move.y !== 0) && controlled.stamina > 1;
      const speed = playerSpeed(controlled, sprinting);
      if (move.x !== 0 || move.y !== 0) {
        controlled.x += move.x * speed * dt;
        controlled.y += move.y * speed * dt;
        controlled.face = Math.atan2(move.y, move.x);
      }
      updateStamina(controlled, sprinting, dt);

      // Charged shot: hold Space, release to shoot. The release is read
      // from the input module's held-key set, which clears on window blur,
      // so a lost-focus hold can never stick the charge on.
      if (world.carrier === controlled) {
        if (!charging && !justStarted && input.wasPressed('Space')) {
          charging = true;
          charge = 0;
        }
        if (charging) {
          charge = Math.min(CONFIG.shootChargeMax, charge + dt);
          if (!input.isHeld('Space')) {
            humanShoot(520 + (charge / CONFIG.shootChargeMax) * 330);
            charging = false;
          }
        }
        if (input.wasPressed('KeyX') || input.mouse.clicked) humanPass();
      } else if (charging) {
        charging = false;
      }

      // Human tackle: steal a loose touch when close to the carrier. The
      // ball is poked in the direction the tackler is facing, so a tackle
      // can clear it upfield or cut it back — and the roll uses the match
      // RNG, so the match stays deterministic.
      if (world.carrier && world.carrier.team === 'away' && world.carrier.role !== 'GK') {
        const foe = world.carrier;
        if (dist(controlled.x, controlled.y, foe.x, foe.y) < CONFIG.tackleRange && controlled.tackleTimer <= 0) {
          controlled.tackleTimer = CONFIG.tackleCooldown;
          if (world.random() < 0.5) {
            const fx = Math.cos(controlled.face);
            const fy = Math.sin(controlled.face);
            kickBall(world.ball, controlled.x, controlled.y, controlled.x + fx * 120, controlled.y + fy * 120 + (world.random() - 0.5) * 140, 300);
            world.ball.lastKicker = controlled;
            world.carrier = null;
          }
        }
      }

      // ---- AI: everyone except the controlled player. stepAI decides
      // every action from the same frozen frame, then applies them, so no
      // team gets a reaction advantage from thinking second.
      const kinds = stepAI(world, dt, world.controlled);
      for (const kind of kinds) {
        if (kind === 'shoot') audio.kick(0.9);
        else if (kind === 'pass') audio.pass();
        else if (kind === 'tackle') audio.kick(0.4);
      }

      // ---- ball ----
      if (world.carrier) {
        dribbleBall(world.carrier, world.ball);
      } else {
        const ballSpeed = Math.hypot(world.ball.vx, world.ball.vy);
      for (const p of world.players) trapBall(p, world.ball, ballSpeed);
        const goal = stepBall(world.ball, dt, () => audio.bounce());
        if (goal) {
          scoreGoal(world, goal);
          audio.goalCheer();
          audio.whistle(false);
        } else {
          const carrier = ballCarrier(world.players, world.ball);
          if (carrier) {
            world.carrier = carrier;
            carrier.settleTimer = 0.5;
            if (carrier.team === 'home') world.controlled = carrier;
          }
        }
      }
      carryBall(world);
      separatePlayers(world);
      clampAllPlayers(world);

      // Crowd settles after a goal.
      world.crowdEnergy = Math.max(0, world.crowdEnergy - dt * 0.4);
      world.goalFlash = Math.max(0, world.goalFlash - dt * 0.5);
    } else if (world.state === 'goal') {
      world.stateTimer -= dt;
      updateConfetti(world, dt);
      world.crowdEnergy = Math.max(0, world.crowdEnergy - dt * 0.25);
      world.goalFlash = Math.max(0, world.goalFlash - dt * 0.4);
      if (world.stateTimer <= 0) {
        // The team that conceded kicks off.
        const conceding = world.lastGoalTeam === 'home' ? 'away' : 'home';
        placeKickoff(world, conceding);
        world.state = 'play';
        audio.whistle(false);
      }
    } else if (world.state === 'fulltime') {
      updateConfetti(world, dt);
    }

    drawWorld(ctx, world, time);

    // Charged-shot power bar above the controlled player.
    if (charging && world.state === 'play' && world.carrier === world.controlled) {
      const p = world.controlled;
      const w = 54;
      const frac = charge / CONFIG.shootChargeMax;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(p.x - w / 2, p.y - 34, w, 8);
      ctx.fillStyle = frac > 0.66 ? '#ff5a4e' : frac > 0.33 ? '#ffd23e' : '#7ee081';
      ctx.fillRect(p.x - w / 2 + 1, p.y - 33, (w - 2) * frac, 6);
    }

    input.endFrame();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
