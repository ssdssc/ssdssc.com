"use client";

import { useRef, useState, type FormEvent } from "react";
import { GRADES, SLIP_MAX_BYTES, SLIP_TYPES, TSHIRT, rupees } from "@/config/tshirt";
import styles from "./tshirt.module.css";

/** Phone photos are large: makes them smaller before sending. PDFs and unreadable pictures stay as they are. */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 700_000) return file;
  try {
    const picture = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * k);
    canvas.height = Math.round(picture.height * k);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    return blob ? new File([blob], "slip.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** Sends a form. The answer has "error" when something is wrong. */
async function send(url: string, form: FormData): Promise<{ error?: string; price?: number; orderNo?: number }> {
  const slip = form.get("slip");
  if (slip instanceof File && slip.size) {
    const small = await shrink(slip);
    if (!SLIP_TYPES[small.type]) return { error: "The slip must be a JPG, PNG, WebP or PDF file." };
    if (small.size > SLIP_MAX_BYTES) return { error: "The slip file is too big. Use one under 4 MB." };
    form.set("slip", small);
  }
  try {
    const res = await fetch(url, { method: "POST", body: form });
    const data = await res.json();
    return res.ok || data.error ? data : { error: "Something went wrong. Try again." };
  } catch {
    return { error: "No connection. Check your internet and press the button again." };
  }
}

const newId = () => crypto.randomUUID();
const ACCEPT = Object.keys(SLIP_TYPES).join(",");

export function BankDetails({ amount }: { amount: number }) {
  const { bank } = TSHIRT;
  if (!bank) return null;
  return (
    <dl className={styles.bank}>
      <div><dt>Amount</dt><dd>{rupees(amount)}</dd></div>
      <div><dt>Bank</dt><dd>{bank.bank}, {bank.branch}</dd></div>
      <div><dt>Account name</dt><dd>{bank.accountName}</dd></div>
      <div><dt>Account number</dt><dd className={styles.account}>{bank.accountNumber}</dd></div>
    </dl>
  );
}

/** The measurements of every size, with the chosen one marked. */
function SizeGuide({ chosen }: { chosen: string }) {
  const mark = (name: string) => name === chosen || undefined;
  return (
    <div className={styles.guide}>
      <div className={styles.measure}>
        <svg viewBox="0 0 200 184" role="img" aria-label="Chest is measured from side to side under the sleeves, length from the shoulder beside the collar to the bottom">
          <path d="M70 20 40 31 10 82l31 16 12-20v98h94V78l12 20 31-16-30-51-30-11" />
          <path d="M75 11c15 6 35 6 50 0l9 23-24 11-10-12-10 12-24-11ZM100 33v33" />
          <path className={styles.arrow} d="M58 102h84M64 97l-6 5 6 5M136 97l6 5-6 5M126 40v131M121 46l5-6 5 6M121 165l5 6 5-6" />
          <text x="62" y="93">Chest</text>
          <text x="119" y="142" textAnchor="end">Length</text>
        </svg>
        <p>Take a shirt that fits you, lay it flat and measure it, not your body. Sizes are in inches and can be 0.5 more or less.</p>
      </div>
      <table>
        <thead><tr><td />{TSHIRT.sizes.map((s) => <th key={s.name} scope="col" data-chosen={mark(s.name)}>{s.name}</th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Chest</th>{TSHIRT.sizes.map((s) => <td key={s.name} data-chosen={mark(s.name)}>{s.chest}</td>)}</tr>
          <tr><th scope="row">Length</th>{TSHIRT.sizes.map((s) => <td key={s.name} data-chosen={mark(s.name)}>{s.length}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}

type Pay = "now" | "later" | "school";
interface Done { orderNo: number; price: number; pay: Pay; size: string }

/** price: what a shirt costs now for people who pay now. Paying later or at school is always the normal price. */
export function OrderForm({ price, onPrice }: { price: number; onPrice: (price: number) => void }) {
  const requestId = useRef<string | null>(null);
  const [pay, setPay] = useState<Pay>(TSHIRT.bank ? "now" : "later");
  const [size, setSize] = useState("");
  const cost = pay === "now" ? price : TSHIRT.price;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    requestId.current ??= newId(); // stays the same if the same order is sent again
    form.set("requestId", requestId.current);
    form.set("price", String(cost));
    setBusy(true);
    setError("");
    const answer = await send("/api/tshirt", form);
    setBusy(false);
    if (answer.error) {
      if (answer.price) onPrice(answer.price);
      return setError(answer.error);
    }
    requestId.current = null;
    setDone({ orderNo: answer.orderNo!, price: answer.price!, pay, size });
    setSize("");
  }

  if (done) {
    return (
      <div className={styles.done} role="status">
        <p>Your order number</p>
        <strong>{done.orderNo}</strong>
        <p>Size {done.size}, {rupees(done.price)}. Take a screenshot of this number.</p>
        {done.pay === "now" && <p>We have your slip and will check the payment.</p>}
        {done.pay === "school" && <p>Pay {rupees(done.price)} at school when you collect your T-shirt.</p>}
        {done.pay === "later" && <p>Not paid yet. {TSHIRT.bank ? "Transfer the money, then add your slip below with this order number." : "Bank details will be shown on this page. Then add your slip below with this order number."}</p>}
        <button type="button" className={styles.second} onClick={() => setDone(null)}>Order another shirt</button>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label className={styles.wide}>Full name<input name="name" required maxLength={120} autoComplete="name" /></label>
      <label>Admission number<input name="admission" required maxLength={20} inputMode="numeric" /></label>
      <label>WhatsApp number<input name="phone" type="tel" required maxLength={20} autoComplete="tel" placeholder="0771234567" /></label>
      <label>Grade
        <select name="grade" required defaultValue=""><option value="" disabled>Choose</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</select>
      </label>
      <label>Class<input name="class" required maxLength={30} /></label>
      <fieldset className={styles.wide}>
        <legend>Size</legend>
        <div className={styles.sizes}>{TSHIRT.sizes.map(({ name }) => <label key={name}><input type="radio" name="size" value={name} required checked={size === name} onChange={() => setSize(name)} /><span>{name}</span></label>)}</div>
        <SizeGuide chosen={size} />
      </fieldset>
      <fieldset className={styles.wide}>
        <legend>Payment</legend>
        <div className={styles.pay}>
          <label data-off={!TSHIRT.bank || undefined}>
            <input type="radio" name="pay" value="now" checked={pay === "now"} disabled={!TSHIRT.bank} onChange={() => setPay("now")} />
            <span><b>Pay now, {rupees(price)}</b> {price < TSHIRT.price && <><s aria-label={`instead of ${rupees(TSHIRT.price)}`}>{rupees(TSHIRT.price)}</s> </>}{TSHIRT.bank ? "by bank transfer and add the slip." : "by bank transfer. Bank details are coming soon."}</span>
          </label>
          <label>
            <input type="radio" name="pay" value="later" checked={pay === "later"} onChange={() => setPay("later")} />
            <span><b>Pay later, {rupees(TSHIRT.price)}.</b> Send your details now and add the slip after you pay.</span>
          </label>
          <label>
            <input type="radio" name="pay" value="school" checked={pay === "school"} onChange={() => setPay("school")} />
            <span><b>Pay at school, {rupees(TSHIRT.price)}.</b> Send your details now and pay when you collect your T-shirt at school.</span>
          </label>
        </div>
      </fieldset>
      {pay === "now" && (
        <div className={styles.wide}>
          <BankDetails amount={price} />
          <label>Bank slip (photo or PDF)<input name="slip" type="file" accept={ACCEPT} required /></label>
        </div>
      )}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap} />
      {error && <p className={`${styles.error} ${styles.wide}`} role="alert">{error}</p>}
      <button className={`${styles.main} ${styles.wide}`} disabled={busy}>{busy ? "Sending your order…" : `Place order, ${rupees(cost)}`}</button>
      <p className={`${styles.small} ${styles.wide}`}>Your details are used only for this order. Only the Science Society can see them.</p>
    </form>
  );
}

export function SlipForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(0);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    const answer = await send("/api/tshirt/slip", form);
    setBusy(false);
    if (answer.error) setError(answer.error);
    else setSaved(answer.orderNo!);
  }

  if (saved) return <p role="status">Slip added to order {saved}. We will check the payment.</p>;
  return (
    <form className={styles.form} onSubmit={submit}>
      <label>Order number<input name="orderNo" required inputMode="numeric" pattern="[0-9]+" maxLength={6} /></label>
      <label>WhatsApp number<input name="phone" type="tel" required maxLength={20} autoComplete="tel" /></label>
      <label className={styles.wide}>Bank slip (photo or PDF)<input name="slip" type="file" accept={ACCEPT} required /></label>
      {error && <p className={`${styles.error} ${styles.wide}`} role="alert">{error}</p>}
      <button className={`${styles.second} ${styles.wide}`} disabled={busy}>{busy ? "Adding…" : "Add slip"}</button>
    </form>
  );
}
