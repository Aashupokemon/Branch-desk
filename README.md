# Branch Desk

Branch Desk is an Android and web app for assigning branch tasks, tracking status, and sending in-app reminders.

[Try the browser prototype](https://aashupokemon.github.io/Branch-desk/prototype/) · [Project site](https://aashupokemon.github.io/Branch-desk/) · [Download the offline Android APK](https://aashupokemon.github.io/Branch-desk/downloads/branch-desk-offline-prototype.apk)

The prototype runs in your browser with sample tasks and no sign-up. Try assigning a task and sending a reminder as **Manager**, then sign out and choose the assignee to try **My Tasks**. Changes stay in the browser. Use **Reset demo** to start over.

## What each role can do

- **Manager** sees every team's assignments, creates and reassigns tasks, and sends in-app reminders.
- **Team member** sees only their own assignments and reminders and can update task status.

The offline Android prototype includes sample data and saves changes on each device. It runs without a server on Android 7.0 or later.

## Install the server-connected Android app

1. On the Windows computer hosting your tasks, double-click **Start Android Server.cmd**. Keep its window open and note the printed **Wi-Fi** or **Ethernet** address. Close any existing Branch Desk server window before starting this one.
2. On an Android 7.0 or later phone, open the [server-connected APK](https://aashupokemon.github.io/Branch-desk/downloads/branch-desk.apk) and follow the phone's installation prompts. Put the phone and host computer on the same Wi-Fi or local network.
3. Open **Branch Desk**, enter the printed address including `http://` and the port, and tap **Connect**. Use that same address on each phone.
4. Select **Manager** or **Team member** to try the sample accounts. For accounts you create under **Team**, sign in with the assigned email and password.

For a local demo, use a trusted private network. If the phone cannot connect, check the printed address and whether the PC firewall permits incoming access to Node.js on the private network. For regular use with real credentials over a network, host the server behind HTTPS. Reminders appear in the app's **Reminders** inbox.

## Host online with Render

The included [Render Blueprint](render.yaml) defines one Node.js web service and a persistent data disk. Connect this repository to a new Blueprint in the Render dashboard. The configuration selects the paid Starter instance and a 1 GB disk. Review those charges before applying the Blueprint. [Render dashboard](https://dashboard.render.com/) · [Render pricing](https://render.com/pricing)

During initial setup, enter your manager's email and a unique password directly in Render's environment-variable prompts. The hosted workspace starts empty. Keep any existing local data backed up if you intend to migrate it to the hosted workspace.

When the deployment is live, use its HTTPS address to open Branch Desk in a browser or connect from the existing APK. If you already connected to a local server, tap **Server → Change server** in the Android app. Sign in as the manager, then create team accounts under **Team**. Give each team member the same HTTPS address and their individual sign-in details.

Render mounts the data disk at `/var/data`. Keep the service at one instance because Branch Desk stores its workspace in a single file. A service restart preserves tasks, accounts, and reminders and requires users to sign in again. [Render persistent disks](https://render.com/docs/disks)

## Open the app

On Windows, double-click **Start Branch Desk.cmd** and keep the server window open. If the browser doesn’t open automatically, go to [Branch Desk](http://127.0.0.1:3070). You can also run `node server.js` from this folder. The app requires Node.js 20 or later and has no packages to install.

On the sign-in screen, choose **Manager** or **Team member** under **Explore the demo**. To keep both roles open at once, use two browser profiles or use a private window for one role.

| Demo role | Email | Password |
| --- | --- | --- |
| Manager | `manager@branch.test` | `BranchDemo26!` |
| Team member | `asha@branch.test` | `BranchDemo26!` |

## Try the workflow

1. As the manager, open **New task**, choose Asha Mehta, and assign the task.
2. Use the bell beside the task to send Asha a reminder. The **Reminders** screen shows sent reminders and whether the recipient has read them.
3. Sign in as Asha. Open **My tasks**, change the status, and check **Reminders** for the manager’s message.
4. Return to the manager view to see the new status. Open **Team** to view assignments by person or add a team member.

Signed-in views check for changes about every 15 seconds. Reload the page for an immediate refresh.

## Start with a blank workspace

The default workspace includes sample tasks and demo credentials. To create a separate workspace with your own manager account, start the server from PowerShell with a new data file and your chosen credentials. Substitute your email and password before running these commands.

```powershell
$env:BRANCH_DESK_EMPTY = '1'
$env:BRANCH_DESK_DATA = Join-Path $PWD 'data/branch-workspace.json'
$env:BRANCH_DESK_MANAGER_NAME = 'Branch Manager'
$env:BRANCH_DESK_MANAGER_EMAIL = 'manager@example.com'
$env:BRANCH_DESK_MANAGER_PASSWORD = Read-Host 'Choose a manager password of at least 10 characters'
node server.js
```

Add team-member accounts from **Team**. Tasks, accounts, and reminders are saved under `data/` by default. Keep using the same data file when restarting. Reminders appear inside the app.

## Build and check the source

Run `npm run check` to check the Node.js server and browser JavaScript. Run `npm test` to verify assignment, per-user access, status changes, reminders, and persistent storage. The server and tests have no package dependencies.

After editing `public/app.js` or `public/styles.css`, run `npm run sync:prototype` to update the matching assets published with the browser prototype.

To build the server-connected Android client, open the `android/` folder as a project in Android Studio. It uses Android SDK 35 and Android Gradle Plugin 8.9.1. Android Studio can build an APK using a local signing key. Use the signed server-connected APK above for installs that should share its signing identity.
