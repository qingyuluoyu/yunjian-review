const APPROVAL_DEMO_TTL = 15_000
const APPROVAL_ARCHIVE_FOLDER = 'review-approval-archive'

function approvalReport(taskRow, approval) {
  const rows = [
    { owner: '周宁', work: '复核未结工单', due: '周三' },
    { owner: '陈岚', work: '补齐交付验收清单', due: '周五' },
  ]
  return [
    '# 会议行动清单', '', '浏览器本地生成 · 演示资料',
    '', '任务编号：' + taskRow.taskNo, '审批编号：' + approval.id,
    '批准时间：' + approval.decidedAt,
    '', '| 责任人 | 行动项 | 截止时间 |', '| --- | --- | --- |',
    ...rows.map(row => '| ' + row.owner + ' | ' + row.work + ' | ' + row.due + ' |'),
    '', '归档范围：当前浏览器的「记忆空间 / 审批交付归档」。', '',
  ].join('\n')
}

function resolveDemoApproval(state, approval, outcome, now, comment = '') {
  const taskRow = state.tasks.find(row => row.taskNo === approval.taskNo)
  if (!taskRow || taskRow.status !== 'pending_auth' || approval.status !== 'pending') return false

  const approved = outcome === 'approved'
  const expired = outcome === 'expired'
  const resolvedAt = new Date(expired ? Date.parse(approval.expiredAt) : now).toISOString()
  const terminalReason = expired ? '审批超时，任务终止' : '审批被拒，任务终止'
  const artifactId = 'approval-' + taskRow.taskNo
  const artifactName = '会议行动清单-' + taskRow.taskNo + '.md'
  const timeline = [
    { label: '暂停等待审批', at: approval.createdAt },
    { label: approved ? '审批通过，继续执行' : terminalReason, at: resolvedAt },
  ]
  let artifacts = []
  if (approved) {
    if (!state.folders.some(row => row.nodeId === APPROVAL_ARCHIVE_FOLDER)) {
      state.folders.push(makeNode(APPROVAL_ARCHIVE_FOLDER, '审批交付归档', 'DIR', 'USER', '', null))
    }
    const file = makeFile(artifactId, artifactName, approvalReport(taskRow, { ...approval, decidedAt: resolvedAt }), 'USER', '', APPROVAL_ARCHIVE_FOLDER)
    state.files.push(file)
    artifacts = [{ name: file.name, url: '/api/v1/files/' + file.fileId + '/download?inline=true' }]
    timeline.push({ label: '生成会议行动清单并归档', at: date() })
  }

  Object.assign(approval, { status: outcome, decision: expired ? null : outcome, comment,
    decidedAt: resolvedAt, operatorName: expired ? '超时处理' : actor.name, timeline,
    artifact: artifacts[0] || null })
  Object.assign(taskRow, { status: approved ? 'completed' : 'aborted', finishedAt: date(),
    report: { summary: approved ? '审批通过后继续执行，会议行动清单已归档。' : terminalReason + '。共归档 0 份产物。',
      completion: approved ? 100 : 0, duration: '0s', tokens: 0, artifacts } })
  return true
}

function settleExpiredDemoApprovals(state, now = Date.now()) {
  if (!state.signedIn) return false
  let changed = false
  for (const approval of state.approvals) {
    if (approval.status === 'pending' && Date.parse(approval.expiredAt) <= now) {
      changed = resolveDemoApproval(state, approval, 'expired', now) || changed
    }
  }
  return changed
}

function demoApprovalFlow(path, method, body, state, now) {
  if (!state.signedIn) return
  if (path === 'demo/approval-tasks' && method === 'POST') {
    if (!['review', 'timeout'].includes(body.scenario)) return fail(400, '请选择演示场景。')
    if (state.approvals.filter(row => row.demoScenario).length >= 60) return fail(409, '本浏览器已保存 60 条审批演示记录。')
    const selectedRole = state.roles.find(row => row.id === '2') || state.roles[0]
    if (!selectedRole) return fail(409, '请先创建一个员工岗位。')
    const taskRow = task('DEMO-' + id().slice(0, 8), selectedRole, '整理会议行动项，经审批后归档', 'pending_auth')
    const expiresIn = body.scenario === 'timeout' ? APPROVAL_DEMO_TTL : 3600_000
    const approval = {
      id: 'AP-' + id().slice(0, 8), taskNo: taskRow.id, riskLevel: 'low', status: 'pending',
      taskTitle: body.scenario === 'timeout' ? '例会纪要交付（超时演示）' : '例会纪要交付（审批演示）',
      action: '确认示例行动清单的归档范围',
      description: body.scenario === 'timeout' ? '等待 15 秒，观察审批与任务自动终止。' : '批准后，生成并归档示例会议行动清单。',
      creatorName: actor.name, createdAt: date(), expiredAt: new Date(now + expiresIn).toISOString(),
      decision: null, comment: null, decidedAt: null, demoScenario: body.scenario,
      timeline: [{ label: '暂停等待审批', at: date() }],
    }
    taskRow.report = { ...taskRow.report, summary: '等待人工确认归档范围。', completion: 0 }
    state.tasks.unshift(taskRow)
    state.approvals.unshift(approval)
    return ok(approval, true)
  }

  const match = /^approvals\/([^/]+)\/decision$/.exec(path)
  if (!match || method !== 'POST') return
  const row = state.approvals.find(approval => approval.id === decodeURIComponent(match[1]))
  if (!row) return fail(404, '审批不存在。')
  if (!['approved', 'rejected'].includes(body.decision)) return fail(400, '请选择有效的审批结果。')
  if (row.status === body.decision) return ok(row)
  if (row.status === 'expired') return fail(409, '审批已超时，任务已经终止。')
  if (row.status !== 'pending') return fail(409, '审批已处理。')
  const applied = resolveDemoApproval(state, row, body.decision, now, field(body.comment, 500))
  return applied ? ok(row, true) : fail(409, '关联任务已结束。')
}
