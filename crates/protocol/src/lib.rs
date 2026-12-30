//! Messages exchanged by the phone controller, the server and the game.

/// Size of one little-endian motion frame: `u16` sequence, `u32` timestamp,
/// 3 × `f32` rotation rate, 3 × `f32` acceleration, 4 × `f32` orientation.
pub const MOTION_FRAME_LEN: usize = 2 + 4 + 12 + 12 + 16;
