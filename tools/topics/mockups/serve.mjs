// Static server for the mockups: / -> this folder, /src -> ../../../src, /fonts -> ../../../public/fonts. `node tools/topics/mockups/serve.mjs` (port 5199).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..', '..', '..')
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2' }
http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  const file = url.startsWith('/src/') ? path.join(root, url) : url.startsWith('/fonts/') ? path.join(root, 'public', url) : path.join(here, url === '/' ? 'index.html' : url)
  if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
}).listen(5199, () => console.log('http://localhost:5199'))
