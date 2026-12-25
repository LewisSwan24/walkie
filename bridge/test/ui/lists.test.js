// The two lists of what is still to come: "For Claude" and "For me". There were four, and every way to ask for one of those still opens the right one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemos } from '../../src/turn/memos.js';
import { createQueue } from '../../src/turn/queue.js';
import { LISTS, readList } from '../../src/ui/names.js';

test('the old names open the list that has it now', () => {
  for (const said of ['看看笔记', '看看备忘', '打开备忘', '打开提醒', '我记了什么', 'my notes', 'open memos', 'open reminders', '打开提醒我的']) assert.equal(readList(said), 'reminders', said);
  for (const said of ['有什么在排队', '打开排队的事', '清空排队', 'what is lined up', 'open lined up', '打开交给 Claude 的', 'open for claude']) assert.equal(readList(said), 'queue', said);
});

test('"For Claude" has the line first and then the work with a time of its own, and is not there when both are empty', () => {
  const manager = { overview: () => [{ name: 'shop', busy: true }], on: () => {} };
  let timed = [];
  const queue = createQueue({ manager, phrases: () => [], send: () => true, list: () => null, timed: () => timed });
  assert.equal(queue.row(), null);
  timed = [{ label: '看一下测试', detail: 'shop · 每天 9:00' }];
  assert.equal(queue.row().label, LISTS.queue);
  queue.add('shop', ['更新文档']);
  assert.equal(queue.row().detail, '2');
  assert.deepEqual(queue.row().open().items.map((i) => i.label), ['更新文档', '看一下测试']);
  queue.close();
});

test('notes stand in "For me", the newest first, and go to Claude only when sent', async () => {
  const memos = createMemos({ file: null });
  memos.add('按钮太小', 'shop');
  memos.add('换个颜色', 'shop');
  const sent = [];
  const rows = () => memos.rows({ send: (text) => sent.push(text), project: () => 'shop', clock: () => '' });
  assert.deepEqual(rows().map((r) => r.label), ['换个颜色', '按钮太小']);
  const page = rows()[1].open();
  assert.equal(page.title, LISTS.reminders);
  assert.deepEqual(sent, []);
  await page.items[0].run();
  assert.deepEqual(sent, ['按钮太小']);
  assert.deepEqual(rows().map((r) => r.label), ['换个颜色']);
});
