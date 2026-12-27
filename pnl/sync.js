// Saves the numbers as one file in a private GitHub repo.
import { merge, canon, readDb, emptyDb } from './core.js?v=4';
const enc = s => { let b = ''; for (const x of new TextEncoder().encode(s)) b += String.fromCharCode(x); return btoa(b); };
const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));

async function api(cfg, path, opt = {}) {
  let r;
  try {
    r = await fetch(`https://api.github.com/repos/${cfg.repo}${path}`, { cache: 'no-store', ...opt,
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json' } });
  } catch { throw new Error('GitHub can’t be reached. Your numbers are saved on this device.'); }
  if (r.status === 401) throw new Error('GitHub did not accept the token. It may have expired, so make a new one.');
  return r;
}
export async function checkRepo(cfg) {
  const r = await api(cfg, '');
  if (!r.ok) throw new Error(`The token can’t open ${cfg.repo}. Check the repo name and the token’s access.`);
  if (!(await r.json()).private) throw new Error(`${cfg.repo} is public, so anyone could read your numbers. Use a private repo.`);
}
// getLocal is read again after each download so edits made meanwhile are included.
export async function syncOnce(cfg, getLocal) {
  await checkRepo(cfg);
  for (let i = 0; i < 4; i++) {
    const g = await api(cfg, '/contents/pnl.json');
    let sha, remote = emptyDb();
    if (g.ok) {
      const f = await g.json();
      sha = f.sha;
      let body = f.content;
      if (f.encoding !== 'base64') body = (await (await api(cfg, `/git/blobs/${sha}`)).json()).content;
      remote = readDb(dec(body));
    } else if (g.status !== 404) throw new Error(`GitHub returned error ${g.status}. Try again in a minute.`);
    const both = merge(getLocal(), remote);
    if (sha && canon(both) === canon(remote)) return both;
    const p = await api(cfg, '/contents/pnl.json', { method: 'PUT',
      body: JSON.stringify({ message: 'Update PNL', content: enc(JSON.stringify(both, null, 1)), ...(sha && { sha }) }) });
    if (p.ok) return both;
    if (p.status !== 409 && p.status !== 422) throw new Error('GitHub refused to save. Give the token read and write access to Contents.');
  }
  throw new Error('Another device is saving right now. Try again in a minute.');
}
