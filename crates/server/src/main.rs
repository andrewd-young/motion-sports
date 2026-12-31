//! Serves the game and the phone controller on separate ports from one process,
//! so both sides can share in-memory room state.

mod relay;

use std::{env, io, path::Path, sync::Arc};

use axum::{Router, extract::ws::WebSocketUpgrade, routing::get, serve::ListenerExt};
use relay::Side;
use tokio::net::TcpListener;
use tower_http::services::ServeDir;

/// One site: its static files plus the API, on a single origin. Which site a
/// page came from decides which side of the relay it joins.
fn site(static_dir: impl AsRef<Path>, mine: Arc<Side>, other: Arc<Side>) -> Router {
    let socket = move |socket: WebSocketUpgrade| async move { relay::upgrade(socket, mine, other) };
    Router::new()
        .route("/api/socket", get(socket))
        .route("/api/health", get(|| async { "ok" }))
        .fallback_service(ServeDir::new(static_dir))
}

fn setting(name: &str, default: &str) -> String {
    env::var(name).unwrap_or_else(|_| default.to_owned())
}

#[tokio::main]
async fn main() -> io::Result<()> {
    let game = TcpListener::bind(setting("GAME_ADDR", "127.0.0.1:8080")).await?;
    let controller = TcpListener::bind(setting("CONTROLLER_ADDR", "127.0.0.1:8081")).await?;

    println!("game:       http://{}", game.local_addr()?);
    println!("controller: http://{}", controller.local_addr()?);

    // Send each motion frame at once instead of batching small packets.
    let [game, controller] = [game, controller].map(|listener| {
        listener.tap_io(|stream| {
            let _ = stream.set_nodelay(true);
        })
    });
    // Shown on the game page as a code to scan.
    let phone_page = setting("PHONE_URL", "");
    let (games, phones) = (Side::new(), Side::new());
    let game_site = site(
        setting("GAME_DIR", "web/game/dist"),
        games.clone(),
        phones.clone(),
    )
    .route("/api/phone", get(|| async { phone_page }));
    let controller_site = site(
        setting("CONTROLLER_DIR", "web/controller/dist"),
        phones,
        games,
    );
    tokio::try_join!(
        axum::serve(game, game_site).into_future(),
        axum::serve(controller, controller_site).into_future(),
    )?;
    Ok(())
}
