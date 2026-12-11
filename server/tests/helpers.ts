import type { Server } from "node:http";
import { createApp } from "../src/app.js";
import { createDatabase, type Database } from "../src/database.js";

export const testSecret = "test-secret";

export async function startTestServer() {
  const db = createDatabase();
  const server = createApp(db, testSecret).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind to a port");
  const port = address.port;
  async function request(path: string, options: RequestInit = {}) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      ...options, headers: { "content-type": "application/json", ...options.headers },
    });
    return { response, body: await response.json().catch(() => null) };
  }
  return { db, server, request };
}

export async function registerAndLogin(request: Awaited<ReturnType<typeof startTestServer>>["request"], email: string) {
  const password = "correct-horse-battery-staple";
  await request("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password }) });
  const login = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  return login.body.token as string;
}

export function closeTestServer({ db, server }: { db: Database; server: Server }) {
  server.close();
  db.close();
}

export const futureDate = () => new Date(Date.now() + 86_400_000 * 7).toISOString();
