/** Everything about the T-shirt sale that may change. */
export const TSHIRT = {
  /** Set to false to stop taking orders. */
  open: true,
  /** For the first earlyCount people who pay now by bank. Pay later is always the normal price. */
  earlyPrice: 2300,
  earlyCount: 25,
  price: 2500,
  sizes: ["XS", "S", "M", "L", "XL", "XXL"],
  /** Shown to people who pay by transfer. While this is null, only "pay later" can be chosen. */
  bank: { bank: "HNB Bank", branch: "Wellawatta", accountName: "G.T.G Perera", accountNumber: "009020965740" } as { bank: string; branch: string; accountName: string; accountNumber: string } | null,
};

export const GRADES = [6, 7, 8, 9, 10, 11, 12, 13];
export const SLIP_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
export const SLIP_MAX_BYTES = 4 * 1024 * 1024; // the host refuses bigger requests
export const rupees = (n: number) => `Rs.\u00a0${n.toLocaleString("en-US")}`;
