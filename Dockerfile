FROM node:24-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY web/game/package.json web/game/
COPY web/controller/package.json web/controller/
COPY web/shared/package.json web/shared/
RUN npm ci
COPY tsconfig.base.json ./
COPY web web
RUN npm run build -w game && npm run build -w controller

FROM rust:1-slim-bookworm AS server
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY crates crates
RUN cargo build --release --locked -p server

FROM debian:bookworm-slim
WORKDIR /app
COPY --from=server /app/target/release/server ./
COPY --from=web /app/web/game/dist game
COPY --from=web /app/web/controller/dist controller
ENV GAME_ADDR=0.0.0.0:8080 GAME_DIR=game CONTROLLER_DIR=controller
USER nobody
CMD ["./server"]
