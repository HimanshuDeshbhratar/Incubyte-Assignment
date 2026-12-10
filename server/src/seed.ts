import bcrypt from "bcryptjs";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createDatabase } from "./database.js";

const databasePath = process.env.DATABASE_PATH ?? "./data/event-ticket-booking.db";
mkdirSync(dirname(databasePath), { recursive: true });
const db = createDatabase(databasePath);
const adminEmail = "admin@gatherly.local";
const passwordHash = await bcrypt.hash("AdminPass123!", 12);
db.prepare("INSERT OR IGNORE INTO users (email, password_hash, role) VALUES (?, ?, 'ADMIN')").run(adminEmail, passwordHash);

const event = db.prepare("INSERT OR IGNORE INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available) VALUES (?, ?, ?, ?, ?, ?, ?)");
[
  ["MUM-JAZZ-27", "Midnight Jazz Club", "The Royal Opera House", "Concert", "2027-03-18T14:30:00.000Z", 1299, 80],
  ["HYD-DESIGN-27", "Design Systems Summit", "HICC Hyderabad", "Conference", "2027-04-09T04:00:00.000Z", 899, 150],
  ["BLR-TECH-27", "Future of the Web", "Bangalore Palace Grounds", "Conference", "2027-05-02T05:30:00.000Z", 1599, 200],
].forEach(values => event.run(...values));
db.close();
console.log(`Seeded demo data. Admin login: ${adminEmail} / AdminPass123!`);
