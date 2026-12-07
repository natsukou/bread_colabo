import { seeds, stages, categories, statuses, projectNames, fields, changeTypes } from './model.js'
import { assets } from './assets.js'

const json = (data, status = 200) => Response.json(data, {
  status,
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
})
const baseDate = '2026-11-23T01:00:00Z'
const gates = ['待评审','Go','有条件 Go','No-Go']
const modes = ['待评审','继续合作','调整范围','异地协作','暂停合作']
const trackedScope = ['due','goal','stage','owner','deliverable','acceptance','dependencies']

function record(row) {
  return { id:row.id, kind:row.kind, revision:row.revision, at:row.updated_at, body:JSON.parse(row.body) }
}

async function seedFor(db, owner) {
  if (await db.prepare('SELECT owner FROM initialized WHERE owner = ?').bind(owner).first()) return
  const statements = []
  for (const sample of seeds) {
    const events = [{
      type:'创建示例', reason:'预填的演示记录', at:baseDate, diff:[],
      before:null, after:sample.updates[0]?.before ?? sample.body
    }, ...sample.updates]
    const at = events.at(-1).at
    statements.push(db.prepare(
      'INSERT OR IGNORE INTO records (owner,id,kind,revision,updated_at,last_change,body) VALUES (?,?,?,?,?,?,?)'
    ).bind(owner,sample.id,sample.kind,events.length,at,'example',JSON.stringify(sample.body)))
    for (const [index,event] of events.entries()) {
      statements.push(db.prepare(
        'INSERT OR IGNORE INTO events (owner,record_id,revision,occurred_at,details) VALUES (?,?,?,?,?)'
      ).bind(owner,sample.id,index + 1,event.at,JSON.stringify(event)))
    }
  }
  statements.push(db.prepare('INSERT OR IGNORE INTO initialized (owner) VALUES (?)').bind(owner))
  await db.batch(statements)
}

function validate(input, kind) {
  if (!input || Array.isArray(input) || typeof input !== 'object') return '请填写记录。'
  if (!input.title || typeof input.title !== 'string' || !input.title.trim()) return '请填写标题。'
  if (!Object.hasOwn(projectNames,input.project) || !stages.includes(input.stage) || !categories.includes(input.category)) return '请选择项目、阶段和资料标记。'
  for (const [name,label] of Object.entries(fields[kind])) {
    const value = input[name]
    if (value !== undefined && (typeof value !== 'string' || value.length > 4000)) return label + '最多填写 4000 字。'
  }
  if (input.title.length > 140) return '标题最多填写 140 字。'
  if (input.due && !/^\d{4}-\d{2}-\d{2}$/.test(input.due)) return '请检查日期格式。'
  if (kind === 'tasks' && !statuses.includes(input.status)) return '请选择任务状态。'
  if (kind === 'tasks' && input.status === '阻塞' && !input.blocked?.trim()) return '请填写阻塞原因。'
  if (kind === 'decisions' && (!gates.includes(input.gate) || !modes.includes(input.mode))) return '请选择阶段决定和协作方式。'
  if (kind === 'decisions' && (input.gate !== '待评审' || input.mode !== '待评审') && (!input.evidence?.trim() || !input.reason?.trim())) return '请记录证据与决策依据。'
  return ''
}

async function save(request, db, owner, id, actor) {
  if (request.headers.get('sec-fetch-site') === 'cross-site' ||
      !request.headers.get('content-type')?.startsWith('application/json')) return json({error:'请求格式无效。'},415)
  let payload
  try { payload = await request.json() } catch { return json({error:'请求格式无效。'},400) }
  const { kind, revision, body, reason, type } = payload ?? {}
  if (!Object.hasOwn(fields,kind)) return json({error:'记录类型无效。'},400)
  const issue = validate(body,kind)
  if (issue) return json({error:issue},400)
  if (typeof reason !== 'string' || reason.length > 1000 || !changeTypes.includes(type)) return json({error:'请检查本次更新说明。'},400)
  if (type !== '常规更新' && (kind !== 'tasks' || !id || !reason.trim())) return json({error:'请填写本次交付复核依据。'},400)

  let previous = null
  if (id) {
    const row = await db.prepare('SELECT * FROM records WHERE owner = ? AND id = ?').bind(owner,id).first()
    if (!row || row.kind !== kind) return json({error:'找不到记录。'},404)
    previous = record(row)
    if (previous.revision !== revision) return json({error:'记录已有更新。请关闭编辑窗口，刷新后重试。'},409)
  }
  if (kind === 'tasks' && body.meeting) {
    const meeting = await db.prepare("SELECT kind FROM records WHERE owner = ? AND id = ? AND kind = 'meetings'")
      .bind(owner,body.meeting).first()
    if (!meeting) return json({error:'请选择有效的关联会议。'},400)
  }

  const keys = ['title','project','stage','category',...Object.keys(fields[kind])]
  const next = Object.fromEntries(keys.map(key => [key,(body[key] ?? '').trim()]))
  const before = previous?.body
  let resolvedType = type
  if (kind === 'tasks') {
    if (type === '确认未交付' && next.status === '已完成') return json({error:'请为未交付事项选择待处理状态。'},400)
    if (type === '确认交付') next.status = '已完成'
    if (before && next.status === '已完成' && before.status !== '已完成') resolvedType = '确认交付'
    next.misses = resolvedType === '确认交付' ? 0 : (before?.misses ?? 0) + Number(resolvedType === '确认未交付')
    next.changes = (before?.changes ?? 0) + Number(Boolean(before && trackedScope.some(key => (before[key] ?? '') !== next[key])))
  }
  const labels = { title:'标题',project:'项目',stage:'阶段',category:'资料标记',...fields[kind] }
  const diff = before ? keys.filter(key => (before[key] ?? '') !== next[key]).map(key => labels[key]) : []
  if (before && !diff.length && !reason.trim() && resolvedType === '常规更新') return json({record:previous})

  const at = new Date().toISOString()
  const change = crypto.randomUUID()
  const recordId = id ?? crypto.randomUUID()
  const nextRevision = (previous?.revision ?? 0) + 1
  const event = { at, type:previous ? resolvedType : '创建记录', reason:reason.trim(), diff, before:before ?? null, after:next }
  if (actor) event.actor = actor
  const update = previous
    ? db.prepare('UPDATE records SET revision=?, updated_at=?, last_change=?, body=? WHERE owner=? AND id=? AND revision=?')
        .bind(nextRevision,at,change,JSON.stringify(next),owner,recordId,revision)
    : db.prepare('INSERT INTO records (owner,id,kind,revision,updated_at,last_change,body) VALUES (?,?,?,?,?,?,?)')
        .bind(owner,recordId,kind,nextRevision,at,change,JSON.stringify(next))
  const eventInsert = db.prepare(
    'INSERT INTO events (owner,record_id,revision,occurred_at,details) SELECT owner,id,revision,updated_at,? FROM records WHERE owner=? AND id=? AND last_change=?'
  ).bind(JSON.stringify(event),owner,recordId,change)
  const [saved] = await db.batch([update,eventInsert])
  if (!saved.meta.changes) return json({error:'记录已有更新。请关闭编辑窗口，刷新后重试。'},409)
  return json({record:{ id:recordId, kind, revision:nextRevision, at, body:next }},previous ? 200 : 201)
}

export async function recordsApi(request, db, owner, path, { actor, includeExamples = true } = {}) {
  if (!owner) return json({error:'请登录 ChatGPT 以访问私人工作台。'},401)
  if (includeExamples) await seedFor(db,owner)
  if (path === '/api/records' && request.method === 'GET') {
    const {results} = await db.prepare('SELECT * FROM records WHERE owner=? ORDER BY updated_at DESC, id').bind(owner).all()
    return json({records:results.map(record)})
  }
  if (path === '/api/records' && request.method === 'POST') return save(request,db,owner,undefined,actor)
  const detail = /^\/api\/records\/([a-zA-Z0-9-]+)(\/history)?$/.exec(path)
  if (detail?.[2] && request.method === 'GET') {
    const {results} = await db.prepare(
      'SELECT revision,details FROM events WHERE owner=? AND record_id=? ORDER BY revision DESC'
    ).bind(owner,detail[1]).all()
    return json({events:results.map(row => ({...JSON.parse(row.details),revision:row.revision}))})
  }
  if (detail && !detail[2] && request.method === 'PUT') return save(request,db,owner,detail[1],actor)
  return json({error:'找不到此页面。'},404)
}

export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url)
    if (pathname.startsWith('/api/')) {
      try {
        return await recordsApi(request,env.DB,request.headers.get('oai-authenticated-user-id'),pathname)
      } catch (error) {
        console.error(error)
        return json({error:'保存或读取遇到问题，请重试。'},500)
      }
    }
    const asset = assets[pathname]
    if (!Object.hasOwn(assets,pathname) || !asset) return new Response('找不到此页面。',{status:404})
    return new Response(request.method === 'HEAD' ? null : asset.body,{ headers:{
      'Content-Type':asset.type,
      'Cache-Control':'no-cache',
      'X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'"
    } })
  }
}
