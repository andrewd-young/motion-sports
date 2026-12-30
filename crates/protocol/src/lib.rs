//! Messages exchanged by the phone controller, the server and the game.
//!
//! Text messages are JSON objects with a `type`:
//!
//! | type        | from         | other fields                               |
//! | ----------- | ------------ | ------------------------------------------ |
//! | `peers`     | server       | `count`: pages connected on the other side |
//! | `calibrate` | phone        | none: "this is my starting pose"           |
//! | `ping`      | either       | `time`: sender's clock                     |
//! | `pong`      | either       | `time`, copied from the `ping`             |
//!
//! Binary messages are motion frames. `web/shared/src` holds the browser side
//! of both and must match this file.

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

/// Tells a page how many pages are connected on the other side.
#[must_use]
pub fn peers(count: usize) -> String {
    format!(r#"{{"type":"peers","count":{count}}}"#)
}
