// iPhone local notifications. The phone schedules them itself, so there is no
// server. Whether they are shown is decided in iOS Settings, not in the app.
// The whole set is rebuilt whenever the tasks or the alert time change.
import { LocalNotifications } from "@capacitor/local-notifications";
import { isCapacitorNative } from "./api.js";
import {
  isRecurrenceDueToday,
  isDoneForNow,
  isSlotDoneToday,
  formatTimeStr,
} from "./quadrants.js";

// iOS keeps at most 64 pending notifications per app.
const MAX_PENDING = 60;
const DAYS_AHEAD = 60;

export function getAlertTime() {
  return localStorage.getItem("ios_notify_time") || "09:00";
}

function atTime(day, hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

// The next alerts, soonest first. `defaultTime` is used for tasks that have a
// date but no time of their own.
export function upcomingNotifications(tasks, now, defaultTime) {
  const out = [];
  const add = (task, at, body) => {
    if (at > now) out.push({ title: task.title, body, at });
  };

  for (const task of tasks) {
    if (!task.recurrence) {
      if (task.completed || !task.dueDate) continue;
      const [y, m, d] = task.dueDate.split("-").map(Number);
      add(task, atTime(new Date(y, m - 1, d), defaultTime), "Due today");
      continue;
    }

    const times = task.recurrence.times || [];
    for (let i = 0; i < DAYS_AHEAD; i++) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      if (!isRecurrenceDueToday(task.recurrence, day)) continue;
      // Several times a day: each time has its own checkbox.
      if (times.length > 1) {
        for (const t of times) {
          if (i === 0 && isSlotDoneToday(task, t, now)) continue;
          add(task, atTime(day, t), `Scheduled for ${formatTimeStr(t)}`);
        }
      } else if (!(i === 0 && isDoneForNow(task, now))) {
        add(task, atTime(day, times[0] || defaultTime), "Due today");
      }
    }
  }

  return out.sort((a, b) => a.at - b.at).slice(0, MAX_PENDING);
}

let latestTasks = null;
let scheduledSignature = null;
let queue = Promise.resolve();

async function rebuild(force) {
  if (!latestTasks) return; // not loaded yet

  let { display } = await LocalNotifications.checkPermissions();
  // Ask once; after that it is changed in iOS Settings.
  if (display.startsWith("prompt")) ({ display } = await LocalNotifications.requestPermissions());
  const list = display === "granted" ? upcomingNotifications(latestTasks, new Date(), getAlertTime()) : [];
  const signature = JSON.stringify(list);
  if (!force && signature === scheduledSignature) return;

  const { notifications: pending } = await LocalNotifications.getPending();
  if (pending.length) {
    await LocalNotifications.cancel({ notifications: pending.map(({ id }) => ({ id })) });
  }
  if (list.length) {
    await LocalNotifications.schedule({
      notifications: list.map(({ title, body, at }, i) => ({
        id: i + 1,
        title,
        body,
        sound: "default",
        schedule: { at, allowWhileIdle: true },
      })),
    });
  }
  scheduledSignature = signature;
}

// Safe to call often: it does nothing unless the set of alerts has changed.
export function syncNotifications(tasks, { force = false } = {}) {
  if (!isCapacitorNative()) return Promise.resolve();
  if (tasks) latestTasks = tasks;
  queue = queue.then(() => rebuild(force)).catch((err) => console.warn("notifications:", err.message));
  return queue;
}

export async function notificationPermission() {
  return (await LocalNotifications.checkPermissions()).display;
}

export function setAlertTime(time) {
  localStorage.setItem("ios_notify_time", time);
  return syncNotifications(null, { force: true });
}

// Permission may have changed in iOS Settings while the app was away.
if (typeof document !== "undefined" && isCapacitorNative()) {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") syncNotifications(null, { force: true });
  });
}
