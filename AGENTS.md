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
- A place is one `Venue` (`web/game/src/graphics/venue.ts`): ground height, distances to surface edges, grass cover, trees, plants and a small ground-paint shader. Add a course or court in `web/game/src/venues` without editing the graphics folder.
- Use metres, seconds and three.js axes (Y up). Seed anything random so a venue looks the same on every load.

## Graphics

- Trace a visual bug to the shared rule that caused it, then check a second view. Avoid one-off fixes for a single screenshot.
- Everything that sways reads the one wind field in `wind.ts`. Everything outdoors shares one sun, sky and fog.
- Load color textures as sRGB and data maps as linear. Tone map once, at the end.
- Keep allocation and generation out of the frame loop. Simplify with distance before cutting quality up close.
- Shaders patch three.js source by text replacement. After upgrading three.js, look at the scene, because a missed replacement fails silently.

## Assets

Use only assets whose license allows redistribution in a browser build. CC0 is easiest. Keep files local, include only what is used, and record the source, creator and license in `web/game/src/graphics/CREDITS.md`.

## Working here

- Prefer small, direct changes. Remove code you replace. Add no dependency or abstraction until something needs it.
- Test swing detection against recorded motion traces, not by feel alone.
- Run `npm run check` before finishing. For visual work, look at a real frame in motion too.
- Never commit secrets, certificates or paths from your own machine.
- Do not commit, push or publish unless asked.
