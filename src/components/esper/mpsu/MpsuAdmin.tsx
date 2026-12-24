"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { parseFollowers } from "@/lib/mpsu-engine/followers.mjs";
import styles from "./MpsuAdmin.module.css";

type Metric = "votes" | "likes" | "comments" | "shares";
type TypedMetric = Exclude<Metric, "votes">;
type Fields = Record<string, unknown>;

interface Union {
  id: number;
  name: string;
  hidden: number;
  hashtag: string;
  ig_media_id: string | null;
  ig_by_hand: number;
  wa_server_id: string | null;
  wa_option: string | null;
  override_likes: number | null;
  override_comments: number | null;
  override_shares: number | null;
  metrics: Record<Metric, number>;
  points: number;
  jump: boolean;
}
interface Channel {
  jid: string;
  name: string;
  canPost?: boolean;
  link?: string | null;
}
interface Poll {
  server_id: string;
  question: string;
  options: { name: string; votes: number | null }[];
}
interface AdminData {
  settings: {
    weights: Record<Metric, number>;
    commentMode: string;
    scoresVisible: boolean;
    frozen: { at: number } | null;
    waChannel: Channel | null;
  };
  unions: Union[];
  polls: Poll[];
  posts: { id: string; caption: string }[];
  whatsapp: {
    state: string;
    linked: boolean;
    number: string | null;
    qr: string | null;
    error: string | null;
    postError: string | null;
    warning: string | null;
    lastSync: number | null;
    live: boolean;
    posting: { done: number; total: number } | null;
    channels: Channel[];
  };
  instagram: { configured: boolean; account: string | null; lastSync: number | null; error: string | null; warning: string | null; followers?: { count: number; at: number } | null };
}

const API = "/api/esper/mpsu";
const TYPED: [TypedMetric, string][] = [["likes", "Likes"], ["comments", "Comments"], ["shares", "Reshares"]];
const WEIGHTS: [Metric, string][] = [["votes", "Vote"], ["likes", "Like"], ["comments", "Comment"], ["shares", "Reshare"]];
const POLL_SIZE = 12; // WhatsApp allows 12 options in one poll

const when = (t: number) =>
  new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo" });
const json = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body ?? {}),
});

function PinScreen({ onOpen }: { onOpen: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const submit = async (value: string) => {
    if (checking || value.length !== 6) return;
    setChecking(true);
    setError("");
    try {
      const res = await fetch(`${API}/login`, json("POST", { pin: value }));
      if (res.ok) return onOpen();
      setError((await res.json()).error);
    } catch {
      setError("Could not reach the website. Check your connection.");
    }
    setChecking(false);
    setPin("");
    input.current?.focus();
  };

  return (
    <main className={styles.lock}>
      <h1>Leaderboard admin</h1>
      <form onSubmit={(e) => { e.preventDefault(); submit(pin); }}>
        <label htmlFor="mpsu-pin">PIN</label>
        {/* One real input lies over six drawn boxes, so pasting and deleting work as usual. */}
        <div className={styles.pin}>
          <input
            id="mpsu-pin"
            ref={input}
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            maxLength={6}
            autoFocus
            required
            value={pin}
            onChange={(e) => {
              const next = e.target.value.replace(/\D/g, "");
              if (checking) return;
              setPin(next);
              submit(next);
            }}
          />
          <div aria-hidden="true" className={styles.boxes}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <i key={i} className={i < pin.length ? styles.full : i === pin.length ? styles.next : undefined} />
            ))}
          </div>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button className={styles.main} disabled={checking}>{checking ? "Checking…" : "Open admin page"}</button>
      </form>
      <Link className={styles.button} href="/esper/inter/mpsu/leaderboard">Open leaderboard</Link>
    </main>
  );
}

/** A box that saves when you leave it or press Enter. The key resets it when the saved value changes. */
function SavedInput({ value, onSave, ...props }: { value: string; onSave: (value: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue">) {
  return (
    <input
      {...props}
      defaultValue={value}
      onBlur={(e) => e.target.value !== value && onSave(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

const Panel = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={styles.panel}>
    <h2>{title}</h2>
    {children}
  </section>
);

export default function MpsuAdmin() {
  const [locked, setLocked] = useState(false);
  const [data, setData] = useState<AdminData | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [resets, setResets] = useState(0); // raised after a refused change, to put the saved values back
  const working = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/admin`, { cache: "no-store" });
      const out = await res.json();
      if (res.status === 401) {
        setLocked(true);
        setData(null);
        return;
      }
      if (!res.ok) throw new Error(out.error);
      setData(out.data);
      setLocked(false);
      setProblem("");
    } catch (e) {
      setProblem(e instanceof Error && e.message ? e.message : "Could not reach the website.");
    }
  }, []);

  // Quick while a code waits to be scanned or polls are being posted; slow otherwise.
  const quick = !!data && (["scan", "connecting"].includes(data.whatsapp.state) || !!data.whatsapp.posting);
  useEffect(() => {
    if (locked) return;
    const refresh = () => { if (!document.hidden && !working.current) load(); };
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, quick ? 3000 : 20_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [load, locked, quick]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const send = async (method: "POST" | "PATCH", path: string, body: Fields = {}, done = "Saved") => {
    if (working.current) {
      setToast("Wait until the last change is saved");
      setResets((n) => n + 1);
      return false;
    }
    working.current = true;
    setBusy(true);
    let ok = false;
    try {
      const res = await fetch(`${API}/admin`, json("POST", { method, path, body }));
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      ok = true;
      setToast(done);
    } catch (e) {
      setToast(e instanceof Error && e.message ? e.message : "Could not reach the website");
    }
    await load();
    if (!ok) setResets((n) => n + 1);
    working.current = false;
    setBusy(false);
    return ok;
  };

  if (locked) return <PinScreen onOpen={() => setLocked(false)} />;
  if (!data) return <main className={styles.lock}><h1>Leaderboard admin</h1><p>{problem || "Loading…"}</p></main>;

  const { settings: s, whatsapp: wa, instagram: ig, polls, posts, unions } = data;
  const channel = s.waChannel;
  const saveUnion = (id: number, fields: Fields, done?: string) => send("PATCH", `unions/${id}`, fields, done);
  const confirmReplace = () =>
    !channel || confirm(`Stop using "${channel.name}"? All poll links and collected votes on this page are cleared.`);
  const channelGroup = (label: string, list: Channel[]) =>
    list.length > 0 && <optgroup label={label}>{list.map((c) => <option key={c.jid} value={c.jid}>{c.name}</option>)}</optgroup>;

  const waState = wa.state === "on"
    ? [
        `Linked${wa.number ? ` as +${wa.number}` : ""}.`,
        channel ? `Reading "${channel.name}".` : "Now choose a channel.",
        wa.lastSync && `Votes last read ${when(wa.lastSync)}.`,
        channel && (wa.live ? "The live server is on, so new votes show in about a minute." : "Votes are read about every 5 minutes, day and night."),
      ].filter(Boolean).join(" ")
    : { connecting: "Connecting…", scan: "On the spare phone, open WhatsApp > Linked devices > Link a device, then scan this:" }[wa.state] ?? "Not linked.";

  const createChannel = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get("name"));
    if (confirmReplace() && (await send("POST", "whatsapp/create", { name, replace: true }, "Channel created"))) form.reset();
  };
  const postPolls = () => {
    const schools = unions.filter((u) => !u.hidden).length;
    const n = Math.ceil(schools / POLL_SIZE);
    if (confirm(`Post ${schools} schools publicly in "${channel?.name}", in ${n} ${n === 1 ? "poll" : "polls"}? Polls cannot be edited afterwards, so check the names first.`)) {
      send("POST", "whatsapp/union-polls", {}, "Posting has started");
    }
  };
  const logOutWhatsApp = () => {
    if (confirm("Log out WhatsApp? Votes stop updating until a number is linked again with a QR code. Votes already counted stay.")) {
      send("POST", "whatsapp/logout", {}, "WhatsApp logged out");
    }
  };
  // Comments are recounted straight away, so the page does not show old numbers.
  const saveFollowers = async (names: string[] | null, done: string) => {
    if (await send("POST", "instagram/followers", { names }, "Saved. Counting the comments again")) await send("POST", "sync", {}, done);
  };
  const uploadFollowers = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    try {
      const lists = await Promise.all(files.map(async (f) => parseFollowers(f.name, await f.text())));
      const names = [...new Set(lists.flat())];
      if (names.length) await saveFollowers(names, `${names.length.toLocaleString("en-US")} followers saved and comments counted`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "The file could not be read");
    }
    input.value = "";
  };
  const saveWeights = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    send("PATCH", "settings", { weights: Object.fromEntries(WEIGHTS.map(([m]) => [m, Number(form.get(m))])) });
  };
  const addUnion = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (await send("POST", "unions", { name: String(new FormData(form).get("name")) }, "Union added")) form.reset();
  };
  const toggleFreeze = () => {
    const text = s.frozen ? "Unlock the results? The leaderboard follows the live numbers again." : "Lock the final results? The leaderboard stops changing and shows this result as final.";
    if (confirm(text)) send("PATCH", "settings", { frozen: !s.frozen }, s.frozen ? "Results unlocked" : "Results locked");
  };
  const lockPage = async () => {
    await fetch(`${API}/login`, { method: "DELETE" }).catch(() => {});
    await load();
  };
  const copy = async (tag: string) => {
    try {
      await navigator.clipboard.writeText(tag);
      setToast(`Copied ${tag}`);
    } catch {
      setToast("Could not copy. Select the hashtag and copy it by hand");
    }
  };

  const pollSelect = (u: Union) => {
    const current = u.wa_server_id ? JSON.stringify([u.wa_server_id, u.wa_option]) : "";
    const known = !current || polls.some((p) => p.server_id === u.wa_server_id && p.options.some((o) => o.name === u.wa_option));
    return (
      <select
        aria-label={`WhatsApp poll option for ${u.name}`}
        value={current}
        onChange={(e) => {
          const [server_id, option] = e.target.value ? JSON.parse(e.target.value) : [];
          saveUnion(u.id, { wa_poll: { server_id, option } });
        }}
      >
        <option value="">Not linked</option>
        {!known && <option value={current}>{u.wa_option}</option>}
        {polls.map((p) => (
          <optgroup key={p.server_id} label={p.question}>
            {p.options.map((o) => <option key={o.name} value={JSON.stringify([p.server_id, o.name])}>{`${o.name} (${o.votes ?? "?"})`}</option>)}
          </optgroup>
        ))}
      </select>
    );
  };
  const postSelect = (u: Union) => {
    const linked = posts.find((p) => p.id === u.ig_media_id);
    return (
      <select
        aria-label={`Instagram post for ${u.name}`}
        value={u.ig_by_hand ? u.ig_media_id ?? "" : ""}
        onChange={(e) => saveUnion(u.id, { ig_media_id: e.target.value || null }, "Saved. Press Update now to read its numbers.")}
      >
        <option value="">{u.ig_media_id && !u.ig_by_hand ? `Found: ${linked?.caption ?? "linked"}` : "Not found yet"}</option>
        {!!u.ig_by_hand && !linked && <option value={u.ig_media_id ?? ""}>Linked post</option>}
        {posts.map((p) => <option key={p.id} value={p.id}>{p.caption}</option>)}
      </select>
    );
  };

  return (
    <main className={styles.admin} aria-busy={busy}>
      <header>
        <h1>Leaderboard admin</h1>
        <div className={styles.actions}>
          {busy && <span className={styles.muted}>Saving…</span>}
          <Link className={styles.button} href="/esper/inter/mpsu/leaderboard" target="_blank">Open leaderboard</Link>
          <button onClick={lockPage}>Log out</button>
          <button disabled={busy} onClick={toggleFreeze}>{s.frozen ? `Unlock results (locked ${when(s.frozen.at)})` : "Lock final results"}</button>
          <button className={styles.main} disabled={busy || !!s.frozen} onClick={() => send("POST", "sync", {}, "Updated")}>Update now</button>
        </div>
      </header>

      {problem && <p className={styles.offline} role="alert">{problem}</p>}

      <div className={styles.panels}>
        <Panel title="WhatsApp channel">
          <p>
            {waState}
            {wa.state === "on" && channel?.link && <> <a href={channel.link} target="_blank" rel="noopener noreferrer">Channel link</a></>}
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {wa.qr && <img className={styles.qr} src={wa.qr} alt="QR code to link WhatsApp" />}
          {(wa.error || wa.postError) && <p className={styles.error}>{wa.error || wa.postError}</p>}
          {wa.state === "on" && wa.warning && <p className={styles.warn}>{wa.warning}</p>}
          {wa.state === "off" && (
            <button disabled={busy} onClick={() => send("POST", "whatsapp/connect", {}, "Connecting")}>Link spare number</button>
          )}
          {wa.linked && !wa.posting && <button disabled={busy} onClick={logOutWhatsApp}>Log out WhatsApp</button>}
          {wa.state === "on" && !wa.posting && (
            <>
              <label htmlFor="mpsu-channel">Channel to use</label>
              <div className={styles.line}>
                <select
                  id="mpsu-channel"
                  disabled={busy}
                  value={channel?.jid ?? ""}
                  onChange={(e) => { if (e.target.value && confirmReplace()) send("POST", "whatsapp/select", { jid: e.target.value }, "Channel selected"); }}
                >
                  <option value="">{wa.channels.length ? "Choose a channel" : "No channels found"}</option>
                  {channel && !wa.channels.some((c) => c.jid === channel.jid) && <option value={channel.jid}>{channel.name}</option>}
                  {channelGroup("Can post polls", wa.channels.filter((c) => c.canPost))}
                  {channelGroup("Following: read votes only", wa.channels.filter((c) => !c.canPost))}
                </select>
                <button disabled={busy} onClick={() => send("POST", "whatsapp/channels", {}, "Channel list refreshed")}>Refresh list</button>
              </div>
              <form onSubmit={createChannel}>
                <label htmlFor="mpsu-new-channel">Or make a new channel with this number</label>
                <div className={styles.line}>
                  <input id="mpsu-new-channel" name="name" placeholder="Channel name" maxLength={100} required />
                  <button disabled={busy}>Create</button>
                </div>
              </form>
              {channel && !channel.canPost && (
                <p className={styles.muted}>This number only follows the channel, so it can read votes but not post polls. To post from here, make it an admin in WhatsApp, then refresh the list.</p>
              )}
            </>
          )}
          {wa.state === "on" && channel?.canPost && (
            <button disabled={busy || !!wa.posting} onClick={postPolls}>
              {wa.posting ? `Posting polls: ${wa.posting.done} of ${wa.posting.total}` : "Post the school polls"}
            </button>
          )}
        </Panel>

        <Panel title="Instagram">
          <p>
            {!ig.configured ? "Not set up. The access token has to be added to the website settings in Vercel."
              : ig.account ? `Connected as @${ig.account}.${ig.lastSync ? ` Last read ${when(ig.lastSync)}.` : ""}` : "Connecting…"}
          </p>
          {ig.error && <p className={styles.error}>{ig.error}</p>}
          {ig.warning && <p className={styles.warn}>{ig.warning}</p>}
          {ig.configured && (
            <>
              <p>
                {ig.followers
                  ? `Comments count only from the ${ig.followers.count.toLocaleString("en-US")} followers in the list of ${when(ig.followers.at)}. Newer followers count after you upload a new list.`
                  : "Comments count from everyone. Upload your follower list to count only followers."}
              </p>
              <label htmlFor="mpsu-followers">Follower list (followers_1.json, and followers_2.json if there is one)</label>
              <input id="mpsu-followers" type="file" multiple accept=".json,.html" disabled={busy || !!s.frozen} onChange={(e) => uploadFollowers(e.currentTarget)} />
              <p className={styles.muted}>In Instagram, open Accounts Centre &gt; Your information and permissions &gt; Export your information. Choose Followers and following, All time and JSON. Unzip the file you get. Likes and reshares always count from everyone.</p>
              {ig.followers && (
                <button disabled={busy || !!s.frozen} onClick={() => { if (confirm("Delete the follower list and count comments from everyone?")) saveFollowers(null, "Comments count from everyone"); }}>Count everyone</button>
              )}
            </>
          )}
        </Panel>

        <Panel title="Points">
          <form key={`${JSON.stringify(s.weights)}${resets}`} onSubmit={saveWeights}>
            <div className={styles.weights}>
              {WEIGHTS.map(([m, label]) => (
                <label key={m}>{label}<input name={m} type="number" min={0} max={1000} required defaultValue={s.weights[m]} /></label>
              ))}
            </div>
            <button disabled={busy}>Save points</button>
          </form>
          <label className={styles.check}>
            <input type="checkbox" disabled={busy} checked={s.commentMode === "unique"} onChange={(e) => send("PATCH", "settings", { commentMode: e.target.checked ? "unique" : "all" })} />
            Count one comment per person on each post
          </label>
          <label className={styles.check}>
            <input type="checkbox" disabled={busy} checked={s.scoresVisible} onChange={(e) => send("PATCH", "settings", { scoresVisible: e.target.checked })} />
            Show scores on the leaderboard
          </label>
        </Panel>
      </div>

      <h2>Science unions</h2>
      <p className={styles.muted}>WhatsApp votes are counted automatically and cannot be changed here. The other boxes show the collected Instagram numbers: type a number to replace one, or empty the box to go back. Replaced numbers have a gold border.</p>
      <p className={styles.muted}>Put each school&apos;s own hashtag in its Instagram caption and the post links by itself. Click a hashtag to copy it.</p>
      <div className={styles.scroll}>
        <table>
          <thead>
            <tr>{["Union", "WhatsApp poll option", "Hashtag", "Instagram post", "Votes", "Likes", "Comments", "Reshares", "Points", "Show"].map((h) => <th key={h}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {unions.map((u) => (
              <tr key={u.id} className={u.hidden ? styles.off : undefined}>
                <td>
                  <SavedInput key={`${u.name}${resets}`} className={styles.name} aria-label="Union name" maxLength={120} value={u.name} onSave={(name) => saveUnion(u.id, { name })} />
                  {u.jump && <div className={styles.warn}>Sudden jump: check this one</div>}
                </td>
                <td>{pollSelect(u)}</td>
                <td><button className={styles.tag} title="Copy" aria-label={`Copy #${u.hashtag}`} onClick={() => copy(`#${u.hashtag}`)}>#{u.hashtag}</button></td>
                <td>{postSelect(u)}</td>
                <td>{u.metrics.votes.toLocaleString("en-US")}</td>
                {TYPED.map(([m, label]) => (
                  <td key={m}>
                    <SavedInput
                      key={`${u.metrics[m]}-${u[`override_${m}`]}-${resets}`}
                      className={`${styles.count} ${u[`override_${m}`] != null ? styles.set : ""}`}
                      aria-label={`${label} for ${u.name}`}
                      inputMode="numeric"
                      value={String(u.metrics[m])}
                      onSave={(text) => {
                        if (/^\d*$/.test(text.trim())) return saveUnion(u.id, { [`override_${m}`]: text.trim() === "" ? null : Number(text) });
                        setToast("Use a whole number, or leave it empty");
                        setResets((n) => n + 1);
                      }}
                    />
                  </td>
                ))}
                <td><b>{u.points.toLocaleString("en-US")}</b></td>
                <td><input type="checkbox" aria-label={`Show ${u.name}`} disabled={busy} checked={!u.hidden} onChange={(e) => saveUnion(u.id, { hidden: !e.target.checked })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className={styles.line} onSubmit={addUnion}>
        <input name="name" aria-label="New union name" placeholder="Add a science union" maxLength={120} required />
        <button disabled={busy}>Add union</button>
      </form>
      {toast && <div className={styles.toast} role="status">{toast}</div>}
    </main>
  );
}
