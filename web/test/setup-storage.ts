// Node 22+ has its own localStorage and sessionStorage, which are undefined unless Node is started with --localstorage-file.
// Vitest's jsdom setup leaves names that already exist on the global alone, so tests would see Node's undefined instead of jsdom's storage.
const dom = (globalThis as { jsdom?: { window: Window } }).jsdom;
if (dom !== undefined) {
  for (const name of ["localStorage", "sessionStorage"] as const) {
    if (globalThis[name] === undefined) Object.defineProperty(globalThis, name, { configurable: true, get: () => dom.window[name] });
  }
}
