"use client";

import { useCallback, useEffect, useState } from "react";
import { TSHIRT, rupees } from "@/config/tshirt";
import { BankDetails, OrderForm, SlipForm } from "./OrderForms";
import ShirtViewer from "./ShirtViewer";
import styles from "./tshirt.module.css";

export default function TshirtPage() {
  const [left, setLeft] = useState<number | null>(null); // null: not known, so no number is shown
  const [price, setPrice] = useState(TSHIRT.earlyPrice);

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
      <div className={styles.opening} aria-hidden="true"><div className={styles.strip}><span>Pre orders</span></div></div>
      <section className={styles.hero}>
        <div className={styles.words}>
          <p className={styles.school}>D. S. Senanayake College, Colombo 07</p>
          <h1>Science Society</h1>
          <p className={styles.lead}>The official polo. Black, with gold trims, both crests and molecules across the front.</p>
          <p className={styles.price}><strong>{rupees(price)}</strong>
            <span>{early
              ? <>{left === null ? `for the first ${TSHIRT.earlyCount} orders` : `${left} of ${TSHIRT.earlyCount} left at this price`}, then {rupees(TSHIRT.price)}</>
              : `All ${TSHIRT.earlyCount} early-price shirts are taken`}</span>
          </p>
          <a href="#order" className={styles.main}>{TSHIRT.open ? "Pre-order yours" : "Pre-orders are closed"}</a>
        </div>
        <ShirtViewer />
      </section>

      <section id="order" className={styles.order}>
        <h2>{TSHIRT.open ? "Pre-order" : "Pre-orders are closed"}</h2>
        {TSHIRT.open && <><p className={styles.intro}>For students of D. S. Senanayake College. One shirt in each order.</p><OrderForm price={price} onPrice={correct} /></>}
        <div className={styles.collect}>
          <h3>Collect your T-shirt</h3>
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
