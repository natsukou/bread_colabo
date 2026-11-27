import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises'

const assets = {}
for (const [path,source,type] of [
  ['/','public/index.html','text/html; charset=utf-8'],
  ['/style.css','public/style.css','text/css; charset=utf-8'],
  ['/app.js','public/app.js','text/javascript; charset=utf-8'],
  ['/model.js','src/model.js','text/javascript; charset=utf-8']
]) {
  assets[path] = {type,body:await readFile(source,'utf8')}
}
const hostingManifest = await readFile('.openai/hosting.json').catch(error => {
  if (error.code !== 'ENOENT') throw error
  return null
})
await rm('dist',{recursive:true,force:true})
await mkdir('dist/server',{recursive:true})
if (hostingManifest) {
  await mkdir('dist/.openai',{recursive:true})
  await writeFile('dist/.openai/hosting.json',hostingManifest)
}
await copyFile('src/worker.js','dist/server/index.js')
await copyFile('src/model.js','dist/server/model.js')
await writeFile('dist/server/assets.js','export const assets = ' + JSON.stringify(assets) + '\n')
