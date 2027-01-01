"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { findBursts } from "@/lib/mpsu-engine/scoring.mjs";
import styles from "./MpsuAdmin.module.css";

export type Metric = "votes" | "likes" | "comments" | "shares";
interface School {
  id: number;
  name: string;
}
type Point = { union_id: number; at: number } & Record<Metric, number>;
interface Burst {
  metric: Metric;
  from: number;
  to: number;
  amount: number;
  left: number; // what is still there after sudden losses later
  before: number;
  after: number;
  school: School;
}

const NAMES: Record<Metric, string> = { votes: "Votes", likes: "Likes", comments: "Comments", shares: "Reposts" };
const METRICS = Object.keys(NAMES) as Metric[];
const COLORS = ["#3987e5", "#d95926", "#199e70"]; // checked for colour blindness on this background
const HOUR = 3600_000;
const COLOMBO = 5.5 * HOUR; // Sri Lanka time, whatever the clock of this computer says
const RANGES: [string, number | null][] = [["Last 24 hours", 24 * HOUR], ["Last 3 days", 72 * HOUR], ["All", null]];
const HEIGHT = 320;
const LABEL = 132; // room for a time above a fast rise
const CLOSEST = HOUR / 3; // the most the graph zooms in
const PAD = { top: 42, right: 12, bottom: 28, left: 52 };

const number = (n: number) => n.toLocaleString("en-US");
const date = (t: number, options: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Colombo", ...options });
const clock = (t: number) => date(t, { hour: "numeric", minute: "2-digit", hour12: true });
const day = (t: number) => date(t, { day: "numeric", month: "short" });
const span = (from: number, to: number) => `${day(from)}, ${clock(from)} to ${day(from) === day(to) ? "" : `${day(to)}, `}${clock(to)}`;

/** The last saved number at a time. Numbers are only saved when they change. */
function valueAt(points: Point[], metric: Metric, at: number): number {
  let [low, high] = [0, points.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (points[middle].at <= at) low = middle + 1;
    else high = middle;
  }
  return low ? points[low - 1][metric] : 0;
}

function niceStep(max: number, parts: number, whole = [1, 2, 5, 10]): number {
  const raw = Math.max(max / parts, 1);
  const size = 10 ** Math.floor(Math.log10(raw));
  return whole.map((n) => n * size).find((n) => n >= raw) ?? 10 * size;
}

function Chart({ lines, metric, from, to, bursts }: { lines: { school: School; color: string; points: Point[] }[]; metric: Metric; from: number; to: number; bursts: Burst[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    if (box.current) watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  const shown = lines.map((l) => {
    const inside = l.points.filter((p) => p.at > from && p.at <= to);
    return { ...l, inside, first: valueAt(l.points, metric, from) };
  });
  const most = Math.max(4, ...shown.flatMap((l) => [l.first, ...l.inside.map((p) => p[metric])]));
  const step = niceStep(most, 4);
  const top = Math.ceil(most / step) * step;
  const right = width - PAD.right;
  const bottom = HEIGHT - PAD.bottom;
  const x = (t: number) => PAD.left + ((t - from) / (to - from)) * (right - PAD.left);
  const y = (v: number) => bottom - (v / top) * (bottom - PAD.top);

  const room = Math.max(2, Math.floor((right - PAD.left) / 105));
  const hours = [1 / 12, 0.25, 0.5, 1, 2, 3, 6, 12, 24, 48, 96, 168, 336, 720].find((h) => (to - from) / (h * HOUR) <= room) ?? 1440;
  const ticks: number[] = [];
  for (let t = Math.ceil((from + COLOMBO) / (hours * HOUR)) * hours * HOUR - COLOMBO; t <= to; t += hours * HOUR) ticks.push(t);

  const times = [...new Set([from, ...shown.flatMap((l) => l.inside.map((p) => p.at)), to])].sort((a, b) => a - b);
  const moveTo = (clientX: number) => {
    const left = box.current?.getBoundingClientRect().left ?? 0;
    const wanted = from + ((clientX - left - PAD.left) / (right - PAD.left)) * (to - from);
    setAt(times.reduce((best, t) => (Math.abs(t - wanted) < Math.abs(best - wanted) ? t : best)));
  };
  // A label that would lie over the one before it is left out; the list below has every time.
  const marks: { burst: Burst; start: number; wide: number; label: number | null }[] = [];
  let taken = -Infinity;
  for (const burst of [...bursts].sort((a, b) => a.from - b.from)) {
    const start = Math.max(PAD.left, x(burst.from));
    const wide = Math.max(6, Math.min(right, x(burst.to)) - start);
    const center = Math.min(right - LABEL / 2, Math.max(LABEL / 2, start + wide / 2));
    const fits = center - LABEL / 2 >= taken;
    if (fits) taken = center + LABEL / 2;
    marks.push({ burst, start, wide, label: fits ? center : null });
  }
  const spot = at !== null && at >= from && at <= to ? at : null;

  return (
    <div ref={box} className={styles.plot} onPointerMove={(e) => moveTo(e.clientX)} onPointerDown={(e) => moveTo(e.clientX)} onPointerLeave={() => setAt(null)}>
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        height={HEIGHT}
        role="img"
        aria-label={`${NAMES[metric]} over time for ${lines.map((l) => l.school.name).join(", ")}. Use the left and right arrow keys to read the numbers.`}
        tabIndex={0}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!move) return;
          e.preventDefault();
          const now = spot === null ? times.length - 1 : times.indexOf(spot);
          setAt(times[Math.min(times.length - 1, Math.max(0, now + move))] ?? null);
        }}
      >
        {marks.map(({ burst: b, start, wide, label }) => (
          <g key={`${b.school.id}-${b.from}`}>
            <rect x={start} y={PAD.top} width={wide} height={bottom - PAD.top} fill="#f87171" opacity={0.22} />
            {label !== null && (
              <>
                <text className={styles.mark} x={label} y={14} textAnchor="middle">+{number(b.amount)}</text>
                <text x={label} y={31} textAnchor="middle">{clock(b.from)} to {clock(b.to)}</text>
              </>
            )}
          </g>
        ))}
        {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={right} y1={y(v)} y2={y(v)} stroke="#2b2822" />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end">{number(v)}</text>
          </g>
        ))}
        {ticks.map((t) => {
          const midnight = (t + COLOMBO) % (24 * HOUR) === 0;
          const where = x(t);
          return where > PAD.left + 20 && where < right - 20 && (
            <text key={t} x={where} y={HEIGHT - 8} textAnchor="middle">{hours >= 24 || midnight ? day(t) : clock(t)}</text>
          );
        })}
        {shown.map((l) => (
          <path
            key={l.school.id}
            d={`M${x(from)},${y(l.first)}${l.inside.map((p) => `H${x(p.at).toFixed(1)}V${y(p[metric]).toFixed(1)}`).join("")}H${x(to)}`}
            fill="none"
            stroke={l.color}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}
        {spot !== null && (
          <>
            <line x1={x(spot)} x2={x(spot)} y1={PAD.top} y2={bottom} stroke="#a8a193" />
            {shown.map((l) => <circle key={l.school.id} cx={x(spot)} cy={y(valueAt(l.points, metric, spot))} r={4.5} fill={l.color} stroke="#121211" strokeWidth={2} />)}
          </>
        )}
      </svg>
      {spot !== null && (
        <div className={styles.tip} style={x(spot) > width / 2 ? { right: width - x(spot) + 12 } : { left: x(spot) + 12 }}>
          <div className={styles.muted}>{day(spot)}, {clock(spot)}</div>
          {shown.map((l) => (
            <span key={l.school.id}><i style={{ background: l.color }} /><b>{number(valueAt(l.points, metric, spot))}</b> {l.school.name}</span>
          ))}
        </div>
      )}
    </div>
  );
}

interface Props {
  unions: School[];
  weights: Record<Metric, number>;
  /** The school chosen in the table below. */
  picked: { id: number } | null;
  /** Changes each time the admin page reads its data, so the graphs follow. */
  fresh: unknown;
}

/** Graphs of the saved numbers, with fast rises marked so an admin can look into them. It changes nothing. */
export default function ScoreGraphs({ unions, weights, picked, fresh }: Props) {
  const [points, setPoints] = useState<Point[] | null>(null);
  const [now, setNow] = useState(0);
  const [failed, setFailed] = useState(false);
  const [metric, setMetric] = useState<Metric>("votes");
  const [chosen, setChosen] = useState<number[]>([]);
  const [range, setRange] = useState<number | null>(null);
  const [zoom, setZoom] = useState<{ from: number; to: number } | null>(null);
  const [lastPicked, setLastPicked] = useState(picked);
  const section = useRef<HTMLElement>(null);
  const last = useRef("");
  const reading = useRef(false);

  if (picked !== lastPicked) {
    setLastPicked(picked);
    if (picked) {
      setChosen([picked.id]);
      setZoom(null);
    }
  }
  useEffect(() => { if (picked) section.current?.scrollIntoView({ behavior: "smooth" }); }, [picked]);

  useEffect(() => {
    if (reading.current) return;
    reading.current = true;
    (async () => {
      try {
        const res = await fetch(`/api/esper/mpsu/admin?history=${encodeURIComponent(last.current)}`, { cache: "no-store" });
        if (!res.ok) throw new Error();
        const out: { points: Point[]; last: string } = await res.json();
        last.current = out.last;
        setPoints((old) => (old && !out.points.length ? old : [...(old ?? []), ...out.points]));
        setNow(Date.now());
        setFailed(false);
      } catch {
        setFailed(true);
      }
      reading.current = false;
    })();
  }, [fresh]);

  const history = useMemo(() => {
    const bySchool = new Map<number, Point[]>();
    for (const p of points ?? []) {
      const list = bySchool.get(p.union_id);
      if (list) list.push(p);
      else bySchool.set(p.union_id, [p]);
    }
    return bySchool;
  }, [points]);

  const bursts = useMemo(() => unions.flatMap((school) => METRICS.flatMap((m) =>
    (findBursts(history.get(school.id) ?? [], m) as Omit<Burst, "school">[]).map((b): Burst => ({ ...b, school })))), [unions, history]);

  if (!points) return <section ref={section} className={styles.graphs}><h2>Graphs</h2><p>{failed ? "The graphs could not be loaded. They are tried again in a few seconds." : "Loading…"}</p></section>;

  const worth = (b: Burst) => b.left * weights[b.metric];
  const sorted = bursts.filter((b) => b.left > 0).sort((a, b) => worth(b) - worth(a));

  const ids = chosen.filter((id) => unions.some((u) => u.id === id));
  const shownIds = ids.length ? ids : [sorted[0]?.school.id ?? unions[0]?.id].filter((id) => id !== undefined);
  const lines = shownIds.map((id, i) => ({ school: unions.find((u) => u.id === id)!, color: COLORS[i], points: history.get(id) ?? [] }));
  // "All" starts where the first line leaves zero.
  const started = Math.min(now - HOUR, ...lines.map((l) => {
    const zero = l.points.findLastIndex((p) => !p[metric]);
    return l.points[Math.max(0, zero)]?.at ?? now - HOUR;
  }));
  const from = Math.max(started, zoom?.from ?? (range ? now - range : started));
  const to = Math.min(now, zoom?.to ?? now);
  const marked = bursts.filter((b) => b.metric === metric && shownIds.includes(b.school.id) && b.to > from && b.from < to);

  /** Moves by a part of what is shown, and shows "size" times as much. Never goes outside the saved times. */
  const change = (by: number, size: number) => {
    const length = Math.min(now - started, Math.max(CLOSEST, (to - from) * size));
    const middle = (from + to) / 2 + (to - from) * by;
    const start = Math.min(now - length, Math.max(started, middle - length / 2));
    setZoom({ from: start, to: start + length });
  };

  const table: number[] = [];
  for (let t = to; t > from && table.length < 200; t -= (to - from > 24 * HOUR ? 1 : 0.25) * HOUR) {
    const next = table.at(-1);
    if (next === undefined || lines.some((l) => valueAt(l.points, metric, t) !== valueAt(l.points, metric, next))) table.push(t);
  }

  const look = (b: Burst) => {
    setMetric(b.metric);
    setChosen([b.school.id]);
    setZoom({ from: b.from - 2 * HOUR, to: b.to + 2 * HOUR });
    section.current?.scrollIntoView({ behavior: "smooth" });
  };

  const rise = (b: Burst) => {
    const gone = b.amount - b.left;
    const word = NAMES[b.metric].toLowerCase();
    return (
      <li key={`${b.school.id}-${b.metric}-${b.from}`}>
        <div>
          <b>{b.school.name}</b>: +{number(b.amount)} {word}
          <div className={styles.muted}>
            {span(b.from, b.to)}, from {number(b.before)} to {number(b.after)}. Worth {number(worth(b))} points.
            {gone > 0 && ` ${number(gone)} disappeared again later.`}
          </div>
        </div>
        <button onClick={() => look(b)}>See graph</button>
      </li>
    );
  };

  return (
    <section ref={section} className={styles.graphs}>
      <h2>Graphs</h2>
      <div className={styles.filters}>
        <div role="group" aria-label="Time">
          {RANGES.map(([label, length]) => (
            <button key={label} aria-pressed={!zoom && range === length} className={!zoom && range === length ? styles.chosen : undefined} onClick={() => { setRange(length); setZoom(null); }}>{label}</button>
          ))}
        </div>
        <div role="group" aria-label="What to show">
          {METRICS.map((m) => (
            <button key={m} aria-pressed={metric === m} className={metric === m ? styles.chosen : undefined} onClick={() => setMetric(m)}>{NAMES[m]}</button>
          ))}
        </div>
        <div>
          <select aria-label="School" value={shownIds[0]} onChange={(e) => { setChosen([Number(e.target.value), ...shownIds.slice(1).filter((id) => id !== Number(e.target.value))]); setZoom(null); }}>
            {unions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          {shownIds.length < COLORS.length && (
            <select aria-label="Compare with another school" value="" onChange={(e) => setChosen([...shownIds, Number(e.target.value)])}>
              <option value="" disabled>Compare with…</option>
              {unions.filter((u) => !shownIds.includes(u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
        </div>
      </div>

      <div className={styles.legend}>
        {lines.map((l) => (
          <span key={l.school.id}>
            <i style={{ background: l.color }} />{l.school.name}
            {lines.length > 1 && <button aria-label={`Remove ${l.school.name}`} onClick={() => setChosen(shownIds.filter((id) => id !== l.school.id))}>×</button>}
          </span>
        ))}
      </div>
      <div className={styles.when}>
        <b>{span(from, to)}</b>
        <div role="group" aria-label="Zoom">
          <button aria-label="Earlier" title="Earlier" disabled={from <= started} onClick={() => change(-0.5, 1)}>‹</button>
          <button aria-label="Zoom out" title="Zoom out" disabled={from <= started && to >= now} onClick={() => change(0, 2)}>−</button>
          <button aria-label="Zoom in" title="Zoom in" disabled={to - from <= CLOSEST} onClick={() => change(0, 0.5)}>+</button>
          <button aria-label="Later" title="Later" disabled={to >= now} onClick={() => change(0.5, 1)}>›</button>
        </div>
      </div>
      {lines.length > 0 && <Chart lines={lines} metric={metric} from={from} to={to} bursts={marked} />}
      <p className={styles.muted}>Red marks a fast rise.</p>
      <details>
        <summary>Show as numbers</summary>
        <div className={styles.numbers}>
          <table>
            <thead><tr><th>Time</th>{lines.map((l) => <th key={l.school.id}>{l.school.name}</th>)}</tr></thead>
            <tbody>
              {table.map((t) => <tr key={t}><td>{day(t)}, {clock(t)}</td>{lines.map((l) => <td key={l.school.id}>{number(valueAt(l.points, metric, t))}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      </details>

      <h3>Fast rises to check</h3>
      <p className={styles.muted}>
        These came much faster than usual. It can be bots, but also a real share in a big group, so look at the graph first. They still count.
      </p>
      {sorted.length ? <ul className={styles.rises}>{sorted.map(rise)}</ul> : <p>Nothing to check.</p>}
    </section>
  );
}
