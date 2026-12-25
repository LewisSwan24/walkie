// The list Claude keeps for itself while it works, so that they can see how far along it is. It comes from its own tool calls: TodoWrite
// sends the whole list each time; TaskCreate and TaskUpdate change one line, and the number of a new line is in the answer to TaskCreate.
const STATUS = new Set(['pending', 'in_progress', 'completed']);
const MAX = 50;
const text = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 200) : '');

export function createTodo() {
  let items = []; // [{id, text, doing, status}]
  const waiting = new Map(); // id of a TaskCreate call -> its line, until its number is known

  return {
    // A tool call of Claude's. True when the list has changed.
    call({ id, name, input }) {
      if (name === 'TodoWrite' && Array.isArray(input.todos)) {
        items = input.todos.slice(0, MAX).map((t) => ({ id: null, text: text(t?.content), doing: text(t?.activeForm), status: STATUS.has(t?.status) ? t.status : 'pending' })).filter((t) => t.text);
        return true;
      }
      if (name === 'TaskCreate' && text(input.subject) && items.length < MAX) {
        const item = { id: null, text: text(input.subject), doing: text(input.activeForm), status: 'pending' };
        items.push(item);
        waiting.set(id, item);
        return true;
      }
      if (name === 'TaskUpdate') {
        const item = items.find((t) => t.id !== null && t.id === String(input.taskId));
        if (!item) return false;
        if (input.status === 'deleted') items = items.filter((t) => t !== item);
        else if (STATUS.has(input.status)) item.status = input.status;
        if (text(input.subject)) item.text = text(input.subject);
        if (text(input.activeForm)) item.doing = text(input.activeForm);
        return true;
      }
      return false;
    },
    // The answer to a TaskCreate: which number its line has.
    numbered(callId, number) {
      const item = waiting.get(callId);
      waiting.delete(callId);
      if (item) item.id = number;
    },
    // A new turn: a list that was finished belongs to the one before.
    turn() {
      if (items.every((t) => t.status === 'completed')) items = [];
    },
    // {done, total, now, items} or null without a list. `now` is what it is doing, or the next thing.
    view() {
      if (!items.length) return null;
      const on = items.find((t) => t.status === 'in_progress');
      const next = on ?? items.find((t) => t.status === 'pending');
      return {
        done: items.filter((t) => t.status === 'completed').length,
        total: items.length,
        now: (on?.doing || next?.text) ?? '',
        items: items.map((t) => ({ text: t.text, status: t.status })),
      };
    },
  };
}
