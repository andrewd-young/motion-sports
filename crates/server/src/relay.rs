//! One page's connection: reads what it sends, and sends what the others have for it.

use std::net::IpAddr;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::response::Response;
use protocol::{Envelope, MOTION_FRAME_LEN, Refusal};
use tokio::sync::broadcast;
use tokio::time::{Instant, interval, timeout};

use crate::rooms::{Outbox, Rooms, Seat};

const MAX_MESSAGE: usize = 16 * 1024;
/// How often to check that a page is still there, and how long it may stay silent. A phone
/// that sleeps or loses its network does not say goodbye.
const BEAT: Duration = Duration::from_secs(4);
const SILENCE: Duration = Duration::from_secs(12);
/// Messages a page may send between two checks. Motion is about 60 a second.
const MAX_RATE: u32 = 250 * 4;
/// How long a page may stay without hosting or joining.
const UNDECIDED: Duration = Duration::from_mins(1);

/// Which of the two sites a page came from.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Site {
    Game,
    Phone,
}

pub fn upgrade(
    socket: WebSocketUpgrade,
    site: Site,
    address: IpAddr,
    rooms: Arc<Rooms>,
) -> Response {
    socket
        .max_message_size(MAX_MESSAGE)
        .on_upgrade(move |mut socket| async move {
            if !rooms.arrive(address) {
                let refusal = protocol::refused(Refusal::Full, None);
                let _ = socket.send(Message::text(refusal)).await;
                return;
            }
            let mut page = Page {
                site,
                address,
                outbox: Outbox::new(),
                seat: None,
                rooms,
            };
            // An error only means this page has gone.
            let _ = page.relay(socket).await;
            page.rooms.depart(address, page.seat.as_ref(), &page.outbox);
        })
}

struct Page {
    site: Site,
    address: IpAddr,
    outbox: Outbox,
    seat: Option<Seat>,
    rooms: Arc<Rooms>,
}

impl Page {
    async fn relay(&mut self, mut socket: WebSocket) -> Result<(), axum::Error> {
        let mut inbox = self.outbox.text.subscribe();
        let mut motion = self.outbox.motion.subscribe();
        let mut beat = interval(BEAT);
        let began = Instant::now();
        let mut heard = began;
        let mut count = 0;
        loop {
            let message = tokio::select! {
                received = socket.recv() => {
                    heard = Instant::now();
                    count += 1;
                    match received.transpose()? {
                        None | Some(Message::Close(_)) => return Ok(()),
                        _ if count > MAX_RATE => return Ok(()),
                        Some(Message::Binary(frame)) => {
                            if let Some(seat) = &self.seat && frame.len() == MOTION_FRAME_LEN {
                                self.rooms.motion(seat, &frame);
                            }
                        }
                        Some(text @ Message::Text(_)) => self.read(&text),
                        Some(Message::Ping(_) | Message::Pong(_)) => {}
                    }
                    continue;
                }
                message = inbox.recv() => match message {
                    Ok(message) => message,
                    Err(broadcast::error::RecvError::Lagged(_)) => {
                        if let Some(seat) = &self.seat {
                            self.rooms.remind(seat, &self.outbox);
                        }
                        continue;
                    }
                    Err(broadcast::error::RecvError::Closed) => return Ok(()),
                },
                frame = motion.recv() => match frame {
                    Ok(frame) => frame,
                    Err(_) => continue,
                },
                _ = beat.tick() => {
                    let undecided = self.seat.is_none() && began.elapsed() > UNDECIDED;
                    if undecided || heard.elapsed() > SILENCE {
                        return Ok(());
                    }
                    count = 0;
                    Message::Ping(Vec::new().into())
                }
            };
            let last = matches!(message, Message::Close(_));
            // A page that takes nothing in has gone too.
            match timeout(SILENCE, socket.send(message)).await {
                Ok(sent) => sent?,
                Err(_) => return Ok(()),
            }
            if last {
                // It has lost its seat, perhaps to itself.
                return Ok(());
            }
        }
    }

    fn read(&mut self, text: &Message) {
        let Ok(body) = text.to_text() else { return };
        let Ok(message) = serde_json::from_str::<Envelope>(body) else {
            return;
        };
        let refusal = match (self.site, message.kind.as_str()) {
            (Site::Game, "host") if self.seat.is_none() => {
                match self.rooms.host(message, &self.outbox) {
                    Ok(seat) => {
                        self.seat = Some(seat);
                        return;
                    }
                    Err(reason) => (reason, None),
                }
            }
            (Site::Phone, "join") if self.seat.is_none() => {
                match self.rooms.join(message, self.address, &self.outbox) {
                    Ok(seat) => {
                        self.seat = Some(seat);
                        return;
                    }
                    Err(refusal) => refusal,
                }
            }
            _ => {
                if let Some(seat) = &self.seat
                    && !self.rooms.pass(seat, &message, text)
                {
                    self.seat = None;
                }
                return;
            }
        };
        let (reason, slot) = refusal;
        self.outbox
            .send(Message::text(protocol::refused(reason, slot)));
    }
}
