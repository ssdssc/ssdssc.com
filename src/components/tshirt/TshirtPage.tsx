"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TSHIRT, rupees } from "@/config/tshirt";
import { BankDetails, OrderForm, SlipForm } from "./OrderForms";
import ShirtViewer from "./ShirtViewer";
import styles from "./tshirt.module.css";

const LONGEST_WAIT = 5000; // the opening starts by then, also on a slow connection
const OPENING = 3300; // how long it plays, the same as in tshirt.module.css

export default function TshirtPage() {
  const opening = useRef<HTMLDivElement>(null);
  const settled = useRef(() => {});
  const [phase, setPhase] = useState<"wait" | "play" | "done">("wait");
  const shirtSettled = useCallback(() => settled.current(), []);
  const [left, setLeft] = useState<number | null>(null); // null: not known, so no number is shown
  const [price, setPrice] = useState(TSHIRT.earlyPrice);

  // The opening waits on black for the page, its letters and the 3D shirt, so nothing heavy runs while it moves.
  useEffect(() => {
    const waited = Number(opening.current?.getAnimations()[0]?.currentTime ?? 0);
    const skip = matchMedia("(prefers-reduced-motion: reduce)").matches || waited > LONGEST_WAIT + 1500; // the page is already showing
    let end: ReturnType<typeof setTimeout>, begun = false;
    const begin = () => {
      if (begun) return;
      begun = true;
      setPhase(skip ? "done" : "play");
      if (!skip) end = setTimeout(() => setPhase("done"), OPENING);
    };
    const limit = setTimeout(begin, skip ? 0 : Math.max(0, LONGEST_WAIT - waited));
    const loaded = new Promise<void>((ok) => { if (document.readyState === "complete") ok(); else addEventListener("load", () => ok(), { once: true }); });
    const shirt = new Promise<void>((ok) => { settled.current = ok; });
    Promise.all([loaded, shirt, document.fonts.load('400 1em "Anton"').catch(() => {})]).then(begin);
    return () => { begun = true; clearTimeout(limit); clearTimeout(end); };
  }, []);

  useEffect(() => {
    let stopped = false;
    fetch("/api/tshirt").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (stopped || typeof d?.earlyLeft !== "number") return;
      setLeft(d.earlyLeft);
      setPrice(d.earlyLeft > 0 ? TSHIRT.earlyPrice : TSHIRT.price);
    }).catch(() => {});
    return () => { stopped = true; };
  }, []);
  /** The server had a newer price than this page. */
  const correct = useCallback((now: number) => { setPrice(now); setLeft(now === TSHIRT.price ? 0 : null); }, []);
  const early = left !== 0;

  return (
    <main className={styles.page}>
      {phase !== "done" && <div ref={opening} className={styles.opening} data-play={phase === "play" || undefined} aria-hidden="true"><div className={styles.strip} /><span>Pre orders</span></div>}
      <section className={styles.hero}>
        <div className={styles.words}>
          <p className={styles.school}>D. S. Senanayake College, Colombo 07</p>
          <h1>Science Society</h1>
          <p className={styles.lead}>The official polo. Black, with gold trims, both crests and molecules across the front.</p>
          <p className={styles.price}><strong>{rupees(price)}{price < TSHIRT.price && <> <s aria-label={`instead of ${rupees(TSHIRT.price)}`}>{rupees(TSHIRT.price)}</s></>}</strong>
            <span>{early
              ? <>{left === null ? `For the first ${TSHIRT.earlyCount} who pay now` : `${left} of ${TSHIRT.earlyCount} left if you pay now`}. Pay later is {rupees(TSHIRT.price)}.</>
              : `All ${TSHIRT.earlyCount} early-price shirts are taken`}</span>
          </p>
          <a href="#order" className={styles.main}>{TSHIRT.open ? "Pre-order yours" : "Pre-orders are closed"}</a>
        </div>
        <ShirtViewer still={phase !== "done"} onSettled={shirtSettled} />
      </section>

      <p className={styles.slogan}><span className={styles.run}>{Array.from({ length: 24 }, (_, i) => <span key={i} aria-hidden={i > 0 || undefined}>We imagine, imagination lives on</span>)}</span></p>

      <section id="order" className={styles.order}>
        <h2>{TSHIRT.open ? "Pre-order" : "Pre-orders are closed"}</h2>
        {TSHIRT.open && <><p className={styles.intro}>For students of D. S. Senanayake College. One shirt in each order.</p><OrderForm price={price} onPrice={correct} /></>}
        <div className={styles.collect}>
          <h3>Collect your T-shirt at</h3>
          <p className={styles.room}>The Science Room</p>
          <ul>
            <li>6.50<small> am</small> - 7.30<small> am</small></li>
            <li>10.30<small> am</small> - 11.00<small> am</small></li>
          </ul>
        </div>
        <details className={styles.later}>
          <summary>Already ordered? Add your bank slip</summary>
          {TSHIRT.bank && <><p>Transfer the price of your order to this account.</p><BankDetails amount={price} /></>}
          <SlipForm />
        </details>
      </section>
    </main>
  );
}
