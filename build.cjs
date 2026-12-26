const fs = require("fs");
require("esbuild").buildSync({
  entryPoints: ["app.jsx"],
  bundle: true,
  minify: true,
  outdir: "public",
  loader: { ".woff2": "file" },
  define: { "process.env.NODE_ENV": '"production"' },
});
fs.copyFileSync("index.html", "public/index.html");
