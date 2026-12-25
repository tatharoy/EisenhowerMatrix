const { exec, execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { mergers } = require("./mergeData");

// ---------------------------------------------------------------------------
// Keeps a git folder in step with its remote: commit local changes, pull the
// other devices' changes, push. Runs a few seconds after the last local write
// (debounced, so a burst of edits becomes one commit) and whenever syncNow()
// is called.
//
// It assumes the folder is ALREADY a git repository with a remote configured
// and push access already working (SSH key or a credential helper). The app
// never handles credentials and never runs `git init`, `git remote add`, or
// anything else that could surprise you.
// ---------------------------------------------------------------------------

const COMMIT_MESSAGE = "Update Tatha's Schedule data";
// Never stop to ask for a password: this runs unattended, often hidden.
const gitEnv = () => ({ ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" });

// Network commands run asynchronously so the server stays responsive.
function run(cmd, cwd) {
  return new Promise((resolve) => {
    exec(cmd, { cwd, timeout: 30000, env: gitEnv() }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: (stdout || "").trim(), stderr: (stderr || "").trim(), err });
    });
  });
}

// Local commands run synchronously: nothing else in this process can write the
// data files while they are being committed or merged.
function git(folder, ...args) {
  return execFileSync("git", args, {
    cwd: folder,
    env: gitEnv(),
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 30000,
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
}

function isGitRepo(folder) {
  try {
    return fs.existsSync(path.join(folder, ".git"));
  } catch {
    return false;
  }
}

function commitLocal(folder) {
  git(folder, "add", "-A");
  if (git(folder, "status", "--porcelain")) git(folder, "commit", "-m", COMMIT_MESSAGE);
}

function readAt(folder, rev, file) {
  let text;
  try {
    text = git(folder, "show", `${rev}:${file}`);
  } catch {
    return undefined; // the file doesn't exist in that revision
  }
  return JSON.parse(text.replace(/^\uFEFF/, ""));
}

// Brings the fetched remote commits into the local branch. Returns true if
// anything came in. On failure the folder is left as it was before.
function integrate(folder) {
  commitLocal(folder); // includes anything written while we were fetching
  const [ahead, behind] = git(folder, "rev-list", "--left-right", "--count", "HEAD...@{u}")
    .split(/\s+/)
    .map(Number);
  if (!behind) return false;
  if (!ahead) {
    git(folder, "merge", "--ff-only", "@{u}");
    return true;
  }

  const base = git(folder, "merge-base", "HEAD", "@{u}");
  try {
    try {
      git(folder, "merge", "--no-commit", "--no-ff", "@{u}");
    } catch {
      // Text conflicts are expected; the data files are rewritten below.
    }
    git(folder, "rev-parse", "--verify", "MERGE_HEAD");
    for (const [file, merge] of Object.entries(mergers)) {
      const ours = readAt(folder, "HEAD", file);
      const theirs = readAt(folder, "MERGE_HEAD", file);
      if (ours === undefined || theirs === undefined) continue;
      const merged = merge(readAt(folder, base, file), ours, theirs);
      fs.writeFileSync(path.join(folder, file), JSON.stringify(merged, null, 2));
      git(folder, "add", "--", file);
    }
    const unresolved = git(folder, "diff", "--name-only", "--diff-filter=U");
    if (unresolved) throw new Error(`conflict in ${unresolved}; resolve it by hand`);
    git(folder, "commit", "-m", `${COMMIT_MESSAGE} (merge)`);
    return true;
  } catch (err) {
    try {
      git(folder, "merge", "--abort");
    } catch {
      // no merge in progress
    }
    throw err;
  }
}

async function syncFolder(folder) {
  if (!isGitRepo(folder)) {
    throw new Error(
      `${folder} doesn't look like a git repository yet (no .git folder). Run "git init" and add a remote there first.`
    );
  }
  // Don't touch a merge or rebase the user is in the middle of resolving.
  if (["MERGE_HEAD", "rebase-merge", "rebase-apply"].some((f) => fs.existsSync(path.join(folder, ".git", f)))) {
    throw new Error(`${folder} has an unfinished merge or rebase; finish it to resume syncing`);
  }

  commitLocal(folder);
  let pulled = false;
  // A second attempt covers another device pushing between our pull and push.
  for (let attempt = 1; ; attempt++) {
    const fetch = await run("git fetch", folder);
    if (!fetch.ok) throw new Error(`git fetch failed: ${fetch.stderr || fetch.stdout}`);

    let hasUpstream = true;
    try {
      git(folder, "rev-parse", "--verify", "@{u}");
    } catch {
      hasUpstream = false;
    }
    if (hasUpstream) {
      pulled = integrate(folder) || pulled;
      if (git(folder, "rev-list", "--count", "@{u}..HEAD") === "0") {
        return pulled ? "pulled changes" : "up to date";
      }
    }

    const push = await run("git push", folder);
    if (push.ok) return pulled ? "pulled and pushed changes" : "synced";
    if (attempt >= 2) throw new Error(`git push failed: ${push.stderr || push.stdout}`);
  }
}

function createGitSyncScheduler(getFolder, { debounceMs = 4000 } = {}) {
  let timer = null;
  let running = null;
  let again = false;
  let lastResult = { at: null, ok: null, message: null };

  async function doSync() {
    const folder = getFolder();
    if (!folder) return;
    let ok = true;
    let message;
    try {
      message = await syncFolder(folder);
    } catch (err) {
      ok = false;
      message = String(err.stderr || err.message).trim();
    }
    // Stay quiet when the once-a-minute check finds nothing new.
    if (message !== "up to date" && message !== lastResult.message) console.log(`git sync: ${message}`);
    lastResult = { at: new Date().toISOString(), ok, message };
  }

  // One sync at a time; a request during a run triggers one more afterwards.
  function syncNow() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await doSync();
      } while (again);
      running = null;
    })();
    return running;
  }

  return {
    // Call after any write. Resets the debounce timer -- a burst of edits
    // collapses into one sync a few seconds after the last one.
    schedule() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(syncNow, debounceMs);
    },
    syncNow,
    // Surfaced in GET /api/config so the Settings panel can show whether the
    // last sync attempt actually worked -- important since this runs silently
    // in the background, especially when launched hidden at startup.
    getLastResult() {
      return lastResult;
    },
  };
}

module.exports = { createGitSyncScheduler, isGitRepo };
