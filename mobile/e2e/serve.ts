/** يقدم نسخة المتصفح من تطبيق الهاتف، والسيرفر معها على العنوان نفسه كما في Caddy */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, request } from "node:http";
import { extname, join, normalize } from "node:path";

const [folder, port, api] = process.argv.slice(2);
if (!folder || !port || !api) throw new Error("usage: serve.ts <folder> <port> <api url>");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".png": "image/png",
};

createServer((incoming, response) => {
  const { url = "/", method, headers } = incoming;
  if (url.startsWith("/api/")) {
    const forwarded = request(new URL(url, api), { method, headers }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    });
    forwarded.on("error", () => response.writeHead(502).end());
    incoming.pipe(forwarded);
    return;
  }
  const wanted = join(folder, normalize(decodeURIComponent(new URL(url, "http://app").pathname)));
  const isFile = existsSync(wanted) && statSync(wanted).isFile();
  const file = isFile ? wanted : join(folder, "index.html");
  response.setHeader("Content-Type", TYPES[extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(response);
}).listen(Number(port));
