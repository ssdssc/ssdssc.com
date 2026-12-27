import { answer, earlyLeft, placeOrder } from "@/lib/tshirt";

export const dynamic = "force-dynamic";

/** How many early-price shirts are left. Cached for 10 seconds. */
export async function GET() {
  const res = await answer("left", async () => ({ earlyLeft: await earlyLeft() }));
  if (res.ok) res.headers.set("Cache-Control", "public, max-age=0, s-maxage=10");
  return res;
}

export async function POST(request: Request) {
  return answer("order", async () => placeOrder(await request.formData()));
}
