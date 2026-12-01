# מרכז שליטה עירוני לניהול משברים

האקתון SCE, אתגר 3. מערכת תומכת החלטה למפקד/ת אירוע בעירייה. דיווחים מגופים שונים (משטרה, מד"א, כבאות, מרכז הסייבר, תשתיות, מוקד 106) מגיעים למערכת, מקובצים לאירועים ומדורגים לפי השפעתם על שירותי העיר. המערכת מציעה פעולות, וההחלטה נשארת אצל המפקד/ת.

המערכת רב-עירונית. כל עירייה רואה רק את הנתונים שלה, וההפרדה נאכפת במסד הנתונים (RLS) ולא רק בממשק.

## התקנה והרצה

דרישות: Node.js 20 ומעלה, ופרויקט ב-[Supabase](https://supabase.com).

1. **התקנת חבילות**
   ```bash
   npm install
   cp .env.example .env
   ```
2. **מפתחות.** ב-Supabase:
   - **Project Settings ← Data API**: את ה-Project URL (בצורה `https://xxxx.supabase.co`) מעתיקים ל-`SUPABASE_URL` ול-`VITE_SUPABASE_URL`.
   - **Project Settings ← API Keys**:
     - את ה-Publishable key מעתיקים ל-`SUPABASE_ANON_KEY` ול-`VITE_SUPABASE_ANON_KEY`.
     - את ה-Secret key מעתיקים ל-`SUPABASE_SERVICE_ROLE_KEY`. הוא לשרת בלבד, ואסור לשים אותו במשתנה `VITE_`.
3. **מסד הנתונים.** ב-SQL Editor מריצים את הקבצים לפי הסדר. אם קופצת אזהרה על RLS, בוחרים "Run and enable RLS".
   1. `supabase/migrations/001_init.sql`
   2. `supabase/migrations/002_rls.sql`
   3. `supabase/migrations/003_grants.sql`
   4. `supabase/migrations/004_identifiers.sql`
   5. `supabase/migrations/005_resolved_at_service_catalog.sql`
   6. `supabase/migrations/006_structured_reports.sql`
   7. `supabase/migrations/007_report_fusion.sql`
   8. `supabase/migrations/008_incident_criteria.sql`
   9. `supabase/migrations/009_city_risk_snapshot.sql`
   10. `supabase/migrations/010_resource_allocation.sql`
4. **מנהל מערכת ראשון.** הסיסמה מוקלדת בטרמינל ולא מופיעה על המסך.
   ```bash
   npm run create-admin -- --email you@example.com --name "שם מלא"
   ```
5. **הרצה**
   ```bash
   npm run dev         # שרת: http://localhost:4000  לקוח: http://localhost:5173
   ```
6. **הקמה.** נכנסים עם משתמש המנהל, והמערכת פותחת את "ניהול מערכת". שם:
   1. מקימים את העיר הראשונה. באר שבע תקבל את המזהה `0000000001`.
   2. מקימים גופים ומסמנים לאילו ערים כל גוף רשאי לדווח.
   3. פותחים משתמשים לעירייה ולגופים. כל משתמש מקבל סיסמה זמנית שמוצגת פעם אחת.
   4. מנפיקים מפתחות API לגופים שמדווחים ממערכת ממוחשבת.

| פקודה | מה היא עושה |
|---|---|
| `npm run dev` | שרת ולקוח יחד |
| `npm test` | בדיקות: מפתחות API, מזהים ובידוד RLS על ה-migrations עצמם (בלי חיבור ל-Supabase) |
| `npm run typecheck` | בדיקת TypeScript לכל החבילות |
| `npm run create-admin -- --email … --name …` | יצירת מנהל מערכת |
| `npm run wipe -- --yes` | **מוחק את כל הנתונים ואת כל המשתמשים** בפרויקט שב-`.env`. בלתי הפיך |

### תדריך AI מקומי לתרגיל סינתטי

מסך **הערכת מצב** כולל תרגילים סינתטיים נפרדים לפי עיר. מפקד עירוני פותח תרגיל. משתמשי העיר בוחרים בטופס אירוע, דיווח המשך או מצב משאב מקטלוג השרת. הכפתור **יצירת תדריך** מפעיל את שירות ה־AI על הגרסה הנוכחית של התרגיל. דיווחים עירוניים רגילים אינם מועברים לשירות. חישובי התרגיל זמינים גם בלי Python.

1. הגדירו את `.env` מול Supabase מקומי ובו משתמש עירוני. החילו בו את המיגרציות לפי הסדר עד `012_dynamic_exercises.sql`. הטבלה `synthetic_exercises` שומרת את פעולות הקטלוג בלבד. הטבלאות `briefings` ו-`decisions` משמשות לשמירת תדריכים ואישורים.
2. התקינו Python 3.10 ומעלה והריצו משורש הפרויקט ב-PowerShell. הגדירו את אותו סוד אקראי של לפחות 32 תווים ב-`CRISISMIND_AI_SERVICE_TOKEN` בשתי הסביבות הפרטיות. את Python אפשר להריץ בלי מפתח Gemini במצב Mock.

   ```powershell
   python -m venv .venv
   .\.venv\Scripts\python -m pip install -r ai_service/requirements.txt
   $env:CRISISMIND_AI_MODE = "mock"
   .\.venv\Scripts\python -m uvicorn ai_service.app:app --host 127.0.0.1 --port 8001
   ```

3. הוסיפו ל-`.env` של שרת TypeScript את `CRISISMIND_AI_SERVICE_URL=http://127.0.0.1:8001`. הריצו `npm run start -w server` ו-`npm run dev -w client` בטרמינלים נפרדים. התחברו כמפקד עירוני, פתחו **הערכת מצב** ואז **פתיחת תרגיל**. הוסיפו דיווח מהקטלוג ובחרו **יצירת תדריך**. הוספת דיווח המשך או שינוי מצב משאב יוצרים גרסת תרגיל חדשה והופכים את התדריך הקודם למיושן.
4. להרצת בדיקת החוזה הדו-כיוונית כחלק מ-`npm test`, הגדירו `$env:CRISISMIND_TEST_PYTHON = (Resolve-Path .venv/Scripts/python.exe).Path`. בדיקות השירות זמינות גם בנפרד באמצעות `python -B -m unittest discover -s ai_service/tests -v` מתוך הסביבה הווירטואלית.

Express ממשיך להתארח כרגיל. בפריסה עתידית יש לארח את Python כשירות נפרד ולהגדיר כתובת HTTPS שנגישה לשרת בלבד. ברירת המחדל היא Mock. הפעלת Gemini בעתיד דורשת אישור ובדיקה נפרדים, ומוגדרת בשירות Python בלבד באמצעות `CRISISMIND_AI_MODE`, `CRISISMIND_AI_ALLOW_GEMINI` ו-`GEMINI_API_KEY`. אפשר להגדיר תיקיית מטמון מתמשכת ב-`CRISISMIND_AI_CACHE_DIR`. ברירות המחדל לזמן המתנה הן 18 שניות ב-Python ו-20 שניות ב-TypeScript, דרך `CRISISMIND_AI_DEADLINE_SECONDS` ו-`CRISISMIND_AI_HTTP_TIMEOUT_MS` בהתאמה.

לבדיקה חיה מורשית על התרחיש הסינתטי, פתחו חלון PowerShell נפרד משורש הפרויקט. הגדירו מראש את אסימון השירות בשני השרתים והזינו את מפתח Gemini בשורת הקלט המוסתרת. הפעילו את TypeScript בחלון נפרד עם `CRISISMIND_AI_HTTP_TIMEOUT_MS=125000` כדי לאפשר לאתחול הקר להסתיים.

```powershell
$env:CRISISMIND_AI_MODE = "gemini"
$env:CRISISMIND_AI_ALLOW_GEMINI = "true"
$env:CRISISMIND_AI_DEADLINE_SECONDS = "120"
$geminiSecret = Read-Host "Gemini API key (hidden)" -AsSecureString
try {
    $env:GEMINI_API_KEY = [pscredential]::new("Gemini", $geminiSecret).GetNetworkCredential().Password
    .\.venv\Scripts\python -B -m uvicorn ai_service.app:app --host 127.0.0.1 --port 8001
} finally {
    Remove-Item Env:GEMINI_API_KEY -ErrorAction SilentlyContinue
    $geminiSecret.Dispose()
}
```

המדדים `ai_initialization` ו-`ai_decision` ביומן FastAPI כוללים זמן אתחול, אחזור, יצירה וזמן עיבוד כולל בשניות. אפשר להשוות מדידה ראשונה למדידה לאחר אתחול. בסיום הבדיקה עוצרים את השירות ב-`Ctrl+C`.

## מזהים

| ישות | פורמט | דוגמה |
|---|---|---|
| עיר | 10 ספרות לפי סדר ההקמה | באר שבע `0000000001` |
| גוף | 5 אותיות קטגוריה + 5 ספרות רצות בתוך הקטגוריה | `SECUR00000`, `CYBER00000`, `POLIC00001` |

קטגוריות הגופים:

| קוד | קטגוריה | קוד | קטגוריה |
|---|---|---|---|
| `SECUR` | גופי ביטחון | `HLTHS` | בריאות |
| `CYBER` | סייבר לאומי | `FINAN` | פיננסים |
| `POLIC` | משטרה ואכיפה | `TRANS` | תחבורה |
| `RESCU` | חירום והצלה | `TELCO` | תקשורת |
| `ENRGY` | משק האנרגיה | `GOVDI` | דיגיטל ממשלתי |
| `WATER` | משק המים | `PRIVC` | הגנת הפרטיות |
| `INFRA` | מפעילי תשתית | | |

המזהה נקבע בבסיס הנתונים, בפעולה אחת עם יצירת השורה, כך ששני מנהלים לא יכולים לקבל אותו מזהה. מזהה שניתן לא משתנה. המזהה הוא כתובת לניתוב דיווחים, לא הרשאה: גוף חייב להזדהות, ורשאי לדווח רק לערים שהמנהל אישר לו.

## ארכיטקטורה

```
shared/          טיפוסים, תוויות בעברית וחוזים בין הצוותים (contracts.md)
server/          Express + TypeScript. מחזיק את מפתח ה-service role
  src/core/      תשתית: אימות, audit, ציר זמן, שעון מדומה, rate limit, שגיאות
  src/ingestion/ src/simulator/ src/data/   צוות A
  src/handling/                             צוות B
  src/analysis/ src/ai/                     צוות C
  src/admin/     ניהול מערכת: ערים, גופים, משתמשים ומפתחות (תשתית)
  scripts/       create-admin, wipe
client/          React + Vite + Tailwind, עברית RTL
  src/app/       מעטפת, ניתוב, store, Realtime, התחברות, toasts
  src/lib/       Supabase, קריאות API, עיצוב מספרים ושעות
  src/features/  admin (תשתית), status ו-agency-portal (צוות A), handling (צוות B), assessment (צוות C)
supabase/migrations/   SQL
```

**זרימת נתונים**
- **כתיבה:** כל כתיבה עוברת דרך השרת. השרת מאמת את ה-JWT או את מפתח הגוף, ומחשב את `city_id` מהזהות המאומתת. הוא אף פעם לא לוקח את העיר מגוף הבקשה.
- **קריאה:** הדפדפן קורא ישירות מ-Supabase עם המפתח הציבורי, ו-RLS מחזיר רק שורות של העיר של המשתמש.
- **עדכונים חיים:** שינויים מגיעים ב-Realtime ל-`useCityStore`, וכל המסכים קוראים ממנו.

## אבטחה

- **RLS על כל הטבלאות:**
  - משתמש עירוני רואה רק את העיר שלו.
  - גוף חיצוני רואה רק את הדיווחים ששלח.
  - לדפדפן אין הרשאת כתיבה בכלל.
  - `audit_log` ו-`agency_api_keys` חסומות לחלוטין מהדפדפן.
- **שלמות בין ערים:** קשרים בין טבלאות מוגדרים כ-foreign key על `(city_id, id)`. לכן גם באג בשרת לא יכול לקשר משימה של עיר אחת לאירוע של עיר אחרת.
- **סמל היישוב הוא כתובת, לא הרשאה.** גוף חיצוני חייב להזדהות (משתמש או מפתח API), ויכול לדווח רק לערים שאישרו אותו (`agency_city_access`). כל ניסיון, גם כושל, נרשם ב-`audit_log`.
- **מפתחות API:** 256 ביט אקראיים, ונשמר רק SHA-256 שלהם. ההשוואה נעשית בזמן קבוע, ומפתח שבוטל נדחה.
- **הגנות בשרת:**
  - helmet, ו-CORS לרשימת מקורות מוגדרת.
  - גבול גודל לגוף הבקשה (100kb), ו-rate limit לפי משתמש או מפתח.
  - ולידציה עם zod.
  - הודעות שגיאה בלי פרטים פנימיים.
- **טקסט חופשי בדיווחים** הוא קלט לא אמין. הוא מוצג כטקסט בלבד, ואסור להעביר אותו למודל שפה כהוראות.
- **ניהול:** רק משתמש בתפקיד `admin` ניגש ל-`/api/admin/*`. כל פעולה נרשמת ב-`audit_log`. סיסמאות זמניות ומפתחות מוצגים פעם אחת ולא נשמרים. גוף מושבת לא יכול להזדהות.
- **הבדיקה** `server/test/rls.test.ts` מריצה את ה-migrations האמיתיים ב-Postgres מקומי, ומוודאת את הבידוד.

זהו אב-טיפוס של האקתון. אין כאן טענה לעמידה בתקני אבטחה או רגולציה.

## חלוקת העבודה

| בעלות | מסך | תיקיות |
|---|---|---|
| תשתית משותפת | מעטפת, התחברות, DB, טיפוסים, store, ניהול מערכת | `supabase/`, `shared/`, `server/src/core/`, `client/src/app/`, `client/src/lib/` |
| צוות A | סטטוס אירועים, פורטל גופים, קליטת דיווחים, סימולטור | `server/src/ingestion/`, `simulator/`, `data/`, `client/src/features/status/`, `agency-portal/` |
| צוות B | טיפול באירוע: משימות, משאבים, אימות, ציר זמן | `server/src/handling/`, `client/src/features/handling/` |
| צוות C | הערכת מצב: קורלציה, סיכון, סתירות, תדריך AI, החלטות | `server/src/analysis/`, `server/src/ai/`, `client/src/features/assessment/` |

את החוזים בין הצוותים (פונקציות, routes, store) מוצאים ב-[shared/contracts.md](shared/contracts.md). כללי העבודה נמצאים ב-[CLAUDE.md](CLAUDE.md).
