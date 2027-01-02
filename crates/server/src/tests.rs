//! Real sockets against a real server, a room or two at a time.

use std::net::SocketAddr;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use protocol::{MOTION_FRAME_LEN, SLOTS, VERSION};
use serde_json::{Value, json};
use tokio::net::{TcpListener, TcpStream};
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::{Error, Message};
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, connect_async};

use super::*;

struct Server {
    game: SocketAddr,
    phone: SocketAddr,
}

async fn start() -> Server {
    let rooms = Rooms::new();
    let mut addresses = Vec::new();
    for kind in [Site::Game, Site::Phone] {
        let desk = Desk {
            site: kind,
            rooms: rooms.clone(),
            address_header: "".into(),
        };
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        addresses.push(listener.local_addr().unwrap());
        tokio::spawn(serve(listener, site("nowhere", desk)));
    }
    Server {
        game: addresses[0],
        phone: addresses[1],
    }
}

struct Page(WebSocketStream<MaybeTlsStream<TcpStream>>);

impl Page {
    async fn open(address: SocketAddr) -> Self {
        let (socket, _) = connect_async(format!("ws://{address}/api/socket"))
            .await
            .unwrap();
        Self(socket)
    }

    async fn say(&mut self, message: Value) {
        self.0
            .send(Message::text(message.to_string()))
            .await
            .unwrap();
    }

    /// The next message, leaving out the server's own checks. None once closed.
    async fn next(&mut self) -> Option<Message> {
        loop {
            let message = timeout(Duration::from_secs(2), self.0.next())
                .await
                .expect("a message in time")?;
            match message {
                Ok(Message::Ping(_) | Message::Pong(_)) => {}
                Ok(Message::Close(_)) | Err(_) => return None,
                Ok(message) => return Some(message),
            }
        }
    }

    /// The next text message of this type, skipping others.
    async fn hear(&mut self, kind: &str) -> Value {
        loop {
            let message = self.next().await.expect("still open");
            if let Message::Text(text) = message {
                let value: Value = serde_json::from_str(&text).unwrap();
                if value["type"] == kind {
                    return value;
                }
            }
        }
    }

    async fn silent(&mut self) -> bool {
        let heard = async { while let Some(Ok(Message::Ping(_))) = self.0.next().await {} };
        timeout(Duration::from_millis(150), heard).await.is_err()
    }
}

impl Server {
    async fn host(&self, again: Option<&Value>) -> (Page, Value) {
        let mut page = Page::open(self.game).await;
        let mut ask = json!({ "type": "host", "version": VERSION });
        if let Some(room) = again {
            ask["code"] = room["code"].clone();
            ask["key"] = room["key"].clone();
        }
        page.say(ask).await;
        let room = page.hear("hosting").await;
        page.hear("roster").await;
        (page, room)
    }

    async fn ask(&self, room: &Value, name: &str, more: Value) -> Page {
        let mut page = Page::open(self.phone).await;
        let mut ask = json!({
            "type": "join", "version": VERSION, "code": room["code"],
            "id": id(name), "name": name,
        });
        for (key, value) in more.as_object().unwrap() {
            ask[key] = value.clone();
        }
        page.say(ask).await;
        page
    }

    async fn join(&self, room: &Value, name: &str) -> (Page, u64) {
        let mut page = self.ask(room, name, json!({})).await;
        let slot = page.hear("joined").await["slot"].as_u64().unwrap();
        (page, slot)
    }
}

fn id(name: &str) -> String {
    format!("{name:-<20}")
}

fn names(roster: &Value) -> Vec<(&str, bool)> {
    let phones = roster["phones"].as_array().unwrap();
    phones
        .iter()
        .map(|p| (p["name"].as_str().unwrap(), p["connected"] == true))
        .collect()
}

#[tokio::test]
async fn two_rooms_do_not_hear_each_other() {
    let server = start().await;
    let (mut game, room) = server.host(None).await;
    let (mut other, other_room) = server.host(None).await;
    assert_ne!(room["code"], other_room["code"]);
    let (mut mika, slot) = server.join(&room, "Mika").await;
    let (mut theo, _) = server.join(&other_room, "Theo").await;
    assert_eq!(names(&game.hear("roster").await), [("Mika", true)]);
    assert_eq!(names(&other.hear("roster").await), [("Theo", true)]);

    mika.say(json!({ "type": "action", "slot": 7, "action": { "do": "hello" } }))
        .await;
    let heard = game.hear("action").await;
    assert_eq!(heard["slot"].as_u64(), Some(slot), "the server says who");
    assert_eq!(heard["action"], json!({ "do": "hello" }));

    let frame = [7; MOTION_FRAME_LEN];
    mika.0.send(Message::binary(frame.to_vec())).await.unwrap();
    let Some(Message::Binary(heard)) = game.next().await else {
        panic!("no motion")
    };
    assert_eq!(heard[0], 0);
    assert_eq!(heard[1..], frame);

    game.say(json!({ "type": "state", "state": 1 })).await;
    assert_eq!(mika.hear("state").await["state"], 1);
    theo.hear("game").await;
    assert!(other.silent().await && theo.silent().await);
}

#[tokio::test]
async fn a_phone_and_its_game_can_find_each_other() {
    let server = start().await;
    let (mut game, room) = server.host(None).await;
    let (mut mika, _) = server.join(&room, "Mika").await;
    let (mut theo, slot) = server.join(&room, "Theo").await;
    theo.say(json!({ "type": "signal", "slot": 0, "signal": { "offer": "a" } }))
        .await;
    let heard = game.hear("signal").await;
    assert_eq!(heard["slot"].as_u64(), Some(slot), "the server says who");
    assert_eq!(heard["signal"], json!({ "offer": "a" }));
    game.say(json!({ "type": "signal", "slot": slot, "signal": { "answer": "b" } }))
        .await;
    assert_eq!(
        theo.hear("signal").await["signal"],
        json!({ "answer": "b" })
    );
    mika.hear("game").await;
    assert!(mika.silent().await);
}

#[tokio::test]
async fn a_state_can_be_for_one_phone() {
    let server = start().await;
    let (mut game, room) = server.host(None).await;
    let (mut mika, _) = server.join(&room, "Mika").await;
    let (mut theo, slot) = server.join(&room, "Theo").await;
    game.say(json!({ "type": "state", "slot": slot, "state": "one" }))
        .await;
    game.say(json!({ "type": "state", "state": "all" })).await;
    assert_eq!(theo.hear("state").await["state"], "one");
    assert_eq!(mika.hear("state").await["state"], "all");
}

#[tokio::test]
async fn wrong_codes_and_full_rooms_are_refused() {
    let server = start().await;
    let (_game, room) = server.host(None).await;
    let mut lost = server
        .ask(&json!({ "code": "AAAA" }), "Lost", json!({}))
        .await;
    assert_eq!(lost.hear("refused").await["reason"], "code");
    // It can try again on the same connection, in small letters.
    let code = room["code"].as_str().unwrap().to_lowercase();
    lost.say(json!({
        "type": "join", "version": VERSION, "code": code, "id": id("Lost"), "name": "Lost",
    }))
    .await;
    lost.hear("joined").await;

    let mut pages = Vec::new();
    for i in 1..SLOTS {
        let (page, slot) = server.join(&room, &format!("P{i}")).await;
        assert_eq!(slot, i as u64);
        pages.push(page);
    }
    let mut late = server.ask(&room, "Late", json!({})).await;
    assert_eq!(late.hear("refused").await["reason"], "full");
}

#[tokio::test]
async fn old_pages_are_told() {
    let server = start().await;
    let (_game, room) = server.host(None).await;
    let mut old = server.ask(&room, "Old", json!({ "version": 0 })).await;
    assert_eq!(old.hear("refused").await["reason"], "old");
}

#[tokio::test]
async fn a_phone_gets_its_slot_back() {
    let server = start().await;
    let (mut game, room) = server.host(None).await;
    let (mika, slot) = server.join(&room, "Mika").await;
    let (_theo, _) = server.join(&room, "Theo").await;
    game.hear("roster").await;
    game.hear("roster").await;
    drop(mika);
    assert_eq!(
        names(&game.hear("roster").await),
        [("Mika", false), ("Theo", true)]
    );
    let (mut mika, again) = server.join(&room, "Mika").await;
    assert_eq!(slot, again);
    assert_eq!(
        names(&game.hear("roster").await),
        [("Mika", true), ("Theo", true)]
    );
    // The same phone in another tab takes over, and the first does not count as gone.
    let (_newer, again) = server.join(&room, "Mika").await;
    assert_eq!(slot, again);
    assert_eq!(mika.hear("refused").await["reason"], "elsewhere");
    assert!(mika.next().await.is_none());
    let roster = game.hear("roster").await;
    assert_eq!(names(&roster), [("Mika", true), ("Theo", true)]);
    assert!(game.silent().await);
}

#[tokio::test]
async fn a_phone_that_lost_its_id_is_asked_who_it_is() {
    let server = start().await;
    let (mut game, room) = server.host(None).await;
    let (mika, slot) = server.join(&room, "Mika").await;
    drop(mika);
    while names(&game.hear("roster").await) != [("Mika", false)] {}
    let stranger = json!({ "id": id("new phone") });
    let mut phone = server.ask(&room, "mika", stranger.clone()).await;
    let refusal = phone.hear("refused").await;
    assert_eq!(refusal["reason"], "name");
    assert_eq!(refusal["slot"].as_u64(), Some(slot));

    let mut as_new = stranger.clone();
    as_new["new"] = true.into();
    let mut newcomer = server.ask(&room, "mika", as_new).await;
    assert_ne!(newcomer.hear("joined").await["slot"].as_u64(), Some(slot));

    let mut claim = json!({ "id": id("third phone") });
    claim["slot"] = slot.into();
    let mut back = server.ask(&room, "mika", claim).await;
    let joined = back.hear("joined").await;
    assert_eq!(joined["slot"].as_u64(), Some(slot));
    assert_eq!(joined["id"], id("Mika"), "it is told its old id");
}

#[tokio::test]
async fn players_can_leave_or_be_removed() {
    let server = start().await;
    let (mut game, room) = server.host(None).await;
    let (mut mika, _) = server.join(&room, "Mika").await;
    let (mut theo, _) = server.join(&room, "Theo").await;
    mika.say(json!({ "type": "leave" })).await;
    assert_eq!(game.hear("left").await["id"], id("Mika"));
    assert_eq!(names(&game.hear("roster").await), [("Theo", true)]);

    // Phones have no say over others.
    theo.say(json!({ "type": "remove", "id": id("Theo") }))
        .await;
    assert!(game.silent().await);
    game.say(json!({ "type": "remove", "id": id("Theo") }))
        .await;
    assert_eq!(theo.hear("refused").await["reason"], "removed");
    assert!(theo.next().await.is_none());
    let mut again = server.ask(&room, "Theo", json!({})).await;
    assert_eq!(again.hear("refused").await["reason"], "removed");

    // Even someone the server has forgotten.
    game.say(json!({ "type": "remove", "id": id("Ana") })).await;
    loop {
        if game.hear("left").await["id"] == id("Ana") {
            break;
        }
    }
}

#[tokio::test]
async fn a_phone_can_change_its_name() {
    let server = start().await;
    let (mut game, room) = server.host(None).await;
    let (mut mika, _) = server.join(&room, "Mika").await;
    game.hear("roster").await;
    mika.say(json!({ "type": "name", "name": " \u{202e}ミカ\n is a long name " }))
        .await;
    assert_eq!(names(&game.hear("roster").await), [("ミカ is a lo", true)]);
}

#[tokio::test]
async fn a_game_gets_its_room_back() {
    let server = start().await;
    let (game, room) = server.host(None).await;
    let (mut mika, _) = server.join(&room, "Mika").await;
    assert_eq!(mika.hear("game").await["here"], true);
    drop(game);
    assert_eq!(mika.hear("game").await["here"], false);
    let (mut game, same) = server.host(Some(&room)).await;
    assert_eq!(room, same);
    assert_eq!(mika.hear("game").await["here"], true);

    // A second tab with the same room takes over.
    let (_newer, _) = server.host(Some(&room)).await;
    assert_eq!(game.hear("refused").await["reason"], "elsewhere");
    assert!(game.next().await.is_none());

    // Without the key, it is someone else's room.
    let guess = json!({ "code": room["code"], "key": "x".repeat(32) });
    let (_thief, other) = server.host(Some(&guess)).await;
    assert_ne!(other["code"], room["code"]);
}

#[tokio::test]
async fn a_restarted_server_opens_the_same_room() {
    let (_game, room) = start().await.host(None).await;
    let server = start().await;
    // The phone may be back first.
    let mut mika = server.ask(&room, "Mika", json!({})).await;
    assert_eq!(mika.hear("refused").await["reason"], "code");
    let (mut game, same) = server.host(Some(&room)).await;
    assert_eq!(room, same);
    server.join(&room, "Mika").await;
    assert_eq!(names(&game.hear("roster").await), [("Mika", true)]);
}

#[tokio::test]
async fn sockets_are_only_for_our_own_pages() {
    let server = start().await;
    let ask = |origin: String| {
        let mut request = format!("ws://{}/api/socket", server.game)
            .into_client_request()
            .unwrap();
        request
            .headers_mut()
            .insert("origin", origin.parse().unwrap());
        connect_async(request)
    };
    assert!(ask(format!("http://{}", server.game)).await.is_ok());
    let Err(Error::Http(response)) = ask("https://elsewhere.example".into()).await else {
        panic!("another site got in")
    };
    assert_eq!(response.status(), 403);
}

#[tokio::test]
async fn one_port_can_serve_both_sites() {
    let desk = |site| Desk {
        site,
        rooms: Rooms::new(),
        address_header: "".into(),
    };
    let named = |kind, name: &'static str| {
        site("nowhere", desk(kind)).route("/which", get(move || async move { name }))
    };
    let both = by_host(
        named(Site::Game, "game"),
        named(Site::Phone, "phone"),
        "play.example.com".into(),
    );
    for (host, expected) in [
        ("play.example.com", "phone"),
        ("PLAY.example.com:443", "phone"),
        ("example.com", "game"),
    ] {
        let request = Request::get("/which")
            .header("host", host)
            .body(axum::body::Body::empty())
            .unwrap();
        let response = both.clone().oneshot(request).await.unwrap();
        let body = axum::body::to_bytes(response.into_body(), 100)
            .await
            .unwrap();
        assert_eq!(body, expected, "{host}");
    }
}
