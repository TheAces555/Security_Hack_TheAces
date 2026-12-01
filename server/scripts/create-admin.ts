/**
 * npm run create-admin -- --email you@example.com --name "שם מלא"
 * Creates the first system administrator. The password is typed in the terminal (hidden)
 * and never passed on the command line, so it does not end up in shell history.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { z } from "zod";
import { db } from "../src/core/db.ts";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function askHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

const Input = z.object({
  email: z.email("A valid --email is required"),
  name: z.string().min(2, "--name is required"),
  password: z
    .string()
    .min(12, "Password must be at least 12 characters")
    .regex(/[A-Za-z]/, "Password must contain a letter")
    .regex(/[0-9]/, "Password must contain a digit"),
});

async function main() {
  const email = arg("email");
  const name = arg("name");
  if (!email || !name) {
    console.error('Usage: npm run create-admin -- --email you@example.com --name "שם מלא"');
    process.exit(1);
  }
  const password = process.env.ADMIN_PASSWORD || (await askHidden("Admin password (min 12 chars, letters and digits): "));
  if (!process.env.ADMIN_PASSWORD) {
    const again = await askHidden("Repeat password: ");
    if (again !== password) throw new Error("Passwords do not match");
  }
  const input = Input.parse({ email: email.trim().toLowerCase(), name: name.trim(), password });

  const client = db();
  const { data, error } = await client.auth.admin.createUser({ email: input.email, password: input.password, email_confirm: true });
  if (error) throw new Error(`Creating the user failed: ${error.message}`);

  const { error: profileError } = await client.from("profiles").insert({ user_id: data.user.id, full_name: input.name, role: "admin", city_id: null, agency_id: null });
  if (profileError) {
    await client.auth.admin.deleteUser(data.user.id);
    throw new Error(`Creating the profile failed: ${profileError.message}`);
  }
  await client.from("audit_log").insert({ actor_type: "SYSTEM", actor_id: "create-admin", action: "admin.bootstrap", success: true, details: { user_id: data.user.id } });
  console.log(`✓ System administrator created: ${input.email}\n  Sign in at http://localhost:5173 and open "ניהול מערכת".`);
}

main().catch((e) => {
  console.error(e instanceof z.ZodError ? e.issues.map((i) => i.message).join("\n") : e instanceof Error ? e.message : e);
  process.exit(1);
});
