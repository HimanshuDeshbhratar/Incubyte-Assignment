import bcrypt from "bcryptjs";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createDatabase } from "./database.js";

const databasePath = process.env.DATABASE_PATH ?? "./data/event-booking.db";
mkdirSync(dirname(databasePath), { recursive: true });
const db = createDatabase(databasePath);
const email = "admin@gatherly.local";
const passwordHash = await bcrypt.hash("AdminPass123!", 12);
db.prepare("INSERT OR IGNORE INTO users (email, password_hash, role) VALUES (?, ?, 'ADMIN')").run(email, passwordHash);
db.prepare("UPDATE users SET role = 'ADMIN' WHERE email = ?").run(email);
console.log(`Seeded administrator ${email}`);
db.close();
