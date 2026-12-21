FROM rust:1-slim-bookworm AS builder

WORKDIR /app
COPY Cargo.toml ./
COPY backend ./backend

RUN cargo build --release

FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-venv \
    open-jtalk \
    open-jtalk-mecab-naist-jdic \
    curl \
    ca-certificates \
  && python3 -m venv /opt/tts-venv \
  && /opt/tts-venv/bin/pip install --no-cache-dir edge-tts==7.4.2 \
  && python3 -m compileall -q /opt/tts-venv \
  && mkdir -p /usr/share/open-jtalk \
  && curl -fsSL "https://raw.githubusercontent.com/icn-lab/htsvoice-tohoku-f01/master/tohoku-f01-neutral.htsvoice" \
    -o /usr/share/open-jtalk/tohoku-f01-neutral.htsvoice \
  && apt-get purge -y curl \
  && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/* /root/.cache

RUN addgroup --system appgroup && adduser --system --ingroup appgroup --no-create-home appuser

WORKDIR /app
COPY --from=builder /app/target/release/lingua-server /usr/local/bin/lingua-server
COPY frontend ./frontend
COPY data ./data

RUN mkdir -p /var/lib/lingua && chown -R appuser:appgroup /var/lib/lingua && chmod 700 /var/lib/lingua

USER appuser

ENV PORT=8080
ENV LANG=C.UTF-8
ENV LC_ALL=C.UTF-8
ENV PYTHONUTF8=1
ENV LINGUA_DATA_DIR=/app/data
ENV LINGUA_FRONTEND_DIR=/app/frontend
ENV LINGUA_STATE_FILE=/var/lib/lingua/store.json

EXPOSE 8080
CMD ["lingua-server"]
