// The app's version is its last commit (next.config.mjs puts "sha|ISO date|subject" into LOTTERY_VERSION at build).
// GitHub's main branch is the latest one: a copy whose commit is older has an update (scripts/local.mjs installs it).
export const REPO = 's3777091/lottery';

export type Version = { sha: string; short: string; date: string; subject: string };

export function parseVersion(text: string | undefined | null): Version | null {
  if (!text) return null;
  const [sha, date, ...rest] = text.trim().split('|');
  if (!/^[0-9a-f]{40}$/.test(sha || '') || !date || Number.isNaN(Date.parse(date))) return null;
  return { sha, short: sha.slice(0, 7), date, subject: rest.join('|') };
}

/** "2026.12.10 · dd08713": the commit's day and its short hash. */
export function versionLabel(v: Version) {
  const d = new Date(v.date);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} · ${v.short}`;
}

export const currentVersion = () => parseVersion(process.env.LOTTERY_VERSION);

// GitHub's latest commit on main, asked from the server (the page's CSP keeps it to its own origin) and kept for
// 10 minutes; null when offline or GitHub does not answer in time.
let latest: { at: number; v: Version | null } | null = null;
export async function latestVersion(): Promise<Version | null> {
  if (latest && Date.now() - latest.at < 10 * 60_000) return latest.v;
  let v: Version | null = null;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'lottery-app' },
      signal: AbortSignal.timeout(4000), cache: 'no-store',
    });
    if (r.ok) {
      const j = await r.json() as { sha?: string; commit?: { committer?: { date?: string }; message?: string } };
      v = parseVersion(`${j.sha}|${j.commit?.committer?.date}|${(j.commit?.message || '').split('\n')[0]}`);
    }
  } catch { /* offline */ }
  latest = { at: Date.now(), v };
  return v;
}

/** A newer commit than this copy's on GitHub. */
export const isNewer = (remote: Version | null, local: Version | null) =>
  Boolean(remote && local && remote.sha !== local.sha && Date.parse(remote.date) > Date.parse(local.date));
