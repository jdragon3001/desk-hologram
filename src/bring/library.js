// Free models, no login: asks the local server, which asks Poly Haven and the Khronos samples and keeps what it fetched.
export const createSearch = () => async q => { const r = await fetch('/api/models?q=' + encodeURIComponent(q)).then(r => r.json()); if (r.error) throw new Error(r.error); return r; };
