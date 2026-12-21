import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { settings } from "./config/env.js";
import { db } from "./config/db.js";
import { createApp } from "./app.js";

const PORT = Number(process.env.PORT || config.port);
const HOST = "0.0.0.0";

export function createRuntime(db, config) {
  let io;
  const server = createServer(
    createApp(db, config, () => io?.emit("queue:changed")),
  );
  io = new Server(server, {
    maxHttpBufferSize: 2048,
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      cb(
        null,
        !origin ||
          (URL.canParse(origin) && new URL(origin).host === req.headers.host),
      );
    },
  });
  return { server, io };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const config = settings();
  await db.$connect();
  const { server, io } = createRuntime(db, config);
  server.listen(PORT, HOST, () =>
    console.log(`SmartQ listening on ${HOST}:${PORT}`),
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () =>
      io.close(async () => {
        await db.$disconnect();
        process.exit(0);
      }),
    );
}
