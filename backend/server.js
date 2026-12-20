import { pathToFileURL } from "node:url";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { settings } from "./config/env.js";
import { db } from "./config/db.js";
import { createApp } from "./app.js";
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
  server.listen(config.port, config.host, () =>
    console.log("SmartQ listening on port " + config.port),
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () =>
      io.close(async () => {
        await db.$disconnect();
        process.exit(0);
      }),
    );
}
