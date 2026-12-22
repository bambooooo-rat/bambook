// 瀏覽器測試用的本機網站伺服器（只用 Node 內建模組）。
//   startServer({ root })：照原樣提供 root 資料夾（真實網站或改動前的副本）。
//   startServer({ root, overlay })：網站程式（index.html、assets/、media/）來自 root，
//     內容（site-manifest.json、materials/、content/、entries/、a/、c/）只來自 overlay（假網站），
//     overlay 沒有的內容回 404，不會不小心讀到真實資料。
import { createServer } from "http";
import { readFile, stat } from "fs/promises";
import { extname, join, normalize, resolve, sep } from "path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".gif": "image/gif", ".pdf": "application/pdf", ".woff2": "font/woff2", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8",
  ".wav": "audio/wav", ".mp3": "audio/mpeg", ".ico": "image/x-icon",
};
const CONTENT = ["site-manifest.json", "materials/", "content/", "entries/", "a/", "c/"];

async function fileFor(base, path) {
  const full = normalize(join(base, path));
  if (full !== base && !full.startsWith(base + sep)) return null;
  try {
    const info = await stat(full);
    if (info.isDirectory()) return fileFor(base, join(path, "index.html"));
    return full;
  } catch {
    return null;
  }
}

export async function startServer({ root, overlay = null, port = 0 }) {
  const rootDir = resolve(root);
  const overlayDir = overlay ? resolve(overlay) : null;
  const server = createServer(async (request, response) => {
    let path = decodeURIComponent(new URL(request.url, "http://x").pathname).replace(/^\/+/, "");
    if (path === "") path = "index.html";
    const isContent = CONTENT.some(prefix => path === prefix.replace(/\/$/, "") || path.startsWith(prefix));
    const file = overlayDir && isContent ? await fileFor(overlayDir, path) : await fileFor(rootDir, path);
    if (!file) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("not found");
      return;
    }
    response.writeHead(200, { "content-type": TYPES[extname(file).toLowerCase()] || "application/octet-stream", "cache-control": "no-store" });
    response.end(await readFile(file));
  });
  await new Promise(done => server.listen(port, "127.0.0.1", done));
  const url = `http://127.0.0.1:${server.address().port}/`;
  return { url, close: () => new Promise(done => server.close(done)) };
}
