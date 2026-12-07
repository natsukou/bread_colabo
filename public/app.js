import { stages, categories, statuses, projectNames, fields, changeTypes, stageGuides, templates } from './model.js'

const paths = {
  stack:'M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  board:'M3 4h18v16H3zM9 4v16m6-16v16M5 8h2m4 4h2m4-4h2',
  people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8',
  handoff:'M4 7h16m-5-4 5 4-5 4m5 6H4m5-4-5 4 5 4',
  target:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-4 0a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-4 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  meeting:'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2',
  lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4m-4 4v2',
  plus:'M12 5v14M5 12h14',
  history:'M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7m2-5v5l4 2',
  robot:'M7 8h10a3 3 0 0 1 3 3v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a3 3 0 0 1 3-3Zm5-4v4m-1-4h2M2 12v4m20-4v4m-13-3v1m6-1v1',
  camera:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
  alert:'M10.3 4.1 2.2 18a1.5 1.5 0 0 0 1.3 2.3h17a1.5 1.5 0 0 0 1.3-2.3L13.7 4.1a2 2 0 0 0-3.4 0ZM12 9v4m0 3.5v.5',
  check:'m5 12 4 4L19 6',
  close:'m6 6 12 12M18 6 6 18',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-8v.1',
  copy:'M8 8h12v12H8zM16 4H4v12',
  doc:'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7'
}
const navigation = {
  home:['项目总览','grid'], tasks:['任务与阶段看板','board'], contributions:['责任与贡献','people'],
  handoff:['技术与市场对接','handoff'], decisions:['验收与决策','target'], meetings:['会议与行动','meeting']
}
const labels = {tasks:'任务',notes:'对接记录',contributions:'贡献记录',meetings:'会议',decisions:'评审'}
const element = id => document.getElementById(id)
const page = element('page')
const dialog = element('dialog')
const selfHosted = document.querySelector('meta[name="workbench-hosting"]')?.content === 'ecs'
const state = {
  view:'home', project:'', stage:'', category:'', records:[], ready:false, loadError:'',
  status:'', risk:false, search:'', taskMode:'list'
}
let account = null
let organizations = []
let selectedOrg = ''
let loadRevision = 0
let toastTimer

const esc = input => String(input ?? '').replace(/[&<>"']/g,character => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[character]))
function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+ paths[name] +'"/></svg>'
}
function button(label, action, value='', variant='', glyph='') {
  return '<button type="button" class="button '+ variant +'" data-action="'+ action +'" data-value="'+ esc(value) +'">'+ (glyph ? icon(glyph) : '') + esc(label) +'</button>'
}
function pill(text, tone='') { return '<span class="pill '+ tone +'">'+ esc(text) +'</span>' }
function categoryPill(category) { return pill(category,{已知事实:'fact',待验证问题:'pending',市场推测:'guess',示例数据:'demo'}[category]) }
function statusPill(status) { return pill(status,{进行中:'active',待验收:'purple',已完成:'done',阻塞:'danger'}[status]) }
function selectOptions(options, selected) {
  return options.map(option => {
    const [value,label] = Array.isArray(option) ? option : [option,option]
    return '<option value="'+ esc(value) +'" '+ (selected === value ? 'selected' : '') +'>'+ esc(label) +'</option>'
  }).join('')
}
function empty(message) { return '<p class="empty">'+ esc(message) +'</p>' }
function notice(message) { return '<p class="notice">'+ icon('info') + esc(message) +'</p>' }
function taskTags(body) {
  return pill(projectNames[body.project],'project-label') + categoryPill(body.category)
}
function heading(title, detail, actions='') {
  return '<div class="section-head"><div><h2>'+ esc(title) +'</h2>'+ (detail ? '<p class="muted">'+ esc(detail) +'</p>' : '') +'</div>'+ actions +'</div>'
}
function pageTitle(title, detail) { return '<div class="plain-title"><h1>'+ esc(title) +'</h1><p>'+ esc(detail) +'</p></div>' }
function notify(message) {
  const toast = element('toast')
  toast.textContent = message
  toast.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.hidden = true },3300)
}
async function requestJson(path, data, method='GET', extraHeaders={}) {
  let response
  try {
    const headers = { ...extraHeaders }
    if (data !== undefined) headers['Content-Type'] = 'application/json'
    response = await fetch(path,{method,headers,body:data === undefined ? undefined : JSON.stringify(data)})
  } catch { throw new Error('连接失败，请检查网络后重试。') }
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(result.error ?? '读取或保存失败，请重试。'), { status:response.status })
  return result
}
const api = (path,data,method) => requestJson('/api/records'+path,data,method,
  selfHosted ? { 'X-Workbench-Org':selectedOrg } : {})
function refreshData() {
  const revision = ++loadRevision
  state.ready = false
  state.loadError = ''
  render()
  if (selfHosted && (!account || !selectedOrg)) return
  api('').then(result => {
    if (loadRevision !== revision) return
    state.records = result.records
    state.ready = true
    render()
  }).catch(error => {
    if (loadRevision !== revision) return
    if (selfHosted && (error.status === 401 || error.status === 403)) {
      bootstrapSession().catch(showSessionError)
      return
    }
    state.loadError = error.message
    render()
  })
}
function scope(kind) {
  return state.records.filter(({kind:recordKind,body:b}) =>
    recordKind === kind && (!state.project || b.project === state.project) &&
    (!state.stage || b.stage === state.stage) && (!state.category || b.category === state.category))
}
const hasRisk = b => (b.misses ?? 0) >= 2 || (b.changes ?? 0) >= 2
function riskPills(b) {
  return (b.misses >= 2 ? pill('连续 '+ b.misses +' 次未交付','danger') : '') +
    (b.changes >= 2 ? pill('已变更 '+ b.changes +' 次','warn') : '')
}
const dateTime = date => new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Shanghai'}).format(new Date(date))
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
function byDue(a,b) {
  return (a.body.due || '9999').localeCompare(b.body.due || '9999') || a.body.title.localeCompare(b.body.title,'zh')
}
function renderNav() {
  element('pageLabel').textContent = navigation[state.view][0]
  element('nav').innerHTML = Object.entries(navigation).map(([key,[label,glyph]]) =>
    '<button class="nav-link" data-action="navigate" data-value="'+ key +'" '+ (state.view === key ? 'aria-current="page"' : '') +'>'+ icon(glyph) + esc(label) +'</button>'
  ).join('')
  element('filters').innerHTML = `<div class="filterbar"><div class="filterset">
    <label>项目 <select data-filter="project">${selectOptions([['','全部项目'],...Object.entries(projectNames)],state.project)}</select></label>
    <label>阶段 <select data-filter="stage">${selectOptions([['','全部阶段'],...stages],state.stage)}</select></label>
    <label>资料 <select data-filter="category">${selectOptions([['','全部资料'],...categories],state.category)}</select></label>
    </div>${state.project || state.stage || state.category ? button('清除筛选','reset','','text') : ''}</div>`
}
function render() {
  renderNav()
  if (selfHosted) renderOrgControls()
  page.setAttribute('aria-busy',String(!state.ready && !state.loadError))
  element('quickAdd').disabled = !state.ready
  if (selfHosted && !selectedOrg) {
    element('filters').hidden = true
    page.setAttribute('aria-busy','false')
    page.innerHTML = '<section class="panel stacked">'+ pageTitle('选择企业','创建一家企业，或输入合伙人发来的邀请代码。') +
      '<div class="actions">'+ button('创建企业','createOrg','','primary','plus')+button('加入企业','joinOrg')+'</div></section>'
    return
  }
  element('filters').hidden = false
  if (state.loadError) {
    page.innerHTML = '<div class="stack">'+ empty(state.loadError) + button('重新读取','refresh','','primary') +'</div>'
    return
  }
  if (!state.ready) {
    page.innerHTML = '<p class="loading">正在读取工作台…</p>'
    return
  }
  const pages = {home:overview,tasks:taskPage,contributions:contributionsPage,handoff:handoffPage,decisions:decisionsPage,meetings:meetingsPage}
  page.innerHTML = '<div class="stack">'+ pages[state.view]() +'</div>'
}
function selectView(view) {
  state.view = view
  if (view !== 'tasks') {
    state.risk = false
    state.status = ''
    state.search = ''
  }
  render()
  window.scrollTo({top:0,behavior:'instant'})
}
function openProject(project) {
  state.project = project
  state.stage = ''
  state.category = ''
  state.status = ''
  state.risk = false
  state.search = ''
  selectView('tasks')
}
function metric(label,count,glyph,tone,target) {
  return `<button class="metric" data-action="metric" data-value="${target}"><span class="tile ${tone}">${icon(glyph)}</span>
    <span><span class="metric-label">${label}</span><strong>${count}</strong></span></button>`
}
const directions = {
  robot:{glyph:'robot',color:'green',description:'验证客户需求、对接方式与交付能力，厘清试点承诺与验收边界。',tags:['客户场景','技术交接','试点交付']},
  camera:{glyph:'camera',color:'',description:'Trend → Aesthetic Intelligence → Photography Agent',tags:['实时构图评分','AI 拍前指导','年轻用户验证','小红书获客','早期商业化']}
}
function projectCard(project) {
  const data = directions[project]
  const total = state.records.filter(r => r.kind === 'tasks' && r.body.project === project &&
    (!state.stage || r.body.stage === state.stage) && (!state.category || r.body.category === state.category)).length
  return `<article class="project">
    <div class="project-heading"><span class="tile ${data.color}">${icon(data.glyph)}</span>
    <div><h3>${projectNames[project]}</h3><small class="muted">${total} 项记录</small></div></div>
    <p>${data.description}</p><div class="tags">${categoryPill('已知事实')}${data.tags.map(t => pill(t)).join('')}</div>
    <div class="actions">${button('查看任务','project',project,'text')}</div></article>`
}
function overview() {
  const tasks = scope('tasks')
  return `<section class="hero"><div class="hero-pattern" aria-hidden="true"></div><div class="hero-copy">
    <div class="hero-kicker">${icon('stack')} 双项目协作</div>
    <h1>合伙人协作与商业化行动工作台</h1><p>同步技术交付、客户验证和阶段决策，让每项承诺都能追溯到证据与负责人。</p>
    </div></section>
    <div class="metrics">
      ${metric('全部任务',tasks.length,'board','','all')}
      ${metric('进行中',tasks.filter(r => r.body.status === '进行中').length,'clock','blue','进行中')}
      ${metric('待验收',tasks.filter(r => r.body.status === '待验收').length,'check','green','待验收')}
      ${metric('重复交付风险',tasks.filter(r => hasRisk(r.body)).length,'alert','coral','risk')}
    </div>
    ${notice('预填任务、日期、角色、会议和决策均标为「示例数据」。可按资料标记筛选；统计按当前筛选计算。')}
    <section>${heading('项目方向','')}${state.project === 'shared' ? empty('跨项目记录可在任务与会议中查看。') : '<div class="projects">'+ (state.project ? projectCard(state.project) : projectCard('robot') + projectCard('camera')) +'</div>'}</section>
    <section>${heading('阶段看板','按阶段追踪任务与交付风险',button('查看全部任务','navigate','tasks','text'))}${board(tasks)}</section>`
}
function taskRow({id,body:b}) {
  return `<tr><td><button class="task-link" data-action="detail" data-value="${esc(id)}">${esc(b.title)}</button>
    <div class="tags">${taskTags(b)}${riskPills(b)}</div></td>
    <td class="nowrap">${esc(b.stage)}</td><td>${esc(b.owner || '待指派')}</td>
    <td class="nowrap">${esc(b.due || '待定')}</td><td>${statusPill(b.status)}</td>
    <td><div class="actions">${button('更新','edit',id,'text')}${button('历史','history',id,'text')}</div></td></tr>`
}
function taskTable(records) {
  return records.length ? `<div class="table-container"><table aria-label="任务清单"><thead><tr>
    <th>任务</th><th>阶段</th><th>负责人</th><th>截止时间</th><th>状态</th><th>操作</th></tr></thead>
    <tbody>${records.map(taskRow).join('')}</tbody></table></div>` : empty('当前筛选下没有任务。')
}
function board(records) {
  const columns = state.stage ? [state.stage] : stages
  return '<div class="board">'+ columns.map(stage => {
    const tasks = records.filter(r => r.body.stage === stage).sort(byDue)
    return `<section class="board-column"><h3>${stage}${pill(tasks.length)}</h3>${tasks.map(({id,body:b}) =>
      `<article class="board-card"><button class="task-link" data-action="detail" data-value="${esc(id)}">${esc(b.title)}</button><p class="muted">${esc(b.due || '截止时间待定')}</p><div class="tags">${statusPill(b.status)}${taskTags(b)}${riskPills(b)}</div></article>`
    ).join('') || '<p class="muted compact">暂无任务</p>'}</section>`
  }).join('') +'</div>'
}
function filteredTasks() {
  const search = state.search.trim().toLowerCase()
  return scope('tasks').filter(({body:b}) => (!state.status || b.status === state.status) &&
    (!state.risk || hasRisk(b)) && (!search || [b.title,b.owner,b.goal,b.deliverable,b.blocked].some(text => text?.toLowerCase().includes(search)))).sort(byDue)
}
function taskResults() {
  const tasks = filteredTasks()
  return state.taskMode === 'board' ? board(tasks) : taskTable(tasks)
}
function taskPage() {
  return pageTitle('任务与阶段看板','更新状态、检查交付物、记录变更并追溯承诺。') + `
    <section><div class="section-head"><h2>任务清单</h2><div class="button-row">${button('使用任务模板','templates','','','copy')}</div></div>
    <div class="stacked"><div class="control-row">
      <input type="search" data-task-filter="search" value="${esc(state.search)}" placeholder="搜索任务、负责人或交付物" aria-label="搜索任务">
      <label>状态 <select data-task-filter="status">${selectOptions([['','全部状态'],...statuses],state.status)}</select></label>
      <label><input type="checkbox" data-task-filter="risk" ${state.risk ? 'checked' : ''}>只看连续未交付或反复变更</label>
      ${button(state.taskMode === 'board' ? '切换到清单' : '切换到看板','toggleMode','','text')}
    </div><div id="taskResults">${taskResults()}</div></div></section>
    ${notice('使用「确认未交付」登记检查结果。连续两次未交付，或累计两次调整截止日、目标、负责人、阶段、依赖、交付物或验收标准时，会标记风险。确认交付后重置连续未交付次数。')}`
}
function dataFields(body, keys, allFields) {
  return keys.map(key => {
    let value = body[key]
    if (key === 'meeting' && value) value = state.records.find(r => r.id === value)?.body.title ?? '关联会议'
    return '<div class="'+ key +'"><dt>'+ esc(allFields[key]) +'</dt><dd>'+ esc(value || '待填写') +'</dd></div>'
  }).join('')
}
function recordCard(record, keys, more='', klass='') {
  const {id,kind,body:b} = record
  return `<article class="panel record ${klass}"><div class="record-heading"><h3>${esc(b.title)}</h3></div>
    <div class="tags">${taskTags(b)}${pill(b.stage)}</div>
    <dl>${dataFields(b,keys,fields[kind])}</dl>${more}
    <div class="actions">${button('编辑','edit',id,'text')}${button('历史','history',id,'text')}${kind === 'meetings' ? button('创建会后任务','meetingAction',id,'','plus') : ''}</div>
    </article>`
}
function cards(records, keys, message) {
  return records.length ? '<div class="card-grid">'+ records.map(r => recordCard(r,keys)).join('') +'</div>' : empty(message)
}
function contributionsPage() {
  return pageTitle('责任与贡献','记录承诺、实际交付、证据、可验证影响及验收人。') +
    `<section>${heading('责任分工','角色分工可按各项目实际约定调整')}
    <div class="process">
      <article class="panel"><span class="tile">${icon('robot')}</span><h3>技术负责人</h3><p>说明技术边界，交付版本化演示、接口约束及测试结果。为复测和技术风险提供依据。</p></article>
      <article class="panel"><span class="tile blue">${icon('check')}</span><h3>产品负责人</h3><p>把场景需求写成优先级和验收口径，核对试点反馈，记录偏差与待决事项。</p></article>
      <article class="panel"><span class="tile green">${icon('target')}</span><h3>商业化负责人</h3><p>核实客户、决策人和付费条件，组织访谈与试点，记录客户确认、资源引入及后续行动。</p></article>
    </div></section>
    <section>${heading('贡献台账','用交付物、协作过程与验收结果作为评估依据',button('新增贡献','new','contributions','primary','plus'))}
    ${cards(scope('contributions'),Object.keys(fields.contributions),'当前筛选下没有贡献记录。')}</section>`
}
function handoffPage() {
  return pageTitle('技术与市场对接','从客户场景到技术交付，再把验证结果带回产品决策。') +
    `<section>${heading('交接流程','每次对接先确认输入、交付、验收人和复核日期')}
    <div class="process">
      <article class="panel"><span class="tile green">${icon('people')}</span><h3>商业化侧确认需求</h3><p>提供使用者、操作场景、现有替代、客户问题和决策链，标记需求来源及未确认假设。约定试点资源和客户复盘入口。</p></article>
      <article class="panel"><span class="tile">${icon('doc')}</span><h3>技术侧提供交付包</h3><p>提供需求说明、可复现演示、接口或交接文档、测试结果。记录版本、运行条件、已支持边界、失败样本和复测方法。</p></article>
      <article class="panel"><span class="tile blue">${icon('target')}</span><h3>产品验收与商业化承接</h3><p>产品将能力映射到需求与验收项，记录缺口。商业化据此确认可承诺范围、组织客户验证，并回收试点结果与付费意向。</p></article>
    </div></section>
    <section>${heading('沟通与商业化','')}
    <div class="criteria-grid">
      <article class="panel"><h3>交付同步</h3><p>会前提交材料并写清待确认的问题。会中逐项定负责人、验收人和复核日期。遇到阻塞时记录所需输入与下一次反馈时间，变更承诺时记录原因并同步受影响的任务。</p></article>
      <article class="panel"><h3>商业化验证路径</h3><p>具身：客户访谈、单场景演示、试点验收、报价与维护边界。<br>摄影：高频场景验证、拍摄建议和出片验证、小红书获客、留存与付费验证。</p></article>
    </div></section>
    <section>${heading('对接记录','技术成熟度、市场需求、沟通机制、责任分工、交付标准和商业化路径',button('新增对接记录','new','notes','primary','plus'))}
    ${notice('已知事实应附可追溯来源。待验证问题记录验证动作，市场推测记录依据与假设，示例数据用于演示。')}
    <div class="stacked spaced">${cards(scope('notes'),Object.keys(fields.notes),'当前筛选下没有对接记录。')}</div></section>`
}
function decisionsPage() {
  const hardRules = [
    ['继续合作','交付达到验收标准，负责人和下一阶段资源已确认，有证据支持下一个里程碑。'],
    ['调整范围','项目价值仍可验证，但承诺范围、技术边界或资源未对齐。明确缩减项、重订验收时间。'],
    ['异地协作','异地也能复现演示、复核交付。先明确每个里程碑的产出、同步窗口、联调方式和交接责任。'],
    ['暂停合作','关键资源或验收条件缺失，或重复未交付且复核后仍无可执行修复方案。记录资料交接、未结事项与恢复条件。']
  ]
  const currentStages = state.stage ? [state.stage] : stages
  return pageTitle('验收与决策','用客户证据、技术回归、实际交付和资源承诺评估下一阶段。') + `
    <section>${heading('阶段验收口径','评审前约定样本、阈值、验收人及证据位置')}
    <div class="criteria-grid">${currentStages.map(stage => {
      const [label,base,robot,camera] = stageGuides[stage]
      return `<article class="panel"><h3>${stage} · ${label}</h3><p>${base}</p>
        ${state.project !== 'camera' ? '<p>'+ robot +'</p>' : ''}${state.project !== 'robot' ? '<p>'+ camera +'</p>' : ''}</article>`
    }).join('')}</div></section>
    <section>${heading('Go / No-Go 判断','阶段结论与协作方式分别记录')}
    <div class="process"><article class="panel"><h3>Go</h3><p>必需项验收通过，关键资源与负责人已确认，进入下一阶段。</p></article>
    <article class="panel"><h3>有条件 Go</h3><p>写明保留项、补齐条件、截止时间和复审触发条件，只开展已明确的范围。</p></article>
    <article class="panel"><h3>No-Go</h3><p>必需项未通过或关键证据不足。确认暂停进入的阶段、补齐要求和复审日期。</p></article></div></section>
    <section>${heading('协作方式判断','依据交付、复核结果、可用资源及功责证据')}
    <div class="criteria-grid">${hardRules.map(([title,detail]) => '<article class="panel"><h3>'+ title +'</h3><p>'+ detail +'</p></article>').join('')}</div></section>
    <section>${heading('评审记录','',button('新增评审','new','decisions','primary','plus'))}
    ${cards(scope('decisions'),Object.keys(fields.decisions),'当前筛选下没有评审记录。')}</section>`
}
function meetingsPage() {
  const records = scope('meetings').sort(byDue)
  const next = records.find(r => ['拟议','已确认'].includes(r.body.status) && (!r.body.due || r.body.due >= today()))
  const meetingCard = (r, upcoming) => {
    const linked = state.records.filter(task => task.kind === 'tasks' && task.body.meeting === r.id).sort(byDue)
    const actionList = '<div><h4>关联的会后任务</h4>' + (linked.length ?
      '<div class="stacked">'+ linked.map(t => `<div class="actions"><button class="task-link" data-action="detail" data-value="${esc(t.id)}">${esc(t.body.title)}</button>${statusPill(t.body.status)}${categoryPill(t.body.category)}</div>`).join('') +'</div>' : '<p class="muted compact">暂无关联任务。</p>') +'</div>'
    return recordCard(r,Object.keys(fields.meetings),actionList,upcoming ? 'meeting-next' : '')
  }
  return pageTitle('会议与行动','会前准备、会议结论和会后任务进入同一份记录。') +
    `<section>${heading('下一次会议','时间按北京时间记录',button('新建会议','new','meetings','primary','plus'))}
    ${next ? meetingCard(next,true) : empty('当前筛选下没有待开的会议。')}</section>
    <section>${heading('其他会议','')}${records.some(r => r !== next) ? '<div class="card-grid">'+ records.filter(r => r !== next).map(r => meetingCard(r,false)).join('') +'</div>' : empty('当前筛选下没有其他会议。')}</section>`
}
function showDialog(title, content, footer='') {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialogTitle">${esc(title)}</h2>
    <button class="button icon" data-action="close" type="button" aria-label="关闭">${icon('close')}</button></div>
    <div class="dialog-body">${content}</div>${footer ? '<div class="dialog-footer">'+footer+'</div>' : ''}`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
function field(label,name,value='',options={}) {
  const { type='text', choices, full=false, required=false, placeholder='', limit=4000 } = options
  const attrs = 'name="'+ name +'" '+ (required ? 'required ' : '')
  const input = choices ? '<select '+attrs+'>'+ selectOptions(choices,value) +'</select>' :
    type === 'area' ? '<textarea '+ attrs +'maxlength="'+ limit +'" placeholder="'+ esc(placeholder) +'">'+ esc(value) +'</textarea>' :
    '<input type="'+ type +'" '+ attrs +'maxlength="'+ limit +'" value="'+ esc(value) +'" placeholder="'+ esc(placeholder) +'">'
  return '<label class="'+ (full ? 'full' : '') +'">'+ esc(label) + input +'</label>'
}
const areas = new Set(['goal','dependencies','deliverable','acceptance','blocked','next','conclusion','detail','evidence','output','impact','agenda','prep','actions','criteria','reason'])
const signals = {
  notes:{dimension:['技术成熟度','市场需求','沟通机制','责任分工','交付标准','商业化路径']},
  contributions:{accepted:['待确认','已确认','需补证据']},
  meetings:{status:['拟议','已确认','已完成','取消']},
  tasks:{status:statuses},
  decisions:{gate:['待评审','Go','有条件 Go','No-Go'],mode:['待评审','继续合作','调整范围','异地协作','暂停合作']}
}
function openEditor(kind, item=null, initial={}) {
  const orgAtOpen = selectedOrg
  const b = item?.body ?? {
    project:state.project || 'robot', stage:state.stage || stages[0],
    category:state.category || '待验证问题', ...initial
  }
  const formFields = Object.entries(fields[kind]).map(([key,label]) => {
    if (key === 'meeting') {
      const meetings = state.records.filter(r => r.kind === 'meetings').map(r => [r.id,r.body.title + (r.body.category === '示例数据' ? '（示例数据）' : '')])
      return field(label,key,b[key] ?? '',{choices:[['','未关联'],...meetings]})
    }
    const choices = signals[kind][key]
    const type = key === 'due' || key === 'review' ? 'date' : key === 'time' ? 'time' : areas.has(key) ? 'area' : 'text'
    return field(label,key,b[key] ?? choices?.[0] ?? '',{choices,type,full:type === 'area'})
  }).join('')
  const activity = item && kind === 'tasks' ? field('本次交付记录','type','常规更新',{choices:changeTypes,full:true}) : ''
  const evidencePrompt = kind === 'notes' ? notice('附上可定位的来源、日期、文档名称或测试结果。') : ''
  const footer = '<span class="form-error" id="formError" role="alert"></span>'+ button('取消','close') +
    '<button class="button primary" form="recordForm" type="submit">保存记录</button>'
  showDialog((item ? '编辑' : '新建') + labels[kind],
    evidencePrompt + `<form class="form-grid" id="recordForm">
    ${field('标题','title',b.title,{full:true,required:true,limit:140})}
    ${field('项目','project',b.project,{choices:Object.entries(projectNames)})}
    ${field('阶段','stage',b.stage,{choices:stages})}
    ${field('资料标记','category',b.category,{choices:categories})}
    ${formFields}${activity}
    ${field('本次更新说明','eventReason','',{type:'area',full:true,limit:1000,placeholder:'记录变化、复核结果或证据位置。'})}</form>`,footer)
  element('recordForm').addEventListener('submit',async event => {
    event.preventDefault()
    const form = event.currentTarget
    const {eventReason:reason,type='常规更新',...body} = Object.fromEntries(new FormData(form))
    const submit = dialog.querySelector('button[type=submit]')
    const error = element('formError')
    submit.disabled = true
    error.textContent = ''
    try {
      const {record} = await api(item ? '/'+item.id : '',{kind,revision:item?.revision,body,reason,type},item ? 'PUT' : 'POST')
      if (orgAtOpen !== selectedOrg) return
      state.records = [record,...state.records.filter(r => r.id !== record.id)]
      dialog.close()
      render()
      const hiddenByScope = (state.project && state.project !== record.body.project) ||
        (state.stage && state.stage !== record.body.stage) || (state.category && state.category !== record.body.category)
      notify(hiddenByScope ? '已保存。清除筛选即可查看。' : '已保存，变更已记录。')
    } catch (saveError) {
      error.textContent = saveError.message
    } finally {
      submit.disabled = false
    }
  })
}
function openDetail(item) {
  const {id,body:b} = item
  showDialog(b.title,`<div class="stacked"><div class="tags">${taskTags(b)}${pill(b.stage)}${statusPill(b.status)}${riskPills(b)}</div>
    <dl class="detail-list">${dataFields(b,Object.keys(fields.tasks).filter(x => x !== 'status'),fields.tasks)}</dl></div>`,
    button('复用任务','duplicate',id,'','copy')+button('查看历史','history',id,'','history')+button('更新任务','edit',id,'primary'))
}
function historyValues(event,kind) {
  const keyLabels = {title:'标题',project:'项目',stage:'阶段',category:'资料标记',...fields[kind],misses:'连续未交付次数',changes:'变更次数'}
  const before = event.before ?? {}
  const after = event.after ?? {}
  const display = (key,value) => {
    if (key === 'project') return projectNames[value] ?? '未记录'
    if (key === 'meeting') return state.records.find(r => r.id === value)?.body.title ?? '未记录'
    return value === '' || value == null ? '未记录' : value
  }
  const keys = Object.keys(keyLabels).filter(key => (before[key] ?? '') !== (after[key] ?? ''))
  if (!keys.length) return ''
  return '<details><summary>'+ (event.before ? '查看变更前后' : '查看创建时的记录') +'</summary><dl class="detail-list">'+ keys.map(key =>
    '<div class="full"><dt>'+ esc(keyLabels[key]) +'</dt><dd>'+ (event.before ? '修改前 '+ esc(display(key,before[key])) + '\n修改后 ' : '') + esc(display(key,after[key])) +'</dd></div>'
  ).join('') +'</dl></details>'
}
async function openHistory(item) {
  const {id,kind,body:b} = item
  showDialog('历史记录',`<div class="stacked"><h3>${esc(b.title)}</h3><div class="tags">${taskTags(b)}${riskPills(b)}</div>
    <div id="historyResults"><p class="loading">正在读取变更…</p></div></div>`,
    kind === 'tasks' ? button('返回任务','detail',id) : button('关闭','close'))
  const target = element('historyResults')
  try {
    const {events} = await api('/'+id+'/history')
    target.innerHTML = events.length ? '<div class="timeline">'+ events.map(event => `<article>
      <div class="record-heading"><strong>${esc(event.type)}</strong><small class="muted">${esc(dateTime(event.at))}</small></div>
      ${event.actor ? '<p class="muted">操作人 '+ esc(event.actor.name) +'</p>' : ''}
      ${event.reason ? '<p>'+ esc(event.reason) +'</p>' : ''}
      ${event.diff.length ? '<p class="muted">'+ esc(event.diff.join('、')) +'</p>' : ''}
      ${historyValues(event,kind)}</article>`).join('') +'</div>' : empty('没有变更记录。')
  } catch (error) { target.innerHTML = empty(error.message) }
}
const templateDialog = () => showDialog('使用任务模板','<div class="template-list">'+ templates.map((t,i) =>
  '<button type="button" data-action="applyTemplate" data-value="'+ i +'"><strong>'+ esc(t.title) +'</strong><span>'+ esc(projectNames[t.project]+' · '+t.stage+' · '+t.deliverable) +'</span></button>'
).join('') +'</div>')
function meetingAction(record) {
  const b = record.body
  openEditor('tasks',null,{title:b.title+' · 会后行动',project:b.project,stage:b.stage,meeting:record.id,
    conclusion:b.conclusion,next:b.actions,category:b.category === '示例数据' ? '示例数据' : '待验证问题'})
}
function showGate(content) {
  element('workbenchLayout').hidden = true
  element('accountGate').hidden = false
  element('accountGate').innerHTML = '<div class="panel stacked account-panel">'+content+'</div>'
}
function showSessionError(error) {
  showGate(pageTitle('工作台连接失败',error.message)+button('重试','retrySession','','primary'))
}
function showSignIn(mode='login') {
  const registering = mode === 'register'
  const recovering = mode === 'recover'
  const title = registering ? '创建账号' : recovering ? '使用恢复码重设密码' : '登录合伙人工作台'
  showGate(pageTitle(title,'协作 · 交付 · 商业化')+`
    <form id="accountForm" class="account-form" method="post">
      <label>邮箱或手机号<input name="identifier" required autocomplete="username" maxlength="254"></label>
      ${registering ? '<label>显示名称<input name="displayName" required autocomplete="nickname" maxlength="60"></label>' : ''}
      ${recovering ? '<label>恢复码<input name="recoveryCode" required autocomplete="off" maxlength="43" spellcheck="false"></label>' : ''}
      <label>${recovering ? '新密码' : '密码'}<input type="password" name="password" required minlength="4" maxlength="128"
        autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></label>
      ${registering ? '<p class="muted">密码至少 4 个字符。邮箱和手机号作为登录名使用。</p>' : ''}
      <p class="form-error" role="alert"></p>
      <button class="button primary" type="submit">${registering ? '创建账号' : recovering ? '重设密码' : '登录'}</button>
    </form><div class="actions">${mode === 'login'
      ? button('注册账号','authMode','register','text') + button('忘记密码','authMode','recover','text')
      : button('返回登录','authMode','login','text')}</div>`)
  element('accountForm').addEventListener('submit',async event => {
    event.preventDefault()
    const form = event.currentTarget
    const submit = form.querySelector('button[type=submit]')
    const error = form.querySelector('.form-error')
    submit.disabled = true
    error.textContent = ''
    try {
      const session = await requestJson('/api/auth/'+mode,Object.fromEntries(new FormData(form)),'POST')
      if (session.recoveryCode) {
        showGate(pageTitle('保存账号恢复码','请将恢复码存到安全的位置。忘记密码时可用它重设，恢复码只显示这一次。') +
          codeField(session.recoveryCode)+button('已保存，进入工作台','enterWorkbench','','primary'))
        element('accountGate').querySelector('[data-action="enterWorkbench"]').addEventListener('click',() => activateSession(session),{once:true})
      } else activateSession(session)
    } catch (failure) {
      error.textContent = failure.message
    } finally {
      submit.disabled = false
    }
  })
}
function codeField(code) {
  return '<div class="code-field"><input id="shareCode" type="text" readonly aria-label="代码" value="'+esc(code)+'">'+
    button('复制代码','copyCode')+'</div>'
}
async function bootstrapSession() {
  activateSession(await requestJson('/api/session'))
}
function activateSession(session, preferred) {
  account = session.account
  organizations = session.organizations
  selectedOrg = ''
  state.records = []
  loadRevision++
  if (!account) {
    element('signOut').hidden = true
    if (dialog.open) dialog.close()
    showSignIn()
    return
  }
  const key = 'bread-organization:' + account.id
  const last = localStorage.getItem(key)
  const next = organizations.find(org => org.id === preferred) ??
    organizations.find(org => org.id === last) ?? organizations[0]
  element('accountGate').hidden = true
  element('accountGate').replaceChildren()
  element('workbenchLayout').hidden = false
  element('signOut').hidden = false
  selectOrganization(next?.id ?? '')
}
function selectOrganization(id) {
  if (dialog.open) dialog.close()
  selectedOrg = organizations.some(org => org.id === id) ? id : ''
  if (account && selectedOrg) localStorage.setItem('bread-organization:'+account.id, selectedOrg)
  Object.assign(state,{ view:'home', records:[], project:'', stage:'', category:'', status:'', risk:false, search:'' })
  refreshData()
}
function renderOrgControls() {
  const target = element('organizations')
  target.hidden = !account
  const org = organizations.find(item => item.id === selectedOrg)
  element('workspaceTitle').textContent = org?.name ?? '企业工作台'
  element('brandTitle').textContent = account?.displayName || '合伙人工作台'
  element('brandSubtitle').textContent = '协作 · 交付 · 商业化'
  element('brandOrg').textContent = org?.name ?? ''
  element('brandOrg').hidden = !org
  target.innerHTML = account ? '<div class="org-controls"><label>当前企业<select id="orgPicker">'+
    selectOptions(organizations.length ? organizations.map(item => [item.id,item.name]) : [['','尚未加入企业']],selectedOrg) +
    '</select></label><div class="actions">'+button('创建企业','createOrg')+button('加入企业','joinOrg')+
    (org ? button('企业成员','viewMembers')+button('刷新记录','refresh','','text') : '')+
    '</div><span class="muted account-label">合伙人工作台</span></div>' : ''
}
function organizationForm(join) {
  const title = join ? '加入企业' : '创建企业'
  const control = join ? field('邀请代码','code','',{ required:true, full:true, limit:43 }) :
    field('企业名称','name','',{ required:true, full:true, limit:80 })
  showDialog(title,'<form id="organizationForm" class="form-grid">'+control+'</form>',
    '<span class="form-error" id="orgFormError" role="alert"></span>'+button('取消','close')+
    '<button class="button primary" type="submit" form="organizationForm">'+title+'</button>')
  element('organizationForm').addEventListener('submit',async event => {
    event.preventDefault()
    const submit = dialog.querySelector('button[type=submit]')
    const error = element('orgFormError')
    submit.disabled = true
    error.textContent = ''
    try {
      const input = Object.fromEntries(new FormData(event.currentTarget))
      if (join) input.code = input.code.trim()
      const result = await requestJson('/api/organizations'+(join ? '/join' : ''),input,'POST')
      activateSession(result,result.selected)
      notify(join ? '已加入企业。' : '企业已创建。')
    } catch (failure) {
      error.textContent = failure.message
    } finally {
      submit.disabled = false
    }
  })
}
async function openMembers() {
  const org = organizations.find(item => item.id === selectedOrg)
  if (!org) return
  const owner = org.role === 'owner'
  showDialog('企业成员','<div class="stacked"><h3>'+esc(org.name)+'</h3><p class="muted">企业标识 '+esc(org.id)+
    '</p><div id="memberResults"><p class="loading">正在读取成员…</p></div></div>',
    owner ? button('生成邀请代码','inviteMember','','primary') : button('关闭','close'))
  const target = element('memberResults')
  try {
    const {members} = await requestJson('/api/organizations/'+org.id+'/members')
    target.innerHTML = '<ul class="member-list">'+members.map(member => '<li><span>'+esc(member.displayName)+
      ' '+pill(member.role === 'owner' ? '创建者' : '成员')+'</span>'+
      (owner && member.role !== 'owner' ? button('移除成员','confirmRemove',member.id,'text') : '')+'</li>').join('')+'</ul>'
  } catch (error) { target.innerHTML = empty(error.message) }
}
async function createInvite() {
  const org = selectedOrg
  const trigger = dialog.querySelector('[data-action="inviteMember"]')
  if (!trigger) return
  trigger.disabled = true
  try {
    const {code,expires} = await requestJson('/api/organizations/'+org+'/invites',{},'POST')
    if (selectedOrg !== org || !dialog.open || !trigger.isConnected) return
    showDialog('邀请企业成员','<div class="stacked"><p>把代码发给合伙人，请对方登录后选择「加入企业」。'+
      '代码仅限一人使用，有效期至 '+esc(dateTime(expires))+'。</p>'+codeField(code)+'</div>',
      button('返回成员','viewMembers'))
  } catch (error) { notify(error.message) }
  finally { trigger.disabled = false }
}
function runAccountAction(action,value) {
  switch (action) {
    case 'retrySession': bootstrapSession().catch(showSessionError); return true
    case 'authMode': showSignIn(value); return true
    case 'createOrg': organizationForm(false); return true
    case 'joinOrg': organizationForm(true); return true
    case 'viewMembers': openMembers(); return true
    case 'inviteMember': createInvite(); return true
    case 'copyCode': {
      const input = element('shareCode')
      input.focus()
      input.select()
      if (navigator.clipboard) navigator.clipboard.writeText(input.value)
        .then(() => notify('已复制。'),() => notify('代码已选中，可手动复制。'))
      return true
    }
    case 'confirmRemove':
      showDialog('移除成员','<p>确认后，此成员将失去对当前企业工作台的访问权限。</p>',
        button('取消','viewMembers')+button('确认移除','removeMember',value,'primary'))
      return true
    case 'removeMember':
      requestJson('/api/organizations/'+selectedOrg+'/members',{accountId:value},'DELETE')
        .then(() => { notify('成员已移除。'); openMembers() },error => notify(error.message))
      return true
    case 'logout':
      requestJson('/api/auth/logout',{},'POST').then(() => activateSession({account:null,organizations:[]}),
        error => { if (error.status === 401) bootstrapSession().catch(showSessionError); else notify(error.message) })
      return true
    default: return false
  }
}
function runAction(action,value) {
  if (action === 'navigate') { selectView(value); return }
  if (action === 'refresh') { refreshData(); return }
  if (action === 'close') { dialog.close(); return }
  if (selfHosted && runAccountAction(action,value)) return
  if (action === 'reset') {
    state.project = state.stage = state.category = ''
    render()
    return
  }
  if (!state.ready) return
  const item = state.records.find(r => r.id === value)
  switch (action) {
    case 'project': openProject(value); break
    case 'metric':
      state.risk = value === 'risk'
      state.status = statuses.includes(value) ? value : ''
      state.taskMode = 'list'
      state.search = ''
      selectView('tasks')
      break
    case 'toggleMode':
      state.taskMode = state.taskMode === 'list' ? 'board' : 'list'
      render()
      break
    case 'new': openEditor(value); break
    case 'detail': if (item) openDetail(item); break
    case 'edit': if (item) openEditor(item.kind,item); break
    case 'history': if (item) openHistory(item); break
    case 'meetingAction': if (item) meetingAction(item); break
    case 'duplicate':
      if (item) {
        const {title,project,stage,goal,dependencies,deliverable,acceptance,category} = item.body
        openEditor('tasks',null,{title:title + '（复用）',project,stage,goal,dependencies,deliverable,acceptance,
          category:category === '示例数据' ? category : '待验证问题'})
      }
      break
    case 'templates': templateDialog(); break
    case 'applyTemplate': openEditor('tasks',null,templates[Number(value)]); break
  }
}
document.addEventListener('click',event => {
  const target = event.target.closest('[data-action]')
  if (target) runAction(target.dataset.action,target.dataset.value)
})
element('quickAdd').addEventListener('click',() => openEditor('tasks'))
document.addEventListener('change',event => {
  const target = event.target
  if (target.id === 'orgPicker') { selectOrganization(target.value); return }
  if (target.dataset.filter) {
    state[target.dataset.filter] = target.value
    render()
    document.querySelector('[data-filter="'+ target.dataset.filter +'"]').focus()
  }
  if (target.dataset.taskFilter === 'risk' || target.dataset.taskFilter === 'status') {
    state[target.dataset.taskFilter] = target.type === 'checkbox' ? target.checked : target.value
    element('taskResults').innerHTML = taskResults()
  }
})
document.addEventListener('input',event => {
  if (event.target.dataset.taskFilter !== 'search') return
  state.search = event.target.value
  element('taskResults').innerHTML = taskResults()
})
document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon) })
if (selfHosted) {
  element('workbenchLayout').hidden = true
  element('accountGate').hidden = false
  element('accountGate').innerHTML = '<p class="loading">正在读取账号…</p>'
  bootstrapSession().catch(showSessionError)
} else {
  refreshData()
}
