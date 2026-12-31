// Runs an npm script so that sessions working at the same time, worktrees included, never run
// checks side by side. A session that waited, or whose files already passed, reuses the result.
// Set FORCE_RUN=1 to take a turn but ignore earlier results.
//
// The SQLite write lock is the queue: the system releases it even if a run is killed.
import { execFileSync, spawn } from 'node:child_process';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';

const DAY = 24 * 60 * 60 * 1000;
const [script, ...args] = process.argv.slice(2);
const command = JSON.stringify([script, ...args]);
const askedAt = Date.now();
let stopped = false;

const git = (...gitArgs) =>
  execFileSync('git', gitArgs, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();

/** Hash of every file git does not ignore, so equal code matches across worktrees. */
function fingerprint() {
  const hash = createHash('sha256');
  const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0');
  for (const file of [...new Set(files)].filter(Boolean).sort()) {
    let content;
    try {
      content = readFileSync(file);
    } catch {
      continue; // Deleted, but not yet staged.
    }
    hash.update(`${file}\0${content.length}\0`).update(content);
  }
  return hash.digest('hex');
}

function run() {
  return new Promise((resolve, reject) => {
    const child = spawn('npm', ['run', script, '--', ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true, // Its own process group, so stopping this run stops the tests under it.
    });
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      process.on(signal, () => {
        stopped = true;
        try {
          process.kill(-child.pid, signal);
        } catch {
          // Already finished.
        }
      });
    }
    const output = [];
    child.stdout.on('data', (chunk) => {
      output.push(chunk);
      process.stdout.write(chunk);
    });
    child.stderr.on('data', (chunk) => {
      output.push(chunk);
      process.stderr.write(chunk);
    });
    child.on('error', reject);
    child.on('close', (code) =>
      resolve({ code: code ?? 1, output: Buffer.concat(output).toString() }),
    );
  });
}

// The git folder is shared by every worktree.
const gitFolder = git('rev-parse', '--path-format=absolute', '--git-common-dir');
const db = new DatabaseSync(join(gitFolder, 'shared-runs.db'));
try {
  db.exec('BEGIN IMMEDIATE');
} catch (error) {
  if (error.errcode !== 5) throw error; // 5 is SQLITE_BUSY.
  process.stdout.write(`Another session is running checks. ${script} is waiting for it.\n`);
  db.exec(`PRAGMA busy_timeout = ${DAY}`);
  db.exec('BEGIN IMMEDIATE');
}
db.exec(`PRAGMA busy_timeout = ${DAY}`); // A waiting session can briefly block COMMIT.
db.exec(
  'CREATE TABLE IF NOT EXISTS runs (command TEXT, files TEXT, code INTEGER, output TEXT, endedAt INTEGER, PRIMARY KEY (command, files))',
);

// Taken after the wait, since files may have changed during it.
const files = fingerprint();
// A failure is shared only with sessions that were waiting, so asking again retries it.
const shared =
  !process.env.FORCE_RUN &&
  db
    .prepare(
      'SELECT * FROM runs WHERE command = ? AND files = ? AND endedAt > ? AND (code = 0 OR endedAt >= ?)',
    )
    .get(command, files, askedAt - DAY, askedAt);

if (shared) {
  process.stdout.write(shared.output);
  const time = new Date(shared.endedAt).toLocaleTimeString();
  process.stdout.write(`Reused the ${script} result from ${time}: these exact files were run.\n`);
  process.exitCode = shared.code;
} else {
  const { code, output } = await run();
  // Skip a stopped run, and one whose files were edited meanwhile: it describes neither version.
  if (!stopped && fingerprint() === files) {
    db.prepare('INSERT OR REPLACE INTO runs VALUES (?, ?, ?, ?, ?)').run(
      command,
      files,
      code,
      output,
      Date.now(),
    );
  }
  db.prepare('DELETE FROM runs WHERE endedAt < ?').run(askedAt - DAY);
  process.exitCode = code;
}
db.exec('COMMIT');
db.close();
