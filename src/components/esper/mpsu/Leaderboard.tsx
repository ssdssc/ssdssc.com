"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

interface Row {
  id: number;
  name: string;
  logo: string | null;
  instagram: string | null;
  votes: number;
  likes: number;
  comments: number;
  shares: number;
  points: number;
  rank: number;
}

interface Scores {
  notStarted?: boolean;
  hidden?: boolean;
  final?: boolean;
  updatedAt?: number | null;
  rows?: Row[];
}

const REFRESH_MS = 20_000;
const number = (n: number) => n.toLocaleString("en-US");
const count = (n: number, one: string) => `${number(n)} ${n === 1 ? one : `${one}s`}`;
const time = (t: number) =>
  new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo" });

function statusLine(scores: Scores | null, failed: boolean): string {
  if (failed) return "Could not load the latest scores. Trying again.";
  if (!scores) return "Loading scores…";
  if (scores.notStarted || scores.hidden || !scores.updatedAt) return "ESPER Awards '27";
  return scores.final ? `Final result, locked ${time(scores.updatedAt)}` : `ESPER Awards '27. Last change ${time(scores.updatedAt)}`;
}

export default function Leaderboard() {
  const [scores, setScores] = useState<Scores | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/esper/mpsu/leaderboard");
        if (!res.ok) throw new Error();
        const next: Scores = await res.json();
        if (stopped) return;
        setScores(next);
        setFailed(false);
      } catch {
        if (!stopped) setFailed(true);
      }
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  const rows = scores?.rows ?? [];
  const best = rows[0]?.points ?? 0;

  return (
    <>
      <h1 className="font-['Constantine',serif] text-4xl md:text-6xl text-[#ffd57e] font-normal leading-tight m-0 text-balance">
        Most Popular Science Union
      </h1>
      <p className="font-['Plus_Jakarta_Sans',sans-serif] text-white/65 mt-3 mb-10">{statusLine(scores, failed)}</p>

      {scores && rows.length === 0 && (
        <p className="font-['Plus_Jakarta_Sans',sans-serif] text-white/65 border-t border-white/15 py-12">
          {scores.hidden ? "The scores are hidden for now. The final result will be announced soon." : "Voting has not started yet."}
        </p>
      )}

      <ol className="list-none m-0 p-0 font-['Plus_Jakarta_Sans',sans-serif]">
        {rows.map((row) => {
          const top = row.rank <= 3 && row.points > 0;
          return (
            <li
              key={row.id}
              className="grid grid-cols-[30px_44px_1fr_auto] md:grid-cols-[44px_52px_1fr_auto] gap-x-2.5 md:gap-x-4 gap-y-1 items-center py-3.5 border-t last:border-b border-white/15"
            >
              <span className={`font-['Constantine',serif] text-2xl text-center ${top ? "text-[#ffd57e]" : "text-white/60"}`}>
                {row.points > 0 ? row.rank : "–"}
              </span>
              {row.logo ? (
                <Image src={row.logo} alt="" width={52} height={52} className="w-11 h-11 md:w-[52px] md:h-[52px] rounded-lg object-contain bg-white p-[3px] box-border" />
              ) : (
                <span className="w-11 h-11 md:w-[52px] md:h-[52px] rounded-lg bg-white/10" />
              )}
              <div className="min-w-0">
                <div className="font-semibold break-words">{row.name}</div>
                <div className="text-sm text-white/65 tabular-nums">
                  {[count(row.votes, "vote"), count(row.likes, "like"), count(row.comments, "comment"), count(row.shares, "reshare")].join(", ")}
                  {row.instagram && (
                    <>
                      {" · "}
                      <a href={row.instagram} target="_blank" rel="noopener noreferrer" className="text-[#ffd57e] underline">
                        View post
                      </a>
                    </>
                  )}
                </div>
              </div>
              <div className="text-right tabular-nums">
                <b className={`block text-xl leading-tight ${top ? "text-[#ffd57e]" : ""}`}>{number(row.points)}</b>
                <span className="text-sm text-white/65">{row.points === 1 ? "point" : "points"}</span>
              </div>
              <div aria-hidden="true" className="col-start-3 col-span-2 h-1 rounded-sm bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#a66e0a] to-[#ffd57e] transition-[width] duration-500"
                  style={{ width: `${best ? (row.points / best) * 100 : 0}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}
