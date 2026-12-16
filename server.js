const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');

const hosted = process.env.BRANCH_DESK_HOSTED === '1';
const port = Number(process.env.PORT || 3070);
const host = process.env.HOST || (hosted ? '0.0.0.0' : '127.0.0.1');
const dataFile = process.env.BRANCH_DESK_DATA || path.join(__dirname, 'data', 'branch-desk.json');
const sessions = new Map();
const sessionLifetime = 12 * 60 * 60 * 1000;
const statuses = ['To do', 'In progress', 'Done'];
const demoPassword = 'BranchDemo26!';
const demoEnabled = !hosted && process.env.BRANCH_DESK_EMPTY !== '1';

if (hosted) {
  if (!process.env.BRANCH_DESK_DATA || !path.isAbsolute(dataFile)) {
    throw new Error('Point BRANCH_DESK_DATA to an absolute path on the persistent disk.');
  }
  fs.accessSync(path.dirname(dataFile), fs.constants.W_OK);
}

function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 32).toString('hex');
}

function passwordMatches(password, hash) {
  const candidate = passwordHash(password, hash.split(':')[0]);
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(hash));
}

function dateIn(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function seed() {
  const timestamp = new Date().toISOString();
  const accounts = demoEnabled ? [
    ['manager', 'Morgan Lee', 'manager@branch.test', 'Branch management', 'manager', 'teal'],
    ['asha', 'Asha Mehta', 'asha@branch.test', 'Operations', 'member', 'lilac'],
    ['ravi', 'Ravi Shah', 'ravi@branch.test', 'Customer Service', 'member', 'blue'],
    ['meera', 'Meera Nair', 'meera@branch.test', 'Operations', 'member', 'peach'],
    ['daniel', 'Daniel Kim', 'daniel@branch.test', 'Customer Service', 'member', 'teal'],
  ] : [[
    'manager', process.env.BRANCH_DESK_MANAGER_NAME || 'Branch Manager',
    process.env.BRANCH_DESK_MANAGER_EMAIL?.trim().toLowerCase(), 'Branch management', 'manager', 'teal',
  ]];
  const initialPassword = demoEnabled ? demoPassword : process.env.BRANCH_DESK_MANAGER_PASSWORD;
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accounts[0][2] || '') && accounts[0][2].length <= 180;
  if (!validEmail || !initialPassword || initialPassword.length < 10 || initialPassword.length > 128 ||
      (hosted && initialPassword === demoPassword)) {
    throw new Error('Set a valid BRANCH_DESK_MANAGER_EMAIL and a unique manager password between 10 and 128 characters before creating a blank store.');
  }
  const users = accounts.map(([id, name, email, team, role, color]) => ({
    id, name, email, team, role, color, password: passwordHash(initialPassword),
  }));
  const samples = demoEnabled ? [
    ['Reconcile the weekly cash report', 'asha', -2, 'In progress', 'Check the daily totals against the branch ledger and flag any discrepancies.'],
    ['Review the customer callback list', 'ravi', 0, 'To do', 'Review open callbacks and confirm the next contact date for each customer.'],
    ['Complete the branch opening checklist', 'meera', 0, 'In progress', 'Confirm the opening checks and record any exceptions.'],
    ['Prepare the weekly service summary', 'daniel', 1, 'To do', 'Summarize the week’s service volumes and open issues.'],
    ['Update the counter coverage roster', 'asha', 2, 'To do', 'Confirm availability with the team and update next week’s roster.'],
    ['File last week’s deposit records', 'meera', -1, 'Done', 'Place the signed records in the branch archive.'],
  ] : [];
  const tasks = samples.map(([title, assigneeId, due, status, description]) => ({
    id: randomUUID(), title, assigneeId, dueDate: dateIn(due), status, description, createdAt: timestamp, updatedAt: timestamp,
  }));
  return { demoEnabled, users, tasks, reminders: [] };
}

function save(next) {
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  fs.writeFileSync(dataFile + '.tmp', JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(dataFile + '.tmp', dataFile);
}

let database;
if (fs.existsSync(dataFile)) {
  database = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  if (hosted && (database.demoEnabled || database.users.some(account => account.email.endsWith('@branch.test')))) {
    throw new Error('Start the hosted service with a blank workspace or a store with real accounts.');
  }
} else {
  database = seed();
  save(database);
}

function change(update) {
  const next = structuredClone(database);
  const result = update(next);
  save(next);
  database = next;
  return result;
}

function profile({ id, name, email, team, role, color }) {
  return { id, name, email, team, role, color };
}

function json(response, status, data, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(data));
}

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function body(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Use a JSON request.');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 16384) throw new RequestError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try {
    const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
    return result;
  } catch {
    throw new RequestError(400, 'Invalid request.');
  }
}

function field(value, limit) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

function taskFields(input) {
  const title = field(input.title, 120);
  const description = field(input.description, 1000);
  const assigneeId = field(input.assigneeId, 100);
  const dueDate = field(input.dueDate, 20);
  if (!title) throw new RequestError(400, 'Enter a task title.');
  if (!database.users.some(user => user.id === assigneeId && user.role === 'member')) {
    throw new RequestError(400, 'Choose a team member.');
  }
  if (dueDate) {
    const parsed = new Date(dueDate + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== dueDate) {
      throw new RequestError(400, 'Enter a valid due date.');
    }
  }
  return { title, description, assigneeId, dueDate };
}

function requireManager(user) {
  if (user.role !== 'manager') throw new RequestError(403, 'Manager access is required.');
}

const cookie = (token, maxAge) =>
  'branch_session=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + maxAge + (hosted ? '; Secure' : '');
const attemptLog = new Map();

async function api(request, response, pathname) {
  const method = request.method;
  const token = (request.headers.cookie || '').match(/(?:^|;\s*)branch_session=([a-f0-9]+)/)?.[1];
  const session = sessions.get(token);
  const user = session?.expires > Date.now() && database.users.find(account => account.id === session.userId);

  if (method === 'GET' && pathname === '/api/settings') {
    return json(response, 200, { app: 'branch-desk', demoEnabled: database.demoEnabled ?? demoEnabled });
  }

  if (method === 'POST' && pathname === '/api/login') {
    const input = await body(request);
    const ip = request.socket.remoteAddress;
    const email = field(input.email, 180).toLowerCase();
    const now = Date.now();
    for (const [address, record] of attemptLog) if (record.until <= now) attemptLog.delete(address);
    const accountKey = ip + '/' + email;
    const accountAttempts = attemptLog.get(accountKey) || { count: 0, until: now + 60000 };
    const ipAttempts = attemptLog.get(ip) || { count: 0, until: now + 60000 };
    if (accountAttempts.count >= 12 || ipAttempts.count >= 120) {
      throw new RequestError(429, 'Too many attempts. Try again in a minute.');
    }
    const account = database.users.find(entry => entry.email === email);
    const password = typeof input.password === 'string' ? input.password : '';
    const matches = password.length <= 128 && passwordMatches(password, account?.password || database.users[0].password);
    if (!account || !matches) {
      accountAttempts.count++;
      ipAttempts.count++;
      attemptLog.set(accountKey, accountAttempts);
      attemptLog.set(ip, ipAttempts);
      throw new RequestError(401, 'Email or password is incorrect.');
    }
    attemptLog.delete(accountKey);
    for (const [key, record] of sessions) if (record.expires < now || key === token) sessions.delete(key);
    const newToken = randomBytes(32).toString('hex');
    sessions.set(newToken, { userId: account.id, expires: now + sessionLifetime });
    return json(response, 200, profile(account), { 'Set-Cookie': cookie(newToken, sessionLifetime / 1000) });
  }

  if (method === 'POST' && pathname === '/api/logout') {
    sessions.delete(token);
    return json(response, 200, {}, { 'Set-Cookie': cookie('', 0) });
  }
  if (!user) throw new RequestError(401, 'Sign in to continue.');

  if (method === 'GET' && pathname === '/api/dashboard') {
    const manager = user.role === 'manager';
    return json(response, 200, {
      user: profile(user),
      members: manager ? database.users.filter(entry => entry.role === 'member').map(profile) : [],
      tasks: manager ? database.tasks : database.tasks.filter(task => task.assigneeId === user.id),
      reminders: database.reminders.filter(reminder => manager || reminder.recipientId === user.id),
      today: dateIn(0),
    });
  }

  if (method === 'POST' && pathname === '/api/members') {
    requireManager(user);
    const input = await body(request);
    const name = field(input.name, 80);
    const team = field(input.team, 60);
    const email = field(input.email, 180).toLowerCase();
    const password = input.password;
    if (!name || !team || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new RequestError(400, 'Enter a name, team, and valid email address.');
    }
    if (typeof password !== 'string' || password.length < 10 || password.length > 128) {
      throw new RequestError(400, 'Enter a password between 10 and 128 characters.');
    }
    if (database.users.some(entry => entry.email === email)) throw new RequestError(409, 'That email is already in use.');
    const colors = ['lilac', 'blue', 'peach', 'teal'];
    const member = { id: randomUUID(), name, team, email, role: 'member', color: colors[database.users.length % colors.length], password: passwordHash(password) };
    change(next => next.users.push(member));
    return json(response, 201, profile(member));
  }

  if (method === 'POST' && pathname === '/api/tasks') {
    requireManager(user);
    const fields = taskFields(await body(request));
    const now = new Date().toISOString();
    const task = { ...fields, id: randomUUID(), status: 'To do', createdAt: now, updatedAt: now };
    change(next => next.tasks.unshift(task));
    return json(response, 201, task);
  }

  const taskRoute = pathname.match(/^\/api\/tasks\/([\w-]+)(\/remind)?$/);
  if (taskRoute && (method === 'PATCH' || method === 'POST')) {
    const input = await body(request);
    const task = database.tasks.find(entry => entry.id === taskRoute[1]);
    if (!task || (user.role !== 'manager' && task.assigneeId !== user.id)) {
      throw new RequestError(404, 'Task not found.');
    }
    if (method === 'POST' && taskRoute[2]) {
      requireManager(user);
      if (task.status === 'Done') throw new RequestError(409, 'This task is already done.');
      if (input.assigneeId && input.assigneeId !== task.assigneeId) {
        throw new RequestError(409, 'The assignee changed. Close this reminder and refresh the task list.');
      }
      const message = field(input.message, 500);
      if (!message) throw new RequestError(400, 'Enter a reminder message.');
      const reminder = {
        id: randomUUID(), taskId: task.id, taskTitle: task.title, recipientId: task.assigneeId,
        senderName: user.name, message, createdAt: new Date().toISOString(), readAt: null,
      };
      change(next => next.reminders.unshift(reminder));
      return json(response, 201, reminder);
    }
    if (method === 'PATCH' && !taskRoute[2]) {
      let fields;
      if (user.role === 'manager') {
        fields = input.title === undefined ? {} : taskFields(input);
      } else {
        if (Object.keys(input).some(key => key !== 'status')) throw new RequestError(403, 'Team members can only update task status.');
        fields = {};
      }
      if (input.status !== undefined && !statuses.includes(input.status)) throw new RequestError(400, 'Choose a valid status.');
      if (input.status !== undefined) fields.status = input.status;
      const updated = change(next => {
        const record = next.tasks.find(entry => entry.id === task.id);
        return Object.assign(record, fields, { updatedAt: new Date().toISOString() });
      });
      return json(response, 200, updated);
    }
  }

  const reminderRoute = pathname.match(/^\/api\/reminders\/([\w-]+)\/read$/);
  if (method === 'POST' && reminderRoute) {
    await body(request);
    const reminder = database.reminders.find(entry => entry.id === reminderRoute[1] && entry.recipientId === user.id);
    if (!reminder) throw new RequestError(404, 'Reminder not found.');
    if (!reminder.readAt) change(next => {
      next.reminders.find(entry => entry.id === reminder.id).readAt = new Date().toISOString();
    });
    return json(response, 200, {});
  }

  throw new RequestError(404, 'Page not found.');
}

const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};

http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if (hosted) response.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname.startsWith('/api/')) return await api(request, response, pathname);
    const asset = Object.hasOwn(assets, pathname) && assets[pathname];
    if (request.method !== 'GET' || !asset) throw new RequestError(404, 'Page not found.');
    const contents = fs.readFileSync(path.join(__dirname, 'public', asset[0]));
    response.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-cache' });
    response.end(contents);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!response.headersSent) json(response, error.status || 500, { error: error.status ? error.message : 'Something went wrong. Try again.' });
  }
}).listen(port, host, function listening() {
  const boundPort = this.address().port;
  const address = 'http://' + (host === '0.0.0.0' ? 'localhost' : host) + ':' + boundPort;
  console.log('Branch Desk is running at ' + address);
  if (!hosted && host === '0.0.0.0') {
    const { networkInterfaces } = require('node:os');
    console.log('Enter the Wi-Fi or Ethernet address below in the Android app:');
    for (const [name, addresses] of Object.entries(networkInterfaces())) {
      for (const entry of addresses) {
        if (entry.family === 'IPv4' && !entry.internal) console.log('  ' + name + '    http://' + entry.address + ':' + boundPort);
      }
    }
  }
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    const { execFile } = require('node:child_process');
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', address], { windowsHide: true }, error => {
      if (error) console.log('Open ' + address + ' in your browser.');
    });
  }
});
