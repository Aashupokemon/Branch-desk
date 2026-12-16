const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const state = { data: null, page: '', filter: 'All', member: '', query: '', demo: false };
const prototypeRequest = window.branchDeskPrototypeRequest;
const statuses = ['To do', 'In progress', 'Done'];
let toastTimer;

function escape(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

const icon = (name, glyph) => '<span class="icon icon-' + name + '" aria-hidden="true">' + glyph + '</span>';
const artwork = '<div class="artwork" aria-hidden="true"><i></i><i></i><i></i><b></b><span>✦</span></div>';
const brand = '<div class="brand"><span class="brand-mark" aria-hidden="true"><b></b><b></b><b></b></span><span>Branch Desk</span></div>';
const statusClass = { 'To do': 'todo', 'In progress': 'progress', 'Done': 'done' };

async function api(url, method = 'GET', body) {
  if (prototypeRequest) return prototypeRequest(url, method, body);
  const options = { method };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }
  const response = await fetch('/api/' + url, options);
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

function isManager() {
  return state.data.user.role === 'manager';
}

function memberById(id) {
  return state.data.members.find(member => member.id === id) || state.data.user;
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
}

function avatar(person) {
  const color = ['lilac', 'blue', 'peach', 'teal'].includes(person.color) ? person.color : 'teal';
  return '<span class="avatar ' + color + '" aria-hidden="true">' + escape(initials(person.name)) + '</span>';
}

function formatDate(date, long = false) {
  if (!date) return '—';
  const value = new Date(date.length === 10 ? date + 'T12:00:00' : date);
  return new Intl.DateTimeFormat(undefined, long
    ? { weekday: 'long', month: 'long', day: 'numeric' }
    : { month: 'short', day: 'numeric' }).format(value);
}

function overdue(task) {
  return task.status !== 'Done' && task.dueDate && task.dueDate < state.data.today;
}

function statusPill(status) {
  return '<span class="pill ' + statusClass[status] + '"><i></i>' + escape(status) + '</span>';
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}

function showLogin() {
  const chooseMember = prototypeRequest
    ? '<label class="prototype-role-label" for="prototype-member">Team member</label><select id="prototype-member">' +
      window.branchDeskPrototypeMembers.map(person => '<option value="' + escape(person.id) + '">' + escape(person.name) + '</option>').join('') +
      '</select>'
    : '';
  app.innerHTML = `
    <main class="login-layout">
      <section class="login-cover">
        ${brand}
        <div class="login-intro"><h1>Branch task<br>management</h1><p>Assign tasks, track progress, and follow up with your team.</p></div>
        ${artwork}
      </section>
      <section class="login-main">
        <div class="login-panel">
          <div class="login-mobile-brand">${brand}</div>
          <h1>${prototypeRequest ? 'Try Branch Desk' : 'Sign in'}</h1>
          <p class="section-description">${prototypeRequest ? 'Choose a role to try the prototype with sample tasks.' : 'Use your Branch Desk account to get started.'}</p>
          ${prototypeRequest ? '<p class="form-error" role="alert" hidden></p>' : `<form id="login-form">
            <label>Email address<input type="email" name="email" autocomplete="username" required></label>
            <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
            <p class="form-error" role="alert" hidden></p>
            <button class="button primary login-submit" type="submit">Sign in <span aria-hidden="true">→</span></button>
          </form>`}
          ${state.demo ? (prototypeRequest
            ? '<div class="prototype-roles"><button class="button primary" data-action="demo" data-id="manager">Open manager dashboard</button><div>' + chooseMember + '<button class="button secondary" data-action="demo" data-id="selected-member">Open My Tasks</button></div></div>'
            : '<div class="demo-access"><p>Explore the demo</p><div><button class="button secondary" data-action="demo" data-id="manager">Manager</button><button class="button secondary" data-action="demo" data-id="asha">Team member</button></div></div>') : ''}
        </div>
      </section>
    </main>`;
}

const navigation = {
  overview: ['Overview', 'grid', '⊞'],
  tasks: ['All tasks', 'list', '☷'],
  team: ['Team', 'team', '◉'],
  mine: ['My tasks', 'list', '☷'],
  reminders: ['Reminders', 'bell', '♧'],
};

function unreadCount() {
  return isManager() ? 0 : state.data.reminders.filter(entry => !entry.readAt).length;
}

function sidebar() {
  const person = state.data.user;
  const pages = isManager() ? ['overview', 'tasks', 'team', 'reminders'] : ['mine', 'reminders'];
  return `
    <aside class="sidebar">
      ${brand}
      <nav aria-label="Workspace">${pages.map(page => {
        const [label, name, glyph] = navigation[page];
        return `<button class="nav-item ${state.page === page ? 'active' : ''}" data-action="navigate" data-id="${page}" ${state.page === page ? 'aria-current="page"' : ''}>
          ${icon(name, glyph)}<span>${label}</span>${page === 'reminders' && unreadCount() ? '<span class="nav-count">' + unreadCount() + '</span>' : ''}
        </button>`;
      }).join('')}</nav>
      <div class="sidebar-bottom">
        <div class="identity">${avatar(person)}<div><strong>${escape(person.name)}</strong><small>${isManager() ? 'Manager' : escape(person.team)}</small></div></div>
        <button class="signout" data-action="logout">${icon('exit', '↪')} Sign out</button>
      </div>
    </aside>`;
}

function pageHeader(title, description, action = '') {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

const newTaskButton = '<button class="button primary" data-action="new-task"><span aria-hidden="true">＋</span> New task</button>';

function summary() {
  const tasks = state.data.tasks;
  const entries = [
    ['Open tasks', tasks.filter(task => task.status !== 'Done').length, 'Open', 'mint', '☷'],
    ['Due today', tasks.filter(task => task.status !== 'Done' && task.dueDate === state.data.today).length, 'Due today', 'blue', '◷'],
    ['Overdue', tasks.filter(overdue).length, 'Overdue', 'peach', '!'],
    ['Completed', tasks.filter(task => task.status === 'Done').length, 'Done', 'lilac', '✓'],
  ];
  return '<div class="stats">' + entries.map(([label, total, filter, color, symbol]) => `
    <button class="stat card" data-action="shortcut" data-id="${filter}">
      <span class="stat-label">${label}</span><span class="stat-icon ${color}" aria-hidden="true">${symbol}</span><strong>${total}</strong>
    </button>`).join('') + '</div>';
}

function taskRow(task) {
  const person = memberById(task.assigneeId);
  return `<tr>
    <td class="task-cell"><button class="text-button task-title" data-action="task" data-id="${escape(task.id)}">${escape(task.title)}</button>${isManager() ? '<span class="task-team">' + escape(person.team) + '</span>' : ''}</td>
    ${isManager() ? '<td><span class="assignee">' + avatar(person) + '<span>' + escape(person.name) + '</span></span></td>' : ''}
    <td><span class="due ${overdue(task) ? 'late' : ''}">${formatDate(task.dueDate)}</span></td>
    <td>${isManager() ? statusPill(task.status) : `<select class="status-select ${statusClass[task.status]}" data-status="${escape(task.id)}" aria-label="Status for ${escape(task.title)}">
        ${statuses.map(status => '<option' + (status === task.status ? ' selected' : '') + '>' + status + '</option>').join('')}
      </select>`}</td>
    ${isManager() ? `<td class="row-action">${task.status !== 'Done' ? '<button class="icon-button remind-button" data-action="remind" data-id="' + escape(task.id) + '" aria-label="Remind ' + escape(person.name) + ' about ' + escape(task.title) + '" title="Send reminder">' + icon('bell', '♧') + '</button>' : ''}</td>` : ''}
  </tr>`;
}

function taskList(tasks, compact = false) {
  if (!tasks.length) return '<div class="empty"><span aria-hidden="true">✓</span><strong>No tasks to show</strong><p>' +
    (!compact && (state.filter !== 'All' || state.member || state.query) ? 'Try changing the filters.' : (isManager() ? 'New tasks will appear here.' : 'Your assigned tasks will appear here.')) + '</p></div>';
  return `<div class="table-wrap"><table>
    <thead><tr><th scope="col">Task</th>${isManager() ? '<th scope="col">Assignee</th>' : ''}<th scope="col">Due date</th><th scope="col">Status</th>${isManager() ? '<th scope="col"><span class="sr-only">Actions</span></th>' : ''}</tr></thead>
    <tbody>${tasks.map(taskRow).join('')}</tbody>
  </table></div>`;
}

function sortedTasks() {
  return [...state.data.tasks].sort((first, second) => {
    if ((first.status === 'Done') !== (second.status === 'Done')) return first.status === 'Done' ? 1 : -1;
    return (first.dueDate || '9999').localeCompare(second.dueDate || '9999') || second.createdAt.localeCompare(first.createdAt);
  });
}

function workloadRow(person) {
  const open = state.data.tasks.filter(task => task.assigneeId === person.id && task.status !== 'Done');
  const late = open.filter(overdue).length;
  return `<button class="workload-row" data-action="member-tasks" data-id="${escape(person.id)}">
    ${avatar(person)}<span class="workload-name"><strong>${escape(person.name)}</strong><small>${escape(person.team)}</small></span>
    <span class="workload-count">${open.length} open${late ? '<small class="late">' + late + ' overdue</small>' : ''}</span>
  </button>`;
}

function overview() {
  const name = escape(state.data.user.name.split(' ')[0]);
  return `${pageHeader('Team overview', 'Track assignments and follow up across your teams.', newTaskButton)}
    <section class="hero">
      <div class="hero-copy"><div class="hero-date">${escape(formatDate(state.data.today, true))}</div><h2>Welcome, ${name}.</h2><p>Here’s what’s happening across your branch.</p></div>
      ${artwork}
    </section>
    ${summary()}
    <div class="overview-grid">
      <section class="card task-panel"><div class="card-heading"><div><h2>Team tasks</h2><p>Open tasks with the closest due dates.</p></div><button class="text-button link-button" data-action="navigate" data-id="tasks">View all <span aria-hidden="true">→</span></button></div>
        ${taskList(sortedTasks().filter(task => task.status !== 'Done').slice(0, 5), true)}
      </section>
      <section class="card workload"><div class="card-heading"><div><h2>Team workload</h2><p>Open tasks by person.</p></div></div>
        <div class="workload-list">${state.data.members.length ? state.data.members.map(workloadRow).join('') : '<p class="workload-empty">Add a team member to assign tasks.</p>'}</div>
        <button class="workload-footer text-button link-button" data-action="navigate" data-id="team">View team <span aria-hidden="true">→</span></button>
      </section>
    </div>`;
}

function filteredTasks() {
  const query = state.query.toLowerCase().trim();
  return sortedTasks().filter(task => {
    if (state.member && task.assigneeId !== state.member) return false;
    if (query && ![task.title, task.description, ...(isManager() ? [memberById(task.assigneeId).name, memberById(task.assigneeId).team] : [])].some(value => value.toLowerCase().includes(query))) return false;
    if (state.filter === 'All') return true;
    if (state.filter === 'Open') return task.status !== 'Done';
    if (state.filter === 'Due today') return task.status !== 'Done' && task.dueDate === state.data.today;
    if (state.filter === 'Overdue') return overdue(task);
    return state.filter === task.status;
  });
}

function taskPage() {
  const manager = isManager();
  const filters = ['All', ...((state.filter === 'Open' || state.filter === 'Due today') ? [state.filter] : []), 'To do', 'In progress', 'Done', 'Overdue'];
  return `${manager
    ? pageHeader('All tasks', 'View and manage assignments across every team.', newTaskButton)
    : pageHeader('My tasks', 'See your assignments and update your progress.')}
    ${manager ? '' : summary()}
    <section class="card task-panel full-task-panel" aria-label="${manager ? 'All tasks' : 'My tasks'}">
      <div class="task-toolbar">
        <div class="filters" aria-label="Filter by task status">${filters.map(filter => `<button class="filter ${state.filter === filter ? 'selected' : ''}" data-action="filter" data-id="${filter}" aria-pressed="${state.filter === filter}">${filter}</button>`).join('')}</div>
        <div class="task-search">
          <input type="search" id="task-search" aria-label="Search tasks" placeholder="Search tasks" value="${escape(state.query)}">
          ${manager ? `<select id="member-filter" aria-label="Filter by assignee"><option value="">All team members</option>${state.data.members.map(person => '<option value="' + escape(person.id) + '"' + (person.id === state.member ? ' selected' : '') + '>' + escape(person.name) + '</option>').join('')}</select>` : ''}
        </div>
      </div>
      <div id="task-results">${taskList(filteredTasks())}</div>
    </section>`;
}

function teamPage() {
  const addMember = prototypeRequest ? '' : '<button class="button primary" data-action="new-member"><span aria-hidden="true">＋</span> Add member</button>';
  return `${pageHeader('Team', 'See assignments by team member.', addMember)}
    <section class="card team-panel">${state.data.members.length ? state.data.members.map(workloadRow).join('') : '<div class="empty"><strong>No team members yet</strong><p>Add a member to start assigning tasks.</p></div>'}</section>`;
}

function reminderPage() {
  const manager = isManager();
  const items = state.data.reminders;
  return `${pageHeader('Reminders', manager ? 'Follow-ups you’ve sent to team members.' : 'Follow-ups from your manager.')}
    <section class="card reminder-panel">${items.length ? items.map(item => {
      const canOpen = state.data.tasks.some(task => task.id === item.taskId);
      return `<article class="reminder-row">
        <span class="reminder-mark" aria-hidden="true">${icon('bell', '♧')}</span>
        <div class="reminder-content">
          <div class="reminder-meta">${escape(manager ? 'To ' + memberById(item.recipientId).name : 'From ' + item.senderName)} · ${escape(formatDate(item.createdAt))}${!manager && !item.readAt ? ' <span class="unread-label">Unread</span>' : ''}</div>
          <h2>${canOpen ? '<button class="text-button task-title" data-action="task" data-id="' + escape(item.taskId) + '">' + escape(item.taskTitle) + '</button>' : escape(item.taskTitle)}</h2>
          <p>${escape(item.message)}</p>
          ${manager ? '<small class="reminder-meta">' + (item.readAt ? 'Read' : 'Sent') + '</small>' : ''}
        </div>
        ${!manager && !item.readAt ? '<button class="button secondary" data-action="read" data-id="' + escape(item.id) + '">Mark as read</button>' : ''}
      </article>`;
    }).join('') : '<div class="empty"><span aria-hidden="true">' + icon('bell', '♧') + '</span><strong>No reminders yet</strong><p>' + (manager ? 'Use the bell on an open task to send a reminder.' : 'Reminders from your manager will appear here.') + '</p></div>'}</section>`;
}

function render() {
  if (!state.data) return showLogin();
  const pages = { overview, tasks: taskPage, mine: taskPage, team: teamPage, reminders: reminderPage };
  app.innerHTML = `<div class="shell">${sidebar()}<div class="workspace">
    <header class="topbar">
      <div class="breadcrumb">Workspace <span aria-hidden="true">/</span> <strong>${navigation[state.page][0]}</strong></div>
      <div class="header-tools"><button class="icon-button header-reminders" data-action="navigate" data-id="reminders" aria-label="Reminders${unreadCount() ? ', ' + unreadCount() + ' unread' : ''}">${icon('bell', '♧')}${unreadCount() ? '<i></i>' : ''}</button>${avatar(state.data.user)}</div>
    </header>
    <main class="content" id="main-content">${pages[state.page]()}</main>
  </div></div>`;
}

function navigate(page, filter = 'All', member = '') {
  state.page = page;
  state.filter = filter;
  state.member = member;
  state.query = '';
  render();
  window.scrollTo(0, 0);
}

async function refresh({ initial = false, background = false } = {}) {
  const next = await api('dashboard');
  if (background && (JSON.stringify(next) === JSON.stringify(state.data) || dialog.open || document.activeElement?.matches('main input, main select, main button'))) return;
  state.data = next;
  if (initial || !state.page) state.page = isManager() ? 'overview' : 'mine';
  render();
}

function showDialog(title, contents) {
  dialog.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">${title}</h2><button class="icon-button close-dialog" data-action="close" aria-label="Close">×</button></div>${contents}`;
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector('input:not([type=hidden]), textarea, select') || dialog.querySelector('.close-dialog')).focus();
}

const formError = '<p class="form-error" role="alert" hidden></p>';
const formActions = label => `<div class="dialog-actions"><button type="button" class="button secondary" data-action="close">Cancel</button><button type="submit" class="button primary">${label}</button></div>`;

function taskDialog(task) {
  if (!task && !state.data.members.length) {
    showDialog('Add a team member first', '<p class="section-description">A task needs a team member to assign it to.</p><div class="dialog-actions"><button class="button primary" data-action="new-member">Add member</button></div>');
    return;
  }
  if (!isManager()) {
    showDialog(escape(task.title), `<div class="detail-body"><div class="detail-meta">${statusPill(task.status)}<span>Due ${formatDate(task.dueDate)}</span></div>
      <p class="task-description">${escape(task.description || 'No instructions were added.')}</p>
      <form data-form="member-status" data-id="${escape(task.id)}"><label>Status<select name="status">${statuses.map(status => '<option' + (status === task.status ? ' selected' : '') + '>' + status + '</option>').join('')}</select></label>${formError}${formActions('Save status')}</form>
    </div>`);
    return;
  }
  showDialog(task ? 'Edit task' : 'New task', `<form data-form="task" data-id="${escape(task?.id)}">
    <label>Task title<input name="title" required maxlength="120" value="${escape(task?.title)}" placeholder="Enter a task title"></label>
    <div class="form-grid"><label>Assign to<select name="assigneeId" required><option value="">Choose a team member</option>${state.data.members.map(person =>
      '<option value="' + escape(person.id) + '"' + (task?.assigneeId === person.id ? ' selected' : '') + '>' + escape(person.name) + '</option>').join('')}</select></label>
      <label>Due date <small>(optional)</small><input type="date" name="dueDate" value="${escape(task?.dueDate)}"></label></div>
    ${task ? '<label>Status<select name="status">' + statuses.map(status => '<option' + (status === task.status ? ' selected' : '') + '>' + status + '</option>').join('') + '</select></label>' : ''}
    <label>Instructions <small>(optional)</small><textarea name="description" rows="3" maxlength="1000" placeholder="Add any details the assignee needs">${escape(task?.description)}</textarea></label>
    ${formError}${formActions(task ? 'Save changes' : 'Assign task')}
  </form>`);
}

function reminderDialog(task) {
  const person = memberById(task.assigneeId);
  showDialog('Send reminder', `<p class="section-description">To ${escape(person.name)} about <strong>${escape(task.title)}</strong></p>
    <form data-form="reminder" data-id="${escape(task.id)}"><input type="hidden" name="assigneeId" value="${escape(task.assigneeId)}"><label>Message<textarea name="message" rows="4" required maxlength="500">Hi ${escape(person.name.split(' ')[0])}, please post an update on this task when you can.</textarea></label>${formError}${formActions('Send reminder')}</form>`);
}

function memberDialog() {
  showDialog('Add a team member', `<form data-form="member">
    <label>Full name<input name="name" required maxlength="80" autocomplete="off"></label>
    <label>Team<input name="team" required maxlength="60" list="team-names" autocomplete="off"></label>
    <datalist id="team-names">${[...new Set(state.data.members.map(person => person.team))].map(team => '<option value="' + escape(team) + '"></option>').join('')}</datalist>
    <label>Email address<input name="email" type="email" required maxlength="180" autocomplete="off"></label>
    <label>Password <small>(at least 10 characters)</small><input name="password" type="password" required minlength="10" maxlength="128" autocomplete="new-password"></label>
    <p class="section-description">Share these sign-in details with the team member directly.</p>
    ${formError}${formActions('Add member')}
  </form>`);
}

function formMessage(form, message) {
  const error = form.querySelector('.form-error');
  error.textContent = message;
  error.hidden = !message;
}

async function logIn(credentials) {
  await api('login', 'POST', credentials);
  await refresh({ initial: true });
}

function loggedOut() {
  if (dialog.open) dialog.close();
  state.data = null;
  state.page = '';
  state.filter = 'All';
  state.member = '';
  state.query = '';
  toast.hidden = true;
  showLogin();
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('#login-form, [data-form]')) return;
  event.preventDefault();
  const button = form.querySelector('[type="submit"]');
  if (button.disabled) return;
  button.disabled = true;
  formMessage(form, '');
  const values = Object.fromEntries(new FormData(form));
  try {
    if (form.id === 'login-form') {
      await logIn(values);
      return;
    }
    const id = form.dataset.id;
    let message;
    if (form.dataset.form === 'task') {
      await api(id ? 'tasks/' + id : 'tasks', id ? 'PATCH' : 'POST', values);
      message = id ? 'Task updated.' : 'Task assigned.';
    } else if (form.dataset.form === 'member-status') {
      await api('tasks/' + id, 'PATCH', values);
      message = 'Status updated.';
    } else if (form.dataset.form === 'reminder') {
      await api('tasks/' + id + '/remind', 'POST', values);
      message = 'Reminder sent.';
    } else {
      await api('members', 'POST', values);
      message = 'Team member added.';
    }
    dialog.close();
    showToast(message);
    try {
      await refresh();
    } catch (error) {
      if (error.status === 401) loggedOut();
      showToast(message + ' Refresh the page to see the change.');
    }
  } catch (error) {
    if (error.status === 401 && form.id !== 'login-form') {
      loggedOut();
      showToast(error.message);
    } else {
      formMessage(form, error.message);
    }
  } finally {
    button.disabled = false;
  }
});

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const { action, id } = button.dataset;
  try {
    if (action === 'demo') {
      button.disabled = true;
      const form = document.querySelector('#login-form') || document.querySelector('.login-panel');
      formMessage(form, '');
      const demoId = id === 'selected-member' ? document.querySelector('#prototype-member').value : id;
      await logIn({ email: demoId + '@branch.test', password: 'BranchDemo26!' });
    } else if (action === 'logout') {
      await api('logout', 'POST', {});
      loggedOut();
    } else if (action === 'navigate') {
      navigate(id);
    } else if (action === 'shortcut') {
      navigate(isManager() ? 'tasks' : 'mine', id);
    } else if (action === 'filter') {
      state.filter = id;
      render();
      [...app.querySelectorAll('.filter')].find(entry => entry.dataset.id === id)?.focus();
    } else if (action === 'member-tasks') {
      navigate('tasks', 'All', id);
    } else if (action === 'new-task') {
      taskDialog();
    } else if (action === 'task' || action === 'remind') {
      const task = state.data.tasks.find(entry => entry.id === id);
      if (task) (action === 'task' ? taskDialog : reminderDialog)(task);
    } else if (action === 'new-member') {
      memberDialog();
    } else if (action === 'close') {
      dialog.close();
    } else if (action === 'read') {
      button.disabled = true;
      await api('reminders/' + id + '/read', 'POST', {});
      await refresh();
      showToast('Reminder marked as read.');
    }
  } catch (error) {
    if (action === 'demo') {
      formMessage(document.querySelector('#login-form') || document.querySelector('.login-panel'), error.message);
    } else {
      if (error.status === 401) loggedOut();
      showToast(error.message);
    }
  } finally {
    button.disabled = false;
  }
});

function renderTaskResults() {
  document.querySelector('#task-results').innerHTML = taskList(filteredTasks());
}

document.addEventListener('input', event => {
  if (event.target.id !== 'task-search') return;
  state.query = event.target.value;
  renderTaskResults();
});

document.addEventListener('change', async event => {
  const select = event.target;
  if (select.id === 'member-filter') {
    state.member = select.value;
    renderTaskResults();
    return;
  }
  if (!select.dataset.status) return;
  const task = state.data.tasks.find(entry => entry.id === select.dataset.status);
  select.disabled = true;
  try {
    const updated = await api('tasks/' + task.id, 'PATCH', { status: select.value });
    Object.assign(task, updated);
    render();
    [...app.querySelectorAll('[data-status]')].find(entry => entry.dataset.status === task.id)?.focus();
    showToast('Status updated.');
  } catch (error) {
    if (error.status === 401) loggedOut();
    else if (error.status === 404) await refresh().catch(() => {});
    select.value = task.status;
    showToast(error.message);
  } finally {
    select.disabled = false;
  }
});

async function checkForUpdates() {
  if (!state.data || document.hidden) return;
  try {
    await refresh({ background: true });
  } catch (error) {
    if (error.status === 401) loggedOut();
  }
}

document.addEventListener('visibilitychange', checkForUpdates);
setInterval(checkForUpdates, 15000);

async function start() {
  try {
    state.demo = (await api('settings')).demoEnabled;
    await refresh({ initial: true });
  } catch (error) {
    if (error.status === 401) showLogin();
    else app.innerHTML = '<main class="loading">Could not open Branch Desk. <button class="button secondary" id="retry">Retry</button></main>';
    document.querySelector('#retry')?.addEventListener('click', start);
  }
}
start();
