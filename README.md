# Motion Sports

Browser sports played with a phone as the club or racket. Golf is the main sport, with others to follow. So far there are two holes to play from tee to cup, a par 3 and a par 4 around a bay, with a club that follows the phone.

| Path                | What it is                                           |
| ------------------- | ---------------------------------------------------- |
| `web/game`          | Desktop game page (three.js, TypeScript, Vite)       |
| `web/controller`    | Mobile controller page (TypeScript, Vite)            |
| `web/shared`        | Browser side of the messages, used by both pages     |
| `crates/server`     | Serves both sites and relays phone and game messages |
| `crates/protocol`   | Shared message definitions                           |
| `crates/swing-core` | Swing detection, later compiled to WebAssembly       |

## Commands

```bash
npm install
npm run dev      # server and both sites, with hot reload
npm run check    # formatting, ESLint, Clippy, type check, tests
npm run format   # Prettier and rustfmt
npm run build    # production build
npm start        # serve the production build
```

## How the two sites are served

|            | Dev (Vite)            | Production build (Rust) | Address setting   |
| ---------- | --------------------- | ----------------------- | ----------------- |
| Game       | http://localhost:5180 | http://localhost:8080   | `GAME_ADDR`       |
| Controller | http://localhost:5181 | http://localhost:8081   | `CONTROLLER_ADDR` |

The sites build and deploy to separate origins, but one Rust process serves both because the
phone and the game must share room state. Each page calls `/api` on its own origin; in dev, Vite
proxies that to the matching Rust port, WebSockets included.

When deployed, point one hostname at each port, such as `game.example.com` to 8080 and
`play.example.com` to 8081, with HTTPS in front of both. `.env.example` lists every setting.

## Testing on a phone

Phone sensors only work over HTTPS. Once per machine, create a certificate for your LAN address:

```bash
brew install mkcert
mkcert -install
mkdir -p certs
mkcert -cert-file certs/dev.pem -key-file certs/dev-key.pem localhost "$(ipconfig getifaddr en0)"
```

The phone must also trust the root certificate, `rootCA.pem`, found in the folder printed by
`mkcert -CAROOT`. Never share `rootCA-key.pem` from that folder. Restart `npm run dev`, then open
`https://<your-lan-ip>:5181` on the phone. Without the certificate files the controller falls back
to HTTP, which loads but cannot read sensors.

To try it, open the game on the computer, tap Connect on the phone, grip it like a handle and
hold still as if over the ball. The club lines itself up, then follows the phone, and the label in the corner shows
the sensor rate and one-way delay. Press 1 to 6 in the game to change the view.

Swing to hit the ball, then play on from where it stops. Hold still over the ball before each shot. The
game aims at the pin, or the next point on the way there, and picks the club whose full swing goes
nearest that far, so take a shorter swing when the card shows less distance than a full one. Rough
takes about a sixth off a shot and sand about a third. On the green it allows for the slope, and you
judge the pace. A ball lost in the woods or the water costs a stroke and is played again from the same
place. After holing out, press Space in the game or Calibrate on the phone to play again.

The par 3 opens by default. Add `?hole=horseshoe-bay` to the game's address for the par 4, where the
left and right arrow keys choose between going around the bay and over the water. Each hole is one
file in `web/game/src/venues/holes`, listed in its `index.ts`.

The ball starts the way the club was swung, wrist roll curves it, and the length and speed of the
swing set the distance.

Press T in the game, in development only, to hit a sample shot without a phone: a straight one, a
hook, a slice, then a half swing. On the green it putts at a good pace.

Press R in the game, in development only, to record test swings. It speaks each cue, then saves the
phone's motion and the webcam video to `recordings/`, which git ignores. Press R again to stop early.

School and office Wi-Fi often stops devices from reaching each other. If the phone cannot load the page,
put the computer on the phone's hotspot and make a new certificate for its new address.
