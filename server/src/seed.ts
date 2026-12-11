import bcrypt from "bcryptjs";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createDatabase } from "./database.js";

const databasePath = process.env.DATABASE_PATH ?? "./data/event-booking.db";
const email = process.env.SEED_ADMIN_EMAIL;
const password = process.env.SEED_ADMIN_PASSWORD;
if (!email || !password || password === "choose-a-strong-local-demo-password") {
  throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD before running the seed command.");
}
mkdirSync(dirname(databasePath), { recursive: true });
const db = createDatabase(databasePath);
const passwordHash = await bcrypt.hash(password, 12);
db.prepare("INSERT OR IGNORE INTO users (email, password_hash, role) VALUES (?, ?, 'ADMIN')").run(email, passwordHash);
db.prepare("UPDATE users SET role = 'ADMIN' WHERE email = ?").run(email);
console.log(`Seeded administrator ${email}`);
db.close();
