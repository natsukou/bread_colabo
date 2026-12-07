// Vercel 前端产物：public/ 静态文件 + 浏览器端共用的 src/model.js。
// /api/* 由 vercel.json 转发到 ECS，注入 workbench-hosting=ecs 以启用登录/企业管理界面。
import { cp, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'

await rm('static', { recursive: true, force: true })
await mkdir('static', { recursive: true })
await cp('public', 'static', { recursive: true })
await copyFile('src/model.js', 'static/model.js')

const html = await readFile('static/index.html', 'utf8')
if (!html.includes('name="workbench-hosting"')) {
  await writeFile(
    'static/index.html',
    html.replace('</head>', '  <meta name="workbench-hosting" content="ecs">\n</head>')
  )
}
console.log('static/ ready')
