import { createServer } from 'node:http'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createEcsApi, registrationDemoSchema, schema } from '../src/ecs-api.js'
import { recordDatabase } from './local-db.mjs'
import worker, { recordsApi } from '../dist/server/index.js'

const port = Number(process.env.PORT ?? 8310)
const origin = new URL(process.env.APP_ORIGIN ?? 'http://127.0.0.1:' + port)
if ((origin.protocol !== 'https:' && origin.origin !== 'http://127.0.0.1:' + port) ||
    origin.href !== origin.origin + '/') {
  throw new Error('Set APP_ORIGIN to the public HTTPS origin without a path.')
}

process.umask(0o077)
const databasePath = resolve(process.env.WORKBENCH_DB ?? '.ecs-data/workbench.sqlite')
mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 })
const db = new DatabaseSync(databasePath)
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE')
try {
  const version = db.prepare('PRAGMA user_version').get().user_version
  if (version > 2) throw new Error('Unsupported workbench database schema.')
  if (version === 0) {
    db.exec(readFileSync(new URL('../drizzle/0000_workbench.sql', import.meta.url), 'utf8'))
    db.exec(schema)
  }
  if (version < 2) {
    db.exec(registrationDemoSchema)
    db.exec('PRAGMA user_version=2')
  }
  db.exec('COMMIT')
} catch (error) {
  db.exec('ROLLBACK')
  throw error
}

const handleApi = createEcsApi(db, recordDatabase(db), recordsApi, origin.origin)
const requestLimit = 256 * 1024
const authRate = new Map()
const protectedPaths = new Set([
  '/api/auth/register', '/api/auth/login', '/api/auth/recover', '/api/organizations/join'
])

function allowRequest(ip) {
  const now = Date.now()
  let bucket = authRate.get(ip)
  if (!bucket || bucket.expires <= now) {
    if (authRate.size >= 4096) {
      for (const [key, value] of authRate) if (value.expires <= now) authRate.delete(key)
      if (authRate.size >= 4096) return false
    }
    bucket = { count: 0, expires: now + 60000 }
    authRate.set(ip, bucket)
  }
  return ++bucket.count <= 20
}

function sendError(res, status, error) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Connection': 'close'
  })
  res.end(JSON.stringify({ error }))
}

const server = createServer(async (req, res) => {
  try {
    if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) {
      return sendError(res, 400, '请求地址无效。')
    }
    const url = new URL(req.url, origin)
    const method = req.method
    if (url.pathname === '/health' && (method === 'GET' || method === 'HEAD')) {
      db.prepare('SELECT 1').get()
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(method === 'HEAD' ? undefined : 'ok\n')
      return
    }
    if (protectedPaths.has(url.pathname) && method === 'POST') {
      // The service listens on loopback. Production Nginx overwrites this header.
      const ip = origin.protocol === 'https:' ? req.headers['x-real-ip'] : req.socket.remoteAddress
      if (!allowRequest(typeof ip === 'string' ? ip : 'unknown')) return sendError(res, 429, '请求过多，请稍后再试。')
    }
    if (Number(req.headers['content-length']) > requestLimit) return sendError(res, 413, '请求内容太大。')
    const chunks = []
    let size = 0
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length
      if (size > requestLimit) return sendError(res, 413, '请求内容太大。')
      chunks.push(chunk)
    }
    const body = size && method !== 'GET' && method !== 'HEAD' ? Buffer.concat(chunks) : undefined
    const request = new Request(url, { method, headers: req.headers, body })
    const isApi = url.pathname.startsWith('/api/')
    if (!isApi && method !== 'GET' && method !== 'HEAD') return sendError(res, 405, '请求方法无效。')
    const result = isApi ? await handleApi(request) : await worker.fetch(request, {})
    const headers = Object.fromEntries(result.headers)
    headers['X-Frame-Options'] = 'DENY'
    headers['Referrer-Policy'] = 'no-referrer'
    let data
    if (method !== 'HEAD') {
      data = url.pathname === '/' && result.ok
        ? (await result.text()).replace('</head>', '  <meta name="workbench-hosting" content="ecs">\n</head>')
        : Buffer.from(await result.arrayBuffer())
    }
    res.writeHead(result.status, headers)
    res.end(data)
  } catch (error) {
    console.error(error)
    if (!res.headersSent) sendError(res, 500, '请求未能完成，请稍后重试。')
    else res.destroy()
  }
})

server.requestTimeout = 15000
server.headersTimeout = 10000
server.listen(port, '127.0.0.1', () => console.log('Workbench listening on 127.0.0.1:' + server.address().port))
for (const signal of ['SIGINT','SIGTERM']) {
  process.once(signal, () => server.close(() => db.close()))
}
