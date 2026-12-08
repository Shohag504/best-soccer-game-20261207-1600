// Deterministic screenshot states for `?shot=start|play|goal|end`.
// One clear job: pose the world so a screenshot shows the game at its best,
// with the same pixels every run. Only used when the page is opened with ?shot=.
import { CONFIG } from './config.js';
import { attackGoal, goalkeeper, makeWorld, placeKickoff, scoreGoal } from './world.js';
import { dribbleBall } from './physics.js';

const P = CONFIG.pitch;

// Nudge a few players into natural-looking mid-play positions.
function scatter(world, seed) {
  const rnd = world.random;
  for (const p of world.players) {
    if (p.role === 'GK') continue;
    p.x += (rnd() - 0.5) * 130;
    p.y += (rnd() - 0.5) * 170;
    p.x = Math.max(P.x + 30, Math.min(P.x + P.w - 30, p.x));
    p.y = Math.max(P.y + 30, Math.min(P.y + P.h - 30, p.y));
    p.face = p.team === 'home' ? 0 : Math.PI;
  }
  void seed;
}

// Build a world posed for the named shot. Returns the world to render once.
export function worldForShot(shot, seed = 7) {
  const world = makeWorld(seed);
  if (shot === 'start') {
    placeKickoff(world, 'home');
    world.state = 'title';
    return world;
  }
  if (shot === 'play') {
    placeKickoff(world, 'home');
    scatter(world, seed);
    world.state = 'play';
    world.clock = 84; // 01:24 left on the clock
    world.score.home = 1;
    world.score.away = 0;
    // Azure forward driving at the box with the ball, a defender closing in.
    const fwd = world.players.find((p) => p.team === 'home' && p.role === 'FW' && p.index === 3);
    const def = world.players.find((p) => p.team === 'away' && p.role === 'DF' && p.index === 1);
    const mate = world.players.find((p) => p.team === 'home' && p.role === 'FW' && p.index === 4);
    fwd.x = P.x + P.w - 330;
    fwd.y = P.y + P.h / 2 - 60;
    fwd.face = 0.35;
    def.x = fwd.x + 70;
    def.y = fwd.y + 55;
    def.face = Math.PI;
    mate.x = P.x + P.w - 480;
    mate.y = P.y + 120;
    mate.face = 0.5;
    world.carrier = fwd;
    world.controlled = fwd;
    dribbleBall(fwd, world.ball);
    world.ball.vx = 0;
    world.ball.vy = 0;
    const keeper = goalkeeper(world, 'away');
    keeper.x = P.x + P.w - CONFIG.keeperLine;
    keeper.y = P.y + P.h / 2 - 24;
    return world;
  }
  if (shot === 'goal') {
    placeKickoff(world, 'away');
    scatter(world, seed);
    world.state = 'goal';
    world.stateTimer = CONFIG.goalPause;
    world.clock = 61;
    world.score.home = 2;
    world.score.away = 1;
    world.lastGoalTeam = 'home';
    world.crowdEnergy = 1;
    world.goalFlash = 0.7;
    // The ball is in the back of the net, the scorer runs toward the corner.
    const scorer = world.players.find((p) => p.team === 'home' && p.role === 'FW' && p.index === 3);
    scorer.x = P.x + P.w - 120;
    scorer.y = P.y + 120;
    scorer.face = -0.8;
    world.ball.x = P.x + P.w + CONFIG.goalDepth - 12;
    world.ball.y = P.y + P.h / 2 + 18;
    world.ball.vx = 0;
    world.ball.vy = 0;
    const keeper = goalkeeper(world, 'away');
    keeper.x = P.x + P.w - 90;
    keeper.y = P.y + P.h / 2 + 70;
    // Confetti: build it the same way a real goal does.
    const keep = world.random;
    scoreGoal(world, 'home'); // sets state, crowd, confetti; score becomes 3-1 below
    world.score.home = 2; // pose the score we want to show
    world.stateTimer = CONFIG.goalPause;
    void keep;
    void attackGoal;
    return world;
  }
  // end
  placeKickoff(world, 'home');
  scatter(world, seed);
  world.state = 'fulltime';
  world.clock = 0;
  world.score.home = 2;
  world.score.away = 1;
  world.shots.home = 9;
  world.shots.away = 6;
  world.passes.home = 41;
  world.passes.away = 33;
  world.ball.x = P.x + P.w / 2 + 40;
  world.ball.y = P.y + P.h / 2 - 30;
  return world;
}
