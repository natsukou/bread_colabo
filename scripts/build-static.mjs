// Vercel 前端产物：public/ 静态文件 + 浏览器端共用的 src/model.js。
// /api/* 由 vercel.json 转发到 ECS，后端仍是 scripts/serve-ecs.mjs。
import { cp, copyFile, mkdir, rm } from 'node:fs/promises'

await rm('static', { recursive: true, force: true })
await mkdir('static', { recursive: true })
await cp('public', 'static', { recursive: true })
await copyFile('src/model.js', 'static/model.js')
console.log('static/ ready')
