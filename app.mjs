import { appendTemplate, formatTask, parseDraft } from './draft.mjs';

const form = document.querySelector('#editor');
const inputs = Object.fromEntries(['title', 'role', 'output', 'instructions'].map(name => [name, form.elements.namedItem(name)]));
const notice = document.querySelector('#notice');
const setNotice = (message, isError = false) => {
  notice.textContent = message;
  notice.dataset.error = String(isError);
};
const current = () => ({ version: 1, ...Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value])) });
const sync = () => {
  const draft = current();
  document.querySelector('#preview-name').textContent = draft.title || '待填写';
  document.querySelector('#preview-role').textContent = draft.role || '待选择';
  document.querySelector('#preview-output').textContent = draft.output;
  document.querySelector('#preview-instructions').textContent = draft.instructions || '在左侧输入要求，或选用一个模板。';
};

async function setupTemplates() {
  const response = await fetch('./templates.json');
  if (!response.ok) throw new Error('模板加载失败，可以手动填写任务。');
  const templates = await response.json();
  const roleById = { minutes: '协作助理', weekly: '运营助理', review: '项目助理' };
  for (const template of templates) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.textContent = template.title;
    button.addEventListener('click', () => {
      const instructions = appendTemplate(inputs.instructions.value, template.prompt);
      if (instructions.length > inputs.instructions.maxLength) {
        setNotice('追加模板后会超出任务要求字数限制，请先缩短现有草稿。', true);
        return;
      }
      if (!inputs.title.value.trim()) inputs.title.value = template.title;
      if (!inputs.role.value) inputs.role.value = roleById[template.id];
      inputs.instructions.value = instructions;
      sync();
      inputs.instructions.focus();
      setNotice('已填入' + template.title + '模板。');
    });
    document.querySelector('#templates').append(button);
  }
}
setupTemplates().catch(error => setNotice(error.message, true));

form.addEventListener('input', sync);
form.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const draft = parseDraft(current());
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = '云舰任务草稿.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('已导出任务草稿。');
  } catch (error) {
    setNotice(error.message, true);
  }
});

document.querySelector('#copy').addEventListener('click', async () => {
  if (!form.reportValidity()) return;
  try {
    await navigator.clipboard.writeText(formatTask(parseDraft(current())));
    setNotice('已复制任务单。');
  } catch {
    setNotice('无法复制任务单，可以使用导出草稿。', true);
  }
});

document.querySelector('#import').addEventListener('change', async event => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 150000) throw new Error('草稿文件不能超过 150 KB。');
    const draft = parseDraft(JSON.parse(await file.text()));
    for (const [key, field] of Object.entries(inputs)) field.value = draft[key];
    sync();
    setNotice('已导入任务草稿。');
  } catch (error) {
    setNotice(error instanceof SyntaxError ? '该文件不是有效的 JSON 草稿。' : error.message, true);
  } finally {
    input.value = '';
  }
});
sync();
