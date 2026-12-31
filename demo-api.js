const date = () => new Date().toISOString()
const actor = { userId: 'review-user', name: '演示管理员', permissions: [] }
const runtime = { runtimeMode: 'ALONE', zzMode: 'local', deployMode: 'COMPOSE' }

function role(id, name, description, category) {
  return { id, name, description, category, prompt: description, status: 'active',
    createdAt: date(), creatorId: actor.userId, creatorName: actor.name,
    image: '', isMine: true, isPublic: false, isFavorite: false, favoriteCount: 0, maxEmployees: 1,
    skills: [], mcpModules: [], gitRepos: [], envVars: [], ...runtime }
}

function task(id, selectedRole, prompt, status = 'completed') {
  return { id, taskNo: id, roleId: selectedRole.id, roleName: selectedRole.name, prompt, status,
    creator: actor.name, modelId: 'local-review', selectedModel: 'local-review', createdAt: date(),
    image: '', ...runtime,
    report: { summary: '浏览器演示记录：已保存任务要求和岗位配置。此条记录未调用模型或执行器。', completion: 100, duration: '0s', tokens: 0, artifacts: [] } }
}

function createDemoState() {
  const roles = [
    role('1', '运营周报助理', '梳理本周进展、关键指标与下周安排', 'research'),
    role('2', '项目协作助理', '提取会议决议、责任人和截止时间', 'default'),
    role('3', '服务质量助理', '整理服务工单和改进措施', 'research'),
  ]
  const tasks = [
    task('DEMO-1003', roles[0], '整理交付运营周报，标出延期风险'),
    task('DEMO-1002', roles[1], '把例会记录整理成责任清单', 'pending_auth'),
    task('DEMO-1001', roles[2], '汇总服务工单并记录改进项'),
  ]
  return {
    signedIn: false, roles, tasks,
    approvals: [{
      id: 'DEMO-APPROVAL-01', taskNo: 'DEMO-1002', taskTitle: '例会纪要交付',
      action: '确认示例纪要的交付范围', description: '演示：确认纪要可以提交至项目组。',
      riskLevel: 'low', status: 'pending', decision: null, comment: null,
      creatorName: actor.name, createdAt: date(), expiredAt: '2035-01-01T09:00:00', decidedAt: null,
    }],
    skills: [
      { id: 'weekly-report', name: 'weekly-report', displayName: '运营周报', description: '整理交付状态与运营指标', status: 'active', branchName: 'main', latestCommit: 'demo', files: [{ path: 'SKILL.md', type: 'file' }] },
      { id: 'meeting-notes', name: 'meeting-notes', displayName: '会议纪要', description: '输出决议与责任清单', status: 'active', branchName: 'main', latestCommit: 'demo', files: [{ path: 'SKILL.md', type: 'file' }] },
    ],
    mcp: [
      { id: 'doc-review', name: '文档目录（示例）', description: '示例项目的资料索引', type: 'sse', url: '', status: 'active', isPublic: true, tools: [] },
    ],
    cron: [{ id: '1', name: '项目周报提醒', roleId: '1', roleName: roles[0].name, status: 'paused',
      cronExpression: '0 9 * * 1', cronExpr: '0 9 * * 1', prompt: '整理项目周报', enabled: false, createdAt: date() }],
    policies: [], folders: [], soul: '',
  }
}

const ok = (data, persist = false) => ({ response: Response.json({ code: 0, msg: '成功', data }), persist })
const fail = (status = 409, msg = '此操作需要正式平台服务。') =>
  ({ response: Response.json({ code: status * 100, msg, data: null }, { status }) })
const field = (value, cap = 12000) => typeof value === 'string' ? value.trim().slice(0, cap) : ''
const id = () => crypto.randomUUID()
const page = (items, q) => {
  const page = Math.max(1, Number(q.get('page')) || 1)
  const pageSize = Math.min(250, Math.max(1, Number(q.get('pageSize')) || 20))
  return { items: items.slice((page - 1) * pageSize, page * pageSize),
    pagination: { page, pageSize, total: items.length, totalPages: Math.ceil(items.length / pageSize) } }
}

function demoApi(url, method, body, state) {
  const route = url.pathname.slice('/api/v1/'.length)
  const keys = route.split('/').map(decodeURIComponent)
  const [section, ident, operation] = keys
  const get = method === 'GET'
  const post = method === 'POST'
  const q = url.searchParams

  if (route === 'auth/login' && post) {
    state.signedIn = true
    return ok({}, true)
  }
  if (route === 'auth/logout' && post) {
    state.signedIn = false
    return ok({}, true)
  }
  if (route === 'auth/me') return state.signedIn ? ok(actor) : fail(401, '请进入演示工作台。')
  if (route === 'models') return ok([{ id: 'local-review', name: '浏览器演示模型', status: 'active' }])
  if (!state.signedIn) return fail(401, '请进入演示工作台。')

  if (route === 'roles/hot' && get) return ok(state.roles.slice(0, 4))
  if (section === 'roles') {
    if (!ident && get) {
      const search = (q.get('query') || '').toLowerCase()
      return ok(page(state.roles.filter(item => (!search || item.name.toLowerCase().includes(search)) &&
        (q.get('scope') !== 'favorite' || item.isFavorite)), q))
    }
    if (!ident && post) {
      const name = field(body.name, 128)
      if (!name) return fail(400, '请输入岗位名称。')
      const item = role(String(Date.now()), name, field(body.description, 1000), field(body.category, 32) || 'default')
      item.prompt = field(body.prompt) || item.description
      state.roles.unshift(item)
      return ok({ id: item.id }, true)
    }
    const item = state.roles.find(role => role.id === ident)
    if (!item) return fail(404, '岗位不存在。')
    if (get && !operation) return ok(item)
    if (operation === 'favorite' && post) {
      item.isFavorite = Boolean(body.favorite ?? !item.isFavorite)
      item.favoriteCount = Number(item.isFavorite)
      return ok({ isFavorite: item.isFavorite, favoriteCount: item.favoriteCount }, true)
    }
    if (!operation && method === 'PUT') {
      for (const key of ['name', 'description', 'prompt', 'category']) {
        if (typeof body[key] === 'string') item[key] = field(body[key], key === 'name' ? 128 : 12000)
      }
      if (typeof body.isPublic === 'boolean') item.isPublic = body.isPublic
      return ok(item, true)
    }
    if (!operation && method === 'DELETE') {
      state.roles = state.roles.filter(role => role.id !== ident)
      return ok({}, true)
    }
    if (get) return ok(page([], q))
  }

  if (section === 'tasks' || (section === 'public' && ident === 'tasks')) {
    const taskId = section === 'public' ? operation : ident
    if (get && !taskId) {
      const status = q.get('status')?.toLowerCase()
      const roleId = q.get('roleId')
      return ok(page(state.tasks.filter(row => (!status || status === 'all' || row.status === status) &&
        (!roleId || row.roleId === roleId)), q))
    }
    if (!taskId && post) {
      const selected = state.roles.find(item => item.id === String(body.roleId))
      if (!selected || !field(body.prompt)) return fail(400, '请填写任务要求并选择岗位。')
      const item = task('DEMO-' + id().slice(0, 8), selected, field(body.prompt))
      state.tasks.unshift(item)
      return ok({ taskId: item.id, status: item.status }, true)
    }
    const item = state.tasks.find(task => task.id === taskId)
    if (!item) return fail(404, '任务不存在。')
    if (get) return ok(operation === 'logs' ? [] : item)
    if (['terminate', 'abort'].includes(operation) && post && ['pending', 'running'].includes(item.status)) {
      item.status = 'aborted'
      return ok({ taskId, status: item.status }, true)
    }
    return fail(409, '此演示任务没有正在执行的进程。')
  }

  if (route === 'approvals/stats') {
    const totals = { pending: 0, approved: 0, rejected: 0, expired: 0, total: state.approvals.length }
    for (const row of state.approvals) totals[row.status]++
    return ok(totals)
  }
  if (section === 'approvals') {
    if (!ident && get) {
      const status = q.get('status')
      return ok(page(state.approvals.filter(item => !status || item.status === status), q))
    }
    const row = state.approvals.find(item => item.id === ident)
    if (!row) return fail(404, '审批不存在。')
    if (operation === 'decision' && post) {
      if (!['approved', 'rejected'].includes(body.decision)) return fail(400, '请选择有效的审批结果。')
      if (row.status === body.decision) return ok(row)
      if (row.status !== 'pending') return fail(409, '审批已处理。')
      row.status = row.decision = body.decision
      row.comment = field(body.comment, 500)
      row.decidedAt = date()
      row.operatorName = actor.name
      const related = state.tasks.find(task => task.id === row.taskNo)
      if (related) related.status = body.decision === 'approved' ? 'completed' : 'aborted'
      return ok(row, true)
    }
  }

  if (route === 'users/me/soul') {
    if (get) return ok({ content: state.soul, updatedAt: date() })
    if (method === 'PUT') {
      state.soul = field(body.content)
      return ok({ content: state.soul, updatedAt: date() }, true)
    }
  }
  if (section === 'skills' && get) {
    if (!ident || ident === 'available') return ok(page(state.skills, q))
    const item = state.skills.find(skill => skill.name === ident)
    if (!item) return fail(404, '技能不存在。')
    if (operation === 'files') return ok({ content: '# ' + item.displayName + '\n\n' + item.description, commitId: 'demo', lastModified: date() })
    if (operation === 'history') return ok([])
    return ok(item)
  }
  if (section === 'mcp-servers' && get) {
    if (!ident || ident === 'available') return ok(page(state.mcp, q))
    return ok([])
  }
  if (section === 'mcp-user-configs' && get) return ok([])
  if (section === 'cron-jobs' && get) {
    if (!ident) return ok(page(state.cron, q))
    if (operation === 'runs') return ok(page([], q))
    return ok(state.cron.find(item => item.id === ident) || null)
  }
  if (section === 'k8s-monitor' && get) {
    if (ident === 'access-check') return ok(false)
  }
  if (route === 'security/policies' && get) return ok(state.policies)
  if (section === 'files' && get) return ok(ident === 'mention' ? [] : { items: [], nodes: [], total: 0, pagination: page([], q).pagination })
  if ((section === 'build-records' || route === 'auth/gitlab/users') && get) return ok([])
  return fail()
}
