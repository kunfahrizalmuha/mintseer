// Links from outside the app. A Solana Pay link (solana:...) arrives when a customer taps a shop's NFC sticker, or
// opens a payment link from another app or a browser; it goes to the Pay screen. Everything else is left as it is.
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (/^solana:/i.test(path)) return `/wallet/pay?url=${encodeURIComponent(path)}`
  } catch {
    // Fall through to the normal route.
  }
  return path
}
