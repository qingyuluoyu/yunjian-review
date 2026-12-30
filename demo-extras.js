const filesSample = '# 项目交付周报\n\n交付完成 3 项，需协作 1 项。\n\n## 待跟进\n- 向项目组确认试点验收时间。\n'
const names = {
  task: { taskNo: '任务编号', roleName: '岗位名称', prompt: '任务要求', status: '任务状态', createdAt: '创建时间' },
  role: { id: '岗位编号', name: '岗位名称', description: '岗位说明', status: '岗位状态' },
}
const simulatedText = '浏览器演示数据，未连接外部服务。'

function ensureDemoExamples(state) {
  if (state.examplesRevision === 2) return false
  state.examplesRevision = 2
  state.files ??= [
    makeFile('review-weekly', '项目交付周报.md', filesSample),
    makeFile('review-actions', '会议行动清单.csv', '事项,状态\n确认试点时间,待办\n整理交付记录,已完成\n', 'USER', '', 'review-folder'),
  ]
  if (!state.folders.length) state.folders.push(makeNode('review-folder', '项目资料', 'DIR', 'USER', '', null))
  if (!state.policies.length) state.policies.push({ id: 101, name: '文档共享审批示例', type: 'custom', description: '外发共享前由项目负责人确认。', enabled: true,
    rules: [{ name: '共享范围需确认', type: 'command', enabled: true }] })
  state.cron = state.cron.map(row => ({
    jobName: row.name || '项目周报提醒', scheduleType: 'cron', cronExpr: '0 0 9 ? * MON', taskContent: row.prompt || '整理项目周报',
    timezone: 'Asia/Shanghai', totalRuns: 1, maxRetry: 0, notifyMode: 'none', ...row,
  }))
  state.cronRuns ??= [{ id: 1, cronJobId: 1, taskNo: 'DEMO-1003', status: 'COMPLETED', triggerType: 'MANUAL', createdAt: date(), startedAt: date(), finishedAt: date() }]
  state.skillContents ??= {}
  state.skillVersions ??= {}
  return true
}

function makeNode(nodeId, name, entryType, spaceType, workstationId, parentId) {
  return { nodeId, name, entryType, spaceType, workstationId, parentId, createdAt: date(), updatedAt: date() }
}

function makeFile(fileId, fileName, text, spaceType = 'USER', workstationId = '', parentId = null) {
  const fileType = fileName.split('.').at(-1).toLowerCase()
  return { ...makeNode(fileId, fileName, 'FILE', spaceType, workstationId, parentId), fileId, fileName, fileType,
    fileSize: new TextEncoder().encode(text).length, parseStatus: 'PARSED', memoryIndexStatus: 'NONE',
    contentType: 'text/plain; charset=utf-8', text }
}

const content = (value, headers) => ({ response: new Response(value, { headers }) })
const matching = (record, query) => record.spaceType === (query.get('spaceType') || 'USER') &&
  (record.spaceType === 'USER' || String(record.workstationId) === String(query.get('workstationId')))
const safeName = name => field(name, 140).replace(/[\\/]/g, '')
const safeCsv = value => {
  const s = String(value ?? '')
  const clean = /^[\s]*[=+@-]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? "'" + s : s
  return '"' + clean.replaceAll('"', '""') + '"'
}

async function demoExtras(url, method, body, state) {
  if (!state.signedIn) return
  const path = url.pathname.replace(/^\/api\/v1\//, '')
  const [area, key, action, name] = path.split('/').map(decodeURIComponent)
  const q = url.searchParams
  const get = method === 'GET'
  const post = method === 'POST'
  const put = method === 'PUT'
  const del = method === 'DELETE'

  if (area === 'files') {
    const file = state.files.find(row => row.fileId === key)
    const nodes = [...state.folders, ...state.files]
    const usable = nodes.filter(node => matching(node, q))
    const wireFile = ({ text, ...row }) => row
    if (!key && get) return ok(page(usable.filter(node => node.fileId).map(wireFile), q))
    if (key === 'tree' && get) return ok(usable.filter(node => node.parentId === (q.get('parentId') || null))
      .map(node => ({ ...wireFile(node), hasChildren: usable.some(child => child.parentId === node.nodeId) })))
    if (key === 'mention' && get) return ok(usable.filter(node => node.fileId &&
      node.name.includes(q.get('keyword') || '')).map(wireFile))
    if (key === 'folders' && post) {
      const folderName = safeName(body.name)
      if (!folderName) return fail(400, '请填写文件夹名称。')
      const row = makeNode(id(), folderName, 'DIR', body.spaceType || 'USER', body.workstationId || '', body.parentId || null)
      state.folders.push(row)
      return ok(row, true)
    }
    if (key === 'nodes') {
      const row = nodes.find(item => item.nodeId === action)
      if (!row) return fail(404, '文件或文件夹不存在。')
      if (name === 'rename' && put) {
        const next = safeName(body.name || body.newName)
        if (!next) return fail(400, '请填写新名称。')
        row.name = next
        if (row.fileId) row.fileName = next
        row.updatedAt = date()
        return ok(wireFile(row), true)
      }
      if (del) {
        if (nodes.some(node => node.parentId === row.nodeId)) return fail(409, '请先清空文件夹。')
        state.folders = state.folders.filter(node => node !== row)
        state.files = state.files.filter(node => node !== row)
        return ok(null, true)
      }
    }
    if (key === 'sync' && post) return ok({ scannedCount: state.files.length, syncedCount: 0, skippedCount: state.files.length })
    if (key === 'upload' && post) {
      const upload = body instanceof FormData ? body.get('file') : null
      if (!(upload instanceof File) || upload.size > 128000 || !/\.(md|txt|csv|json)$/i.test(upload.name)) {
        return fail(400, '评审版支持不超过 128 KB 的文本、Markdown、CSV 和 JSON 文件。')
      }
      const row = makeFile(id(), safeName(upload.name), await upload.text(), body.get('spaceType') || 'USER',
        body.get('workstationId') || '', body.get('parentId') || null)
      state.files.push(row)
      return ok(wireFile(row), true)
    }
    if (file && get) {
      if (action === 'download') return content(file.text, { 'Content-Type': file.contentType,
        'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.fileName.replace(/[!'()*]/g, '')) })
      return ok(wireFile(file))
    }
    if (file && ['copy', 'move'].includes(action) && post) {
      const target = makeFile(action === 'copy' ? id() : file.fileId, safeName(body.newName || file.fileName), file.text,
        body.targetSpaceType || file.spaceType, body.targetWorkstationId || '', body.targetParentId || null)
      if (action === 'move') state.files = state.files.filter(row => row !== file)
      state.files.push(target)
      return ok(wireFile(target), true)
    }
    if (file && del) {
      state.files = state.files.filter(row => row !== file)
      return ok(null, true)
    }
  }

  if (area === 'cron-jobs') {
    if (key === 'preview' && post) {
      const requested = field(body.cronExpr, 100).trim().split(/\s+/)
      const clock = new Date()
      let times
      if (body.scheduleType === 'at') {
        const once = new Date(body.runAt)
        if (!Number.isFinite(once.getTime()) || once <= clock) return fail(400, '请选择未来时间。')
        times = [once]
      } else if (body.scheduleType === 'every') {
        if (!(Number(body.intervalMs) > 0)) return fail(400, '请填写有效间隔。')
        times = [1, 2, 3].map(index => new Date(clock.getTime() + Number(body.intervalMs) * index))
      } else {
        const matches = (field, value) => field === '*' || field === '?' ||
          (/^\*\/\d+$/.test(field) ? value % Number(field.slice(2)) === 0 : field.split(',').includes(String(value)))
        const days = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 }
        const valid = /^(?:[?*]|\*\/\d+|\d+(?:,\d+)*)$/
        if (requested.length !== 6 || requested.slice(0, 5).some(item => !valid.test(item)) ||
          !(valid.test(requested[5]) || requested[5] in days)) {
          return fail(400, '浏览器预览支持常用六位表达式：固定值、通配符和步进。')
        }
        const oneMinute = 60000
        const from = Math.floor(clock.getTime() / oneMinute) * oneMinute + oneMinute
        times = []
        for (let i = 0; i <= 366 * 1440 && times.length < 3; i++) {
          const minute = from + i * oneMinute
          const value = new Date(minute + 8 * 3600000)
          const dow = requested[5] in days ? days[requested[5]] === value.getUTCDay() : matches(requested[5], value.getUTCDay())
          if (dow && matches(requested[1], value.getUTCMinutes()) && matches(requested[2], value.getUTCHours()) &&
              matches(requested[3], value.getUTCDate()) && matches(requested[4], value.getUTCMonth() + 1)) {
            const seconds = requested[0] === '*' ? 0 : Number(requested[0])
            if (seconds >= 0 && seconds <= 59) times.push(new Date(minute + seconds * 1000))
          }
        }
      }
      return ok({ nextFireTimes: times.filter(value => Number.isFinite(value.getTime())).map(value => value.toISOString()) })
    }
    if (!key && get) return ok(page(state.cron, q))
    const row = state.cron.find(row => String(row.id) === key)
    if (action === 'runs' && get && row) return ok(page(state.cronRuns.filter(run => String(run.cronJobId) === key), q))
    if (action === 'toggle' && put && row) {
      row.enabled = Boolean(body.enabled)
      return ok(row, true)
    }
    if (action === 'trigger' && post && row) {
      const role = state.roles.find(role => role.id === String(row.roleId))
      if (!role) return fail(404, '该岗位已不存在。')
      const demoTask = task('DEMO-' + id().slice(0, 8), role, row.taskContent)
      state.tasks.unshift(demoTask)
      const run = { id: Date.now(), cronJobId: row.id, taskNo: demoTask.id, status: 'COMPLETED', triggerType: 'MANUAL',
        startedAt: date(), finishedAt: date(), createdAt: date() }
      row.totalRuns += 1
      row.lastRunTime = run.finishedAt
      row.lastRunStatus = run.status
      state.cronRuns.unshift(run)
      return ok(run, true)
    }
    if ((!key && post) || (row && !action && put)) {
      const role = state.roles.find(role => role.id === String(body.roleId))
      if (!field(body.jobName, 100) || !role || !field(body.taskContent)) return fail(400, '请填好名称、岗位与任务内容。')
      const data = row || { id: Date.now(), totalRuns: 0, enabled: false, createdAt: date(), consecutiveFailures: 0 }
      Object.assign(data, { jobName: field(body.jobName, 100), roleId: role.id, roleName: role.name,
        scheduleType: field(body.scheduleType, 20), cronExpr: field(body.cronExpr, 100),
        intervalMs: Number(body.intervalMs) || undefined, runAt: field(body.runAt, 48),
        taskContent: field(body.taskContent), timezone: 'Asia/Shanghai', modelId: 'local-review', notifyMode: 'none',
        deleteAfterRun: Boolean(body.deleteAfterRun), maxRetry: Number(body.maxRetry) || 0, updatedAt: date() })
      if (!row) state.cron.unshift(data)
      return ok(data, true)
    }
    if (row && del) {
      state.cron = state.cron.filter(item => item !== row)
      return ok(null, true)
    }
  }

  if (area === 'skills') {
    const row = state.skills.find(skill => skill.name === key)
    if (key === 'sync' && post) return ok({ total: state.skills.length, synced: 0, message: simulatedText })
    if (!key && post) {
      const skillName = field(body.name, 70)
      if (!/^[a-z0-9-]+$/.test(skillName)) return fail(400, '技能标识须使用小写字母、数字和连字符。')
      if (state.skills.some(skill => skill.name === skillName)) return fail(409, '技能名称已存在。')
      const item = { id: skillName, name: skillName, displayName: skillName, description: field(body.description, 1000),
        isPublic: Boolean(body.isPublic), status: 'active', branchName: 'main', files: [{ path: 'SKILL.md', type: 'file' }] }
      state.skills.push(item)
      return ok(item, true)
    }
    if (row && action === 'history' && get) return ok(state.skillVersions[key] || [])
    if (row && action === 'files' && name === 'SKILL.md') {
      if (get) return ok(state.skillContents[key] || {
        content: '# ' + row.displayName + '\n\n' + row.description + '\n\n在本浏览器练习编辑技能说明。', commitId: 'demo', lastModified: date() })
      if (put) {
        const commitId = id().slice(0, 12)
        state.skillContents[key] = { content: field(body.content, 60000), commitId, lastModified: date() }
        state.skillVersions[key] ??= []
        state.skillVersions[key].unshift({ sha: commitId, message: field(body.commitMessage, 180), authorName: '演示管理员', createdAt: date() })
        return ok({ commitId }, true)
      }
    }
    if (row && !action && put) {
      row.description = field(body.description, 1000)
      row.isPublic = Boolean(body.isPublic)
      return ok(row, true)
    }
    if (row && !action && del) {
      state.skills = state.skills.filter(item => item !== row)
      return ok(null, true)
    }
  }

  if (area === 'mcp-servers') {
    const row = state.mcp.find(server => server.id === key)
    if (key === 'health' && get) return ok(state.mcp.map(item => ({ serverId: item.id, status: 'online', error: null })))
    const tools = [{ name: 'list_project_documents', description: '展示预置项目资料目录', inputSchema: { type: 'object', properties: {} } }]
    if (row && action === 'discover' && post) return ok({ tools, count: 1, message: simulatedText })
    if (row && action === 'test' && post) return ok({ status: 'online', success: true, latencyMs: 0, message: simulatedText })
    if ((!key && post) || (row && !action && put)) {
      const serverName = field(body.name, 100)
      if (!serverName) return fail(400, '请输入服务名称。')
      const server = row || { id: id(), status: 'unknown', createdAt: date(), tools: [] }
      Object.assign(server, { name: serverName, description: field(body.description, 1000),
        type: field(body.type || body.transport, 24) || 'sse', url: '', visibility: field(body.visibility, 12) || 'private' })
      if (!row) state.mcp.push(server)
      return ok(server, true)
    }
    if (row && del) {
      state.mcp = state.mcp.filter(item => item !== row)
      return ok(null, true)
    }
  }

  if (area === 'security' && key === 'policies') {
    if (!action && get) return ok(state.policies)
    const row = state.policies.find(policy => String(policy.id) === action)
    if (!action && post || row && !name && put) {
      const record = row || { id: Date.now(), type: 'custom', enabled: true, rules: [] }
      if (body.name) record.name = field(body.name, 100)
      if (!record.name) return fail(400, '请输入策略名称。')
      if (typeof body.description === 'string') record.description = field(body.description, 1000)
      if (Array.isArray(body.rules)) record.rules = body.rules.slice(0, 30).map(rule => ({
        name: field(rule.name, 140), type: field(rule.type, 24), enabled: Boolean(rule.enabled),
      }))
      if (!row) state.policies.push(record)
      return ok(record, true)
    }
    if (row && name === 'toggle' && post) {
      row.enabled = !row.enabled
      return ok(row, true)
    }
    if (row && del) {
      state.policies = state.policies.filter(item => item !== row)
      return ok(null, true)
    }
  }

  if (area === 'k8s-monitor' && get) {
    const namespace = q.get('namespace') || 'ai-worker'
    const nodeName = 'demo-worker-01'
    const pod = { name: 'weekly-report-demo', namespace, phase: 'Running', nodeName, age: '18m',
      serviceId: 'demo-only', images: ['demo/workbench'], restartCount: 0, startTime: date(),
      containers: [{ name: 'agent', ready: true, state: 'running', restartCount: 0, resourceUsage: null }],
      resourceUsage: { cpuMillicores: 420, memoryBytes: 268435456, cpuUsage: '420m', memoryUsage: '256Mi' } }
    const event = { type: 'Normal', reason: 'DemoReady', message: simulatedText, objectKind: 'Pod',
      objectName: pod.name, namespace, firstTimestamp: date(), lastTimestamp: date(), count: 1 }
    if (key === 'access-check') return ok(true)
    if (key === 'namespaces') return ok(['ai-worker'])
    if (key === 'overview') return ok({ namespace, totalPods: 1, runningPods: 1, pendingPods: 0, failedPods: 0, succeededPods: 0,
      nodeCount: 1, podGroupCount: 0, totalCpuMillicores: 4000, usedCpuMillicores: 420, cpuUsagePercent: 10.5,
      totalMemoryBytes: 4294967296, usedMemoryBytes: 805306368, memoryUsagePercent: 18.75 })
    if (key === 'nodes') return ok([{ name: nodeName, status: 'Ready', roles: ['worker'], kubeletVersion: '演示',
      cpuCapacity: 4000, cpuAllocatable: 3800, cpuUsage: 420, cpuUsagePercent: 10.5, memCapacity: 4294967296,
      memAllocatable: 4026531840, memUsage: 805306368, memUsagePercent: 18.75, podCount: 1, podCapacity: 30 }])
    if (key === 'pods' && !action) return ok([pod])
    if (key === 'pods' && name === 'logs') return ok({ podName: pod.name, namespace, containerName: 'agent', logs: simulatedText, tailLines: 1 })
    if (key === 'events' || name === 'events') return ok([event])
    if (key === 'podgroups') return ok([])
  }

  if (path === 'reports/export/fields' && get) {
    const type = q.get('type') === 'role' ? 'role' : 'task'
    return ok({ type, fields: Object.entries(names[type]).map(([field, label]) => ({ field, column: field, label, javaType: 'String' })) })
  }
  if (path === 'reports/export' && post) {
    const type = body.type === 'role' ? 'role' : 'task'
    const columns = Array.isArray(body.fields) ? body.fields.filter(key => Object.hasOwn(names[type], key)) : []
    if (!columns.length) return fail(400, '请至少选择一个字段。')
    const rows = (type === 'role' ? state.roles : state.tasks).filter(row => {
      const time = new Date(row.createdAt)
      const from = new Date(body.startTime)
      const until = new Date(body.endTime)
      return (!Number.isFinite(from.getTime()) || time >= from) && (!Number.isFinite(until.getTime()) || time <= until)
    })
    const csv = [columns.map(key => names[type][key]), ...rows.map(row => columns.map(key => row[key]))]
      .map(row => row.map(safeCsv).join(',')).join('\r\n')
    return content('\uFEFF' + csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="demo-report.csv"' })
  }
}
