// The profile's frozen wallet props, resolved by build.mjs to config.json (prod) or config.test.json (test).
declare module 'silo-mobile-config' {
 const config: {capturedAt: string; source: string; props: Record<string, unknown>};
 export default config;
}
