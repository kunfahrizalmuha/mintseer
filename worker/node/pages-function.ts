// The same proxy as the Cloudflare Worker, as a Cloudflare Pages Function on *.pages.dev. Some mobile networks
// block *.workers.dev; the app races both hosts and keeps whichever answers first.
// Build: npm run build:pages (bundles this file and ../src into pages-host/functions/[[path]].js).
import worker from '../src/index'
import { ctx, makeEnv } from './shared'

type PagesContext = { request: Request; env: Record<string, string | undefined> }

const handle = worker.fetch as unknown as (r: Request, e: Env, c: ExecutionContext) => Promise<Response>

export const onRequest = (context: PagesContext): Promise<Response> =>
  // Pages sets cf-connecting-ip itself, so the per-IP limit keys on the real caller.
  handle(context.request, makeEnv(context.env), ctx)
