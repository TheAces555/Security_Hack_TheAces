/**
 * npm run wipe -- --yes
 * Deletes ALL application data and ALL Supabase Auth users. Irreversible.
 * Used once to remove the old demo data before 004_identifiers.sql, and to reset a dev project.
 */
import { db } from "../src/core/db.ts";

// Child tables first (foreign keys).
const TABLES = [
  "decisions",
  "contradictions",
  "tasks",
  "timeline",
  "briefings",
  "reports",
  "incidents",
  "service_nodes",
  "resources",
  "agency_api_keys",
  "agency_city_access",
  "profiles",
  "audit_log",
  "agencies",
  "cities",
];

async function main() {
  if (!process.argv.includes("--yes")) {
    console.error("This deletes every row and every user in the Supabase project in .env.\nRun again with --yes to confirm:  npm run wipe -- --yes");
    process.exit(1);
  }
  const client = db();
  for (const t of TABLES) {
    const { error, count } = await client.from(t).delete({ count: "exact" }).gte("created_at", "1970-01-01");
    if (error) throw new Error(`${t}: ${error.message}`);
    console.log(`  ${t}: ${count ?? 0} rows deleted`);
  }
  let users = 0;
  for (;;) {
    const { data, error } = await client.auth.admin.listUsers({ page: 1, perPage: 200 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    if (data.users.length === 0) break;
    for (const u of data.users) {
      const { error: e } = await client.auth.admin.deleteUser(u.id);
      if (e) throw new Error(`deleteUser: ${e.message}`);
      users++;
    }
  }
  console.log(`  auth users: ${users} deleted\nDone. The database is empty.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
