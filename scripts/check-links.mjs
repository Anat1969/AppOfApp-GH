// בדיקת חיבור של כל האפליקציות בתיק לאפליקציית האפליקציות, בשני הכיוונים.
// 1. רישום: לכל אפליקציה ב-aoa_apps יש שם וכתובת חיה שעונה.
// 2. חזרה: האתר החי טוען את כפתור הלוגו A&I (ai-menu.js) ומציב אותו בדף.
// מצב "נעילה" (ratchet): אפליקציה שהייתה מחוברת ונותקה מכשילה את הבדיקה. אפליקציה שעוד לא חוברה רק מדווחת.
// הרשימה של המחוברות נשמרת ב-scripts/connected.json. --update מעדכן אותה אחרי חיבור של אפליקציה חדשה.
// בלי תלויות. Node 20+: node scripts/check-links.mjs [--update]
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";

const REGISTRY = "https://ktqmwpbzcnzkhjskqisy.supabase.co/rest/v1/aoa_apps?select=id,data";
const KEY = "sb_publishable_IkreG7naPa1h-d4kGp1gpA_sLU4tg5q"; // מפתח ציבורי לקריאה בלבד; הטבלה פתוחה לקריאה
const AI_MENU = "https://appofapp-gh.vercel.app/ai-menu.js";
const BASE = new URL("./connected.json", import.meta.url);
const update = process.argv.includes("--update");

const get = async (url, opts = {}) => {
  for (let i = 0; i < 3; i++) {
    try {
      return await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20000), ...opts });
    } catch (e) {
      if (i === 2) return { ok: false, status: String(e.cause?.code ?? e.name), text: async () => "" };
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
};

async function probe(app) {
  const r = { id: app.id, name: app.name || "(בלי שם)", url: app.websiteUrl || "", owner: app.owner || "" };
  if (!r.url) return { ...r, state: "בלי כתובת" };
  let origin;
  try { origin = new URL(r.url).origin; } catch { return { ...r, state: "כתובת לא תקינה" }; }
  const site = await get(r.url);
  if (!site.ok) return { ...r, state: `לא עונה (${site.status})` };
  const html = await site.text();
  if (!html.includes("ai-menu")) return { ...r, state: "בלי כפתור לוגו" };
  // הרכיב: בדף עצמו, או בקבצי הקוד של האתר (גרשיים, גרש או גרש הפוך, לפי המכווץ)
  let placed = /<ai-menu[\s>]/.test(html);
  const srcs = [...html.matchAll(/(?:src|href)="([^"]+\.m?js)"/g)].map((m) => new URL(m[1], r.url).href).filter((u) => u.startsWith(origin));
  for (const s of srcs.slice(0, 12)) {
    if (placed) break;
    const js = await (await get(s)).text();
    if (/["'`]ai-menu["'`]|<ai-menu[\s>]/.test(js)) placed = true;
  }
  return { ...r, state: placed ? "מחוברת" : "הקובץ נטען, הכפתור לא מוצב" };
}

const menu = await get(AI_MENU);
if (!menu.ok) { console.log(`FAIL קובץ כפתור הלוגו לא זמין: ${menu.status}`); process.exit(1); }

const res = await get(REGISTRY, { headers: { apikey: KEY } });
const apps = (await res.json()).map((x) => ({ ...x.data, id: x.id }));
// לכל כתובת אפליקציה אחת (ענת, 04.12.2026). כפילות מכשילה את הבדיקה: מבטלים את החדשה מבין השתיים.
/**
 * The address two records are compared by. A query parameter that only picks a tab or tracks a click (?tab=, utm_...) is
 * dropped (Anat, 2026-12-06: "טיול ליפן" with ?tab=itinerary slipped past "יפן 3"); one that picks another app on the same
 * site (app, id, view, page, p, project, room, topic, route, path) stays. Same function in src/lib/format.ts, aoa-edit and
 * scripts/check-links.mjs.
 */
const KEY_PARAMS = ['app', 'id', 'view', 'page', 'p', 'project', 'room', 'topic', 'route', 'path'];
function urlKey(href) {
  if (!href) return '';
  try {
    const u = new URL(href);
    const q = [...u.searchParams].filter(([k]) => KEY_PARAMS.includes(k.toLowerCase())).map(([k, v]) => `${k}=${v}`).sort().join('&');
    return (u.host.replace(/^www\./i, '') + u.pathname.replace(/\/+$/, '') + (q ? `?${q}` : '') + u.hash).toLowerCase().replace(/[/#?]+$/, '');
  } catch {
    return href.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[/#?]+$/, '');
  }
}
const keyOf = (a) => {
  for (const [i, v] of [a.previewUrl, a.websiteUrl, a.editUrl].entries()) {
    const t = String(v ?? "").trim();
    if (!t) continue;
    try {
      const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`);
      if (!["http:", "https:"].includes(u.protocol) || u.hostname === "localhost") continue;
      if (i === 2 && ![".base44.app", ".lovable.app", ".github.io", ".vercel.app"].some((d) => u.hostname.endsWith(d))) continue;
      return urlKey(u.href);
    } catch { continue; }
  }
  return "";
};
const byKey = apps.reduce((m, a) => { const k = keyOf(a); if (k) (m[k] ??= []).push(a); return m; }, {});
const dupes = Object.entries(byKey).filter(([, l]) => l.length > 1);
const results = [];
for (let i = 0; i < apps.length; i += 8) results.push(...(await Promise.all(apps.slice(i, i + 8).map(probe))));
results.sort((a, b) => a.state.localeCompare(b.state, "he") || a.name.localeCompare(b.name, "he"));

const baseline = new Set(JSON.parse(readFileSync(BASE, "utf8")));
const connected = results.filter((r) => r.state === "מחוברת");
const lost = results.filter((r) => baseline.has(r.id) && r.state !== "מחוברת");
const counts = Object.entries(results.reduce((m, r) => ((m[r.state] = (m[r.state] ?? 0) + 1), m), {}));

const lines = [
  `# חיבור לאפליקציית האפליקציות`,
  ``,
  `**${connected.length} מתוך ${results.length} אפליקציות מחוברות בשני הכיוונים.**`,
  ``,
  ...counts.map(([s, n], i) => `${i + 1}. ${s}: ${n}`),
  ``,
  dupes.length ? `## כתובת כפולה (${dupes.length}): הבדיקה נכשלת` : `## אין שתי אפליקציות עם אותה כתובת`,
  ...dupes.map(([k, l], i) => `${i + 1}. ${k}: ${l.map((a) => `${a.name} (${a.id}, ${a.createdAt ?? "?"})`).join(" | ")}`),
  ``,
  lost.length ? `## נותקו (${lost.length}): הבדיקה נכשלת` : `## לא נותקה אף אפליקציה מחוברת`,
  ...lost.map((r, i) => `${i + 1}. ${r.name}: ${r.state} (${r.url})`),
  ``,
  `## כל האפליקציות`,
  ``,
  `| מצב | שם | כתובת | בעלות |`,
  `|---|---|---|---|`,
  ...results.map((r) => `| ${r.state} | ${r.name.replace(/\|/g, "/")} | ${r.url} | ${r.owner === "ashdod" ? "עיריית אשדוד" : "ענת"} |`),
];
console.log(lines.slice(0, 12 + dupes.length + lost.length).join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
writeFileSync(new URL("./links-report.md", import.meta.url), lines.join("\n") + "\n");

if (update) {
  const next = [...new Set([...baseline, ...connected.map((r) => r.id)])].filter((id) => results.some((r) => r.id === id)).sort();
  writeFileSync(BASE, JSON.stringify(next, null, 2) + "\n");
  console.log(`\nנשמרו ${next.length} אפליקציות מחוברות ב-scripts/connected.json`);
}
process.exit(lost.length || dupes.length ? 1 : 0);
