const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const demoSource = fs.readFileSync(path.join(root, 'docs/prototype/prototype.js'), 'utf8');

function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

function browserDemo(localStorage) {
  const window = {};
  vm.runInNewContext(demoSource, {
    window, localStorage, sessionStorage: storage(), crypto: { randomUUID }, document: { querySelector: () => null },
  });
  return window.branchDeskPrototypeRequest;
}

const credentials = id => ({ email: id + '@branch.test', password: 'BranchDemo26!' });

test('the static prototype shares sample changes between manager and member roles', () => {
  const localStorage = storage();
  const manager = browserDemo(localStorage);
  manager('login', 'POST', credentials('manager'));
  assert.equal(manager('dashboard', 'GET').members.length, 4);
  const task = manager('tasks', 'POST', { title: 'Confirm Thursday coverage', assigneeId: 'ravi' });
  const taskRoute = 'tasks/' + task.id;
  const reminder = manager(taskRoute + '/remind', 'POST', { assigneeId: 'ravi', message: 'Please confirm your status.' });

  const asha = browserDemo(localStorage);
  asha('login', 'POST', credentials('asha'));
  assert.ok(asha('dashboard', 'GET').tasks.every(entry => entry.assigneeId === 'asha'));
  assert.ok(asha('dashboard', 'GET').reminders.every(entry => entry.recipientId === 'asha'));
  assert.throws(() => asha(taskRoute, 'PATCH', { status: 'Done' }), { status: 404 });

  const ravi = browserDemo(localStorage);
  ravi('login', 'POST', credentials('ravi'));
  assert.ok(ravi('dashboard', 'GET').tasks.some(entry => entry.id === task.id));
  assert.equal(ravi('dashboard', 'GET').reminders[0].id, reminder.id);
  ravi(taskRoute, 'PATCH', { status: 'Done' });
  ravi('reminders/' + reminder.id + '/read', 'POST');

  const dashboard = manager('dashboard', 'GET');
  assert.equal(dashboard.tasks.find(entry => entry.id === task.id).status, 'Done');
  assert.ok(dashboard.reminders[0].readAt);
});

test('the published prototype contains the current shared UI assets', () => {
  const prototype = path.join(root, 'docs/prototype');
  const html = fs.readFileSync(path.join(prototype, 'index.html'), 'utf8');
  assert.match(html, /connect-src 'none'/);
  for (const asset of ['app.js', 'styles.css']) {
    assert.deepEqual(fs.readFileSync(path.join(prototype, asset)), fs.readFileSync(path.join(root, 'public', asset)));
  }
});
