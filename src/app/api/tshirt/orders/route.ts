import { allOrders, answer, checkSheetKey } from "@/lib/tshirt";

export const dynamic = "force-dynamic";

/** Every order, only for the Google Sheet script (scripts/tshirt-sheet.gs), which sends the secret key. */
export async function GET(request: Request) {
  return answer("orders", async () => {
    checkSheetKey(request.headers.get("authorization"));
    return { orders: await allOrders() };
  });
}
