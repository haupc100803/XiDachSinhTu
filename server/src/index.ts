import { createGameServer } from './socketServer.js';

const PORT = Number(process.env.PORT ?? 3001);
const rawOrigin = process.env.CLIENT_ORIGIN?.trim();
const clientOrigin =
  rawOrigin && rawOrigin !== '*'
    ? rawOrigin.split(',').map((s) => s.trim()).filter(Boolean)
    : '*';

const server = createGameServer({ clientOrigin });

server
  .listen(PORT)
  .then((boundPort) => {
    console.log(`[Xi Dach Sinh Tu] Server listening on http://localhost:${boundPort}`);
    if (server.staticServed && server.staticDir) {
      console.log(`[Xi Dach Sinh Tu] Serving client UI from ${server.staticDir}`);
    } else {
      console.log(
        '[Xi Dach Sinh Tu] Client build not found (run `npm run build` to serve UI on the same port).'
      );
    }
  })
  .catch((err) => {
    console.error('[Xi Dach Sinh Tu] Failed to start server:', err);
    process.exit(1);
  });

const shutdown = (signal: string) => {
  console.log(`[Xi Dach Sinh Tu] Received ${signal}, shutting down...`);
  void server.close().then(() => process.exit(0));
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
