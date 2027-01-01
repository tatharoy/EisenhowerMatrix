import { registerPlugin } from "@capacitor/core";

export const NativeBridge = registerPlugin("SiriBridge");

// GitHub REST API adapter for iOS/Capacitor mode.
// Replaces the localhost:4000 Express backend when running as a native app.
// All task data is read from and written to github.com/tatharoy/MyTasksAndSchedules
// (or whatever repo the user configures on first launch).

const CFG_KEY = "gh_cfg";

const isNative = () => !!window.Capacitor?.isNativePlatform?.();

// On iPhone the settings, token included, are stored only in the Keychain
// (which the Siri actions read too). They are held here while the app runs.
let current = null;

// Call once before the first render.
export async function loadGithubConfig() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(CFG_KEY));
  } catch {
    // unreadable: treat as not set up
  }
  if (!isNative()) {
    current = stored;
  } else if (stored?.token) {
    // Saved by an earlier version: move it into the Keychain.
    current = stored;
    await saveGithubConfig(stored);
  } else {
    const saved = await NativeBridge.getConfig();
    current = saved.token ? saved : null;
  }
}

export function getGithubConfig() {
  return current;
}

export async function saveGithubConfig(cfg) {
  if (isNative()) {
    // Throws if the Keychain refuses, leaving any earlier copy in place.
    await NativeBridge.setConfig(cfg || {});
    localStorage.removeItem(CFG_KEY);
  } else if (cfg) {
    localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  } else {
    localStorage.removeItem(CFG_KEY);
  }
  current = cfg;
}

export function isGithubConfigured() {
  const c = getGithubConfig();
  return !!(c && c.token && c.repoOwner && c.repoName);
}

// --- base64 helpers (TextEncoder handles full unicode) ---

function toBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
}

function fromBase64(b64) {
  const binary = atob(b64.replace(/\n/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// --- low-level GitHub Contents API ---

async function ghGet(cfg, filePath) {
  const url = `https://api.github.com/repos/${cfg.repoOwner}/${cfg.repoName}/contents/${filePath}`;
  const res = await fetch(`${url}?ref=${encodeURIComponent(cfg.branch || "main")}`, {
    // GitHub marks responses cacheable; a cached copy would show old tasks and
    // carry an old sha, which makes the next save fail.
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(
      new Error(err.message || `GitHub GET ${filePath} failed: ${res.status}`),
      { status: res.status }
    );
  }
  const data = await res.json();
  const content = JSON.parse(fromBase64(data.content));
  return { content, sha: data.sha };
}

async function ghPut(cfg, filePath, content, sha, message) {
  const url = `https://api.github.com/repos/${cfg.repoOwner}/${cfg.repoName}/contents/${filePath}`;
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message,
      content: toBase64(JSON.stringify(content, null, 2)),
      sha,
      branch: cfg.branch || "main",
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw Object.assign(
      new Error(err.message || `GitHub PUT ${filePath} failed: ${res.status}`),
      { status: res.status }
    );
  }
  return res.json();
}

// tasks.json is { tasks: [...] } -- the same shape the desktop backend writes.
// A bare array is still accepted on read.
function taskList(content) {
  if (Array.isArray(content)) return content;
  if (Array.isArray(content?.tasks)) return content.tasks;
  // Never treat an unrecognized file as empty -- the next save would wipe it.
  throw new Error("tasks.json is not in a recognized format");
}

// --- mutation helpers with conflict retry ---
// On a 409 (stale SHA) the transform is re-applied to the freshly fetched data,
// which correctly merges concurrent edits because all transforms are ID-based.

async function mutateTasks(transformFn, commitMsg, retries = 1) {
  const cfg = getGithubConfig();
  const { content: tasks, sha } = await ghGet(cfg, "tasks.json");
  const newTasks = transformFn(taskList(tasks));
  try {
    await ghPut(cfg, "tasks.json", { tasks: newTasks }, sha, commitMsg);
    return newTasks;
  } catch (err) {
    if (err.status === 409 && retries > 0) {
      return mutateTasks(transformFn, commitMsg, retries - 1);
    }
    throw err;
  }
}

async function mutateMetadata(transformFn, commitMsg, retries = 1) {
  const cfg = getGithubConfig();
  const { content: meta, sha } = await ghGet(cfg, "metadata.json");
  const newMeta = transformFn(meta);
  try {
    await ghPut(cfg, "metadata.json", newMeta, sha, commitMsg);
    return newMeta;
  } catch (err) {
    if (err.status === 409 && retries > 0) {
      return mutateMetadata(transformFn, commitMsg, retries - 1);
    }
    throw err;
  }
}

// --- public API (mirrors the shape of frontend/src/api.js) ---

export const githubApi = {
  list() {
    const cfg = getGithubConfig();
    return ghGet(cfg, "tasks.json").then(({ content }) => taskList(content));
  },

  create({ title, notes, tagId, dueDate, recurrence, isFollowUp, urgent, important }) {
    const newTask = {
      id: crypto.randomUUID(),
      title,
      notes: notes ?? "",
      tagId: tagId ?? null,
      dueDate: dueDate ?? null,
      recurrence: recurrence ?? null,
      lastCompletedDate: null,
      completedSlots: null,
      isFollowUp: !!isFollowUp,
      followUpComments: [],
      completionComment: null,
      urgent: urgent ?? null,
      important: important ?? null,
      completed: false,
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
    return mutateTasks(
      (tasks) => [...tasks, newTask],
      `Add task: ${title}`
    ).then(() => newTask);
  },

  update(id, patch) {
    // Mirror the backend: completedAt follows the completed flag.
    const full =
      patch.completed === undefined
        ? patch
        : { ...patch, completedAt: patch.completed ? new Date().toISOString() : null };
    return mutateTasks(
      (tasks) => tasks.map((t) => (t.id === id ? { ...t, ...full } : t)),
      `Update task`
    ).then((tasks) => tasks.find((t) => t.id === id));
  },

  remove(id) {
    return mutateTasks(
      (tasks) => tasks.filter((t) => t.id !== id),
      `Delete task`
    ).then(() => null);
  },

  addFollowUpComment(id, comment) {
    const entry = { comment, at: new Date().toISOString() };
    return mutateTasks(
      (tasks) =>
        tasks.map((t) =>
          t.id === id
            ? { ...t, followUpComments: [...(t.followUpComments || []), entry] }
            : t
        ),
      `Add follow-up comment`
    ).then((tasks) => tasks.find((t) => t.id === id));
  },

  getMetadata() {
    const cfg = getGithubConfig();
    return ghGet(cfg, "metadata.json")
      .then(({ content }) => content)
      .catch(() => ({ title: "Eisenhower Matrix", tags: [] }));
  },

  updateTitle(title) {
    return mutateMetadata((meta) => ({ ...meta, title }), `Update title`);
  },

  createTag({ name, color }) {
    const tag = { id: crypto.randomUUID(), name, color };
    return mutateMetadata(
      (meta) => ({ ...meta, tags: [...(meta.tags || []), tag] }),
      `Add tag: ${name}`
    ).then(() => tag);
  },

  getConfig() {
    const cfg = getGithubConfig();
    const owner = cfg?.repoOwner || "tatharoy";
    const repo = cfg?.repoName || "MyTasksAndSchedules";
    return Promise.resolve({
      useExternalSync: false,
      externalFolder: null,
      effectiveDbFile: `github:${owner}/${repo}/tasks.json`,
      effectiveMetadataFile: `github:${owner}/${repo}/metadata.json`,
      overriddenByEnv: false,
      reminderSound: localStorage.getItem("ios_sound") || "none",
      reminderIntervalMinutes: +(localStorage.getItem("ios_interval") || 30),
      source: "github",
    });
  },

  updateConfig(patch) {
    if (patch.reminderSound !== undefined) {
      localStorage.setItem("ios_sound", patch.reminderSound);
    }
    if (patch.reminderIntervalMinutes !== undefined) {
      localStorage.setItem("ios_interval", String(patch.reminderIntervalMinutes));
    }
    return this.getConfig();
  },
};
