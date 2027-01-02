//! Who is in which room, and what they hear about each other. Everything is in memory, so
//! a restart empties it. Games then open their rooms again with the codes they had.

use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use axum::extract::ws::Message;
use protocol::{Envelope, Phone, Refusal, SLOTS, VERSION};
use rand::Rng;
use tokio::sync::broadcast;

/// Consonants only, so that no code is a word, without those easily taken for another.
const LETTERS: &[u8] = b"BCDFGHJKLMPRSTVWXZ";
const CODE_LEN: usize = 4;
/// How long a room waits for its game to come back.
const KEEP: Duration = Duration::from_mins(10);
const MAX_ROOMS: usize = 5000;
/// Wrong codes from one address in a minute. People in a room often share one.
const MAX_WRONG: u32 = 30;
const MINUTE: Duration = Duration::from_mins(1);
/// Connections from one address. Several full rooms can share one, as in a school.
const MAX_PAGES: u32 = 200;
/// The longest name, in characters, and the longest id or key, in bytes.
const MAX_NAME: usize = 10;
const MAX_ID: usize = 64;

/// Messages a slow page may fall behind by before the oldest are skipped. Late motion is
/// worse than lost motion, so keep that short, and apart from what must not be lost.
const BACKLOG: usize = 128;
const MOTION_BACKLOG: usize = 32;

/// Messages waiting for one page.
#[derive(Clone)]
pub struct Outbox {
    pub text: broadcast::Sender<Message>,
    pub motion: broadcast::Sender<Message>,
}

impl Outbox {
    pub fn new() -> Self {
        Self {
            text: broadcast::Sender::new(BACKLOG),
            motion: broadcast::Sender::new(MOTION_BACKLOG),
        }
    }

    /// Anything but motion. Does nothing if the page has just gone.
    pub fn send(&self, message: Message) {
        let _ = self.text.send(message);
    }

    fn same(&self, other: &Self) -> bool {
        self.text.same_channel(&other.text)
    }
}

/// Where a page belongs, once it has hosted or joined.
pub struct Seat {
    code: String,
    /// None for the game.
    slot: Option<usize>,
}

struct Guest {
    id: String,
    name: String,
    page: Option<Outbox>,
}

struct Room {
    key: String,
    game: Option<Outbox>,
    /// When the game left.
    left: Instant,
    guests: [Option<Guest>; SLOTS],
    /// Players the game sent away, who would otherwise come back by themselves.
    removed: Vec<String>,
}

impl Room {
    fn new(key: String) -> Self {
        Self {
            key,
            game: None,
            left: Instant::now(),
            guests: [const { None }; SLOTS],
            removed: Vec::new(),
        }
    }

    fn tell_game(&self, text: impl Into<Message>) {
        if let Some(game) = &self.game {
            game.send(text.into());
        }
    }

    fn tell_guests(&self, message: &Message) {
        for page in self.guests.iter().flatten().filter_map(|g| g.page.as_ref()) {
            page.send(message.clone());
        }
    }

    fn roster(&self) -> String {
        let phones: Vec<_> = self
            .guests
            .iter()
            .enumerate()
            .filter_map(|(slot, guest)| {
                guest.as_ref().map(|guest| Phone {
                    slot,
                    id: &guest.id,
                    name: &guest.name,
                    connected: guest.page.is_some(),
                })
            })
            .collect();
        protocol::roster(&phones)
    }

    /// Free a slot for good.
    fn free(&mut self, slot: usize) -> Option<Guest> {
        let guest = self.guests[slot].take()?;
        self.tell_game(Message::text(protocol::left(&guest.id)));
        self.tell_game(Message::text(self.roster()));
        Some(guest)
    }

    /// Everyone out.
    fn close(&self) {
        for page in self.guests.iter().flatten().filter_map(|g| g.page.as_ref()) {
            dismiss(page, Refusal::Over);
        }
    }
}

#[derive(Default)]
struct Visitor {
    pages: u32,
    wrong: u32,
    since: Option<Instant>,
}

#[derive(Default)]
struct State {
    rooms: HashMap<String, Room>,
    visitors: HashMap<IpAddr, Visitor>,
}

pub struct Rooms {
    state: Mutex<State>,
    started: Instant,
}

/// Turn a page away and hang up.
fn dismiss(page: &Outbox, reason: Refusal) {
    page.send(Message::text(protocol::refused(reason, None)));
    page.send(Message::Close(None));
}

/// A name as it may be shown: no control characters, and nothing that turns the text around it.
fn tidy(name: &str) -> String {
    let shown: String = name
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
        .collect();
    let short: String = shown.trim().chars().take(MAX_NAME).collect();
    short.trim_end().to_owned()
}

fn random(letters: &[u8], count: usize) -> String {
    let mut rng = rand::rng();
    (0..count)
        .map(|_| char::from(letters[rng.random_range(0..letters.len())]))
        .collect()
}

fn is_code(code: &str) -> bool {
    code.len() == CODE_LEN && code.bytes().all(|letter| LETTERS.contains(&letter))
}

/// Anyone with an IPv6 address has a whole block of them.
fn neighborhood(address: IpAddr) -> IpAddr {
    match address.to_canonical() {
        IpAddr::V6(v6) => IpAddr::V6((u128::from(v6) >> 64 << 64).into()),
        v4 @ IpAddr::V4(_) => v4,
    }
}

impl Rooms {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            state: Mutex::default(),
            started: Instant::now(),
        })
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Count a page in. False when its address has too many.
    pub fn arrive(&self, address: IpAddr) -> bool {
        let mut state = self.lock();
        let visitor = state.visitors.entry(neighborhood(address)).or_default();
        if visitor.pages >= MAX_PAGES {
            return false;
        }
        visitor.pages += 1;
        true
    }

    /// A page has gone. Its slot stays, for when it comes back.
    pub fn depart(&self, address: IpAddr, seat: Option<&Seat>, page: &Outbox) {
        let mut state = self.lock();
        if let Some(visitor) = state.visitors.get_mut(&neighborhood(address)) {
            visitor.pages -= 1;
        }
        let Some(Seat { code, slot }) = seat else {
            return;
        };
        let Some(room) = state.rooms.get_mut(code) else {
            return;
        };
        // Unless the same page has connected again meanwhile.
        let same = |other: &Option<Outbox>| other.as_ref().is_some_and(|o| o.same(page));
        match slot {
            None if same(&room.game) => {
                room.game = None;
                room.left = Instant::now();
                room.tell_guests(&Message::text(protocol::game(false)));
            }
            Some(slot) => {
                if let Some(guest) = &mut room.guests[*slot]
                    && same(&guest.page)
                {
                    guest.page = None;
                    room.tell_game(Message::text(room.roster()));
                }
            }
            None => {}
        }
    }

    /// Open a room for a game, or give it back the one it had.
    pub fn host(&self, message: Envelope, page: &Outbox) -> Result<Seat, Refusal> {
        if message.version != VERSION {
            return Err(Refusal::Old);
        }
        let mut state = self.lock();
        let asked = message.code.zip(message.key).filter(|(code, key)| {
            is_code(code)
                && (16..=MAX_ID).contains(&key.len())
                && state.rooms.get(code).is_none_or(|room| room.key == *key)
        });
        let (code, key) = match asked {
            Some(asked) => asked,
            None => loop {
                let code = random(LETTERS, CODE_LEN);
                if !state.rooms.contains_key(&code) {
                    break (code, random(b"0123456789abcdefghijklmnopqrstuvwxyz", 32));
                }
            },
        };
        if state.rooms.len() >= MAX_ROOMS && !state.rooms.contains_key(&code) {
            return Err(Refusal::Full);
        }
        let room = state
            .rooms
            .entry(code.clone())
            .or_insert_with(|| Room::new(key));
        page.send(Message::text(protocol::hosting(&code, &room.key)));
        page.send(Message::text(room.roster()));
        if let Some(older) = room.game.replace(page.clone()) {
            dismiss(&older, Refusal::Elsewhere);
        }
        room.tell_guests(&Message::text(protocol::game(true)));
        Ok(Seat { code, slot: None })
    }

    /// Give a phone its slot. On refusal there may be a slot it could take instead.
    pub fn join(
        &self,
        message: Envelope,
        address: IpAddr,
        page: &Outbox,
    ) -> Result<Seat, (Refusal, Option<usize>)> {
        let refuse = |reason| Err((reason, None));
        if message.version != VERSION {
            return refuse(Refusal::Old);
        }
        let mut state = self.lock();
        let State { rooms, visitors } = &mut *state;
        let code = message.code.unwrap_or_default().to_ascii_uppercase();
        let visitor = visitors.entry(neighborhood(address)).or_default();
        if visitor.since.is_none_or(|since| since.elapsed() > MINUTE) {
            visitor.since = Some(Instant::now());
            visitor.wrong = 0;
        }
        if visitor.wrong >= MAX_WRONG {
            return refuse(Refusal::Wait);
        }
        let Some(room) = rooms.get_mut(&code) else {
            // Just after a restart, a phone can be back before its game.
            if self.started.elapsed() > MINUTE {
                visitor.wrong += 1;
            }
            return refuse(Refusal::Code);
        };
        let Some(mut id) = message.id.filter(|id| (16..=MAX_ID).contains(&id.len())) else {
            return refuse(Refusal::Old);
        };
        if room.removed.contains(&id) {
            return refuse(Refusal::Removed);
        }
        let name = tidy(&message.name.unwrap_or_default());
        let find = |wanted: &dyn Fn(&Guest) -> bool| {
            room.guests
                .iter()
                .position(|guest| guest.as_ref().is_some_and(wanted))
        };
        let same = |guest: &Guest| {
            guest.page.is_none()
                && !name.is_empty()
                && guest.name.to_lowercase() == name.to_lowercase()
        };
        let slot = if let Some(slot) = find(&|guest| guest.id == id) {
            slot
        } else if let Some(slot) = find(&same).filter(|_| !message.new) {
            if message.slot != Some(slot) {
                return Err((Refusal::Name, Some(slot)));
            }
            slot
        } else if let Some(slot) = room.guests.iter().position(Option::is_none) {
            slot
        } else {
            return refuse(Refusal::Full);
        };
        let before = room.guests[slot].take();
        if let Some(guest) = before {
            id = guest.id;
            if let Some(older) = guest.page.filter(|older| !older.same(page)) {
                dismiss(&older, Refusal::Elsewhere);
            }
        }
        page.send(Message::text(protocol::joined(slot, &id)));
        page.send(Message::text(protocol::game(room.game.is_some())));
        room.guests[slot] = Some(Guest {
            id,
            name,
            page: Some(page.clone()),
        });
        room.tell_game(Message::text(room.roster()));
        Ok(Seat {
            code,
            slot: Some(slot),
        })
    }

    /// Pass on a text message from a page that has a seat, or do what it asks. `text` is the
    /// message whole. Returns false once the page has given up its seat.
    pub fn pass(&self, seat: &Seat, message: &Envelope, text: &Message) -> bool {
        let mut state = self.lock();
        let Some(room) = state.rooms.get_mut(&seat.code) else {
            return false;
        };
        match (seat.slot, message.kind.as_str()) {
            (Some(slot), "action") => {
                if let Some(action) = message.action {
                    room.tell_game(Message::text(protocol::action(slot, action)));
                }
            }
            (Some(slot), "signal") => {
                if let Some(signal) = message.signal {
                    room.tell_game(Message::text(protocol::signal(slot, signal)));
                }
            }
            (Some(slot), "pong") => {
                if let Some(time) = message.time {
                    room.tell_game(Message::text(protocol::pong(slot, time)));
                }
            }
            (Some(slot), "name") => {
                if let Some(guest) = &mut room.guests[slot] {
                    guest.name = tidy(message.name.as_deref().unwrap_or_default());
                }
                room.tell_game(Message::text(room.roster()));
            }
            (Some(slot), "leave") => {
                room.free(slot);
                return false;
            }
            (None, "state" | "signal" | "ping") => match message.slot {
                None => room.tell_guests(text),
                Some(slot) => {
                    if let Some(Some(Guest {
                        page: Some(page), ..
                    })) = room.guests.get(slot)
                    {
                        page.send(text.clone());
                    }
                }
            },
            (None, "remove") => {
                let gone = room.guests.iter().position(|guest| {
                    guest
                        .as_ref()
                        .is_some_and(|guest| Some(&guest.id) == message.id.as_ref())
                });
                if let Some(guest) = gone.and_then(|slot| room.free(slot)) {
                    if let Some(page) = &guest.page {
                        dismiss(page, Refusal::Removed);
                    }
                    room.removed.push(guest.id);
                } else if let Some(id) = &message.id {
                    // Someone from before the server started again, whom only the game knows.
                    room.tell_game(Message::text(protocol::left(id)));
                }
            }
            _ => {}
        }
        true
    }

    /// Pass on a motion frame, marked with the slot it came from.
    pub fn motion(&self, seat: &Seat, frame: &[u8]) {
        let Some(slot) = seat.slot.and_then(|slot| u8::try_from(slot).ok()) else {
            return;
        };
        if let Some(room) = self.lock().rooms.get(&seat.code) {
            let mut marked = Vec::with_capacity(1 + frame.len());
            marked.push(slot);
            marked.extend_from_slice(frame);
            if let Some(game) = &room.game {
                let _ = game.motion.send(Message::Binary(marked.into()));
            }
        }
    }

    /// Say again how things stand, to a page that has missed some messages.
    pub fn remind(&self, seat: &Seat, page: &Outbox) {
        if let Some(room) = self.lock().rooms.get(&seat.code) {
            page.send(Message::text(match seat.slot {
                None => room.roster(),
                Some(_) => protocol::game(room.game.is_some()),
            }));
        }
    }

    /// Close the rooms whose games are not coming back, and forget old visitors. Returns how
    /// many rooms are left.
    pub fn sweep(&self) -> usize {
        let mut state = self.lock();
        state.rooms.retain(|_, room| {
            let keep = room.game.is_some() || room.left.elapsed() < KEEP;
            if !keep {
                room.close();
            }
            keep
        });
        state.visitors.retain(|_, visitor| {
            visitor.pages > 0 || visitor.since.is_some_and(|since| since.elapsed() < MINUTE)
        });
        state.rooms.len()
    }
}
