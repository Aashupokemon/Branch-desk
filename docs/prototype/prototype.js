(() => {
  const dataKey = 'branch-desk-browser-demo-v1';
  const roleKey = 'branch-desk-browser-demo-role';
  const statuses = ['To do', 'In progress', 'Done'];
  const manager = { id: 'manager', name: 'Morgan Lee', team: 'Branch management', role: 'manager', color: 'teal' };
  const members = [
    { id: 'asha', name: 'Asha Mehta', team: 'Operations', role: 'member', color: 'lilac' },
    { id: 'ravi', name: 'Ravi Shah', team: 'Customer Service', role: 'member', color: 'blue' },
    { id: 'meera', name: 'Meera Nair', team: 'Operations', role: 'member', color: 'peach' },
    { id: 'daniel', name: 'Daniel Kim', team: 'Customer Service', role: 'member', color: 'teal' },
  ];
  let memoryData;
  let memoryRole = '';

  function dateIn(days) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function seed() {
    const time = new Date().toISOString();
    const samples = [
      ['Reconcile the weekly cash report', 'asha', -2, 'In progress', 'Check the totals against the branch ledger.'],
      ['Review the customer callback list', 'ravi', 0, 'To do', 'Confirm the next contact date for each customer.'],
      ['Complete the branch opening checklist', 'meera', 0, 'In progress', 'Record any exceptions from the opening checks.'],
      ['Prepare the weekly service summary', 'daniel', 1, 'To do', 'Summarize service volumes and open issues.'],
      ['Update the counter coverage roster', 'asha', 2, 'To do', 'Confirm availability for next week.'],
      ['File the deposit records', 'meera', -1, 'Done', 'Put the signed records in the branch archive.'],
    ];
    const tasks = samples.map(([title, assigneeId, days, status, description], index) => ({
      id: 'sample-' + index, title, assigneeId, status, description, dueDate: dateIn(days), createdAt: time, updatedAt: time,
    }));
    return { tasks, reminders: [] };
  }

  function save(data) {
    memoryData = data;
    try {
      localStorage.setItem(dataKey, JSON.stringify(data));
    } catch {
      // The demo still works in this tab when browser storage is disabled.
    }
  }

  function load() {
    try {
      const stored = localStorage.getItem(dataKey);
      if (stored) return JSON.parse(stored);
    } catch {
      // Use the in-tab copy when browser storage is unavailable.
    }
    const data = memoryData || seed();
    save(data);
    return data;
  }

  function currentRole() {
    try {
      return sessionStorage.getItem(roleKey);
    } catch {
      return memoryRole;
    }
  }

  function setRole(role) {
    memoryRole = role;
    try {
      if (role) sessionStorage.setItem(roleKey, role);
      else sessionStorage.removeItem(roleKey);
    } catch {
      // An in-tab role is enough for the demo.
    }
  }

  function fail(status, message) {
    throw Object.assign(new Error(message), { status });
  }

  function taskFields(input) {
    const title = input.title?.trim().slice(0, 120);
    if (!title) fail(400, 'Enter a task title.');
    if (!members.some(person => person.id === input.assigneeId)) fail(400, 'Choose a team member.');
    return {
      title, assigneeId: input.assigneeId, dueDate: input.dueDate || '', description: input.description?.trim().slice(0, 1000) || '',
    };
  }

  window.branchDeskPrototypeMembers = members;
  window.branchDeskPrototypeRequest = (route, method, input = {}) => {
    if (route === 'settings' && method === 'GET') return { app: 'branch-desk', demoEnabled: true };
    if (route === 'login' && method === 'POST') {
      const profile = [manager, ...members].find(person => person.id + '@branch.test' === input.email);
      if (!profile || input.password !== 'BranchDemo26!') fail(401, 'Choose a demo role to continue.');
      setRole(profile.id);
      return profile;
    }
    if (route === 'logout' && method === 'POST') {
      setRole('');
      return {};
    }

    const user = [manager, ...members].find(person => person.id === currentRole());
    if (!user) fail(401, 'Choose a demo role to continue.');
    const isManager = user.role === 'manager';
    const data = load();

    if (route === 'dashboard' && method === 'GET') {
      return {
        user,
        members: isManager ? members : [],
        tasks: isManager ? data.tasks : data.tasks.filter(task => task.assigneeId === user.id),
        reminders: isManager ? data.reminders : data.reminders.filter(reminder => reminder.recipientId === user.id),
        today: dateIn(0),
      };
    }

    if (route === 'tasks' && method === 'POST') {
      if (!isManager) fail(403, 'Manager access is required.');
      const timestamp = new Date().toISOString();
      const task = { ...taskFields(input), id: crypto.randomUUID(), status: 'To do', createdAt: timestamp, updatedAt: timestamp };
      data.tasks.unshift(task);
      save(data);
      return task;
    }

    const taskRoute = route.match(/^tasks\/([\w-]+)(\/remind)?$/);
    if (taskRoute) {
      const task = data.tasks.find(entry => entry.id === taskRoute[1]);
      if (!task || (!isManager && task.assigneeId !== user.id)) fail(404, 'Task not found.');
      if (method === 'POST' && taskRoute[2]) {
        if (!isManager) fail(403, 'Manager access is required.');
        if (task.status === 'Done') fail(409, 'This task is already done.');
        if (input.assigneeId !== task.assigneeId) fail(409, 'The assignee changed. Open the task again.');
        const message = input.message?.trim().slice(0, 500);
        if (!message) fail(400, 'Enter a reminder message.');
        const reminder = {
          id: crypto.randomUUID(), taskId: task.id, taskTitle: task.title, recipientId: task.assigneeId,
          senderName: user.name, message, createdAt: new Date().toISOString(), readAt: null,
        };
        data.reminders.unshift(reminder);
        save(data);
        return reminder;
      }
      if (method === 'PATCH' && !taskRoute[2]) {
        if (!isManager && Object.keys(input).some(key => key !== 'status')) fail(403, 'Team members can only update task status.');
        if (!statuses.includes(input.status)) fail(400, 'Choose a valid status.');
        if (isManager && input.title !== undefined) Object.assign(task, taskFields(input));
        Object.assign(task, { status: input.status, updatedAt: new Date().toISOString() });
        save(data);
        return task;
      }
    }

    const reminderRoute = route.match(/^reminders\/([\w-]+)\/read$/);
    if (method === 'POST' && reminderRoute) {
      const reminder = data.reminders.find(entry => entry.id === reminderRoute[1] && entry.recipientId === user.id);
      if (!reminder) fail(404, 'Reminder not found.');
      if (!reminder.readAt) reminder.readAt = new Date().toISOString();
      save(data);
      return {};
    }
    fail(404, 'That action is unavailable in the prototype.');
  };

  document.querySelector('#reset-prototype')?.addEventListener('click', () => {
    if (!window.confirm('Reset this browser’s Branch Desk demo to the sample tasks?')) return;
    save(seed());
    setRole('');
    window.location.reload();
  });
})();
