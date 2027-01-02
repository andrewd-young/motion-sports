# Motion Sports

A browser sports game that uses a phone as the club or racket. Golf is the main sport, and others will share the same phone controller, server and scenery. Judge the result by how a swing feels and how the scene looks in motion.

## How it fits together

- `web/game` is the desktop page: three.js scenery, ball physics and rules.
- `web/controller` is the phone page. Keep it light. It reads sensors and sends input.
- `crates/server` pairs the two, relays messages and serves both sites on separate ports.
- `crates/protocol` defines every message once, and `web/shared` holds the matching browser code. `crates/swing-core` detects swings and does no I/O.

Commands and setup are in [README.md](README.md).

## Sports and venues

- Keep sport rules out of shared code. The server, protocol, swing detection and `web/game/src/graphics` must not know which sport is being played.
- A place is one `Venue` (`web/game/src/graphics/venue.ts`): ground height, distances to surface edges, grass cover, trees, plants, optional water and a small ground-paint shader. Add a course or court in `web/game/src/venues` without editing the graphics folder.
- Use metres, seconds and three.js axes (Y up). Seed anything random so a venue looks the same on every load.

## Graphics

- Trace a visual bug to the shared rule that caused it, then check a second view. Avoid one-off fixes for a single screenshot.
- Everything that sways reads the one wind field in `wind.ts`. Everything outdoors shares one sun, sky and fog.
- Load color textures as sRGB and data maps as linear. Tone map once, at the end.
- Keep allocation and generation out of the frame loop. Simplify with distance before cutting quality up close.
- Shaders patch three.js source by text replacement. After upgrading three.js, look at the scene, because a missed replacement fails silently.

## Smooth swings

A dropped frame during a swing or a ball's flight is a bug, in every sport.

- Draw everything once while loading, hidden things too. `environment.ts` does this for what is in the scene by its first frame, so add objects before then and hide them until needed. A material's first draw can freeze the page for over 100 ms.
- Anything that rebuilds shaders, such as a change of material, defines, shadow type or number of lights, waits until between shots and then draws everything once again.
- Place motion by the `time` or `delta` passed to `Sport.frame`. Do not read `performance.now()` inside a frame, because it runs unevenly.
- After changing what is drawn or how it moves, press T in each sport and check that no shader compiles between the swing and the end of the flight.

## Assets

Use only assets whose license allows redistribution in a browser build. CC0 is easiest. Keep files local, include only what is used, and record the source, creator and license in `web/game/src/graphics/CREDITS.md`.

## Review before committing

Before a commit that changes code, have one fresh, read-only reviewer read every uncommitted change, new files included, with the code around them. Use a subagent if you can; otherwise reread the diff yourself from the top. Give it the diff and this file, not your own conclusions. It looks for:

- **Bugs.** Wrong results, unhandled disconnects or missing sensor data, and rules above that the change breaks.
- **Simplicity.** Logic that already exists elsewhere, code that is no longer used, and comments or docs that no longer match.
- **Cost.** Allocation or repeated work per frame or per sensor reading.

It returns at most five findings, worst first, each with a file and line, what goes wrong and the smallest fix. Fix the real ones, say which you left and why, then rerun `npm run check`. One pass is enough. Skip the review for changes to docs or assets alone.

## Working here

- Prefer small, direct changes. Remove code you replace. Add no dependency or abstraction until something needs it.
- Test swing detection against recorded motion traces, not by feel alone.
- Run `npm run check` before finishing. For visual work, look at a real frame in motion too.
- Sessions share test runs. `npm run check`, `lint`, `typecheck` and `npm test` wait while another session runs checks, in any worktree, then reuse its result if the files are identical. Waiting is normal: run them in the background or with a long timeout, and do not kill or restart them. Do not call `cargo test`, `cargo clippy` or `node --test` directly for a full run, since that skips the queue. One test file is fine. To force a rerun, use `FORCE_RUN=1 npm test`.
- Never commit secrets, certificates or paths from your own machine.
- Do not commit, push or publish unless asked.
