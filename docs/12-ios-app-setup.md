# Install Eisenhower Matrix on your iPhone

The iOS app is the same React frontend wrapped with
[Capacitor](https://capacitorjs.com). It has no server: it reads and writes
`tasks.json` and `metadata.json` in your data repo
(`tatharoy/MyTasksAndSchedules`) through the GitHub API.

The app has been built and run in the iOS Simulator (Xcode 26.5). Installing on
a physical iPhone has not been tried yet.

## What you need

- A Mac with Xcode 15 or later
- Your paid Apple Developer account
- An iPhone on iOS 15.4 or later, and a cable
- Your GitHub account

## Part 1: Check the data repo

1. Open <https://github.com/tatharoy/MyTasksAndSchedules>.
2. Confirm that `tasks.json` and `metadata.json` are at the top level of the
   `main` branch. The app cannot create them.
3. If either is missing, add it on GitHub (**Add file -> Create new file**):
   - `tasks.json` containing `{ "tasks": [] }`
   - `metadata.json` containing `{ "title": "Eisenhower Matrix", "tags": [] }`

## Part 2: Create a GitHub token

The app needs a token to reach that repo.

1. Open <https://github.com/settings/personal-access-tokens/new>.
2. Name it `Eisenhower iPhone` and pick an expiry date.
3. Under **Repository access**, choose **Only select repositories** and select
   `MyTasksAndSchedules`.
4. Under **Permissions -> Repository permissions**, set **Contents** to
   **Read and write**.
5. Click **Generate token** and copy it. It is shown only once. Save it in your
   password manager.

## Part 3: Prepare the Mac (one time)

1. Install Xcode from the Mac App Store, open it once, and let it install the
   iOS components.
2. In **Xcode -> Settings -> Accounts**, sign in with your developer Apple ID.
3. Install [Homebrew](https://brew.sh) if you don't have it, then:

```bash
brew install node cocoapods
```

Node must be 18 or newer (`node -v`).

## Part 4: Get the code and build it

In Terminal on the Mac:

```bash
git clone https://github.com/tatharoy/EisenhowerMatrix.git
cd EisenhowerMatrix/frontend
npm install
npm run build
npx cap sync ios
open ios/App/App.xcworkspace
```

`npx cap sync ios` copies the built app into the Xcode project and runs
`pod install`. Always open the `.xcworkspace`, not the `.xcodeproj`.

Copying only the `frontend/ios` folder to the Mac does not work: the project
depends on files in `frontend/node_modules`.

## Part 5: Set up signing

1. In Xcode's left panel, click the top **App** item.
2. Under **Targets**, select **App**, then open **Signing & Capabilities**.
3. Tick **Automatically manage signing** and choose your developer team.
4. Leave **Bundle Identifier** as `com.tatharoy.eisenhower`. If Xcode says it is
   unavailable, change it to something unique, such as
   `com.<yourname>.eisenhower`.

## Part 6: Prepare the iPhone

1. Connect it to the Mac with the cable and tap **Trust** on the phone.
2. On the phone, open **Settings -> Privacy & Security -> Developer Mode**, turn
   it on, and restart when asked. If you don't see Developer Mode, keep the
   phone connected with Xcode open and look again.

## Part 7: Install

1. In the device menu at the top of Xcode, pick your iPhone.
2. Press **Cmd+R**. The first build takes a few minutes.
3. Keep the phone unlocked. The app installs and opens.
4. If iOS says the developer is untrusted, go to **Settings -> General ->
   VPN & Device Management**, tap your developer entry, and tap **Trust**.

The app now stays on your phone without the cable. With a paid account, a build
installed this way runs for up to a year; rebuild to renew it.

## Part 8: Connect the app

First save the token in the iPhone's **Passwords** app (iOS 18 or later; on
earlier versions, **Settings -> Passwords**): tap **+**, set the website to
`github.com`, the user name to `tatharoy`, and the password to the token from
Part 2. If you already have a `github.com` entry for signing in, leave it and
give this one a recognisable title.

Then open the app, tap the token field, tap the key or **Passwords** button
above the keyboard, and choose that entry. Check the other fields:

| Field | Value |
|---|---|
| Repo owner | `tatharoy` |
| Repo name | `MyTasksAndSchedules` |
| Branch | `main` |

Tap **Connect & Sync**. The app keeps the token in the iPhone Keychain, where
the Siri actions also read it. It does not follow later changes to the
Passwords entry: after renewing the token, use **Re-configure token / repo**
under the gear.

Then add a test task and check that a commit appears in the data repo on GitHub.

Choose a task's box from the menu when you create or edit it. Press and hold
dragging also works.

## Notifications

The app asks for permission the first time it loads your tasks. After that, turn
notifications on or off, and choose sounds and banners, in **iPhone Settings ->
Notifications -> Eisenhower Matrix** (the gear in the app has a button for it).
Tasks with a due date or a repeat day alert at the **Alert time** set under the
gear; daily tasks with their own times alert at those times.

The phone schedules the alerts itself, at most 60 ahead. Changes made on your
computer are picked up the next time you open the app.

If the build fails on a missing `CapacitorLocalNotifications`, run
`pod install` in `frontend/ios/App`.

## How syncing with the Windows and Mac apps works

The phone commits each change straight to GitHub. The desktop app, with git
sync turned on, pulls at startup and once a minute, merging changes made on
both sides. An open screen on either device refreshes every 30 seconds.

This needs the current version of the Windows app; rebuild and reinstall it if
yours is older. Older versions only push.

## Updating the app later

```bash
cd EisenhowerMatrix
git pull
cd frontend
npm install
npm run build
npx cap sync ios
open ios/App/App.xcworkspace
```

Press **Cmd+R**. The new build replaces the old one and keeps your settings.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Signing error | Check the Apple ID in Xcode -> Settings -> Accounts, and the team in Part 5 |
| "No such module 'Capacitor'" | Open `App.xcworkspace`, not `App.xcodeproj` |
| `pod install` fails | Run `npm install` in `frontend/` first, then `npx cap sync ios` |
| Blank white screen | Run `npm run build` and `npx cap sync ios`, then run again |
| Token rejected (401) | The token expired or was copied wrong; create a new one |
| Repo not found (404) | Check owner and repo name, that the token includes that repo, and that `tasks.json` exists |
| Save fails with 403 | The token needs **Contents: Read and write** |

## Voice input

Tap the mic beside the title field and speak; a short pause ends it. The first
time, allow **Speech Recognition** and **Microphone**. To change that later, use
**Open iPhone settings for this app** under the gear. It uses Apple's speech
recognition (English, US), which may send the audio to Apple.

## Siri

Needs iOS 16 or later. Open the app once after connecting it to GitHub, then
say:

| Say | Then Siri asks |
|---|---|
| "Add a task in Eisenhower Matrix" | the title, which box |
| "Add a Schedule task in Eisenhower Matrix" | the title |
| "Complete a task in Eisenhower Matrix" | which task |
| "Move a task in Eisenhower Matrix" | which task, which box |
| "Set a due date in Eisenhower Matrix" | which task, what date |
| "Add a follow up in Eisenhower Matrix" | which task, the note |
| "Rename a task in Eisenhower Matrix" | which task, the new title |

You can say **EM** in place of "Eisenhower Matrix", for example "Add a task in
EM".

The same actions are in the Shortcuts app. Adding works on a locked phone; the
others ask you to unlock, because they read out your task names. Siri does not
delete tasks.

The actions talk to GitHub directly, using the token kept in the iPhone
Keychain. They need a connection. The code is in
`frontend/ios/App/App/SiriIntents.swift` and `TaskStore.swift`.

In the simulator the actions run only if the app is signed with a developer
team, not "Sign to Run Locally".
