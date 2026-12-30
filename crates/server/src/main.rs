//! Serves the game and the phone controller on separate ports from one process,
//! so both sides can share in-memory room state.

use std::{env, io, path::Path};

use axum::{Router, routing::get};
use tokio::net::TcpListener;
use tower_http::services::ServeDir;

/// One site: its static files plus the API, on a single origin.
fn site(static_dir: impl AsRef<Path>) -> Router {
    Router::new()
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

    tokio::try_join!(
        axum::serve(game, site(setting("GAME_DIR", "web/game/dist"))).into_future(),
        axum::serve(
            controller,
            site(setting("CONTROLLER_DIR", "web/controller/dist"))
        )
        .into_future(),
    )?;
    Ok(())
}
