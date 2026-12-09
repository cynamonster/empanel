// Cloudflare Worker Zero-Knowledge E2EE WebSocket Relay
// Routes opaque AES-256-GCM frames by 4-char room prefix hash with peer caps & rate limiting.

export interface Env {
  RELAY_ROOMS?: {
    idFromName: (name: string) => any;
    get: (id: any) => any;
  };
  ASSETS?: {
    fetch: (request: Request) => Promise<Response>;
  };
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

const MAX_PEERS_PER_ROOM = 12;
const MAX_PAYLOAD_BYTES = 512 * 1024; // 512 KB cap per frame
const RATE_WINDOW_MS = 10_000;
const MAX_MSGS_PER_WINDOW = 120;

interface RateBucket {
  windowStart: number;
  count: number;
}

export class RelayRoom {
  ctx: any;
  env: Env;
  peerMap = new Map<WebSocket, string>();
  rateMap = new Map<WebSocket, RateBucket>();

  constructor(ctx: any, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  private checkRate(ws: WebSocket): boolean {
    const now = Date.now();
    const bucket = this.rateMap.get(ws);
    if (!bucket || now - bucket.windowStart > RATE_WINDOW_MS) {
      this.rateMap.set(ws, { windowStart: now, count: 1 });
      return true;
    }
    bucket.count++;
    return bucket.count <= MAX_MSGS_PER_WINDOW;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const peerId = url.searchParams.get('peer') || '';

    const activeSockets = this.ctx?.getWebSockets
      ? this.ctx.getWebSockets()
      : Array.from(this.peerMap.keys());
    if (activeSockets.length >= MAX_PEERS_PER_ROOM) {
      return new Response('Room capacity reached', { status: 429, headers: CORS_HEADERS });
    }

    const webSocketPair = new WebSocketPair();
    const [client, server] = Object.values(webSocketPair);

    if (this.ctx && typeof this.ctx.acceptWebSocket === 'function') {
      if (peerId) {
        this.ctx.acceptWebSocket(server, [peerId]);
      } else {
        this.ctx.acceptWebSocket(server);
      }
    } else {
      (server as any).accept();
    }

    if (peerId) {
      this.peerMap.set(server, peerId);
    }

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const byteLen = typeof message === 'string' ? message.length : message.byteLength;
    if (byteLen > MAX_PAYLOAD_BYTES) {
      try { ws.close(1009, 'Payload too large'); } catch {}
      return;
    }
    if (!this.checkRate(ws)) {
      try { ws.close(1008, 'Rate limit exceeded'); } catch {}
      return;
    }

    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    const sockets = this.ctx?.getWebSockets ? this.ctx.getWebSockets() : Array.from(this.peerMap.keys());
    for (const socket of sockets) {
      if (socket !== ws && socket.readyState === WebSocket.OPEN) {
        socket.send(raw);
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    let peerId = this.peerMap.get(ws) || '';
    if (!peerId && this.ctx?.getTags) {
      try {
        const tags = this.ctx.getTags(ws);
        if (tags && tags.length > 0) peerId = tags[0];
      } catch {}
    }
    this.peerMap.delete(ws);
    this.rateMap.delete(ws);

    const sockets = this.ctx?.getWebSockets ? this.ctx.getWebSockets() : Array.from(this.peerMap.keys());
    for (const socket of sockets) {
      if (socket !== ws && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'PEER_LEAVE', peerId }));
      }
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.rateMap.delete(ws);
    try {
      ws.close(1011, 'Relay error');
    } catch {}
  }
}

const fallbackRooms = new Map<string, Map<WebSocket, string>>();

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (url.pathname === '/api/relay') {
      const upgradeHeader = request.headers.get('Upgrade');
      if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket Upgrade', { status: 426, headers: CORS_HEADERS });
      }

      const roomId = url.searchParams.get('room');
      const peerId = url.searchParams.get('peer') || '';
      if (!roomId || !/^[a-f0-9]{32}$/.test(roomId)) {
        return new Response('Invalid room identifier', { status: 400, headers: CORS_HEADERS });
      }

      if (env.RELAY_ROOMS) {
        const id = env.RELAY_ROOMS.idFromName(roomId);
        const roomObj = env.RELAY_ROOMS.get(id);
        return roomObj.fetch(request);
      }

      if (!fallbackRooms.has(roomId)) {
        fallbackRooms.set(roomId, new Map());
      }
      const room = fallbackRooms.get(roomId)!;
      if (room.size >= MAX_PEERS_PER_ROOM) {
        return new Response('Room capacity reached', { status: 429, headers: CORS_HEADERS });
      }

      const webSocketPair = new WebSocketPair();
      const [client, server] = Object.values(webSocketPair);
      server.accept();
      room.set(server, peerId);

      let windowStart = Date.now();
      let msgCount = 0;

      server.addEventListener('message', (event) => {
        const now = Date.now();
        if (now - windowStart > RATE_WINDOW_MS) {
          windowStart = now;
          msgCount = 0;
        }
        if (++msgCount > MAX_MSGS_PER_WINDOW) {
          try { server.close(1008, 'Rate limit exceeded'); } catch {}
          return;
        }
        const raw = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data);
        if (raw.length > MAX_PAYLOAD_BYTES) {
          try { server.close(1009, 'Payload too large'); } catch {}
          return;
        }
        for (const [peer] of room) {
          if (peer !== server && peer.readyState === WebSocket.OPEN) {
            peer.send(raw);
          }
        }
      });

      const cleanup = () => {
        const leavingPeerId = room.get(server) || '';
        room.delete(server);
        if (room.size === 0) {
          fallbackRooms.delete(roomId);
        } else {
          for (const [peer] of room) {
            if (peer.readyState === WebSocket.OPEN) {
              peer.send(JSON.stringify({ type: 'PEER_LEAVE', peerId: leavingPeerId }));
            }
          }
        }
      };

      server.addEventListener('close', cleanup);
      server.addEventListener('error', cleanup);

      return new Response(null, { status: 101, webSocket: client });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Empanel E2EE Relay Online', { status: 200, headers: CORS_HEADERS });
  },
};
