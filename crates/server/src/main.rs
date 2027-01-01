//! Serves the game and the phone controller from one process, so both sides can share
//! in-memory room state. They are two sites, each on its own port, or on one port and told
//! apart by the address asked for.

mod relay;
mod rooms;
#[cfg(test)]
mod tests;

use std::net::{IpAddr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;
use std::{env, io, path::Path};

use axum::Router;
use axum::extract::{ConnectInfo, Request, State, ws::WebSocketUpgrade};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::{Next, from_fn};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::serve::ListenerExt;
use relay::Site;
use rooms::Rooms;
use tokio::net::TcpListener;
use tower::ServiceExt;
use tower_http::compression::CompressionLayer;
use tower_http::services::ServeDir;

/// What every connection needs to know.
#[derive(Clone)]
struct Desk {
    site: Site,
    rooms: Arc<Rooms>,
    /// The header a trusted proxy puts the visitor's address in. Empty without one.
    address_header: Arc<str>,
}

/// One site: its static files plus the API, on a single origin. Which site a page came
/// from decides what it can do in a room.
fn site(static_dir: impl AsRef<Path>, desk: Desk) -> Router {
    Router::new()
        .route("/api/socket", get(socket))
        .route("/api/health", get(|| async { "ok" }))
        .with_state(desk)
        .fallback_service(ServeDir::new(static_dir))
        .layer(from_fn(headers))
        .layer(CompressionLayer::new())
}

async fn socket(
    State(desk): State<Desk>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    socket: WebSocketUpgrade,
) -> Response {
    if !same_origin(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let address = visitor(&headers, &desk.address_header).unwrap_or(peer.ip());
    relay::upgrade(socket, desk.site, address, desk.rooms)
}

/// Whether a socket is asked for by a page of this site. Browsers always say where a page is
/// from, and other programs can say anything.
fn same_origin(headers: &HeaderMap) -> bool {
    let text = |name| headers.get(name).and_then(|value| value.to_str().ok());
    match text(header::ORIGIN) {
        None => true,
        Some(origin) => origin.split_once("://").map(|(_, host)| host) == text(header::HOST),
    }
}

fn visitor(headers: &HeaderMap, name: &str) -> Option<IpAddr> {
    headers.get(name)?.to_str().ok()?.trim().parse().ok()
}

/// Keep built files for good, since their names change with their contents, and ask about
/// everything else. Let pages use only what is their own.
async fn headers(request: Request, next: Next) -> Response {
    let built = request.uri().path().starts_with("/assets/");
    let mut response = next.run(request).await;
    let cache = if built && response.status().is_success() {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };
    for (name, value) in [
        (header::CACHE_CONTROL, cache),
        (
            header::CONTENT_SECURITY_POLICY,
            "default-src 'self'; img-src 'self' data: blob:; connect-src 'self' data: blob:; \
             style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; \
             object-src 'none'; base-uri 'none'; \
             form-action 'none'; frame-ancestors 'none'",
        ),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::STRICT_TRANSPORT_SECURITY, "max-age=31536000"),
        (
            header::HeaderName::from_static("permissions-policy"),
            "camera=(), microphone=(), geolocation=(), payment=()",
        ),
    ] {
        response
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    response
}

/// Both sites at once: the phone's for its own host, and the game's for any other.
fn by_host(game: Router, phone: Router, phone_host: String) -> Router {
    Router::new().fallback(move |request: Request| async move {
        let asked = request
            .headers()
            .get(header::HOST)
            .and_then(|host| host.to_str().ok())
            .and_then(|host| host.split(':').next());
        let site = if asked.is_some_and(|host| host.eq_ignore_ascii_case(&phone_host)) {
            phone
        } else {
            game
        };
        site.oneshot(request).await
    })
}

fn setting(name: &str, default: &str) -> String {
    env::var(name).unwrap_or_else(|_| default.to_owned())
}

async fn listen(address: String) -> io::Result<TcpListener> {
    TcpListener::bind(address).await
}

async fn serve(listener: TcpListener, site: Router) -> io::Result<()> {
    // Send each motion frame at once instead of batching small packets.
    let listener = listener.tap_io(|stream| {
        let _ = stream.set_nodelay(true);
    });
    axum::serve(
        listener,
        site.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
}

/// Resolves when the system asks the server to stop, so that it does not wait for pages.
async fn asked_to_stop() -> io::Result<()> {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let mut end = signal(SignalKind::terminate())?;
        tokio::select! {
            stopped = tokio::signal::ctrl_c() => stopped,
            _ = end.recv() => Ok(()),
        }
    }
    #[cfg(not(unix))]
    tokio::signal::ctrl_c().await
}

/// Close old rooms, and say now and then how busy it is. No names or codes.
async fn tidy(rooms: Arc<Rooms>) -> io::Result<()> {
    let mut minute = tokio::time::interval(Duration::from_mins(1));
    let mut before = 0;
    loop {
        minute.tick().await;
        let open = rooms.sweep();
        if open != before {
            println!("rooms: {open}");
            before = open;
        }
    }
}

#[tokio::main]
async fn main() -> io::Result<()> {
    let rooms = Rooms::new();
    let address_header: Arc<str> = setting("ADDRESS_HEADER", "").into();
    let desk = |site| Desk {
        site,
        rooms: rooms.clone(),
        address_header: address_header.clone(),
    };
    // Shown on the game page as a code to scan.
    let phone_page = setting("PHONE_URL", "");
    let game_site = site(setting("GAME_DIR", "web/game/dist"), desk(Site::Game))
        .route("/api/phone", get(|| async { phone_page }));
    let phone_site = site(
        setting("CONTROLLER_DIR", "web/controller/dist"),
        desk(Site::Phone),
    );

    let game = listen(setting("GAME_ADDR", "127.0.0.1:8080")).await?;
    println!("game:       http://{}", game.local_addr()?);
    let sites = async {
        if let Ok(phone_host) = env::var("PHONE_HOST") {
            println!("controller: the same, for {phone_host}");
            return serve(game, by_host(game_site, phone_site, phone_host)).await;
        }
        let phone = listen(setting("CONTROLLER_ADDR", "127.0.0.1:8081")).await?;
        println!("controller: http://{}", phone.local_addr()?);
        tokio::try_join!(serve(game, game_site), serve(phone, phone_site)).map(|_| ())
    };
    tokio::select! {
        ended = sites => ended,
        ended = tidy(rooms.clone()) => ended,
        stopped = asked_to_stop() => stopped,
    }
}
