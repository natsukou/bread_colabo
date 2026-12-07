import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { database } from '../scripts/local-db.mjs'
import worker from '../dist/server/index.js'
import { schema } from '../src/ecs-api.js'
import { seeds } from '../src/model.js'

const origin = 'https://bread.ai-lux.org'
const password = 'a long passphrase for testing'

async function startServer(dbPath, children) {
  const child = spawn(process.execPath, ['scripts/serve-ecs.mjs'], {
    env: { ...process.env, PORT:'0', APP_ORIGIN:origin, WORKBENCH_DB:dbPath },
    stdio: ['ignore','pipe','inherit']
  })
  children.add(child)
  const exited = once(child,'exit')
  const ready = once(child.stdout,'data')
  const output = await Promise.race([ready, exited.then(([code]) => {
    throw new Error('Test server exited before startup: '+code)
  })])
  const port = /127\.0\.0\.1:(\d+)/.exec(output[0].toString())?.[1]
  assert.ok(port)
  return {
    base:'http://127.0.0.1:'+port,
    async stop() { child.kill(); await exited; children.delete(child) }
  }
}

test('Sites preview still uses the original account-specific workflow',async () => {
  const env = { DB:database() }
  const url = origin+'/api/records'
  assert.equal((await worker.fetch(new Request(url),env)).status,401)
  const response = await worker.fetch(new Request(url,{headers:{'oai-authenticated-user-id':'preview'}}),env)
  assert.equal(response.status,200)
  assert.equal((await response.json()).records.length,seeds.length)
})

test('ECS accounts, organization access, examples and audit survive restart', { timeout:30000 }, async () => {
  const folder = await mkdtemp(join(tmpdir(),'bread-workbench-test-'))
  const dbPath = join(folder,'test.sqlite')
  const children = new Set()
  let server
  try {
    server = await startServer(dbPath,children)
    async function request(path,{method='GET',body,cookie,org,csrf=origin,status=200}={}) {
      const headers = {}
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json'
        headers.Origin = csrf
      }
      if (cookie) headers.Cookie = cookie
      if (org) headers['X-Workbench-Org'] = org
      const response = await fetch(server.base+path,{method,headers,body:body === undefined ? undefined : JSON.stringify(body)})
      const data = await response.json()
      assert.equal(response.status,status,JSON.stringify(data))
      return { ...data, cookie:response.headers.get('set-cookie') }
    }
    const post = (path,body,options) => request(path,{method:'POST',body,...options})
    const cookiePart = result => result.cookie.split(';')[0]
    const health = await fetch(server.base+'/health')
    assert.equal(health.status,200)
    assert.equal(await health.text(),'ok\n')
    assert.match(await (await fetch(server.base+'/')).text(),/name="workbench-hosting" content="ecs"/)
    const spoofed = await fetch(server.base+'/api/records',{headers:{'oai-authenticated-user-id':'owner'}})
    assert.equal(spoofed.status,401)
    const register = (identifier,displayName,options) => post('/api/auth/register',{identifier,displayName,password},options)
    const owner = await register('Owner@Example.test','示例管理员')
    const member = await register('13800000000','示例成员')
    const outsider = await register('outsider@example.test','外部账号')
    const ownerCookie = cookiePart(owner)
    const memberCookie = cookiePart(member)
    const outsiderCookie = cookiePart(outsider)
    assert.match(owner.cookie,/HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/)
    assert.equal(member.account.identifier,'+8613800000000')
    await register('owner@example.test','重复账号',{status:409})
    const [demo] = owner.organizations
    assert.equal(demo.name,'示例工作台')
    assert.equal(demo.role,'owner')
    assert.notEqual(demo.id,member.organizations[0].id)
    const examples = await request('/api/records',{cookie:ownerCookie,org:demo.id})
    assert.equal(examples.records.length,seeds.length)
    assert.ok(examples.records.every(r => r.body.category === '示例数据'))
    assert.equal(examples.records.find(r=>r.id==='demo-robot-handoff').body.meeting,'demo-meeting')
    const {events:exampleHistory} = await request('/api/records/demo-robot-handoff/history',{cookie:ownerCookie,org:demo.id})
    assert.ok(exampleHistory.length > 1)
    await request('/api/records',{cookie:memberCookie,org:demo.id,status:403})
    const lastSlots = await Promise.all([4,5,6,7].map(i=>register(`demo-${i}@example.test`,'示例用户 '+i)))
    lastSlots.push(...await Promise.all([8,9,10,11].map(i=>register(`demo-${i}@example.test`,'示例用户 '+i))))
    assert.equal(lastSlots.filter(session=>session.organizations.length===1).length,7)
    assert.equal(new Set([owner,member,outsider,...lastSlots].flatMap(session=>session.organizations.map(org=>org.id))).size,10)
    const overflow = lastSlots.find(session=>session.organizations.length===0)
    const overflowCookie = cookiePart(overflow)
    const blank = await post('/api/organizations',{name:'第十一位的企业'},{cookie:overflowCookie,status:201})
    assert.equal((await request('/api/records',{cookie:overflowCookie,org:blank.selected})).records.length,0)
    await post('/api/auth/login',{identifier:'owner@example.test',password:'incorrect passphrase'},{status:401})
    await post('/api/auth/login',{identifier:'+86 138 0000 0000',password})
    await post('/api/organizations',{name:'来源校验'},{cookie:ownerCookie,csrf:'https://other.example.test',status:403})
    const createOrg = (name,cookie,status=201) => post('/api/organizations',{name},{cookie,status})
    const {selected:org} = await createOrg('协作测试',ownerCookie)
    const {selected:otherOrg} = await createOrg('协作测试',outsiderCookie)
    assert.notEqual(org,otherOrg)
    const loaded = await request('/api/records',{cookie:ownerCookie,org})
    assert.equal(loaded.records.length,0)
    await request('/api/records',{cookie:outsiderCookie,org,status:403})
    const orgUrl = '/api/organizations/'+org
    const {code} = await post(orgUrl+'/invites',{},{cookie:ownerCookie,status:201})
    const joined = await post('/api/organizations/join',{code},{cookie:memberCookie})
    assert.equal(joined.selected,org)
    await post('/api/organizations/join',{code},{cookie:outsiderCookie,status:400})
    await post(orgUrl+'/invites',{},{cookie:memberCookie,status:403})
    const {members} = await request(orgUrl+'/members',{cookie:memberCookie})
    assert.deepEqual(members.map(row => row.role),['owner','member'])
    assert.ok(members.every(row => !Object.hasOwn(row,'identifier')))
    const {record:newRecord} = await post('/api/records',{
      kind:'tasks', type:'常规更新', reason:'从示例开始',
      body:{title:'企业共同任务',project:'robot',stage:'发现验证',category:'待验证问题',status:'待启动'}
    },{cookie:memberCookie,org,status:201})
    const lookup = '/api/records/'+newRecord.id
    const changed = {kind:'tasks',type:'常规更新',reason:'开始验证',revision:newRecord.revision,
      body:{...newRecord.body,status:'进行中'}}
    await request(lookup,{method:'PUT',body:changed,cookie:ownerCookie,org})
    await request(lookup,{method:'PUT',body:changed,cookie:memberCookie,org,status:409})
    await request(lookup+'/history',{cookie:outsiderCookie,org,status:403})
    assert.equal((await request(lookup+'/history',{cookie:outsiderCookie,org:otherOrg})).events.length,0)
    const {events} = await request(lookup+'/history',{cookie:memberCookie,org})
    assert.deepEqual(events.map(e => e.actor.name),['示例管理员','示例成员'])
    assert.equal(events[0].before.status,'待启动')
    assert.equal(events[0].after.status,'进行中')
    for (let i=1;i<20;i++) await createOrg('额外企业 '+i,ownerCookie)
    await createOrg('超出上限',ownerCookie,409)
    assert.equal((await request('/api/session',{cookie:ownerCookie})).organizations.length,21)
    await server.stop()
    server = await startServer(dbPath,children)
    const persisted = await request('/api/records',{cookie:memberCookie,org})
    assert.equal(persisted.records.find(r => r.id===newRecord.id).body.status,'进行中')
    assert.equal(persisted.records.length,1)
    assert.equal((await request('/api/records',{cookie:ownerCookie,org:demo.id})).records.length,seeds.length)
    assert.deepEqual((await register('after-restart@example.test','重启后注册')).organizations,[])
    await request(orgUrl+'/members',{method:'DELETE',body:{accountId:member.account.id},cookie:ownerCookie})
    await request('/api/records',{cookie:memberCookie,org,status:403})
    const recovery = {identifier:'owner@example.test',recoveryCode:owner.recoveryCode,password:'a new passphrase for testing'}
    const reset = await post('/api/auth/recover',recovery)
    assert.notEqual(reset.recoveryCode,owner.recoveryCode)
    await request('/api/records',{cookie:ownerCookie,org,status:401})
    await post('/api/auth/recover',recovery,{status:400})
    const resetCookie = cookiePart(reset)
    await post('/api/auth/logout',{},{cookie:resetCookie})
    await request('/api/records',{cookie:resetCookie,org,status:401})
  } finally {
    if (server && children.size) await server.stop()
    for (const child of children) child.kill()
    await rm(folder,{recursive:true,force:true})
  }
})

test('ECS adds registration grants to a legacy database without rewriting existing records', { timeout:10000 }, async () => {
  const folder = await mkdtemp(join(tmpdir(),'bread-workbench-migration-'))
  const dbPath = join(folder,'legacy.sqlite')
  const children = new Set()
  let server
  try {
    const db = new DatabaseSync(dbPath)
    try {
      db.exec(readFileSync(new URL('../drizzle/0000_workbench.sql',import.meta.url),'utf8'))
      db.exec(schema)
      db.exec(`
        PRAGMA user_version=1;
        INSERT INTO accounts VALUES ('legacy','legacy@example.test','旧账号','salt','hash','recovery');
        INSERT INTO organizations VALUES ('legacy-org','旧企业','legacy');
        INSERT INTO memberships VALUES ('legacy-org','legacy',0);
        INSERT INTO records VALUES ('legacy-org','legacy-task','tasks',1,'2026-11-27','v1','{"title":"原有记录"}');
        INSERT INTO initialized VALUES ('legacy-org');
      `)
    } finally {
      db.close()
    }
    server = await startServer(dbPath,children)
    const response = await fetch(server.base+'/api/auth/register',{
      method:'POST', headers:{origin,'Content-Type':'application/json'},
      body:JSON.stringify({identifier:'first-after-migration@example.test',displayName:'新用户',password})
    })
    assert.equal(response.status,200)
    const session = await response.json()
    assert.equal(session.organizations[0].name,'示例工作台')
    await server.stop()
    const upgraded = new DatabaseSync(dbPath,{readOnly:true})
    try {
      assert.equal(upgraded.prepare('PRAGMA user_version').get().user_version,2)
      assert.equal(upgraded.prepare('SELECT body FROM records WHERE id=?').get('legacy-task').body,'{"title":"原有记录"}')
      assert.deepEqual(upgraded.prepare('SELECT account_id FROM registration_demos').all().map(row=>row.account_id),[session.account.id])
    } finally {
      upgraded.close()
    }
  } finally {
    if (server && children.size) await server.stop()
    for (const child of children) child.kill()
    await rm(folder,{recursive:true,force:true})
  }
})
