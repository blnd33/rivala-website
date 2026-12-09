'use client';
import { useEffect, useRef } from 'react';

/** Close code the API uses when the session behind a socket has ended. */
const SESSION_ENDED = 4401;
const MAX_BACKOFF_MS = 30_000;

/**
 * Follows one live-updates channel and calls `onEvent` with each payload. Reconnects with
 * backoff after network drops, and stops for good when the API says the session ended.
 * `onReconnect` runs after a reconnect so callers can refetch anything they may have missed.
 */
export function useLiveChannel(
  channel: string | null,
  onEvent: (payload: unknown) => void,
  onReconnect?: () => void,
) {
  const handlers = useRef({ onEvent, onReconnect });
  handlers.current = { onEvent, onReconnect };

  useEffect(() => {
    if (!channel || typeof WebSocket === 'undefined') return;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false;

    const connect = () => {
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${scheme}://${window.location.host}/api/v1/ws`);
      socket.onopen = () => {
        socket?.send(JSON.stringify({ type: 'subscribe', channel }));
        if (attempts > 0) handlers.current.onReconnect?.();
        attempts = 0;
      };
      socket.onmessage = (e) => {
        try {
          const msg = JSON.parse(String(e.data)) as { type?: string; channel?: string; payload?: unknown };
          if (msg.type === 'event' && msg.channel === channel) handlers.current.onEvent(msg.payload);
        } catch {
          // Ignore anything that isn't JSON.
        }
      };
      socket.onclose = (e) => {
        if (stopped || e.code === SESSION_ENDED) return;
        attempts += 1;
        timer = setTimeout(connect, Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(attempts, 5)));
      };
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [channel]);
}
