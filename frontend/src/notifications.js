// iPhone local notifications. The phone schedules them itself, so there is no
// server. The whole set is rebuilt whenever the tasks or the settings change.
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

export function getNotificationSettings() {
  return {
    enabled: localStorage.getItem("ios_notify") === "1",
    time: localStorage.getItem("ios_notify_time") || "09:00",
  };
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
  const { enabled, time } = getNotificationSettings();
  // Settings can change before the tasks have loaded; wait for them.
  if (enabled && !latestTasks) return;

  const allowed = enabled && (await LocalNotifications.checkPermissions()).display === "granted";
  const list = allowed ? upcomingNotifications(latestTasks, new Date(), time) : [];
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

// Returns false if iOS permission was refused.
export async function setNotificationSettings({ enabled, time }) {
  if (enabled !== undefined) {
    if (enabled && (await LocalNotifications.requestPermissions()).display !== "granted") {
      return false;
    }
    localStorage.setItem("ios_notify", enabled ? "1" : "0");
  }
  if (time) localStorage.setItem("ios_notify_time", time);
  await syncNotifications(null, { force: true });
  return true;
}
