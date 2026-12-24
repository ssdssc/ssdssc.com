/** What gets posted in the channel, and the careful one-by-one posting of the school polls. */
export const MAX_OPTIONS = 12; // WhatsApp's own limit for one poll

/** Voters can choose one option only. */
export const pollMessage = (question, options) => ({ poll: { name: question, values: options, selectableCount: 1 } });

/**
 * Splits the schools, in name order, into as few and as equal polls as possible.
 * Options are numbered through all polls ("13. Nalanda College"), so every school has its own number.
 */
export function planPolls(names) {
  const sorted = [...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  if (sorted.length < 2) throw new Error("Add at least two unions first");
  if (new Set(sorted.map((n) => n.toLowerCase())).size < sorted.length) throw new Error("Two unions have the same name");
  const label = (name, i) => `${i + 1}. ${name}`;
  const long = sorted.find((n, i) => label(n, i).length > 100);
  if (long) throw new Error(`This name is too long for a poll: ${long}`);
  const count = Math.ceil(sorted.length / MAX_OPTIONS);
  const polls = [];
  for (let i = 0, start = 0; i < count; i++) {
    const size = Math.ceil((sorted.length - start) / (count - i));
    const part = count > 1 ? ` (poll ${i + 1} of ${count})` : "";
    const schools = sorted.slice(start, start + size);
    polls.push({ question: `Most Popular Science Union of the Year${part}. Choose 1 school.`, schools, options: schools.map((n, j) => label(n, start + j)) });
    start += size;
  }
  return polls;
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Posts the school polls and links every union to its option. Polls already in
 * the channel are linked instead of posted again, so it is safe to run again
 * after an error. Polls deleted in WhatsApp are forgotten first. Stops at the first problem.
 * sync() returns the numbers of all polls in the channel, or null if it is not sure.
 */
export async function postUnionPolls({ db, send, sync, onProgress = () => {}, gapMs = () => 20_000 + Math.random() * 20_000, settleMs = 3000 }) {
  const unions = db.listUnions().filter((u) => !u.hidden);
  const plan = planPolls(unions.map((u) => u.name));
  const find = (p) => db.listPolls().find((x) => x.question === p.question && x.options.length === p.options.length
    && x.options.every((o, i) => o.name === p.options[i]));
  const link = (p) => {
    const poll = find(p);
    if (!poll) return false;
    for (const u of unions) {
      const i = p.schools.indexOf(u.name);
      if (i >= 0) db.updateUnion(u.id, { wa_server_id: poll.server_id, wa_option: p.options[i], wa_votes: null });
    }
    db.applyPollVotes();
    return true;
  };

  // Must succeed: without the current list we could post duplicates.
  const missing = async () => { const seen = await sync(); return seen ? db.listPolls().map((p) => p.server_id).filter((id) => !seen.includes(id)) : []; };
  let gone = await missing();
  if (gone.length) {
    // Look twice, because forgetting a poll also drops its votes.
    await sleep(settleMs);
    const again = await missing();
    gone = gone.filter((id) => again.includes(id));
    db.removePolls(gone);
  }
  const planned = new Set(plan.map((p) => find(p)?.server_id).filter(Boolean));
  if (db.listUnions().some((u) => !u.hidden && u.wa_server_id && !planned.has(u.wa_server_id))) {
    throw new Error("Some unions are already linked to older polls that are still in the channel. Delete those polls in WhatsApp, set the schools to Not linked, or make a new channel, before posting new polls.");
  }
  const todo = plan.filter((p) => !link(p));
  for (const [i, p] of todo.entries()) {
    onProgress(i, todo.length);
    if (i > 0) await sleep(gapMs()); // slow on purpose: bursts look like spam
    await send(pollMessage(p.question, p.options));
    let linked = false;
    for (let attempt = 0; attempt < 3 && !linked; attempt++) {
      await sleep(settleMs);
      await sync();
      linked = link(p);
    }
    if (!linked) throw new Error("A poll was posted but cannot be found in the channel yet. Check the channel, then try again.");
  }
  onProgress(todo.length, todo.length);
  return todo.length;
}
