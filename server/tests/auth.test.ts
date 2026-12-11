import { afterEach, describe, expect, it } from "vitest";
import { closeTestServer, startTestServer } from "./helpers.js";

describe("authentication", () => {
  const contexts: Awaited<ReturnType<typeof startTestServer>>[] = [];
  afterEach(() => contexts.splice(0).forEach(closeTestServer));

  it("serves a landing response at the API root", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    const response = await ctx.request("/");
    expect(response.response.status).toBe(200);
    expect(response.body).toMatchObject({ name: "Event Ticket Booking API", status: "running" });
  });

  it("registers a user, hashes their password, and returns a JWT at login", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    const registration = await ctx.request("/api/auth/register", { method: "POST", body: JSON.stringify({ email: "attendee@example.com", password: "correct-horse-battery-staple" }) });
    expect(registration.response.status).toBe(201);
    expect(ctx.db.prepare("SELECT password_hash FROM users WHERE email = ?").get("attendee@example.com")).not.toMatchObject({ password_hash: "correct-horse-battery-staple" });
    const login = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "attendee@example.com", password: "correct-horse-battery-staple" }) });
    expect(login.response.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));
  });

  it("rejects duplicate emails and invalid credentials", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    const body = JSON.stringify({ email: "attendee@example.com", password: "correct-horse-battery-staple" });
    await ctx.request("/api/auth/register", { method: "POST", body });
    expect((await ctx.request("/api/auth/register", { method: "POST", body })).response.status).toBe(409);
    expect((await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "attendee@example.com", password: "wrong-password" }) })).response.status).toBe(401);
  });
});
