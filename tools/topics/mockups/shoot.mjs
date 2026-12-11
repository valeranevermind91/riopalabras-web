// Renders one mockup page to out/png with headless Chrome and exits. `node tools/topics/mockups/shoot.mjs 02-topics 1000` (the page height in CSS pixels, default 740).
// It serves the files the way serve.mjs does, only for as long as the picture takes.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..', '..', '..')
const [name, height = '740'] = process.argv.slice(2)
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2' }
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  const file = url.startsWith('/src/') ? path.join(root, url) : url.startsWith('/fonts/') ? path.join(root, 'public', url) : path.join(here, url)
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream' })
  fs.createReadStream(file).pipe(res)
})
server.listen(0, '127.0.0.1', () => {
  const png = path.join(here, '..', 'out', 'png', `${name}.png`)
  const args = ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2', `--window-size=360,${height}`, '--virtual-time-budget=4000', `--screenshot=${png}`, `http://127.0.0.1:${server.address().port}/${name}.html`]
  execFile('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args, { timeout: 60000 }, (err) => {
    server.close()
    server.closeAllConnections()
    if (err) { console.error(err.message); process.exitCode = 1 } else console.log(png)
  })
})
