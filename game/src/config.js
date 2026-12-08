// Pitch, teams, match and physics constants for Kickoff Clash.
// One clear job: every tunable number lives here, nowhere else.
export const CONFIG = {
  // Canvas and pitch layout (logical pixels).
  canvasWidth: 1280,
  canvasHeight: 720,
  // The pitch sits inside the crowd stands.
  pitch: { x: 96, y: 84, w: 1088, h: 520 },
  goalDepth: 26,
  goalWidth: 150,
  // Match.
  matchSeconds: 120,
  // Teams.
  home: { name: 'AZURE', short: 'AZU', color: '#2f7fe0', dark: '#175aab', trim: '#ffffff', kickoffX: -1 },
  away: { name: 'CRIMSON', short: 'CRI', color: '#e04a3a', dark: '#a92e22', trim: '#ffd23e', kickoffX: 1 },
  // Players: 5 a side (1 GK, 2 DEF, 2 FWD). Speeds in px per second.
  playerRadius: 13,
  walkSpeed: 205,
  sprintSpeed: 295,
  sprintDrain: 26, // stamina per second while sprinting
  staminaRegen: 15, // stamina per second while not sprinting
  staminaShootCost: 6,
  staminaPassCost: 3,
  tackleRange: 30,
  tackleCooldown: 0.9,
  // Ball.
  ballRadius: 8,
  ballFriction: 0.45, // per second, exponential damping
  ballMaxSpeed: 950,
  dribbleOffset: 20, // ball sits this far ahead of its carrier
  kickPower: 620, // pass
  shootPower: 830, // shot
  shootChargeMax: 0.6, // seconds of hold for a full-power shot
  // Goalkeeper.
  keeperLine: 34, // how far off the goal line the keeper stands
  keeperSpeed: 235,
  keeperRushRange: 190,
  // AI.
  aiThinkInterval: 0.12,
  aiShootRange: 240,
  aiPassPressure: 120,
  // Goal celebration.
  goalPause: 2.6, // seconds the GOAL banner shows before kickoff
  crowdJump: 1.8, // seconds the crowd jumps after a goal
};
