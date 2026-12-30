//! Passes messages between the phone and the game as they arrive. There is one
//! shared room for now, so every phone reaches every game page.

use std::sync::Arc;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::response::Response;
use protocol::MOTION_FRAME_LEN;
use tokio::sync::{broadcast, watch};

/// Messages a slow page may fall behind by before the oldest are skipped.
/// Late motion is worse than lost motion, so keep this short.
const BACKLOG: usize = 16;
const MAX_MESSAGE: usize = 16 * 1024;

/// All pages of one kind: what they send, and how many are connected.
pub struct Side {
    sent: broadcast::Sender<Message>,
    connected: watch::Sender<usize>,
}

impl Side {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            sent: broadcast::Sender::new(BACKLOG),
            connected: watch::Sender::new(0),
        })
    }
}

pub fn upgrade(socket: WebSocketUpgrade, mine: Arc<Side>, other: Arc<Side>) -> Response {
    socket
        .max_message_size(MAX_MESSAGE)
        .on_upgrade(move |socket| async move {
            mine.connected.send_modify(|count| *count += 1);
            // An error only means this page has gone.
            let _ = relay(socket, &mine, &other).await;
            mine.connected.send_modify(|count| *count -= 1);
        })
}

async fn relay(mut socket: WebSocket, mine: &Side, other: &Side) -> Result<(), axum::Error> {
    let mut inbox = other.sent.subscribe();
    let mut peers = other.connected.subscribe();
    // Report the current count straight away, then every change.
    peers.mark_changed();
    loop {
        tokio::select! {
            received = socket.recv() => match received.transpose()? {
                None | Some(Message::Close(_)) => return Ok(()),
                Some(Message::Binary(frame)) if frame.len() != MOTION_FRAME_LEN => {}
                Some(message @ (Message::Text(_) | Message::Binary(_))) => {
                    // Fails only when nobody is listening.
                    let _ = mine.sent.send(message);
                }
                Some(Message::Ping(_) | Message::Pong(_)) => {}
            },
            message = inbox.recv() => match message {
                Ok(message) => socket.send(message).await?,
                Err(broadcast::error::RecvError::Lagged(_)) => {}
                Err(broadcast::error::RecvError::Closed) => return Ok(()),
            },
            Ok(()) = peers.changed() => {
                let count = *peers.borrow_and_update();
                socket.send(Message::text(protocol::peers(count))).await?;
            }
        }
    }
}
