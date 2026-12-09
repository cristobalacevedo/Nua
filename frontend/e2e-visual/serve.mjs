// @ts-check
// Sirve el build de la regresión visual (dist-visual/, con `npm run visual:build`) en http://localhost:5173,
// con el respaldo de la SPA: una ruta sin archivo devuelve index.html. Sin dependencias: corre dentro de la
// imagen de Playwright con el node_modules del equipo.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist-visual");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

if (!existsSync(join(root, "index.html"))) {
  console.error("Falta dist-visual/: corre antes npm run visual:build.");
  process.exit(1);
}

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
  let file = normalize(join(root, path));
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(5173, () => console.log("dist-visual en http://localhost:5173"));
