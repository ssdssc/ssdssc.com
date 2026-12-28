/** Everything about the T-shirt sale that may change. */
export const TSHIRT = {
  /** Set to false to stop taking orders. */
  open: true,
  /** For the first earlyCount people who pay now by bank. Pay later and pay at school are always the normal price. */
  earlyPrice: 2300,
  earlyCount: 25,
  price: 2500,
  /** From the maker's size chart: inches, measured on the finished shirt, may be 0.5 more or less. */
  sizes: [
    { name: "XS", chest: 18, length: 24.5 },
    { name: "S", chest: 19, length: 25.5 },
    { name: "M", chest: 20, length: 26.5 },
    { name: "L", chest: 21, length: 27.5 },
    { name: "XL", chest: 22, length: 28.5 },
    { name: "2XL", chest: 23, length: 29.5 },
    { name: "3XL", chest: 24, length: 30.5 },
  ],
  /** Shown to people who pay by transfer. While this is null, only "pay later" can be chosen. */
  bank: { bank: "HNB Bank", branch: "Wellawatta", accountName: "G.T.G Perera", accountNumber: "009020965740" } as { bank: string; branch: string; accountName: string; accountNumber: string } | null,
};

export const GRADES = [6, 7, 8, 9, 10, 11, 12, 13];
export const SLIP_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
export const SLIP_MAX_BYTES = 4 * 1024 * 1024; // the host refuses bigger requests
export const rupees = (n: number) => `Rs.\u00a0${n.toLocaleString("en-US")}`;
