// The same proxy as the Cloudflare Worker, served from plain Node for any container host outside workers.dev.
// Some mobile networks block *.workers.dev; the app races the hosts and keeps whichever answers first.
// Build: npm run build:node (bundles this file and ../src into node-host/server.mjs).
import { createServer } from 'node:http'

import worker from '../src/index'
import { clientIp, ctx, makeEnv } from './shared'

const MAX_BODY_BYTES = 64 * 1024
const env = makeEnv(process.env)
const handle = worker.fetch as unknown as (r: Request, e: Env, c: ExecutionContext) => Promise<Response>

const server = createServer(async (req, res) => {
  try {
    const chunks: Buffer[] = []
    let size = 0
    if (req.method === 'POST') {
      for await (const chunk of req) {
        size += (chunk as Buffer).length
        if (size > MAX_BODY_BYTES) {
          res.writeHead(413, { 'content-type': 'application/json; charset=utf-8' })
          res.end('{"error":"body_too_large"}')
          return
        }
        chunks.push(chunk as Buffer)
      }
    }
    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(name, value)
    }
    // Only a reverse proxy in front of this server may set x-real-ip; without one it is ignored.
    const realIp = process.env.TRUST_PROXY === '1' ? req.headers['x-real-ip'] : undefined
    const forwarded = process.env.TRUST_PROXY === '1' ? req.headers['x-forwarded-for'] : undefined
    headers.set(
      'cf-connecting-ip',
      clientIp(
        typeof realIp === 'string' ? realIp : null,
        Array.isArray(forwarded) ? forwarded.join(',') : forwarded,
        req.socket.remoteAddress,
      ),
    )
    const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`, {
      body: chunks.length ? Buffer.concat(chunks) : undefined,
      headers,
      method: req.method,
    })
    const response = await handle(request, env, ctx)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
    res.end('{"error":"internal"}')
  }
})

server.listen(Number(process.env.PORT ?? 8080), '0.0.0.0')
