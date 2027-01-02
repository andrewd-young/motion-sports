# Motion Sports

Browser sports played with a phone as the club or racket. Golf is the main sport: nine holes and a practice par 3, with a club that follows the phone. The other so far is baseball, a home run derby. One person can play alone, and up to eight can take turns around one computer, each on their own phone.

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

Checks started at the same time, in any worktree, take turns. If the files are identical, the later
one reuses the earlier result (`scripts/share-run.mjs`).

## How the two sites are served

|            | Dev (Vite)            | Production build (Rust) | Address setting   |
| ---------- | --------------------- | ----------------------- | ----------------- |
| Game       | http://localhost:5180 | http://localhost:8080   | `GAME_ADDR`       |
| Controller | http://localhost:5181 | http://localhost:8081   | `CONTROLLER_ADDR` |

The sites build and deploy to separate origins, but one Rust process serves both because the
phone and the game must share room state. Each page calls `/api` on its own origin; in dev, Vite
proxies that to the matching Rust port, WebSockets included.

When deployed, point one hostname at each port, such as `game.example.com` to 8080 and
`play.example.com` to 8081, with HTTPS in front of both. Where there is only one port to use, set
`PHONE_HOST` to the phone page's hostname, and the server tells the two apart by name. `.env.example`
lists every setting.

## Rooms

The game page opens a room with a four-letter code, and phones join by its QR code or by typing the
code in. Rooms are kept only in the server's memory, so there can be only one server. If it restarts,
each game page opens its room again under the same code, and the phones come back by themselves. The
scores are kept by the game page, and last until its tab is closed. The server passes messages along
without reading them, and only the game page knows the rules.

Scan the code, type a name, choose a hand and pick a sport. That is all one player needs. Others can
scan at any time. The first phone to join is the host's. It picks the sport, and only it can skip a
turn, start over, go on, change the sport or end the game. The game ignores anyone else who asks. The
computer has the same choices, and only there can a player be removed. Only the phone of whoever's turn
it is can swing. If a phone drops out, wake it or scan the code again to carry on, or skip its turn.
The button in the computer's corner, or Escape, opens its menu. Left-handed swings are read as the
mirror image of right-handed ones, and have yet to be tested on recorded ones.

Each sport also has practice, for anyone who wants it, from the button beside Play. Golf's is a par 3
that is not on the course. Baseball's goes on for as long as you like, with no score and no fans. The
menu leads on from either to a game.

## Graphics quality

The computer's menu has a Graphics setting. Every level draws the same scene in the same light.
Medium and Low draw 80% and 60% of the pixels each way, sharpen the result up to the screen, and
redraw shade and reflections on alternate frames. Auto moves between them by how long frames take,
never during a swing. With `npm run dev` the usual setting is High, so that a busy computer does not
change what you are looking at. Pick Auto in the menu to test it. The levels are in
`web/game/src/graphics/quality.ts`, and Auto is in `web/game/src/pace.ts`.

## How motion gets to the game

The phone sends each reading straight to the computer over WebRTC where the network allows, and
through the server as well. The game uses whichever copy comes first, so nothing is lost when the
direct path fails or never opens. The server only introduces the two. Open the game with `?dev`,
when running `npm run dev`, to see what share came directly.

## Deploying to Fly.io

In `fly.toml`, set the app's name and the phone page's address, then:

```bash
fly launch --no-deploy --copy-config
fly certs add game.example.com
fly certs add play.example.com
fly deploy --ha=false   # one machine, since rooms are in memory
```

A deploy restarts the server, which pauses every game for a few seconds.

## Baseball

Pick Baseball, or open `/?sport=derby`. Everyone gets the same six pitches, and the batter changes
after each one. Someone who joins late bats from the pitch the others have got to.

It starts at night on a first visit. Each game after moves on to afternoon, sunset and around again, and
later visits carry on from there. Practice does not count.

Tap I'm ready, grip the phone securely with both hands, stand side-on and point the top of the phone
across the plate, where you would meet the ball. Hold still until Bat back appears. That sets which way
you face. Bring the bat back, then swing through the ball. The phone controls the angle of the bat, and
the game estimates the position of your hands, taking most of its tilt as you reaching for the ball.
Only a forward sweep through the pitch counts.

Clear the wall between the yellow poles for one point, or the orange section for two. The last pitch
doubles either. The longest home run breaks a tie. An early swing pulls the ball, a late one goes the
other way. A faster swing carries farther, but a well-timed moderate one can clear the wall. Meeting the
ball off its middle costs distance.

## Working on the game

Under `npm run dev` the page looks and works as it does for players until you press the backtick key
(`` ` ``) or open it with `?dev`. That turns on the development tools and a panel that lists their keys
and shows the sensor rate, delay and last swing. Press it again to turn them off. None of it is in
the production build (`web/game/src/dev.ts`).

- N adds a player with no phone and Shift+N takes one away, to try turns and scores alone.
- T swings for whoever is up, adding a player if there is none. It makes the readings a phone would, so
  they go through the same swing detection, prediction and drawing as a real swing. Shift+T chooses the
  next kind of swing. In golf each press takes a whole swing, or a putt at a good pace on the green. In
  baseball, press once for a pitch and again to swing.
- R records test swings. It speaks each cue, then saves the phone's motion and the webcam video to
  `recordings/`, which git ignores. Press R again to stop early.
- In golf, W and S change the club, A and D turn the aim, P switches to practice swings, and the
  left and right arrows choose the hole, or the way to the pin. `[` and `]` open the hole before or
  after, even during play. 1 to 5 are the hole's views, 6 goes back to the ball and 0 shows off the hole.

For a second dev session, give all four ports distinct values, for example
`GAME_PORT=5187 CONTROLLER_PORT=5188 GAME_ADDR=127.0.0.1:8087 CONTROLLER_ADDR=127.0.0.1:8088 npm run dev`.

### Adding sports

Joining, turns, permissions, the menus and the final scores are shared. A new sport needs:

- An entry in `web/shared/src/sports.ts`: its name, mascot, picture and the words on its buttons.
- A `Sport` in the list at the top of `web/game/src/main.ts`. `web/game/src/sport.ts` says what it must
  supply: its match, built on `turns.ts`, and its scene. One played in parts, as golf is in holes, also
  has a score table to show between them.
- `Screens` for the phone, in `web/controller/src/main.ts`, for what is on it during a turn.

The relay treats actions and state as opaque.

## Testing on a phone

Phone sensors only work over HTTPS. Once per machine, create a certificate for your LAN address:

```bash
brew install mkcert
mkcert -install
mkdir -p certs
mkcert -cert-file certs/dev.pem -key-file certs/dev-key.pem localhost "$(ipconfig getifaddr en0)"
```

The phone must also trust the root certificate, `rootCA.pem`, found in the folder printed by
`mkcert -CAROOT`. Never share `rootCA-key.pem` from that folder. Restart `npm run dev`, then scan
the QR code on the game page, or open `https://<your-lan-ip>:5181` on the phone. Without the certificate files the controller falls back
to HTTP, which loads but cannot read sensors.

School and office Wi-Fi often stops devices from reaching each other. If the phone cannot load the page,
put the computer on the phone's hotspot and make a new certificate for its new address.

## Golf

The host picks the hole, on the phone or the computer. The game picks a club and a line to the pin. The clubs run from a driver, for the tee only, to a lob wedge. Change any of them on the phone, or tap Map and drag to a spot. Then tap
Play shot, grip the phone like a handle and hold still as if over the ball. Swings do not count before that. The club lines itself up, then
follows the phone. Tap Cancel or lift the phone to change the shot.

The ball goes as far as you swing. The box in the corner shows how far back the club is, and the map beside it how far each size of swing usually goes. For a putt it shows the speed instead. How fast you swing matters too, so tap Practice to have a swing measured without playing the ball.
Rough takes about a sixth off a shot and sand about a third. The breeze that sways the trees also moves
the ball, and the game does not allow for it. A dotted line runs from the ball the way it is aimed, to a
yellow mark where a good shot should finish. The ball leaves a red line in the air and along the ground. A putt starts aimed straight at the hole, so turn it to
allow for the slope. Tap Slopes on the phone to color the green by height: the ball
breaks from red toward blue, and more where the bands are narrower. The bar shows how firmly to hit it.
A ball in water or a canyon costs a stroke and is dropped where it last crossed the edge, no nearer the
hole. If there is no room there, it is dropped further back in line with the hole. Some water has a drop zone
instead, shown as a dashed ring on the map. One out of bounds,
even in water or a canyon out there, costs a stroke and is played again from the same place. So does one
with no drop nearer the hole. A red cross on the map shows where it was lost.
Everything out of bounds is darker on the map, past a dashed white line.
Trunks and branches can deflect the ball, and leaves slow it down.

With more than one player, everyone tees off in turn, then whoever is farthest from the hole plays.
Each player's ball and marker have their color. Redo shot takes a shot back until the next player
starts theirs. A player who reaches twice par picks up. Anyone who joins during a hole plays from the
next one.

While a hole is being picked, the camera shows it off behind a panel with its map and details. The
arrows or numbers there choose another, which loads once you rest on it. Choose nine holes or
only this one, then press Play to go to the tee. Between holes the same view plays for ten seconds and then
goes there by itself.

Next hole, on the phone or the scorecard, goes on through the nine holes and keeps score to par. After
the last comes the total, then a new round. Nine holes start from the one picked and come back around to it.

Hole 1 opens by default. A hole's name in the game's address opens it instead, as in
`?hole=lone-island`.

Add `time` to see any hole at another hour from 5:30 to 20:30, or baseball until 21:30, when the
stars are out, as in `?hole=horseshoe-bay&time=06:30` or `?sport=derby&time=21:30`.

| Hole | Name              | Par | What it asks                                       |
| ---- | ----------------- | --- | -------------------------------------------------- |
| 1    | `horseshoe-bay`   | 4   | Go around the bay, or over the water               |
| 2    | `lone-island`     | 3   | One shot to a green in a lake                      |
| 3    | `timber-gate`     | 4   | Between two giant trees, then over a river         |
| 4    | `skyfall`         | 3   | Off a mountain ledge to a green far below          |
| 5    | `stepping-stones` | 5   | Three safe hops between islands, or two brave ones |
| 6    | `the-crater`      | 4   | Along the rim of a volcano, then down to a lake    |
| 7    | `dune-sea`        | 4   | From grass to grass across the dunes               |
| 8    | `broken-canyon`   | 5   | Over a canyon twice, then onto a rock tower        |
| 9    | `the-falls`       | 5   | Up three terraces to a green between waterfalls    |

Every hole starts aimed straight at the pin, which is not always the best way to play it. Each hole is one
file in `web/game/src/venues/holes`, listed in its `index.ts`. Those with mountains get them from
`mountains.ts`, which carves them as the hole loads.

The ball starts the way the club was swung, wrist roll curves it, and the length and speed of the
swing set the distance.
