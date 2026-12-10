import { createApp } from "./app.js";
import { createDatabase } from "./database.js";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const port = Number(process.env.PORT ?? 3000);
const databasePath = process.env.DATABASE_PATH ?? "./data/event-ticket-booking.db";
mkdirSync(dirname(databasePath), { recursive: true });
const db = createDatabase(databasePath);
const app = createApp(db, process.env.JWT_SECRET ?? "development-only-secret-change-me");

app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
