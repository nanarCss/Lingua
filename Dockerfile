FROM rust:1.83-slim-bookworm AS builder

WORKDIR /app
COPY Cargo.toml ./
COPY backend ./backend

RUN cargo build --release

FROM debian:bookworm-slim

WORKDIR /app
COPY --from=builder /app/target/release/lingua-server /usr/local/bin/lingua-server
COPY frontend ./frontend
COPY data ./data

RUN mkdir -p /var/lib/lingua

ENV PORT=8080
ENV LINGUA_DATA_DIR=/app/data
ENV LINGUA_FRONTEND_DIR=/app/frontend
ENV LINGUA_STATE_FILE=/var/lib/lingua/progress.json

EXPOSE 8080
CMD ["lingua-server"]
