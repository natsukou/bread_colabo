import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const deriveKey = promisify(scrypt)
const hashOptions = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const dummySalt = randomBytes(16)
const emptyKey = Buffer.alloc(32)
const day = 24 * 60 * 60 * 1000
const orgLimit = 20
const registrationDemoLimit = 10
const cookieName = 'bread_session'
const token = () => randomBytes(32).toString('base64url')
const hashToken = value => createHash('sha256').update(value).digest('hex')
const validToken = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
const validPassword = value => typeof value === 'string' && value.length >= 4 && value.length <= 128
const reply = (body, status = 200, headers) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
})
const problem = (error, status) => reply({ error }, status)

export const schema = `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY, identifier TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL,
    salt TEXT NOT NULL, password_hash TEXT NOT NULL, recovery_hash TEXT NOT NULL
  );
  CREATE TABLE sessions (
    digest TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
    expires INTEGER NOT NULL
  );
  CREATE INDEX sessions_by_account ON sessions(account_id);
  CREATE INDEX sessions_by_expiry ON sessions(expires);
  CREATE TABLE organizations (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, creator TEXT NOT NULL REFERENCES accounts(id)
  );
  CREATE INDEX organizations_by_creator ON organizations(creator);
  CREATE TABLE memberships (
    org_id TEXT NOT NULL REFERENCES organizations(id),
    account_id TEXT NOT NULL REFERENCES accounts(id), joined_at INTEGER NOT NULL,
    PRIMARY KEY (org_id, account_id)
  );
  CREATE INDEX memberships_by_account ON memberships(account_id, org_id);
  CREATE TABLE invitations (
    digest TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id), expires INTEGER NOT NULL
  );
  CREATE INDEX invitations_by_expiry ON invitations(expires);
`

export const registrationDemoSchema = `
  CREATE TABLE registration_demos (
    account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id),
    org_id TEXT UNIQUE NOT NULL REFERENCES organizations(id)
  );
`

function identifierFrom(input) {
  if (typeof input !== 'string') return ''
  const value = input.trim().toLowerCase()
  if (/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value) && value.length <= 254) return value
  const phone = value.replace(/[ ()-]/g, '')
  if (/^1[3-9]\d{9}$/.test(phone)) return '+86' + phone
  if (/^\+[1-9]\d{7,14}$/.test(phone)) return phone
  return ''
}

async function passwordFields(password) {
  const salt = randomBytes(16)
  const key = await deriveKey(password, salt, 32, hashOptions)
  return [salt.toString('hex'), key.toString('hex')]
}

function transaction(db, callback) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = callback()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function createEcsApi(db, recordDb, recordsApi, origin) {
  const secure = origin.startsWith('https:')
  const sessionAge = 30 * day
  let activePasswordRequests = 0
  const cookie = (value, age) =>
    `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`
  const sessionDigest = request => {
    const value = request.headers.get('cookie')?.split(';').map(part => part.trim())
      .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
    return validToken(value) ? hashToken(value) : ''
  }
  const sessionAccount = request => db.prepare(
    'SELECT a.id, a.identifier, a.display_name AS displayName FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.digest=? AND s.expires>?'
  ).get(sessionDigest(request), Date.now())
  const membership = (org, account) => db.prepare(
    `SELECT o.id, o.name, o.creator, EXISTS(
      SELECT 1 FROM registration_demos d WHERE d.org_id=o.id
    ) AS is_demo
    FROM memberships m JOIN organizations o ON o.id=m.org_id WHERE m.org_id=? AND m.account_id=?`
  ).get(org, account)
  const sessionView = account => ({
    account,
    organizations: db.prepare(`
      SELECT o.id, o.name, CASE WHEN o.creator=m.account_id THEN 'owner' ELSE 'member' END AS role
      FROM memberships m JOIN organizations o ON o.id=m.org_id
      WHERE m.account_id=? ORDER BY m.joined_at, o.id
    `).all(account.id),
    limit: orgLimit
  })
  function createSession(account, recoveryCode) {
    const secret = token()
    const now = Date.now()
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hashToken(secret), account.id, now + sessionAge)
    return reply({ ...sessionView(account), ...(recoveryCode ? { recoveryCode } : {}) }, 200,
      { 'Set-Cookie': cookie(secret, sessionAge / 1000) })
  }
  function insertOrganization(accountId, name) {
    const id = randomUUID()
    db.prepare('INSERT INTO organizations VALUES (?,?,?)').run(id, name, accountId)
    db.prepare('INSERT INTO memberships VALUES (?,?,?)').run(id, accountId, Date.now())
    return id
  }

  async function authenticate(path, input) {
    const { password } = input
    if (!validPassword(password)) return problem('密码须为 4–128 个字符。', 400)
    if (activePasswordRequests >= 4) return problem('请求较多，请稍后再试。', 429)
    activePasswordRequests++
    try {
      if (path === '/api/auth/register') {
        const identifier = identifierFrom(input.identifier)
        const displayName = typeof input.displayName === 'string' ? input.displayName.trim() : ''
        if (!identifier || !displayName || displayName.length > 60) return problem('请填写有效格式的邮箱或手机号，以及 1–60 个字符的显示名称。', 400)
        const [salt, key] = await passwordFields(password)
        const account = { id: randomUUID(), identifier, displayName }
        const recoveryCode = token()
        return transaction(db, () => {
          const inserted = db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?,?) ON CONFLICT(identifier) DO NOTHING')
            .run(account.id, identifier, displayName, salt, key, hashToken(recoveryCode))
          if (!inserted.changes) return problem('此登录名无法注册。已有账号请登录。', 409)
          const claimed = db.prepare('SELECT count(*) AS total FROM registration_demos').get().total
          if (claimed < registrationDemoLimit) {
            const orgId = insertOrganization(account.id, '示例工作台')
            db.prepare('INSERT INTO registration_demos VALUES (?,?)').run(account.id, orgId)
          }
          return createSession(account, recoveryCode)
        })
      }
      if (path === '/api/auth/recover') {
        const identifier = identifierFrom(input.identifier)
        if (!identifier || !validToken(input.recoveryCode)) return problem('登录名或恢复码无效。', 400)
        const recoveryHash = hashToken(input.recoveryCode)
        const account = db.prepare(
          'SELECT id, identifier, display_name AS displayName FROM accounts WHERE identifier=? AND recovery_hash=?'
        ).get(identifier, recoveryHash)
        if (!account) return problem('登录名或恢复码无效。', 400)
        const [salt, key] = await passwordFields(password)
        const recoveryCode = token()
        const reset = transaction(db, () => {
          const changed = db.prepare('UPDATE accounts SET salt=?, password_hash=?, recovery_hash=? WHERE id=? AND recovery_hash=?')
            .run(salt, key, hashToken(recoveryCode), account.id, recoveryHash).changes
          if (changed) db.prepare('DELETE FROM sessions WHERE account_id=?').run(account.id)
          return changed
        })
        if (!reset) return problem('登录名或恢复码无效。', 400)
        return createSession(account, recoveryCode)
      }
      const account = db.prepare('SELECT * FROM accounts WHERE identifier=?').get(identifierFrom(input.identifier))
      const actual = await deriveKey(password, account ? Buffer.from(account.salt, 'hex') : dummySalt, 32, hashOptions)
      const expected = account ? Buffer.from(account.password_hash, 'hex') : emptyKey
      if (!timingSafeEqual(actual, expected) || !account) return problem('登录名或密码错误。', 401)
      const current = db.prepare('SELECT password_hash FROM accounts WHERE id=?').get(account.id)
      if (current?.password_hash !== account.password_hash) return problem('请用更新后的密码登录。', 401)
      return createSession({ id: account.id, identifier: account.identifier, displayName: account.display_name })
    } finally {
      activePasswordRequests--
    }
  }

  const authPaths = new Set(['/api/auth/register', '/api/auth/login', '/api/auth/recover'])
  return async function api(request) {
    const { pathname } = new URL(request.url)
    const reading = request.method === 'GET'
    if (!reading && (request.headers.get('origin') !== origin ||
        !/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? ''))) {
      return problem('请求来源或格式无效。', 403)
    }

    if (pathname === '/api/records' || pathname.startsWith('/api/records/')) {
      const account = sessionAccount(request)
      if (!account) return problem('请先登录。', 401)
      const org = membership(request.headers.get('x-workbench-org') ?? '', account.id)
      if (!org) return problem('请选择你有权访问的企业。', 403)
      return recordsApi(request, recordDb, org.id, pathname, {
        actor: { id: account.id, name: account.displayName },
        includeExamples: Boolean(org.is_demo)
      })
    }

    let input = {}
    if (!reading) {
      try { input = await request.json() } catch { return problem('请求格式无效。', 400) }
      if (!input || Array.isArray(input) || typeof input !== 'object') return problem('请求格式无效。', 400)
    }
    if (authPaths.has(pathname) && request.method === 'POST') return authenticate(pathname, input)
    const account = sessionAccount(request)
    if (pathname === '/api/session' && reading) {
      return reply(account ? sessionView(account) : { account: null, organizations: [], limit: orgLimit })
    }
    if (!account) return problem('请先登录。', 401)
    if (pathname === '/api/auth/logout' && request.method === 'POST') {
      db.prepare('DELETE FROM sessions WHERE digest=?').run(sessionDigest(request))
      return reply({ signedOut: true }, 200, { 'Set-Cookie': cookie('', 0) })
    }
    if (pathname === '/api/organizations' && request.method === 'POST') {
      const name = typeof input.name === 'string' ? input.name.trim() : ''
      if (!name || name.length > 80) return problem('企业名称须为 1–80 个字符。', 400)
      const id = transaction(db, () => {
        const count = db.prepare(`
          SELECT count(*) AS total FROM organizations o WHERE o.creator=?
            AND NOT EXISTS (SELECT 1 FROM registration_demos d WHERE d.org_id=o.id)
        `).get(account.id).total
        return count >= orgLimit ? null : insertOrganization(account.id, name)
      })
      if (!id) return problem('此账号已达到 20 家企业的创建上限。', 409)
      return reply({ ...sessionView(account), selected: id }, 201)
    }
    if (pathname === '/api/organizations/join' && request.method === 'POST') {
      if (!validToken(input.code)) return problem('邀请代码无效或已过期。', 400)
      const digest = hashToken(input.code)
      const joined = transaction(db, () => {
        const invite = db.prepare('SELECT org_id FROM invitations WHERE digest=? AND expires>?').get(digest, Date.now())
        if (!invite) return null
        const added = db.prepare('INSERT OR IGNORE INTO memberships VALUES (?,?,?)')
          .run(invite.org_id, account.id, Date.now()).changes
        if (added) db.prepare('DELETE FROM invitations WHERE digest=?').run(digest)
        return invite.org_id
      })
      if (!joined) return problem('邀请代码无效或已过期。', 400)
      return reply({ ...sessionView(account), selected: joined })
    }

    const orgPath = /^\/api\/organizations\/([a-f0-9-]{36})\/(members|invites)$/.exec(pathname)
    if (!orgPath) return problem('找不到此页面。', 404)
    const [, orgId, resource] = orgPath
    const org = membership(orgId, account.id)
    if (!org) return problem('你没有此企业的访问权限。', 403)
    if (resource === 'members' && reading) {
      return reply({ members: db.prepare(`
        SELECT a.id, a.display_name AS displayName, CASE WHEN a.id=? THEN 'owner' ELSE 'member' END AS role
        FROM memberships m JOIN accounts a ON a.id=m.account_id WHERE m.org_id=?
        ORDER BY CASE WHEN a.id=? THEN 0 ELSE 1 END, m.joined_at
      `).all(org.creator, org.id, org.creator) })
    }
    if (org.creator !== account.id) return problem('只有企业创建者可以管理成员。', 403)
    if (resource === 'invites' && request.method === 'POST') {
      const code = token()
      const now = Date.now()
      const expires = now + 7 * day
      db.prepare('DELETE FROM invitations WHERE expires<=?').run(now)
      db.prepare('INSERT INTO invitations VALUES (?,?,?)').run(hashToken(code), org.id, expires)
      return reply({ code, expires }, 201)
    }
    if (resource === 'members' && request.method === 'DELETE') {
      if (typeof input.accountId !== 'string' || input.accountId === org.creator) {
        return problem('无法移除该成员。', 400)
      }
      db.prepare('DELETE FROM memberships WHERE org_id=? AND account_id=?').run(org.id, input.accountId)
      return reply({ removed: true })
    }
    return problem('找不到此页面。', 404)
  }
}
