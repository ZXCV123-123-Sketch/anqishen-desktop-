import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const directory = path.dirname(fileURLToPath(import.meta.url))
const port = Number(process.env.DEMO_PORT || 8080)
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' }

const server = http.createServer((request, response) => {
  const urlPath = decodeURIComponent((request.url || '/').split('?')[0])
  const filePath = path.resolve(directory, '.' + (urlPath === '/' ? '/index.html' : urlPath))
  const safePrefix = directory + path.sep
  if (!filePath.startsWith(safePrefix) && filePath !== path.join(directory, 'index.html')) {
    response.writeHead(403); response.end('Forbidden'); return
  }
  fs.readFile(filePath, (error, content) => {
    if (error) {
      fs.readFile(path.join(directory, 'index.html'), (fallbackError, fallback) => {
        if (fallbackError) { response.writeHead(404); response.end('Not found'); return }
        response.writeHead(200, { 'Content-Type': types['.html'] }); response.end(fallback)
      })
      return
    }
    response.writeHead(200, { 'Content-Type': types[path.extname(filePath).toLowerCase()] || 'application/octet-stream' })
    response.end(content)
  })
})

server.listen(port, '0.0.0.0', () => console.log('Demo site listening on http://127.0.0.1:' + port))
