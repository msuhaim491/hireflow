const express = require("express"),
  server = express();
server.use(express.static("public"));
server.use(require("./api/index.js"));
server.listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173"));
if (process.env.HIREFLOW_DEMO_MODE !== "true") {
  const services = require("./services.cjs");
  const worker = setInterval(
    () => services.drain(10).catch(console.error),
    30000,
  );
  worker.unref();
  const maintenance = setInterval(
    () => services.cleanup().catch(console.error),
    86400000,
  );
  maintenance.unref();
}
