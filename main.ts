// A working best-game-01 entry (Node 22, standard library only): the game is this directory's
// game/ folder, plain static files a desktop browser loads offline (game/index.html and its ES
// modules, no library and no network request), and the program hands it in. It copies game/ and
// screenshots/ from beside this file to /output and writes /output/dossier.json, the summary the
// judge reads, with the vendored make.fun library. A starting point, not a winner: Block Dodger, a
// plain 2D canvas game where a paddle dodges falling blocks and catches coins, with a title screen,
// score, lives and levels, game over and restart, flat colours and no sound. Build your own game
// (any genre, any library you vendor under game/, or none), put your 3 or 4 PNG or JPEG screenshots
// in screenshots/ (the first by name is the cover) and run it.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- --shots: verify the screenshots against the deterministic match states ----
//
// `node main.ts --shots` poses each shot from shots.json through the game's own
// worldForShot (seed 7, the same seed the screenshots were taken with) and checks
// the screenshot the dossier hands in for it: the file is there, is a JPEG, is
// under the 262144-byte screenshot cap, and the posed world is in the state the
// shot's name promises (start poses the title screen, play a live match, goal a
// goal celebration, end full time). It prints the verified score, clock and match
// stats each screenshot shows, and fails loudly when any of it does not hold.
// The default run is unchanged: without the flag this block does nothing.

/** One row of shots.json: a screenshot file and the ?shot= query it was taken with. */
interface ShotManifestEntry {
  name: string;
  query: string;
}

/** The state a shot's name promises the posed world to be in. */
const SHOT_STATES: Record<string, string> = { start: 'title', play: 'play', goal: 'goal', end: 'fulltime' };

/**
 * Verify the screenshots in `outDir` against the match states they claim to show.
 * Returns one line per failure, empty when every screenshot checks out; prints the
 * verified score, clock and match stats of each shot. Reads only shots.json, the
 * copied screenshots and the game's own deterministic shot poses.
 */
async function verifyShots(outDir: string): Promise<string[]> {
  const failures: string[] = [];
  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
  } catch (err) {
    return [`shots: cannot read shots.json (${(err as Error).message})`];
  }
  if (!Array.isArray(manifest) || manifest.length < 3 || manifest.length > 4) {
    return [`shots: shots.json holds ${Array.isArray(manifest) ? manifest.length : 'no'} shots, expected 3 or 4`];
  }
  const { worldForShot } = (await import('./game/src/shots.js')) as {
    worldForShot: (shot: string, seed?: number) => {
      state: string;
      clock: number;
      score: { home: number; away: number };
      shots: { home: number; away: number };
      passes: { home: number; away: number };
    };
  };
  const rows: string[] = [];
  for (const raw of manifest as unknown[]) {
    const entry = raw as Partial<ShotManifestEntry>;
    if (typeof entry.name !== 'string' || typeof entry.query !== 'string') {
      failures.push(`shots: a shots.json entry has no name and query strings (${JSON.stringify(raw)})`);
      continue;
    }
    const params = new URLSearchParams(entry.query.startsWith('?') ? entry.query.slice(1) : entry.query);
    const shot = params.get('shot') ?? '';
    const seed = Number(params.get('seed') ?? '7');
    if (!(shot in SHOT_STATES)) {
      failures.push(`shots: ${entry.name} asks for ?shot=${shot}, which the game does not pose`);
      continue;
    }
    // The screenshot itself: present in the output, a JPEG, under the cap.
    const file = join(outDir, 'screenshots', entry.name);
    let bytes: Buffer;
    try {
      bytes = readFileSync(file);
    } catch {
      failures.push(`shots: screenshots/${entry.name} is missing from the output`);
      continue;
    }
    if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) failures.push(`shots: screenshots/${entry.name} is not a JPEG`);
    if (bytes.length > 262144) failures.push(`shots: screenshots/${entry.name} is ${bytes.length.toLocaleString('en-US')} bytes, over the 262144-byte screenshot cap`);
    // The match state it claims to show, posed by the game's own deterministic code.
    let world;
    try {
      world = worldForShot(shot, Number.isSafeInteger(seed) ? seed : 7);
    } catch (err) {
      failures.push(`shots: ?shot=${shot} cannot be posed (${(err as Error).message})`);
      continue;
    }
    if (world.state !== SHOT_STATES[shot]) failures.push(`shots: ?shot=${shot} poses state '${world.state}', expected '${SHOT_STATES[shot]}'`);
    if (world.clock < 0 || world.clock > 120) failures.push(`shots: ?shot=${shot} poses a clock of ${world.clock}s, outside a 120s match`);
    const mm = String(Math.floor(world.clock / 60)).padStart(2, '0');
    const ss = String(Math.floor(world.clock % 60)).padStart(2, '0');
    rows.push(
      `  ${entry.name} (?shot=${shot}): AZU ${world.score.home}-${world.score.away} CRI, ${mm}:${ss} left, ${world.state}, shots ${world.shots.home}-${world.shots.away}, passes ${world.passes.home}-${world.passes.away}, ${bytes.length.toLocaleString('en-US')} bytes`,
    );
  }
  if (rows.length > 0) console.log(['shots: verified match states:', ...rows].join('\n'));
  return failures;
}

if (process.argv.includes('--shots')) {
  verifyShots(out)
    .then((failures) => {
      if (failures.length === 0) return;
      console.error(`main.ts: --shots verification failed (${failures.length === 1 ? '1 reason' : `${failures.length} reasons`}):\n${failures.map((f) => `  ${f}`).join('\n')}`);
      process.exitCode = 1;
    })
    .catch((err: unknown) => {
      console.error(`main.ts: --shots verification crashed: ${(err as Error).message}`);
      process.exitCode = 1;
    });
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // The tree, walked as buildDossier walks it: every file, directory and link is an entry, and the files' sizes are summed.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // The entries in each directory at the tree's root, at any depth: where a count over the cap comes from.
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: its plain files whose names do not start with '.', in name order, as buildDossier reads them.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
