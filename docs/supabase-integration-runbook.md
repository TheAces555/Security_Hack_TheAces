# בדיקת אינטגרציה עם Supabase של הצוות

## בדיקת סכמה בפרויקט הקיים

1. פתחו את **הפרויקט הקיים של הצוות** ב־Supabase Dashboard. בדקו את שם הפרויקט והיעד הפעיל מול בעל הפרויקט לפני ההרצה.
2. פתחו **SQL Editor**, בחרו **New query**, והדביקו את כל [שאילתת בדיקת הסכמה](./supabase-schema-audit.sql). לחצו **Run**. השאילתה קוראת את קטלוג PostgreSQL ומחזירה שמונה שורות של מטא־דאטה. היא גם בודקת הרשאות, RLS וחתימות של פונקציות בלי להפעיל את הפונקציות. [מדריך SQL Editor של Supabase](https://supabase.com/docs/guides/database/functions#to-use-the-dashboard)
3. שמרו את תוצאת הבדיקה כדי שנוכל להשוות אותה לקבצים המקומיים. `missing_checks` מציין אובייקטים חסרים ו־`other_differences` מציין אובייקטים קיימים עם מאפיין שדורש בדיקה. `details` מפרט את ההבדלים. לדוגמה, בעמודות ותיקות ש־`006` אמורה לאפשר בהן `null`, ההבדל יכול להיות `check nullability` גם כששאר העמודות החדשות חסרות.
4. אם `has_cli_history` הוא `true`, פתחו שאילתה חדשה והריצו את השאילתה הבאה. שתפו את תוצאת שתי השאילתות בלבד. תוצאת ההיסטוריה היא ראיה משלימה, כי הרצה ידנית דרך SQL Editor יכולה לשנות סכמה בלי לרשום גרסה בהיסטוריית ה־CLI. [תיעוד היסטוריית המיגרציות](https://supabase.com/docs/guides/deployment/database-migrations)

   ```sql
   select version
   from supabase_migrations.schema_migrations
   order by version;
   ```

תוצאה נקייה אומרת שנמצאו המאפיינים שנבדקו. הבדיקה אינה משווה גופי פונקציות או את כל ביטויי מדיניות RLS, ואינה בדיקת Auth או נתונים. אם יש פער בין ההיסטוריה לסכמה, צריך להשוות את ההגדרות בפועל לפני החלטה על פריסה. אם נדרשת פריסה, יש לאשר את המיגרציות בנפרד מול בעל הפרויקט, לוודא שיש נקודת שחזור ולתאם חלון להרצת ה־DDL ובניית האינדקסים של `007`, `008`, `010` ו־`012`. במקרה של מצב חלקי, יש להכין שינוי משלים לפי הסכמה בפועל לפני ביצוע.

## השפעה על נתונים ופעולות קיימות

| גרסה | מה משתנה ומה בודקים לפני הפעלה |
| --- | --- |
| `006` | מוסיפה שדות לדיווח מובנה ומאפשרת `null` בשדות מסוימים ובציון הזמני. הערכים הקיימים נשמרים. הוספת דיווח בלי חומרה יכולה להוביל לציון חסר במסכים ישנים. |
| `007` | מוסיפה מזהים אופציונליים, טבלת גרסאות, אינדקסים ופונקציות Fusion. אין עיבוד מחדש של דיווחים ישנים בעת ההחלה. האינדקסים והאילוצים דורשים משאבי מסד בזמן ההתקנה. |
| `008`–`009` | מוסיפות תיעוד אימות מפורש ותמונת מצב לניתוח. שינוי מצב עירוני מתרחש בפעולת אימות מאושרת דרך היישום. |
| `010` | שיבוץ וזמינות קיימים נשמרים. קיבולת ודרישות משימה שנוספו נשארות חסרות עד שיתועדו. שיבוץ חדש או פתיחה מחדש של משימה שכבר משובצת יכולים להיחסם כשחסר מידע. את החוסרים משלימים רק ממידע שהצוות אימת. |
| `011`–`012` | מוסיפות פונקציות לאישור אנושי ולבדיקת גרסת תרגיל וטבלה חדשה לפעולות קטלוג סינתטיות. תדריכי התרגיל ואישוריהם נשמרים ב־`briefings` וב־`decisions` לפי העיר. |

## תוכנית החלת `006`–`012` כשהיסטוריית המיגרציות ריקה

בפרויקט הצוות נמצאו מאפייני הבסיס שנבדקו עבור `001`–`005`. השינויים של `006`–`012` חסרים, וטבלת `supabase_migrations.schema_migrations` קיימת וריקה. השוואת הייצוא שסיפק הצוות מצאה התאמה ב־16 טבלאות, 153 עמודות, 16 מפתחות ראשיים ו־29 קשרי מפתח זר לפי שם וזוגות עמודות. הייצוא משמיט בין השאר אילוצי ייחוד מורכבים, פעולות `ON DELETE`, אינדקסים, פונקציות, טריגרים, הרשאות ומדיניות RLS. השתמשו בו לעיון בלבד. לפריסה אוטומטית שמסתמכת על היסטוריה ריקה יש סיכון לנסות להריץ שוב גם את מיגרציות הבסיס שכבר קיימות בסכמה. [תיעוד פריסת מיגרציות](https://supabase.com/docs/guides/deployment/database-migrations)

### לפני אישור לפריסה

1. ב־Dashboard של הפרויקט הקיים פתחו **Project Settings → Integrations → GitHub Integration** ואמתו את ה־Project Ref, הריפו `yagelsofer/Security_Hack_TheAces`, הענף המחובר ליעד, **Working directory** (`.` לריפו הזה), **Deploy to production** ו־**Automatic branching**. בדקו גם מיפויים לענפים קיימים והאם שלב **Migrate** רץ על יעד הייצור. לפני Push יש לוודא של־`feature/ai-integration` אין מיפוי שיגרום לפריסה או ליצירת סביבת Supabase. הודעת `Supabase Preview` ב־GitHub לבדה אינה קובעת זאת. [תיעוד החיבור ל־GitHub](https://supabase.com/docs/guides/deployment/branching/github-integration)
2. ב־SQL Editor של אותו יעד הריצו את [אימות הגדרות הבסיס](./supabase-baseline-verification.sql). הוא משווה טביעות של הגדרות עמודות, אילוצים, אינדקסים, טריגרים, ביטויי RLS, פונקציות, הרשאות אפקטיביות ופרסום Realtime מול ייחוס PostgreSQL 17. הציפייה היא 27 שורות `match`. הטקסט ש־PostgreSQL מפיק עשוי להיות מושפע מ־`search_path`. הייחוס משתמש ב־`public, extensions`. כל `different`, ‏`missing` או `unexpected` דורש עיון בהגדרה בפועל לפני שינוי ההיסטוריה.
3. הריצו באותו יעד את [בדיקת התאימות לפני המיגרציות](./supabase-migration-preflight.sql). היא מחזירה ספירות ומטא־דאטה בלבד.

   - `006_legacy_reports` דורש אפס דיווחים עם שדות חובה חסרים. ערכים היסטוריים מחוץ לתחום או לטווח מצביעים על סטייה בסכמת הבסיס ודורשים בירור.
   - `007_incident_key.supports_same_city_foreign_key` צריך להיות `true`. מזהי הדיווח החיצוניים חדשים ויתחילו כ־`NULL`, לכן האינדקס הייחודי שלהם אינו דורש איחוד רשומות ישנות. ב־`008` גם שדות תצפית השירות מתחילים כ־`NULL` ועומדים באילוץ החדש. `009` ו־`011` מוסיפות פונקציות, ו־`012` יוצרת טבלה חדשה וריקה.
   - ב־`010_existing_assignments`, שיוך חסר או בין ערים דורש בירור לפני פריסה. ספירות של שיבוצים פעילים, שיבוצים על משאבים לא זמינים, משימות שהושלמו באירועים פתוחים ומשאבים בעלי כמה שיבוצים הן מדדי השפעה תפעולית. השיבוצים הקיימים נשמרים, ושיבוץ חדש או פתיחה מחדש עשויים להיחסם עד שיש דרישות משימה וקיבולת מתועדות. מספר השיבוצים הנוכחי אינו קובע את קיבולת המשאב.
   - `tables_total_bytes` מספק אומדן גודל לתכנון החלון שבו ה־DDL ובניית האינדקסים עלולים לחסום כתיבות.
4. ודאו שנקודת השחזור הקיימת שייכת לאותו יעד. בחלון הפריסה תאמו עצירת כתיבות, והריצו את [בדיקת שימור הנתונים](./supabase-data-preservation-audit.sql) לפני המיגרציה ושוב אחריה. היא מחזירה טביעות וספירות ל־16 הטבלאות. שמרו את שני הפלטים באותו אזור זמן. הבדיקה מבצעת סריקות מלאות ומצריכה תכנון לפי `tables_total_bytes` אם הטבלאות גדולות.

### החלה ידנית דרך SQL Editor בפרויקט הקיים

1. לפני ההרצה ודאו עם בעל הפרויקט שפריסה אוטומטית אינה יכולה לרוץ על היעד במהלך החלון. אם `Deploy to production` פעיל, תאמו עם בעל הפרויקט השהיה או הקפאת עדכונים לענף המחובר. לפני Push ל־`feature/ai-integration` בדקו גם את `Automatic branching` ואת המיפוי הקיים לענף הזה, כדי שה־Push לא יחיל מיגרציות או ייצור סביבת Supabase. בדיקת GitHub גלויה לבדה אינה מספיקה לאימות ההגדרות. [פריסה דרך GitHub ב־Supabase](https://supabase.com/docs/guides/deployment/branching/github-integration)
2. בחלון הפריסה, כשכתיבות היישום לטבלאות נעצרו בתיאום עם הצוות, הריצו את [בדיקת שימור הנתונים](./supabase-data-preservation-audit.sql) ושמרו את הפלט לפני השינוי. שימו לב ל־Project Ref ולענף הנבחר ב־Dashboard לפני כל הרצה. [בחירת ענף ב־Supabase Dashboard](https://supabase.com/docs/guides/deployment/branching/dashboard)
3. לכל שורה בטבלה, פתחו **SQL Editor → New query**, הדביקו את כל קובץ המיגרציה והריצו אותו פעם אחת. `006`–`010` ו־`012` כוללים `BEGIN` ו־`COMMIT`. עבור `011` בלבד הוסיפו `BEGIN;` לפני תוכן הקובץ ו־`COMMIT;` אחריו באותו חלון והריצו את כל הבלוק יחד. כך יצירת הפונקציה והגבלת הרשאותיה יחולו באותה טרנזקציה.
4. אחרי כל הרצה, פתחו שאילתה נפרדת והריצו את [בדיקת הסכמה](./supabase-schema-audit.sql). בשורת הגרסה שהוחלה נדרש מספר הבדיקות המצוין בטבלה, עם `missing_checks = 0` ו־`other_differences = 0`. שורות של גרסאות בהמשך צפויות להראות חוסרים עד שיוחלו. במקרה של שגיאה, timeout או פער, עצרו ובדקו מה כבר נקלט לפני הרצה נוספת.

| סדר | קובץ להרצה | מה לבדוק בשורת הגרסה |
| --- | --- | --- |
| `006` | [006_structured_reports.sql](../supabase/migrations/006_structured_reports.sql) | 20 בדיקות. נוספו שדות הדיווח והאילוצים. `occurred_at`, ‏`reported_severity`, ‏`domain` ו־`risk_score` מאפשרים `NULL` לפי החוזה. |
| `007` | [007_report_fusion.sql](../supabase/migrations/007_report_fusion.sql) | 19 בדיקות. נוספו מזהי דיווח, אינדקס הכפילות, טבלת גרסאות ה־Fusion עם RLS ושתי פונקציות השרת. |
| `008` | [008_incident_criteria.sql](../supabase/migrations/008_incident_criteria.sql) | 7 בדיקות. נוספו שדות תצפית ב־`timeline`, האינדקס ופונקציות האימות ותמונת המצב. |
| `009` | [009_city_risk_snapshot.sql](../supabase/migrations/009_city_risk_snapshot.sql) | בדיקה אחת. `get_city_risk_snapshot` קיימת ומותרת ל־`service_role`. |
| `010` | [010_resource_allocation.sql](../supabase/migrations/010_resource_allocation.sql) | 10 בדיקות. עמודות הקיבולת ודרישות המשימה קיימות, והטריגר `tasks_enforce_resource` פעיל. הריצו שוב את בדיקת שימור הנתונים כדי לוודא ששיבוצים וזמינות קיימים נשמרו. |
| `011` | [011_exercise_briefing_review.sql](../supabase/migrations/011_exercise_briefing_review.sql) | בדיקה אחת. `confirm_exercise_recommendation` זמינה ל־`service_role` בלבד. |
| `012` | [012_dynamic_exercises.sql](../supabase/migrations/012_dynamic_exercises.sql) | 17 בדיקות. `synthetic_exercises` קיימת עם RLS, חסומה לתפקידי הדפדפן, ושלוש פונקציות התרגיל זמינות לשרת. |

5. אחרי `012` ודאו שכל **94 בדיקות הסכמה** עוברות ושכל 16 הספירות וטביעות הנתונים זהות לפלט שלפני הפריסה, באותו אזור זמן ולפני חידוש הכתיבות. `010` אינה משלימה דרישות או קיבולת שלא תועדו. קחו זאת בחשבון כאשר בודקים שיבוץ חדש או פתיחה מחדש של משימה משובצת.
6. תעדו את שבע ההרצות ואת היעד. הרצה דרך SQL Editor אינה רושמת את הגרסאות ב־`supabase_migrations.schema_migrations`. השאירו את יעד ה־DB מחוץ לפריסה אוטומטית עד שהצוות יתאם בין היסטוריית `001`–`012` לסכמה שהוחלה בפועל. היסטוריה ריקה עלולה לגרום לניסיון להריץ שוב את קובצי הבסיס ואת הקבצים שהוחלו ידנית. [תיעוד היסטוריית המיגרציות של Supabase](https://supabase.com/docs/guides/deployment/database-migrations)

## חיבור מקומי ליעד המאושר

בצעו את הבדיקה מקצה לקצה אחרי שבעל הפרויקט אישר את יעד הבדיקה, שהסכמה הדרושה קיימת ושמותר לכתוב נתוני בדיקה. השתמשו בשתי ערי תרגיל ייעודיות ובחשבונות בדיקה המשויכים אליהן. התחילו עם מפקד ומפעיל בעיר א׳ ומפקד בעיר ב׳. תדריכי התרגיל נראים למשתמשים באותה עיר לפי RLS, ולכן השתמשו בערי הבדיקה ולא בעיר פעילה. הטופס הרגיל כותב לטבלאות התפעול, וטופס התרגיל ממוקם במסך **הערכת מצב**.

משורש הפרויקט וב־Node.js 24, הכינו את התלויות המקומיות לפי קובץ הנעילה. אם מותקנת סביבה וירטואלית תקינה אפשר להשתמש בנתיב שלה במקום `.venv`.

```powershell
npm.cmd ci
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r ai_service/requirements.txt
```

בחלון PowerShell ראשון הגדירו את שרת TypeScript. השתמשו בכתובת ובמפתחות של **אותו יעד מורשה**. הגדירו אסימון פנימי אקראי באורך 32 תווים לפחות ושמרו אותו אצלכם כדי להזין אותו גם בחלון Python.

```powershell
$env:SUPABASE_URL = Read-Host 'Approved Supabase Project URL'
$env:SUPABASE_ANON_KEY = Read-Host 'Publishable key'
$env:SUPABASE_SERVICE_ROLE_KEY = [Net.NetworkCredential]::new('', (Read-Host 'Supabase server secret' -AsSecureString)).Password
$env:CRISISMIND_AI_SERVICE_TOKEN = [Net.NetworkCredential]::new('', (Read-Host 'Internal AI service token' -AsSecureString)).Password
$env:CRISISMIND_AI_SERVICE_URL = 'http://127.0.0.1:8001'
$env:CRISISMIND_AI_HTTP_TIMEOUT_MS = '125000'
$env:PORT = '4000'
$env:CORS_ORIGINS = 'http://localhost:5173'
try {
  npm.cmd run start -w server
} finally {
  Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY,Env:CRISISMIND_AI_SERVICE_TOKEN -ErrorAction SilentlyContinue
}
```

בחלון שני הפעילו Python ב־Mock. האזנה ב־`127.0.0.1` מגבילה את הגישה למחשב המקומי.

```powershell
$env:CRISISMIND_AI_SERVICE_TOKEN = [Net.NetworkCredential]::new('', (Read-Host 'Same internal AI service token' -AsSecureString)).Password
$env:CRISISMIND_AI_MODE = 'mock'
try {
  .\.venv\Scripts\python.exe -B -m uvicorn ai_service.app:app --host 127.0.0.1 --port 8001
} finally {
  Remove-Item Env:CRISISMIND_AI_SERVICE_TOKEN -ErrorAction SilentlyContinue
}
```

בחלון שלישי, נקי מסודות שרת, הפעילו Vite עם הערכים הציבוריים בלבד ופתחו `http://localhost:5173`.

```powershell
$env:VITE_SUPABASE_URL = Read-Host 'Same approved Supabase Project URL'
$env:VITE_SUPABASE_ANON_KEY = Read-Host 'Same publishable key'
$env:VITE_API_URL = '/api'
npm.cmd run dev -w client -- --host localhost --port 5173 --strictPort
```

### סדר בדיקות Mock

1. עצרו את עובד ה־AI הקודם בפרויקט ההאקתון שמכיל נתונים פיקטיביים בלבד. לאחר אישור, הריצו את כל [מיגרציה 015](../supabase/migrations/015_incident_ai.sql) ב־SQL Editor. אם המיגרציה מזהה נעילה פעילה של אחד התורים הקודמים, המתינו לסיום העבודה או לתפוגת הנעילה והפעילו את המיגרציה שוב. לאחר ההפעלה, התחברו כמפקד עיר א׳ ובחרו אירוע ברשימת **טיפול באירועים**. תעדו את דירוג MCDM, מסלולי השרשרת והצעות ההקצאה.
2. הפעילו את העובד כתהליך עצמאי בפיקוח מנהל תהליכים, עם אותן הגדרות Supabase ו־Python פרטיות של שרת TypeScript. הגדירו `CRISISMIND_AI_WORKER_ENABLED=true` לתהליך העובד והריצו `npm run start:incident-ai-worker -w server`. בפריסה שבה ה־API רץ כפונקציה לפי בקשה, ארחו את העובד כשירות רקע מתמשך. התחילו במופע אחד ובמצב Mock.
3. צרו אירוע דרך ממשק הדיווחים הרגיל, סגרו את חלון הדפדפן ובדקו לאחר מכן שנוצרו המלצות בלשונית **המלצות AI**. עדכנו דיווח או זמינות משאב במהלך הפקה. ודאו שהתוצאה הישנה נשמרת בהיסטוריה או נדחית בעת פרסום, שבקשת אישור מיושנת נדחית, ושחלפו לפחות 60 שניות בין ניסיונות לאותו אירוע.
4. בדקו שמפעיל יכול להוסיף דיווח ושהאישור זמין למפקד. בדקו שחשבון בעיר ב׳ רואה את אירועי עירו בלבד. אשרו המלצה עדכנית ובדקו שמופיעה רשומת החלטה.
5. עצרו את Python וצרו שינוי משמעותי. בדקו שההמלצות הקודמות נגישות ושלאחר כשל ההפקה מתוזמן ניסיון נוסף. סגרו אירוע ובדקו שהתור מפסיק להפיק עבורו.

### מעבר ל־Gemini לאחר הצלחת Mock

עצרו את Python והפעילו מחדש באותו חלון עם ההגדרות הבאות. מפתח Gemini יוזן בקלט מוסתר בחלון Python בלבד. הגדירו את אסימון השירות לפני ההפעלה, מכיוון שהפסקת Mock מסירה אותו מהסביבה.

```powershell
$env:CRISISMIND_AI_SERVICE_TOKEN = [Net.NetworkCredential]::new('', (Read-Host 'Same internal AI service token' -AsSecureString)).Password
$env:CRISISMIND_AI_MODE = 'gemini'
$env:CRISISMIND_AI_ALLOW_GEMINI = 'true'
$env:CRISISMIND_AI_DEADLINE_SECONDS = '120'
$secureKey = Read-Host 'Gemini API key' -AsSecureString
try {
  $env:GEMINI_API_KEY = [Net.NetworkCredential]::new('', $secureKey).Password
  .\.venv\Scripts\python.exe -B -m uvicorn ai_service.app:app --host 127.0.0.1 --port 8001
} finally {
  Remove-Item Env:GEMINI_API_KEY,Env:CRISISMIND_AI_SERVICE_TOKEN,Env:CRISISMIND_AI_ALLOW_GEMINI -ErrorAction SilentlyContinue
  $secureKey.Dispose()
}
```

לאחר אישור להפעלת Gemini בפרויקט ההאקתון, הוסיפו דיווח דרך הממשק הרגיל ובדקו את ההפקה האוטומטית. השוו את תוצאות MCDM, ‏BFS ו־Greedy לפני ואחרי ההפקה באותה גרסה. בדקו שכל ציטוט תומך בנימוק, תעדו הימנעות וכיסוי המלצות, ומדדו זמני `ai_initialization` ו־`ai_decision` בשירות Python.
