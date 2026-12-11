import "dotenv/config";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createApp } from "./app.js";
import { createDatabase } from "./database.js";

const databasePath = process.env.DATABASE_PATH ?? "./data/event-booking.db";
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret === "generate-a-long-random-secret-before-running") {
  throw new Error("JWT_SECRET must be configured before starting the API.");
}
mkdirSync(dirname(databasePath), { recursive: true });
const app = createApp(createDatabase(databasePath), jwtSecret, process.env.CLIENT_ORIGIN ?? "http://localhost:5173");
const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
