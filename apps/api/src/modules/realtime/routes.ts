import type { FastifyPluginAsync } from 'fastify';
import { hub } from './hub';

/**
 * WebSocket endpoint for live updates. Clients send {"type":"subscribe","channel":"match:<id>"}
 * and receive {"type":"event","channel":...,"payload":...}. Live scoring publishes here from Phase 3.
 */
export const realtimeRoutes: FastifyPluginAsync = async (app) => {
  app.get('/ws', { websocket: true }, (socket) => {
    socket.send(JSON.stringify({ type: 'welcome' }));
    socket.on('message', (raw: Buffer) => {
      let msg: { type?: string; channel?: string };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type === 'ping') socket.send(JSON.stringify({ type: 'pong' }));
      if (msg.type === 'subscribe' && typeof msg.channel === 'string' && /^[a-z]+:[\w-]{1,64}$/.test(msg.channel)) {
        hub.subscribe(msg.channel, socket);
        socket.send(JSON.stringify({ type: 'subscribed', channel: msg.channel }));
      }
      if (msg.type === 'unsubscribe' && typeof msg.channel === 'string') hub.unsubscribe(msg.channel, socket);
    });
    socket.on('close', () => hub.drop(socket));
  });
};
