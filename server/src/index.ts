import "dotenv/config";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createApp } from "./app.js";
import { createDatabase } from "./database.js";

const databasePath = process.env.DATABASE_PATH ?? "./data/event-booking.db";
mkdirSync(dirname(databasePath), { recursive: true });
const app = createApp(createDatabase(databasePath), process.env.JWT_SECRET ?? "development-only-secret-change-me");
const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
