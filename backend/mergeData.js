// Three-way merge of the app's JSON data files, by record id rather than by
// text line, so two devices adding or editing tasks don't produce a git
// conflict. "ours" is this computer; "theirs" is what was pulled.
const { isDeepStrictEqual: same } = require("util");

function mergeRecord(base = {}, ours, theirs) {
  const out = {};
  for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
    // Take whichever side changed the field. If both did, this computer wins.
    out[key] = same(ours[key], base[key]) ? theirs[key] : ours[key];
  }
  // Follow-up updates are append-only: keep the ones from both sides.
  if (ours.followUpComments || theirs.followUpComments) {
    const all = [...(ours.followUpComments || []), ...(theirs.followUpComments || [])];
    out.followUpComments = all
      .filter((c, i) => all.findIndex((d) => same(c, d)) === i)
      .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }
  return out;
}

function mergeList(base = [], ours = [], theirs = []) {
  const byId = (list) => new Map(list.map((r) => [r.id, r]));
  const b = byId(base);
  const o = byId(ours);
  const t = byId(theirs);
  const out = [];
  for (const id of new Set([...o.keys(), ...t.keys()])) {
    if (o.has(id) && t.has(id)) out.push(mergeRecord(b.get(id), o.get(id), t.get(id)));
    else {
      // Present on one side only: either newly added, or deleted on the other.
      // A deletion wins unless the surviving copy was edited.
      const rec = o.get(id) || t.get(id);
      if (!b.has(id) || !same(rec, b.get(id))) out.push(rec);
    }
  }
  return out;
}

const asTaskFile = (d) => (Array.isArray(d) ? { tasks: d } : d || { tasks: [] });

function mergeTasks(base, ours, theirs) {
  return { tasks: mergeList(asTaskFile(base).tasks, asTaskFile(ours).tasks, asTaskFile(theirs).tasks) };
}

function mergeMetadata(base = {}, ours, theirs) {
  return {
    ...mergeRecord(base, ours, theirs),
    tags: mergeList(base.tags, ours.tags, theirs.tags),
  };
}

module.exports = {
  mergers: {
    "tasks.json": mergeTasks,
    "archive_tasks.json": mergeTasks,
    "metadata.json": mergeMetadata,
  },
};
