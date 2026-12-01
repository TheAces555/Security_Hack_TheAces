/**
 * npm run doctor (also runs automatically before npm run dev).
 * Checks everything a teammate needs and says in Hebrew exactly what to fix.
 * Never prints key values.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadEnv, ROOT } from "./env.mjs";

const ok = (m) => console.log(`  ✓ ${m}`);
const bad = (m) => console.log(`  ✗ ${m}`);
const problems = [];

console.log("\nבדיקת סביבה לפני הרצה\n");

// Node
const [major, minor] = process.versions.node.split(".").map(Number);
if (major > 20 || (major === 20 && minor >= 6)) ok(`Node ${process.versions.node}`);
else problems.push(`גרסת Node ${process.versions.node} ישנה מדי. צריך 20.6 ומעלה: https://nodejs.org`);

// Dependencies
const deps = ["node_modules/express", "node_modules/vite", "node_modules/@supabase/supabase-js", "node_modules/concurrently"];
if (deps.every((d) => existsSync(join(ROOT, d)))) ok("חבילות מותקנות");
else problems.push("החבילות לא מותקנות. הריצו: npm install");

// .env
const { env, files } = loadEnv({ apply: false });
if (files.length === 0) {
  problems.push("לא נמצא קובץ .env. צרו אותו בתיקייה הראשית של הפרויקט (ליד package.json) והדביקו בו את השורות שקיבלתם מראש הצוות. שימו לב: git pull מוחק .env ישן שהיה פעם בגיט.");
} else {
  ok(`קובץ סביבה: ${files.join(", ")}`);
  if (!env.SUPABASE_URL) problems.push("חסרה כתובת Supabase (SUPABASE_URL) בקובץ .env");
  else if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL)) problems.push(`כתובת Supabase לא תקינה: צריכה להיראות כמו https://xxxx.supabase.co`);
  else ok("כתובת Supabase");
  if (!env.SUPABASE_ANON_KEY) problems.push("חסר המפתח הציבורי (SUPABASE_ANON_KEY, מתחיל ב-sb_publishable_) בקובץ .env");
  else ok("מפתח ציבורי");
  if (!env.SUPABASE_SERVICE_ROLE_KEY) problems.push("חסר המפתח הסודי (SUPABASE_SERVICE_ROLE_KEY, מתחיל ב-sb_secret_) בקובץ .env. בקשו אותו מראש הצוות בערוץ פרטי");
  else ok("מפתח סודי");
}

// Live check against Supabase (only when the basics are in place)
if (problems.length === 0) {
  try {
    const r = await fetch(`${env.SUPABASE_URL}/rest/v1/cities?select=id&limit=1`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) ok("חיבור ל-Supabase עם המפתח הסודי");
    else if (r.status === 401) problems.push("Supabase דחה את המפתח הסודי. ודאו שהעתקתם את SUPABASE_SERVICE_ROLE_KEY במלואו");
    else if (r.status === 404 || r.status === 400) problems.push("הטבלאות לא קיימות ב-Supabase. הריצו את קובצי ה-SQL שבתיקייה supabase/migrations לפי הסדר");
    else problems.push(`Supabase החזיר שגיאה ${r.status}`);
  } catch {
    problems.push("אין חיבור ל-Supabase. בדקו חיבור אינטרנט ואת כתובת ה-Supabase");
  }
}

if (problems.length) {
  console.log("");
  for (const p of problems) bad(p);
  console.log("\nתקנו את מה שמסומן ב-✗ והריצו שוב: npm run dev\n");
  process.exit(1);
}
console.log("\nהכל תקין. מפעיל את המערכת…\n");
