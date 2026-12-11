import { afterEach, describe, expect, it } from "vitest";
import { makeAdmin } from "../src/database.js";
import { closeTestServer, futureDate, registerAndLogin, startTestServer } from "./helpers.js";

describe("events", () => {
  const contexts: Awaited<ReturnType<typeof startTestServer>>[] = [];
  afterEach(() => contexts.splice(0).forEach(closeTestServer));

  it("restricts event mutation to admins and rejects duplicate event codes", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    const userToken = await registerAndLogin(ctx.request, "admin@example.com");
    const event = { eventCode: "JAZZ-2027", name: "Jazz under the stars", venue: "City Amphitheatre", category: "Concert", startsAt: futureDate(), ticketPrice: 499, seatsAvailable: 20 };
    expect((await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${userToken}` }, body: JSON.stringify(event) })).response.status).toBe(403);
    makeAdmin(ctx.db, "admin@example.com");
    const adminToken = await registerAndLogin(ctx.request, "admin2@example.com");
    makeAdmin(ctx.db, "admin2@example.com");
    const login = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin2@example.com", password: "correct-horse-battery-staple" }) });
    const created = await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${login.body.token || adminToken}` }, body: JSON.stringify(event) });
    expect(created.response.status).toBe(201);
    expect((await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${login.body.token || adminToken}` }, body: JSON.stringify(event) })).response.status).toBe(409);
  });

  it("searches only future events by permitted filters", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    const token = await registerAndLogin(ctx.request, "admin@example.com"); makeAdmin(ctx.db, "admin@example.com");
    const login = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@example.com", password: "correct-horse-battery-staple" }) });
    const headers = { authorization: `Bearer ${login.body.token || token}` };
    await ctx.request("/api/events", { method: "POST", headers, body: JSON.stringify({ eventCode: "TECH-2027", name: "Tech conference", venue: "Convention Centre", category: "Conference", startsAt: futureDate(), ticketPrice: 1000, seatsAvailable: 10 }) });
    const result = await ctx.request("/api/events/search?category=Conference&maxPrice=1100", { headers });
    expect(result.response.status).toBe(200);
    expect(result.body).toHaveLength(1);
  });

  it("lets an admin update, add seats to, and delete an unbooked event", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    await registerAndLogin(ctx.request, "admin@example.com"); makeAdmin(ctx.db, "admin@example.com");
    const login = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@example.com", password: "correct-horse-battery-staple" }) });
    const headers = { authorization: `Bearer ${login.body.token}` };
    const event = { eventCode: "DESIGN-2027", name: "Design summit", venue: "Studio One", category: "Conference", startsAt: futureDate(), ticketPrice: 600, seatsAvailable: 5 };
    const created = await ctx.request("/api/events", { method: "POST", headers, body: JSON.stringify(event) });
    const updated = await ctx.request(`/api/events/${created.body.id}`, { method: "PUT", headers, body: JSON.stringify({ ...event, name: "Design leadership summit", ticketPrice: 750 }) });
    expect(updated.body).toMatchObject({ name: "Design leadership summit", ticketPrice: 750 });
    const withSeats = await ctx.request(`/api/events/${created.body.id}/add-seats`, { method: "POST", headers, body: JSON.stringify({ seats: 4 }) });
    expect(withSeats.body.seatsAvailable).toBe(9);
    expect((await ctx.request(`/api/events/${created.body.id}`, { method: "DELETE", headers })).response.status).toBe(204);
  });
});
