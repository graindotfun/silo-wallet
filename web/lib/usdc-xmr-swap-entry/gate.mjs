/** Server-owned opt-in for the USDC <-> XMR TEST swap entry on grainpad.fun. Absent or any other value stays off. */
export const USDC_XMR_SWAP_RELEASE_KEY = 'GRAINPAD_USDC_XMR_SWAP_RELEASE';
export const USDC_XMR_SWAP_URL = 'https://swap.grainpad.fun/';
export function usdcXmrSwapEnabled(bindings) {
  return bindings?.[USDC_XMR_SWAP_RELEASE_KEY] === 'test';
}
