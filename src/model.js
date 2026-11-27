export const stages = ['发现验证','方案对接','试点交付','商业化']
export const categories = ['已知事实','待验证问题','市场推测','示例数据']
export const statuses = ['待启动','进行中','待验收','已完成','阻塞']
export const projectNames = { robot:'具身项目', camera:'AI 摄影项目', shared:'跨项目' }
export const changeTypes = ['常规更新','确认未交付','确认交付']
export const fields = {
  tasks:{
    owner:'负责人', due:'截止时间', status:'当前状态', goal:'目标', dependencies:'依赖',
    deliverable:'交付物', acceptance:'验收标准', blocked:'阻塞原因', next:'下一步',
    conclusion:'会议结论', meeting:'关联会议'
  },
  notes:{ dimension:'议题', detail:'记录内容', evidence:'来源或证据', next:'下一步', owner:'负责人' },
  contributions:{
    owner:'贡献人', role:'职责', output:'实际交付或贡献', evidence:'证据或链接',
    impact:'可验证影响', accepted:'确认状态', verifier:'验收人', due:'记录日期'
  },
  meetings:{
    due:'会议日期', time:'时间（北京时间）', owner:'召集人', status:'会议状态', agenda:'议程',
    prep:'会前材料', conclusion:'会议结论', actions:'会后行动'
  },
  decisions:{
    due:'评审日期', owner:'决策负责人', gate:'阶段决定', mode:'协作方式',
    criteria:'验收标准', evidence:'证据与缺口', reason:'决策依据', next:'复审条件与行动', review:'复审日期'
  }
}

export const stageGuides = {
  '发现验证':['确认场景和需求','记录目标使用者、场景与现有做法，取得可追溯的访谈或观察记录。','具身：确认操作对象、环境、采购方和试点痛点。','摄影：围绕一个年轻用户高频场景，记录拍摄失败点和复拍意愿。'],
  '方案对接':['确认交付边界','明确输入、输出、约束、资源和双方验收人，演示覆盖承诺范围。','具身：对齐机器人平台、任务路径、异常状态与接口。','摄影：明确构图评分和拍前指导的触发条件、延迟测量与反馈。'],
  '试点交付':['用实测完成验收','按约定样本和测试方法记录结果、异常、复测与责任人。','具身：交付测试日志、可复现演示和异常处理记录。','摄影：验证建议执行率、拍摄结果和次日复用。'],
  '商业化':['验证付费与复购','记录决策人、价格意愿、成本、交付周期和后续承诺。','具身：明确试点报价、部署与维护边界。','摄影：验证小红书获客到首次出片及付费意向。']
}

export const templates = [
  {title:'客户场景访谈',project:'robot',stage:'发现验证',goal:'确认实际需求、决策人和可进入的试点场景。',deliverable:'访谈纪要、场景需求说明及待确认项',acceptance:'记录用户原话、操作环境、现有流程、决策人与下一次确认时间。'},
  {title:'技术对接通用交付包',project:'shared',stage:'方案对接',goal:'把技术能力与约束交给产品和商业化负责人复核。',deliverable:'需求说明、演示、接口或交接说明、测试结果',acceptance:'有版本及运行条件，说明输入输出、可支持边界、异常和复测方式。'},
  {title:'试点复测与验收',project:'robot',stage:'试点交付',goal:'按双方口径复测并确认交付。',deliverable:'测试记录、异常列表、验收结论',acceptance:'双方确认样本、阈值、实际结果和遗留问题的负责人。'},
  {title:'拍前指导体验验证',project:'camera',stage:'试点交付',goal:'验证建议是否被理解、执行并改善拍摄结果。',deliverable:'测试脚本、匿名样本、执行率和复用记录',acceptance:'记录建议触发、执行与结果的分母和样本来源，保留用户原话。'},
  {title:'小红书获客与付费验证',project:'camera',stage:'商业化',goal:'验证内容到首次出片和早期付费意愿。',deliverable:'内容实验、漏斗记录及付费访谈纪要',acceptance:'区分曝光、到达、首次出片和付费意愿，保留各阶段样本与来源。'}
]

const sample = (id, kind, body, updates=[]) =>
  ({id,kind,body:{category:'示例数据',...body},updates})

export const seeds = [
  sample('demo-robot-brief','tasks',{title:'整理场景与客户访谈提纲',project:'robot',stage:'发现验证',owner:'商业化负责人（示例）',due:'2026-12-01',status:'进行中',goal:'确认一个可进入试点的具身场景。',dependencies:'可访谈对象和现场资料',deliverable:'一页场景说明及访谈纪要',acceptance:'写明操作对象、工作环境、现有流程、采购或使用决策人。',next:'约场景负责人核对优先任务。',misses:0,changes:0}),
  sample('demo-robot-handoff','tasks',{title:'提交技术对接交付包',project:'robot',stage:'方案对接',owner:'技术负责人（示例）',due:'2026-12-03',status:'阻塞',goal:'让产品和商业化侧能确认可对外承诺的能力范围。',dependencies:'场景需求表、可复测的演示环境',deliverable:'需求说明、版本化演示、输入输出约束、测试日志',acceptance:'说明支持范围、运行条件和失败场景，附可重现步骤。',blocked:'演示运行条件与异常日志待补齐。',next:'先明确演示可运行的最小环境并约复核。',conclusion:'示例记录：先提交单场景演示，再补异常日志。',meeting:'demo-meeting',misses:2,changes:2},[
    {type:'确认未交付',reason:'首次复核时，演示运行条件待补。',at:'2026-11-24T05:00:00Z',before:{status:'进行中',due:'2026-11-24',misses:0,changes:0},after:{status:'阻塞',due:'2026-11-26',misses:1,changes:1},diff:['当前状态','截止时间']},
    {type:'确认未交付',reason:'第二次复核时，测试日志仍待补。',at:'2026-11-26T05:00:00Z',before:{status:'阻塞',due:'2026-11-26',misses:1,changes:1},after:{status:'阻塞',due:'2026-12-03',misses:2,changes:2},diff:['截止时间']}
  ]),
  sample('demo-camera-score','tasks',{title:'对齐实时构图评分验收口径',project:'camera',stage:'方案对接',owner:'产品负责人（示例）',due:'2026-12-02',status:'待验收',goal:'让技术与产品对失败样本有共同口径。',dependencies:'构图评分原型和匿名拍摄样本',deliverable:'演示及正反例评审表',acceptance:'明确触发、评分变化、延迟记录方法和典型失败类别。',next:'约技术和产品各自复核同一组样本。',misses:0,changes:0}),
  sample('demo-camera-users','tasks',{title:'访谈年轻用户的高频拍摄场景',project:'camera',stage:'发现验证',owner:'用户研究负责人（示例）',due:'2026-12-04',status:'待启动',goal:'确定一个愿意重复使用拍前指导的场景。',deliverable:'访谈纪要与场景优先级',acceptance:'标记样本来源、使用频率、拍失败的原因和现有替代。',next:'准备同一份半结构访谈提纲。',misses:0,changes:0}),
  sample('demo-camera-guidance','tasks',{title:'验证 AI 拍前指导的建议执行率',project:'camera',stage:'试点交付',owner:'产品负责人（示例）',due:'2026-12-08',status:'待启动',goal:'确认用户能否照做，以及成片是否改善。',dependencies:'高频场景选择、引导原型',deliverable:'建议触发、执行、出片及次日复用记录',acceptance:'能回看每个样本的建议、执行和成片反馈。',next:'对齐实验脚本。',misses:0,changes:0}),
  sample('demo-camera-channel','tasks',{title:'设计小红书获客与早期付费实验',project:'camera',stage:'商业化',owner:'商业化负责人（示例）',due:'2026-12-11',status:'待启动',goal:'验证内容触达、首次出片与付费意向。',dependencies:'样片、招募文案与归因口径',deliverable:'笔记素材、漏斗记录和付费访谈提纲',acceptance:'分开记录曝光、到达、首次出片和付费意向。',next:'选择一个场景制作同题材样片。',misses:0,changes:0}),
  sample('demo-contrib-market','contributions',{title:'客户对接与场景梳理',project:'robot',stage:'发现验证',owner:'商业化负责人（示例）',role:'澄清客户需求、约访并记录确认人',output:'访谈提纲与场景摘要',evidence:'示例：场景卡 v0.1，待附真实链接',impact:'形成可供技术复核的场景输入',accepted:'待确认',verifier:'产品负责人（示例）',due:'2026-11-27'}),
  sample('demo-contrib-tech','contributions',{title:'构图评分样本与原型演示',project:'camera',stage:'方案对接',owner:'技术负责人（示例）',role:'演示能力边界、提交测试结果',output:'计划交付原型录屏和失败样本汇总',evidence:'示例：计划中的评审材料',impact:'供产品确认进入试点前的验收问题',accepted:'待确认',verifier:'产品负责人（示例）',due:'2026-11-27'}),
  sample('demo-tech-note','notes',{title:'演示环境能覆盖哪些动作？',project:'robot',stage:'方案对接',dimension:'技术成熟度',detail:'示例：待核对支持的设备、动作、运行时延和异常恢复。',next:'提交可复现演示与测试日志。',owner:'技术负责人（示例）'}),
  sample('demo-market-note','notes',{title:'拍前指导是否有复用场景？',project:'camera',stage:'发现验证',dimension:'市场需求',detail:'示例：用户可能在约拍、探店或旅行时有较强指导需求。',next:'按场景访谈并记录使用频次。',owner:'产品负责人（示例）'}),
  sample('demo-meeting','meetings',{title:'交付与商业化对齐会',project:'shared',stage:'方案对接',owner:'项目负责人（示例）',due:'2026-12-01',time:'14:00',status:'拟议',agenda:'核对具身最小交付包及客户验证入口\n对齐摄影构图评分和拍前指导的试点标准\n确认有争议的交付项、每项负责人及检查点',prep:'技术侧：演示、运行条件、接口或测试结果\n产品侧：需求和验收草案\n商业化侧：客户问题、试点要求与沟通纪要',conclusion:'待会后填写。',actions:'确定具身演示复核时间。\n确认摄影用户样本与实验执行人。'}),
  sample('demo-decision','decisions',{title:'具身项目最小试点评审',project:'robot',stage:'方案对接',due:'2026-12-03',owner:'项目负责人（示例）',gate:'待评审',mode:'待评审',criteria:'技术演示可重复，客户确认使用场景，双方接受试点边界。',evidence:'示例：演示运行条件与异常日志待补。',reason:'等证据齐后确认。',next:'携测试日志和场景纪要复审。',review:'2026-12-08'})
]
