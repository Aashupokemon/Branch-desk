const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const demoPassword = 'BranchDemo26!';

function workspace(t) {
  const folder = fs.mkdtempSync(path.join(tmpdir(), 'branch-desk-test-'));
  const file = path.join(folder, 'branch-desk.json');
  t.after(() => {
    fs.rmSync(file, { force: true });
    fs.rmSync(file + '.tmp', { force: true });
    fs.rmdirSync(folder);
  });
  return file;
}

async function runServer(t, dataFile, options = {}) {
  const child = spawn(process.execPath, [path.join(root, 'server.js')], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: '0',
      BRANCH_DESK_DATA: dataFile,
      BRANCH_DESK_HOSTED: '0',
      BRANCH_DESK_EMPTY: '0',
      ...options,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null || child.killed) return;
    const closed = once(child, 'exit');
    child.kill();
    await closed;
  };
  t.after(stop);
  const address = await new Promise((resolve, reject) => {
    let output = '';
    child.once('error', reject);
    child.once('exit', code => reject(new Error('Branch Desk exited with code ' + code)));
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolve(match[0]);
    });
  });

  async function request(route, status, { method = 'GET', cookie, body } = {}) {
    const headers = cookie ? { Cookie: cookie } : {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(address + '/api/' + route, { method, headers, body: JSON.stringify(body) });
    const json = await response.json();
    assert.equal(response.status, status, JSON.stringify(json));
    return { json, headers: response.headers };
  }

  async function login(email, password = demoPassword) {
    const { headers } = await request('login', 200, { method: 'POST', body: { email, password } });
    return headers.get('set-cookie').split(';')[0];
  }

  return { request, login, stop };
}

test('assignments, status updates and reminders enforce account permissions', { timeout: 15000 }, async t => {
  const file = workspace(t);
  let server = await runServer(t, file);
  const { login, request, stop } = server;
  await request('dashboard', 401);
  const manager = await login('manager@branch.test');
  const asha = await login('asha@branch.test');
  const ravi = await login('ravi@branch.test');
  const initial = (await request('dashboard', 200, { cookie: manager })).json;
  assert.equal(new Set(initial.members.map(member => member.team)).size, 2);
  assert.ok(initial.members.every(member => !('password' in member)));
  const a = (await request('dashboard', 200, { cookie: asha })).json;
  assert.deepEqual(a.members, []);
  assert.ok(a.tasks.length > 0 && a.tasks.every(task => task.assigneeId === 'asha'));

  const body = { title: 'Review the afternoon queue', assigneeId: 'asha', dueDate: '2027-01-10' };
  await request('tasks', 403, { method: 'POST', cookie: asha, body });
  const task = (await request('tasks', 201, { method: 'POST', cookie: manager, body })).json;
  assert.equal(task.status, 'To do');
  const route = 'tasks/' + task.id;
  await request(route, 404, { method: 'PATCH', cookie: ravi, body: { status: 'Done' } });
  await request(route, 403, { method: 'PATCH', cookie: asha, body: { assigneeId: 'ravi' } });
  await request(route + '/remind', 403, { method: 'POST', cookie: asha, body: { message: 'Blocked' } });

  const { json: reminder } = await request(route + '/remind', 201, {
    method: 'POST', cookie: manager, body: { assigneeId: 'asha', message: 'Please update your status.' },
  });
  assert.deepEqual((await request('dashboard', 200, { cookie: ravi })).json.reminders, []);
  assert.equal((await request('dashboard', 200, { cookie: asha })).json.reminders[0].id, reminder.id);
  const read = 'reminders/' + reminder.id + '/read';
  await request(read, 404, { method: 'POST', cookie: ravi, body: {} });
  await request(read, 200, { method: 'POST', cookie: asha, body: {} });
  await request(route, 200, { method: 'PATCH', cookie: asha, body: { status: 'Done' } });
  await request(route + '/remind', 409, { method: 'POST', cookie: manager, body: { message: 'Already complete' } });

  await request('members', 201, {
    method: 'POST', cookie: manager,
    body: { name: 'Test Member', team: 'Training', email: 'test@branch.test', password: 'TestMember26!' },
  });
  await login('test@branch.test', 'TestMember26!');
  await stop();
  server = await runServer(t, file);
  const reopened = (await server.request('dashboard', 200, { cookie: await server.login('manager@branch.test') })).json;
  assert.ok(reopened.tasks.some(item => item.id === task.id && item.status === 'Done'));
  assert.ok(reopened.reminders.some(item => item.id === reminder.id && item.readAt));
  assert.ok(reopened.members.some(item => item.email === 'test@branch.test'));
});

test('hosted mode starts without demo data and marks sign-in cookies Secure', { timeout: 10000 }, async t => {
  const file = workspace(t);
  const email = 'qa-manager@example.com';
  const password = 'TestHostedManager26!';
  const { request } = await runServer(t, file, {
    BRANCH_DESK_HOSTED: '1',
    BRANCH_DESK_MANAGER_EMAIL: email,
    BRANCH_DESK_MANAGER_PASSWORD: password,
  });
  const settings = await request('settings', 200);
  assert.deepEqual(settings.json, { app: 'branch-desk', demoEnabled: false });
  await request('login', 401, { method: 'POST', body: { email: 'manager@branch.test', password: demoPassword } });
  const { headers } = await request('login', 200, { method: 'POST', body: { email, password } });
  const session = headers.get('set-cookie');
  assert.match(session, /; Secure/);
  const dashboard = await request('dashboard', 200, { cookie: session.split(';')[0] });
  assert.deepEqual(dashboard.json.tasks, []);
  assert.deepEqual(dashboard.json.members, []);
});

test('the Pages homepage links to the bundled styles, APK and screenshot', () => {
  const docs = path.join(root, 'docs');
  const index = fs.readFileSync(path.join(docs, 'index.html'), 'utf8');
  const relativeAssets = [...index.matchAll(/(?:href|src)="\.\/([^"]+)"/g)].map(match => match[1]);
  const offlineDownload = 'downloads/branch-desk-offline-prototype.apk';
  assert.deepEqual(relativeAssets.sort(), [offlineDownload, 'images/manager-dashboard.png', 'prototype/', 'prototype/', 'styles.css']);
  for (const asset of relativeAssets) {
    const assetPath = asset.endsWith('/') ? path.join(docs, asset, 'index.html') : path.join(docs, asset);
    assert.ok(fs.statSync(assetPath).isFile());
  }
  const apk = fs.readFileSync(path.join(docs, offlineDownload));
  assert.equal(apk.readUInt32LE(0), 0x04034b50);
});
