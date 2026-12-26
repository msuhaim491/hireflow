const express = require("express"),
  server = express();
server.use(express.static("public"));
server.use(require("./api/index.js"));
server.listen(4173, "127.0.0.1", () => console.log("http://127.0.0.1:4173"));
