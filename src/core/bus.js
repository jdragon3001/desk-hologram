export function createBus() {
  const m = new Map();
  return {
    on(n, f) { (m.get(n) ?? m.set(n, new Set()).get(n)).add(f); return () => m.get(n).delete(f); },
    emit(n, d) { m.get(n)?.forEach(f => { try { f(d); } catch (e) { console.error('bus', n, e); } }); },
  };
}
