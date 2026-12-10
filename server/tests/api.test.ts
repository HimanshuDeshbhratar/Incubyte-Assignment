import { afterEach, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { createApp } from "../src/app.js";
import { createDatabase, makeAdmin, type Database } from "../src/database.js";

const secret = "test-secret";
const futureDate = () => new Date(Date.now() + 86_400_000 * 7).toISOString();

async function testServer() {
  const db = createDatabase();
  const server = createApp(db, secret).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server did not bind to a port");
  const request = async (path: string, options: RequestInit = {}) => {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      ...options,
      headers: { "content-type": "application/json", ...options.headers },
    });
    return { response, body: await response.json().catch(() => null) };
  };
  return { db, server, request };
}

async function registerAndLogin(request: Awaited<ReturnType<typeof testServer>>["request"], email: string) {
  const password = "correct-horse-battery-staple";
  await request("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password }) });
  const { body } = await request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  return body.token as string;
}

describe("Event Ticket Booking API", () => {
  const resources: { db: Database; server: Server }[] = [];
  afterEach(() => {
    for (const { db, server } of resources.splice(0)) { server.close(); db.close(); }
  });

  it("registers a user and returns a JWT on login", async () => {
    const ctx = await testServer(); resources.push(ctx);
    const created = await ctx.request("/api/auth/register", { method: "POST", body: JSON.stringify({ email: "attendee@example.com", password: "correct-horse-battery-staple" }) });
    expect(created.response.status).toBe(201);
    const login = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "attendee@example.com", password: "correct-horse-battery-staple" }) });
    expect(login.response.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));
  });

  it("allows only admins to create an event and rejects duplicate codes", async () => {
    const ctx = await testServer(); resources.push(ctx);
    const token = await registerAndLogin(ctx.request, "admin@example.com");
    makeAdmin(ctx.db, "admin@example.com");
    const relogin = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@example.com", password: "correct-horse-battery-staple" }) });
    const event = { eventCode: "JAZZ-2027", name: "Jazz under the stars", venue: "City Amphitheatre", category: "Concert", startsAt: futureDate(), ticketPrice: 499, seatsAvailable: 20 };
    const forbidden = await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(event) });
    expect(forbidden.response.status).toBe(403);
    const created = await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${relogin.body.token}` }, body: JSON.stringify(event) });
    expect(created.response.status).toBe(201);
    const duplicate = await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${relogin.body.token}` }, body: JSON.stringify(event) });
    expect(duplicate.response.status).toBe(409);
  });

  it("books available tickets, preserves seats for invalid requests, and restores them on cancellation", async () => {
    const ctx = await testServer(); resources.push(ctx);
    const adminToken = await registerAndLogin(ctx.request, "admin@example.com");
    makeAdmin(ctx.db, "admin@example.com");
    const adminLogin = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@example.com", password: "correct-horse-battery-staple" }) });
    const event = { eventCode: "TECH-2027", name: "Tech conference", venue: "Convention Centre", category: "Conference", startsAt: futureDate(), ticketPrice: 1000, seatsAvailable: 3 };
    const created = await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${adminLogin.body.token || adminToken}` }, body: JSON.stringify(event) });
    const userToken = await registerAndLogin(ctx.request, "guest@example.com");
    const headers = { authorization: `Bearer ${userToken}` };
    const invalid = await ctx.request(`/api/events/${created.body.id}/book`, { method: "POST", headers, body: JSON.stringify({ tickets: 4 }) });
    expect(invalid.response.status).toBe(400);
    const booked = await ctx.request(`/api/events/${created.body.id}/book`, { method: "POST", headers, body: JSON.stringify({ tickets: 2 }) });
    expect(booked.response.status).toBe(201);
    const events = await ctx.request("/api/events", { headers });
    expect(events.body[0].seatsAvailable).toBe(1);
    const cancelled = await ctx.request(`/api/bookings/${booked.body.id}/cancel`, { method: "POST", headers });
    expect(cancelled.response.status).toBe(200);
    const refreshed = await ctx.request("/api/events", { headers });
    expect(refreshed.body[0].seatsAvailable).toBe(3);
  });
});
