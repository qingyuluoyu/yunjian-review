import assert from 'node:assert/strict';
import test from 'node:test';
import { appendTemplate, formatTask, parseDraft } from './draft.mjs';

test('草稿导入后保留岗位和交付格式', () => {
  const source = { version: 1, title: ' 例会 ', role: '协作助理', output: '待办清单', instructions: '逐项记录' };
  const draft = parseDraft(JSON.parse(JSON.stringify(source)));
  assert.equal(draft.title, '例会');
  assert.match(formatTask(draft), /交付格式：待办清单/);
  assert.throws(() => parseDraft({ ...source, role: '未知岗位' }));
});

test('追加模板保留原有内容且可避免连续重复填入', () => {
  const prompt = '输出复盘';
  const draft = appendTemplate('已有草稿', prompt);
  assert.equal(draft, '已有草稿\n\n输出复盘');
  assert.equal(appendTemplate(draft, prompt), draft);
});
