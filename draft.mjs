export const roles = ['协作助理', '运营助理', '项目助理'];
export const outputs = ['Markdown 文档', '待办清单', '结构化表格'];

export function parseDraft(value) {
  if (!value || value.version !== 1 || typeof value.title !== 'string'
      || typeof value.instructions !== 'string' || !roles.includes(value.role)
      || !outputs.includes(value.output)) {
    throw new Error('请选择由云舰评审版导出的 JSON 草稿。');
  }
  const title = value.title.trim();
  const instructions = value.instructions.trim();
  if (!title || title.length > 100 || !instructions || instructions.length > 12000) {
    throw new Error('填写任务名称和任务要求，名称最多 100 字，要求最多 12,000 字。');
  }
  return { version: 1, title, role: value.role, output: value.output, instructions };
}

export function formatTask(draft) {
  return ['# ' + draft.title, '', '员工岗位：' + draft.role, '交付格式：' + draft.output,
    '', '## 任务要求', draft.instructions].join('\n');
}

export function appendTemplate(existing, prompt) {
  const draft = existing.trimEnd();
  if (draft.endsWith(prompt)) return draft;
  return draft ? draft + '\n\n' + prompt : prompt;
}
