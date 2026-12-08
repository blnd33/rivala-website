interface Sendable {
  send(data: string): void;
  readyState: number;
}

/** In-process pub/sub for WebSocket clients. Swap for Redis pub/sub when running several API instances. */
class Hub {
  private channels = new Map<string, Set<Sendable>>();

  subscribe(channel: string, socket: Sendable) {
    if (!this.channels.has(channel)) this.channels.set(channel, new Set());
    this.channels.get(channel)!.add(socket);
  }

  unsubscribe(channel: string, socket: Sendable) {
    this.channels.get(channel)?.delete(socket);
  }

  drop(socket: Sendable) {
    for (const set of this.channels.values()) set.delete(socket);
  }

  publish(channel: string, payload: unknown) {
    const message = JSON.stringify({ type: 'event', channel, payload });
    for (const socket of this.channels.get(channel) ?? []) {
      if (socket.readyState === 1) socket.send(message);
    }
  }
}

export const hub = new Hub();
