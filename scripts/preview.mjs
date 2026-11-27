import './build.mjs'
import { createServer } from 'node:http'
import { database } from './local-db.mjs'

const {default:worker} = await import('../dist/server/index.js')
const env = { DB:database() }
const options = Object.fromEntries(process.argv.slice(2).flatMap((flag,index,args) =>
  ['--host','--port'].includes(flag) ? [[flag,args[index + 1]]] : []))
createServer(async (req,res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const headers = new Headers(req.headers)
  headers.set('oai-authenticated-user-id','local-preview')
  const body = chunks.length ? Buffer.concat(chunks) : undefined
  const request = new Request('http://localhost' + req.url,{method:req.method,headers,body})
  const response = await worker.fetch(request,env)
  res.writeHead(response.status,Object.fromEntries(response.headers))
  res.end(Buffer.from(await response.arrayBuffer()))
}).listen(Number(options['--port'] || process.env.PORT || 3000),options['--host'] || '127.0.0.1')
