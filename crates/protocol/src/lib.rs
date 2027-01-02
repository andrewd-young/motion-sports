//! Messages exchanged by the phone controller, the server and the game.
//!
//! A game opens a room, and phones join it by its code. Each phone has a slot, from 0 to
//! [`SLOTS`] - 1, for as long as it belongs to the room.
//!
//! Text messages are JSON objects with a `type`:
//!
//! | type      | from   | to     | other fields                                          |
//! | --------- | ------ | ------ | ----------------------------------------------------- |
//! | `host`    | game   | server | `version`, and `code` and `key` to return to a room   |
//! | `hosting` | server | game   | `code`, `key`: keep both, to return                   |
//! | `join`    | phone  | server | `version`, `code`, `id`, `name`, `slot`?, `new`?      |
//! | `joined`  | server | phone  | `slot`, `id`: use this id from now on                 |
//! | `refused` | server | either | `reason`, as in [`Refusal`], and for `name` a `slot`  |
//! | `roster`  | server | game   | `phones`: each `slot`, `id`, `name` and `connected`   |
//! | `left`    | server | game   | `id`: this phone is not coming back                   |
//! | `game`    | server | phone  | `here`: whether the game is connected                 |
//! | `name`    | phone  | server | `name`: a new one                                     |
//! | `leave`   | phone  | server |                                                       |
//! | `remove`  | game   | server | `id`                                                  |
//! | `action`  | phone  | game   | `action`: a choice, in the sport's own form, `slot`*  |
//! | `state`   | game   | phone  | `state`: what to show, and `slot` unless it is for all |
//! | `signal`  | either | either | `signal`: how to reach it directly, `slot`* or the `slot` it is for |
//! | `ping`    | game   | phone  | `time`: sender's clock                                |
//! | `pong`    | phone  | game   | `time`, copied from the `ping`, and `slot`*           |
//!
//! The server adds `slot`*, so a phone cannot speak for another.
//!
//! An `id` is random and made by the phone. It is what proves which player a phone is, so
//! only the game is told of it. Joining again with the same id gives the same slot. A phone
//! that has lost its id but gives the name of one that is away is refused with `name`. It
//! can then take that place by sending `slot`, or join as someone else by sending `new`.
//!
//! Binary messages are motion frames. The server puts one byte with the slot in front of each.
//! A phone also sends each frame straight to the game, without that byte, if the two can reach
//! each other. They arrange that with `signal`. The game goes by the first copy to arrive.
//!
//! `web/shared/src` holds the browser side of all this and must match this file. Each sport
//! describes its own `action` and `state` in a folder there, and the server passes them on
//! unread. A text message can be at most 16 KiB.

use serde::{Deserialize, Serialize};
use serde_json::{json, value::RawValue};

/// Raised whenever old pages could not follow along. A page with another is told to reload.
pub const VERSION: u32 = 1;

/// The most phones in a room.
pub const SLOTS: usize = 8;

/// Size of one little-endian motion frame:
///
/// | bytes | type    | contents                                                |
/// | ----- | ------- | ------------------------------------------------------- |
/// | 0     | u16     | sequence number, wrapping                               |
/// | 2     | u32     | phone clock in milliseconds                             |
/// | 6     | 3 × f32 | rotation rate about the phone's x, y, z in degrees/s    |
/// | 18    | 3 × f32 | acceleration along x, y, z in m/s², without gravity     |
/// | 30    | 4 × f32 | orientation quaternion x, y, z, w, phone to earth, Z up |
pub const MOTION_FRAME_LEN: usize = 2 + 4 + 12 + 12 + 16;

/// Everything the server reads in a text message. The rest is passed on as it came.
#[derive(Deserialize)]
pub struct Envelope<'a> {
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub version: u32,
    pub code: Option<String>,
    pub key: Option<String>,
    pub id: Option<String>,
    pub name: Option<String>,
    pub slot: Option<usize>,
    #[serde(default)]
    pub new: bool,
    #[serde(borrow)]
    pub action: Option<&'a RawValue>,
    #[serde(borrow)]
    pub signal: Option<&'a RawValue>,
    #[serde(borrow)]
    pub time: Option<&'a RawValue>,
}

/// Why a page was turned away. It should not try again by itself, except after `Code`, when
/// the game may be on its way back.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Refusal {
    /// No room has this code.
    Code,
    /// The room, or the server, has no space.
    Full,
    /// The game removed this player.
    Removed,
    /// The room has closed.
    Over,
    /// Too many wrong codes from here. Wait a minute.
    Wait,
    /// The page is out of date.
    Old,
    /// The same page has connected again somewhere else.
    Elsewhere,
    /// Someone of this name is away. See the top of this file.
    Name,
}

/// One phone in the `roster`.
#[derive(Serialize)]
pub struct Phone<'a> {
    pub slot: usize,
    pub id: &'a str,
    pub name: &'a str,
    pub connected: bool,
}

#[must_use]
pub fn hosting(code: &str, key: &str) -> String {
    json!({ "type": "hosting", "code": code, "key": key }).to_string()
}

#[must_use]
pub fn joined(slot: usize, id: &str) -> String {
    json!({ "type": "joined", "slot": slot, "id": id }).to_string()
}

#[must_use]
pub fn refused(reason: Refusal, slot: Option<usize>) -> String {
    json!({ "type": "refused", "reason": reason, "slot": slot }).to_string()
}

#[must_use]
pub fn roster(phones: &[Phone]) -> String {
    json!({ "type": "roster", "phones": phones }).to_string()
}

#[must_use]
pub fn left(id: &str) -> String {
    json!({ "type": "left", "id": id }).to_string()
}

#[must_use]
pub fn game(here: bool) -> String {
    json!({ "type": "game", "here": here }).to_string()
}

#[must_use]
pub fn action(slot: usize, action: &RawValue) -> String {
    format!(r#"{{"type":"action","slot":{slot},"action":{action}}}"#)
}

#[must_use]
pub fn signal(slot: usize, signal: &RawValue) -> String {
    format!(r#"{{"type":"signal","slot":{slot},"signal":{signal}}}"#)
}

#[must_use]
pub fn pong(slot: usize, time: &RawValue) -> String {
    format!(r#"{{"type":"pong","slot":{slot},"time":{time}}}"#)
}
