// @ts-check
// Después de grabar: las grabaciones van al repo, así que se les quitan los tokens (sin firma), las cabeceras
// de autenticación y la clave del ingreso. La reproducción no las necesita.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { unsign } from "./record-setup.mjs";

const harDir = resolve(dirname(fileURLToPath(import.meta.url)), "har");
const SECRET_HEADERS = new Set(["authorization", "cookie", "set-cookie"]);

export default async function recordTeardown() {
  for (const file of readdirSync(harDir).filter((name) => name.endsWith(".har"))) {
    const path = resolve(harDir, file);
    const har = JSON.parse(unsign(readFileSync(path, "utf8")));
    for (const entry of har.log.entries) {
      for (const part of [entry.request, entry.response]) {
        part.headers = part.headers.filter((/** @type {{ name: string }} */ h) => !SECRET_HEADERS.has(h.name.toLowerCase()));
        part.cookies = [];
      }
      const body = entry.request.postData;
      if (body?.text?.includes('"password"')) body.text = body.text.replace(/("password"\s*:\s*")[^"]*"/, '$1(omitida)"');
    }
    writeFileSync(path, JSON.stringify(har, null, 2) + "\n");
  }
}
