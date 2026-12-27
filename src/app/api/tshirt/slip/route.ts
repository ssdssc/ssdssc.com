import { addSlip, answer } from "@/lib/tshirt";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return answer("slip", async () => addSlip(await request.formData()));
}
