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
| `npm.cmd run dev:gemini` | ב־Windows, הפעלת הלקוח, שרת Express, FastAPI במצב Gemini ועובד ההמלצות הסינתטיות |
| `npm test` | בדיקות: מפתחות API, מזהים ובידוד RLS על ה-migrations עצמם (בלי חיבור ל-Supabase) |
| `npm run typecheck` | בדיקת TypeScript לכל החבילות |
| `npm run create-admin -- --email … --name …` | יצירת מנהל מערכת |
| `npm run wipe -- --yes` | **מוחק את כל הנתונים ואת כל המשתמשים** בפרויקט שב-`.env`. בלתי הפיך |

### המלצות AI במסך הטיפול באירוע

אב־הטיפוס מיועד לפרויקט Supabase שמכיל נתונים פיקטיביים בלבד. לפני החלת [מיגרציה 015](supabase/migrations/015_incident_ai.sql), עצרו את עובד ה־AI הקודם. לאחר הפריסה, פתחו אירוע ברשימת **טיפול באירועים** ובחרו **המלצות AI**. עובד הרקע מכין תוצאות לאירועים פתוחים ומעדכן אותן בעקבות שינויים בדיווחים, בסטטוס, באימות או בזמינות משאבים. הקלט למודל כולל שדות מובנים ומזהים חלופיים, ללא תיאורי דיווחים, שמות משתמשים ומיקום גאוגרפי.

1. הטבלה `incident_ai_jobs` שומרת את מצב התור. ההמלצות והאישורים נשמרים ב־`briefings` וב־`decisions`. המלצות עבר של אירוע רגיל נשארות בלשונית שלו, והמלצות מאירועי קטלוג זמינות לקריאה ב־`/incident?data=demo`.
2. התקינו Python 3.10 ומעלה והריצו משורש הפרויקט ב-PowerShell. הגדירו את אותו סוד אקראי של לפחות 32 תווים ב-`CRISISMIND_AI_SERVICE_TOKEN` בשתי הסביבות הפרטיות. את Python אפשר להריץ בלי מפתח Gemini במצב Mock.

   ```powershell
   python -m venv .venv
   .\.venv\Scripts\python -m pip install -r ai_service/requirements.txt
   $env:CRISISMIND_AI_MODE = "mock"
   .\.venv\Scripts\python -m uvicorn ai_service.app:app --host 127.0.0.1 --port 8001
   ```

3. להרצת Mock עם עובד הרקע, הגדירו לשרת TypeScript את `CRISISMIND_AI_SERVICE_URL=http://127.0.0.1:8001` ואת `CRISISMIND_AI_WORKER_ENABLED=true` לתהליך העובד. הריצו `npm run start:incident-ai-worker -w server` בטרמינל נפרד.
4. להרצת בדיקת החוזה הדו-כיוונית כחלק מ-`npm test`, הגדירו `$env:CRISISMIND_TEST_PYTHON = (Resolve-Path .venv/Scripts/python.exe).Path`. בדיקות השירות זמינות גם בנפרד באמצעות `python -B -m unittest discover -s ai_service/tests -v` מתוך הסביבה הווירטואלית.

Express ממשיך להתארח כרגיל. בפריסה עתידית יש לארח את Python כשירות נפרד ולהגדיר כתובת HTTPS שנגישה לשרת בלבד. ברירת המחדל היא Mock. הפעלת Gemini בעתיד דורשת אישור ובדיקה נפרדים, ומוגדרת בשירות Python בלבד באמצעות `CRISISMIND_AI_MODE`, `CRISISMIND_AI_ALLOW_GEMINI` ו-`GEMINI_API_KEY`. אפשר להגדיר תיקיית מטמון מתמשכת ב-`CRISISMIND_AI_CACHE_DIR`. ברירות המחדל לזמן המתנה הן 18 שניות ב-Python ו-20 שניות ב-TypeScript, דרך `CRISISMIND_AI_DEADLINE_SECONDS` ו-`CRISISMIND_AI_HTTP_TIMEOUT_MS` בהתאמה.

להפעלת Gemini בפיתוח מקומי ב־Windows, הריצו משורש הפרויקט:

```powershell
npm.cmd run dev:gemini
```

הפקודה משתמשת בהגדרות הקיימות ב־`.env` וב־`ai_service/.env`. מפתח Gemini והאישור `CRISISMIND_AI_ALLOW_GEMINI=true` נדרשים בסביבת Python, ואסימון השירות צריך להתאים בשתי הסביבות. פתחו את רשימת האירועים ב־`http://localhost:5173/incident`. העובד סורק את התור כל 30 שניות וממשיך לעבוד כשהדפדפן סגור. `Ctrl+C` עוצר את ארבעת התהליכים.

בתום תוקף ההמלצות העובד בודק את הפעולות ואת הציטוטים במאגר המקומי. אם ההמלצות עדיין תקפות, תאריך הבדיקה מופיע בלשונית ההמלצות והאישורים הקיימים נשמרים. שינוי משמעותי או כשל התאמה לראיות מתזמנים הפקה חדשה בתור. כשהבדיקה אינה זמינה, ההמלצות שפג תוקפן זמינות לעיון ואישורן חסום.

המדדים `ai_initialization` ו־`ai_decision` ביומן FastAPI כוללים זמני אתחול, אחזור ויצירה.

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
