import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { GRADES, SLIP_MAX_BYTES, SLIP_TYPES, TSHIRT } from "@/config/tshirt";
import { normalizePhone } from "@/lib/ignitercRegistration.js";

/** T-shirt pre-orders. Server-only. Orders are in the Supabase table tshirt_orders, slips in a private bucket. */

const BUCKET = "tshirt-slips";

export class OrderError extends Error {
  constructor(message: string, readonly status = 400, readonly extra: Record<string, unknown> = {}) {
    super(message);
  }
}

function database() {
  const key = process.env.ESPER_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("ESPER_SUPABASE_SERVICE_ROLE_KEY is not set");
  const url = process.env.ESPER_SUPABASE_URL || process.env.SUPABASE_URL || "https://fdvjeotonmwizfgakeiq.supabase.co";
  return createClient(url, key, { auth: { persistSession: false } });
}

function text(form: FormData, key: string, label: string, max: number): string {
  const value = form.get(key);
  const clean = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!clean) throw new OrderError(`Enter your ${label}.`);
  if (clean.length > max) throw new OrderError(`Your ${label} is too long.`);
  return clean;
}

function phoneOf(form: FormData): string {
  const phone = normalizePhone(form.get("phone"));
  if (!phone) throw new OrderError("Enter a valid WhatsApp number, for example 0771234567.");
  return phone;
}

function slipOf(form: FormData): File {
  const slip = form.get("slip");
  if (!(slip instanceof File) || !slip.size) throw new OrderError("Add a photo or PDF of your bank slip.");
  if (!SLIP_TYPES[slip.type]) throw new OrderError("The slip must be a JPG, PNG, WebP or PDF file.");
  if (slip.size > SLIP_MAX_BYTES) throw new OrderError("The slip file is too big. Use one under 4 MB.");
  return slip;
}

type Database = ReturnType<typeof database>;

/** Saves the slip, runs save(path), and takes the slip away again if that fails. */
async function withSlip<T>(db: Database, slip: File, save: (path: string) => Promise<T>): Promise<T> {
  const path = `${crypto.randomUUID()}.${SLIP_TYPES[slip.type]}`;
  const { error } = await db.storage.from(BUCKET).upload(path, slip, { contentType: slip.type });
  if (error) throw new Error(`Slip upload failed: ${error.message}`);
  try {
    return await save(path);
  } catch (e) {
    await db.storage.from(BUCKET).remove([path]);
    throw e;
  }
}

/** How many shirts are still left at the early price. Only orders paid now by bank use one up. */
export async function earlyLeft(): Promise<number> {
  const { count, error } = await database().from("tshirt_orders").select("order_no", { count: "exact", head: true }).eq("pay_now", true).neq("status", "cancelled");
  if (error || count === null) throw new Error(`Could not count orders: ${error?.message}`);
  return Math.max(0, TSHIRT.earlyCount - count);
}

export async function placeOrder(form: FormData): Promise<{ orderNo: number; price: number }> {
  if (!TSHIRT.open) throw new OrderError("Pre-orders are closed.", 403);
  if (form.get("website")) throw new OrderError("The order could not be sent."); // a hidden box only robots fill in
  const requestId = String(form.get("requestId") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new OrderError("Reload the page and try again.");
  const grade = Number(form.get("grade"));
  const size = String(form.get("size") ?? "");
  const payNow = form.get("pay") === "now";
  const atSchool = form.get("pay") === "school";
  const order = {
    p_request: requestId,
    p_name: text(form, "name", "full name", 120),
    p_admission: text(form, "admission", "admission number", 20),
    p_grade: grade,
    p_class: text(form, "class", "class", 30),
    p_phone: phoneOf(form),
    p_size: size,
    p_expected: Number(form.get("price")) || 0,
    p_early_price: TSHIRT.earlyPrice,
    p_early_count: payNow ? TSHIRT.earlyCount : 0, // the early price is only for paying now
    p_price: TSHIRT.price,
  };
  if (!GRADES.includes(grade)) throw new OrderError("Choose your grade.");
  if (!TSHIRT.sizes.some((s) => s.name === size)) throw new OrderError("Choose a size.");
  if (payNow && !TSHIRT.bank) throw new OrderError("Bank transfer is not available yet. Choose to pay later.");

  const db = database();
  const save = async (path: string | null) => {
    const { data, error } = await db.rpc("place_tshirt_order", { ...order, p_pay_now: payNow, p_slip: path });
    if (error) throw new Error(`Order not saved: ${error.message}`);
    if (data.price_now) {
      throw new OrderError(`The price is now Rs. ${data.price_now.toLocaleString("en-US")}. Check it and send your order again.`, 409, { price: data.price_now });
    }
    if (data.repeated && path) await db.storage.from(BUCKET).remove([path]); // the first try already saved its slip
    if (atSchool) {
      // If this fails the person sends the same form again, which finds the same order.
      const { error: failed } = await db.from("tshirt_orders").update({ pay_at_school: true }).eq("order_no", data.order_no);
      if (failed) throw new Error(`Order ${data.order_no} not marked as pay at school: ${failed.message}`);
    }
    return { orderNo: data.order_no as number, price: data.price as number };
  };
  return payNow ? withSlip(db, slipOf(form), save) : save(null);
}

/** For people who chose to pay later. The order number and phone number must belong together. */
export async function addSlip(form: FormData): Promise<{ orderNo: number }> {
  const orderNo = Number(form.get("orderNo"));
  if (!Number.isInteger(orderNo) || orderNo < 1 || orderNo > 1e6) throw new OrderError("Enter your order number.");
  const phone = phoneOf(form);
  const slip = slipOf(form);
  const db = database();
  const { data, error } = await db.from("tshirt_orders").select("slip_path").eq("order_no", orderNo).eq("phone", phone).neq("status", "cancelled").maybeSingle();
  if (error) throw new Error(`Order not read: ${error.message}`);
  if (!data) throw new OrderError("No order has that order number and WhatsApp number.", 404);
  if (data.slip_path) throw new OrderError("We already have a slip for this order.", 409);
  return withSlip(db, slip, async (path) => {
    const { data: saved, error: failed } = await db.from("tshirt_orders").update({ slip_path: path }).eq("order_no", orderNo).is("slip_path", null).select("order_no");
    if (failed) throw new Error(`Slip not saved: ${failed.message}`);
    if (!saved.length) throw new OrderError("We already have a slip for this order.", 409);
    return { orderNo };
  });
}

/** Lets only the Google Sheet script in. TSHIRT_SHEET_KEY is the same secret on the server and in the sheet. */
export function checkSheetKey(header: string | null) {
  const key = process.env.TSHIRT_SHEET_KEY?.trim();
  if (!key || key.length < 32) throw new OrderError("The sheet key is not set on the website yet.", 503);
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(hash(header ?? ""), hash(`Bearer ${key}`))) throw new OrderError("Wrong key.", 401);
}

const STATUS: Record<string, string> = { paid: "Paid", given: "Given", cancelled: "Cancelled" };

/** Every order for the Google Sheet. Slip links work for one day; the sheet gets new ones all the time. */
export async function allOrders() {
  const db = database();
  const rows: Record<string, string | number | boolean | null>[] = [];
  for (let from = 0; ; from += 1000) { // the database gives at most 1000 rows at a time
    const { data, error } = await db.from("tshirt_orders").select("*").order("order_no").range(from, from + 999);
    if (error) throw new Error(`Orders not read: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  const links = new Map<string, string>();
  const paths = rows.flatMap((r) => (r.slip_path ? [String(r.slip_path)] : []));
  for (let i = 0; i < paths.length; i += 200) {
    const { data, error } = await db.storage.from(BUCKET).createSignedUrls(paths.slice(i, i + 200), 86400);
    if (error) throw new Error(`Slip links not made: ${error.message}`);
    for (const link of data) if (link.path && link.signedUrl) links.set(link.path, link.signedUrl);
  }
  const time = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Colombo", dateStyle: "short", timeStyle: "short" });
  return rows.map((r) => ({
    orderNo: r.order_no,
    time: time.format(new Date(String(r.created_at))),
    name: r.full_name,
    admission: r.admission_no,
    grade: r.grade,
    class: r.class,
    phone: r.phone,
    size: r.size,
    price: r.price,
    payment: r.pay_now ? "Pay now" : r.pay_at_school ? "Pay at school" : "Pay later",
    status: STATUS[String(r.status)] ?? (r.slip_path ? "Slip to check" : "Not paid"),
    slip: links.get(String(r.slip_path)) ?? "",
  }));
}

/** Runs one request and turns problems into a clear answer. */
export async function answer(name: string, work: () => Promise<object>): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    return Response.json(await work(), { headers });
  } catch (e) {
    if (e instanceof OrderError) return Response.json({ error: e.message, ...e.extra }, { status: e.status, headers });
    console.error(`[tshirt/${name}]`, e);
    return Response.json({ error: "Something went wrong and nothing was saved. Try again." }, { status: 500, headers });
  }
}
