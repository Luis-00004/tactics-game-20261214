// ECHO ORDERS — a turn-based tactics duel built for make.fun (Node 22, stdlib only).
//
// The playable game lives in the game/ folder next to this file: a static page
// (game/index.html plus its script) that runs offline in a desktop browser.
// You command a small squad on a grid; every attack you order is remembered,
// and on the following turn that same strike repeats on its tile as a ghost
// echo — so each move has to be planned two turns ahead, for your units and
// for the enemy's. Win by wiping out the opposing squad before echoes and
// direct fire wipe out yours; restart is always one click away.
//
// This script is only the hand-in step. It copies game/ and screenshots/
// into the output directory (MAKEFUN_OUTPUT_DIR, or /output in the grader)
// and asks the vendored make.fun helper to summarise the entry as
// dossier.json, which is what the judge reads first. To try the game
// locally, serve this folder and open the page; to dry-run the hand-in:
//   MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// Limits the scorer enforces, mirrored here so a local run fails the same
// way the grader would: a bounded text summary, at most four screenshots of
// a quarter megabyte each, and a game tree capped in file count, total
// bytes, and individual path length.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const sourceDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function stageEntry(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(sourceDir, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  const shots = join(sourceDir, 'screenshots');
  if (existsSync(shots)) {
    cpSync(shots, join(outputDir, 'screenshots'), { recursive: true });
  }
}

// When the dossier builder refuses the entry it only names the first
// problem it hit. This walks the staged output once and lists the obvious
// culprits — oversized or surplus screenshots, and how big the game tree
// is — so one local run shows everything worth fixing before resubmitting.
function refusalReport(err: Error): string {
  const lines: string[] = [`ECHO ORDERS hand-in refused: ${err.message}`];

  const shotsDir = join(outputDir, 'screenshots');
  if (existsSync(shotsDir)) {
    const names = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
    lines.push(`screenshots: ${names.length} file(s), cap is ${CAPS.screenshots?.max ?? 4}`);
    for (const name of names) {
      const size = statSync(join(shotsDir, name)).size;
      const over = size > (CAPS.screenshots?.max_bytes ?? 262144) ? '  <-- over the per-image cap' : '';
      lines.push(`  ${name}: ${size} bytes${over}`);
    }
  } else {
    lines.push('screenshots: folder missing from the staged output');
  }

  const gameDir = join(outputDir, 'game');
  if (existsSync(gameDir)) {
    let files = 0;
    let bytes = 0;
    const pending = [gameDir];
    while (pending.length > 0) {
      const dir = pending.pop()!;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) pending.push(path);
        else if (entry.isFile()) {
          files += 1;
          bytes += statSync(path).size;
        }
      }
    }
    lines.push(`game: ${files} file(s) totalling ${bytes} bytes (caps: ${CAPS.game_max_files} files, ${CAPS.game_max_bytes} bytes)`);
    if (!existsSync(join(gameDir, 'index.html'))) lines.push('game: index.html missing at the game root');
  } else {
    lines.push('game: folder missing from the staged output');
  }

  lines.push('No dossier.json was written. Fix the above and run again.');
  return lines.join('\n');
}

stageEntry();
try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, CAPS));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(err));
  process.exitCode = 1;
}
