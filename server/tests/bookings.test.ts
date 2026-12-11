import { afterEach, describe, expect, it } from "vitest";
import { makeAdmin } from "../src/database.js";
import { closeTestServer, futureDate, registerAndLogin, startTestServer } from "./helpers.js";

describe("bookings", () => {
  const contexts: Awaited<ReturnType<typeof startTestServer>>[] = [];
  afterEach(() => contexts.splice(0).forEach(closeTestServer));

  it("protects capacity, captures total price, and restores capacity after valid cancellation", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    await registerAndLogin(ctx.request, "admin@example.com"); makeAdmin(ctx.db, "admin@example.com");
    const adminLogin = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@example.com", password: "correct-horse-battery-staple" }) });
    const headers = { authorization: `Bearer ${adminLogin.body.token}` };
    const event = await ctx.request("/api/events", { method: "POST", headers, body: JSON.stringify({ eventCode: "TECH-2027", name: "Tech conference", venue: "Convention Centre", category: "Conference", startsAt: futureDate(), ticketPrice: 1000, seatsAvailable: 3 }) });
    const attendeeToken = await registerAndLogin(ctx.request, "guest@example.com");
    const attendeeHeaders = { authorization: `Bearer ${attendeeToken}` };
    expect((await ctx.request(`/api/events/${event.body.id}/book`, { method: "POST", headers: attendeeHeaders, body: JSON.stringify({ tickets: 4 }) })).response.status).toBe(400);
    const booked = await ctx.request(`/api/events/${event.body.id}/book`, { method: "POST", headers: attendeeHeaders, body: JSON.stringify({ tickets: 2 }) });
    expect(booked.response.status).toBe(201); expect(booked.body.totalPrice).toBe(2000);
    expect((await ctx.request("/api/events", { headers: attendeeHeaders })).body[0].seatsAvailable).toBe(1);
    expect((await ctx.request(`/api/bookings/${booked.body.id}/cancel`, { method: "POST", headers: attendeeHeaders })).response.status).toBe(200);
    expect((await ctx.request("/api/events", { headers: attendeeHeaders })).body[0].seatsAvailable).toBe(3);
  });

  it("does not let another user cancel a booking", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    await registerAndLogin(ctx.request, "admin@example.com"); makeAdmin(ctx.db, "admin@example.com");
    const admin = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@example.com", password: "correct-horse-battery-staple" }) });
    const event = await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${admin.body.token}` }, body: JSON.stringify({ eventCode: "MUSIC-2027", name: "Music night", venue: "Town Hall", category: "Concert", startsAt: futureDate(), ticketPrice: 50, seatsAvailable: 2 }) });
    const owner = await registerAndLogin(ctx.request, "owner@example.com"); const stranger = await registerAndLogin(ctx.request, "stranger@example.com");
    const booking = await ctx.request(`/api/events/${event.body.id}/book`, { method: "POST", headers: { authorization: `Bearer ${owner}` }, body: JSON.stringify({ tickets: 1 }) });
    expect((await ctx.request(`/api/bookings/${booking.body.id}/cancel`, { method: "POST", headers: { authorization: `Bearer ${stranger}` } })).response.status).toBe(403);
  });

  it("rejects non-whole ticket quantities and bookings for past events", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    await registerAndLogin(ctx.request, "admin@example.com"); makeAdmin(ctx.db, "admin@example.com");
    const admin = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@example.com", password: "correct-horse-battery-staple" }) });
    const headers = { authorization: `Bearer ${admin.body.token}` };
    const future = await ctx.request("/api/events", { method: "POST", headers, body: JSON.stringify({ eventCode: "VALIDATE-2027", name: "Validation event", venue: "Town Hall", category: "Conference", startsAt: futureDate(), ticketPrice: 50, seatsAvailable: 2 }) });
    const past = await ctx.request("/api/events", { method: "POST", headers, body: JSON.stringify({ eventCode: "PAST-2020", name: "Past event", venue: "Town Hall", category: "Conference", startsAt: "2020-01-01T12:00:00.000Z", ticketPrice: 50, seatsAvailable: 2 }) });
    const token = await registerAndLogin(ctx.request, "guest@example.com"); const attendee = { authorization: `Bearer ${token}` };
    expect((await ctx.request(`/api/events/${future.body.id}/book`, { method: "POST", headers: attendee, body: JSON.stringify({ tickets: 0 }) })).response.status).toBe(400);
    expect((await ctx.request(`/api/events/${future.body.id}/book`, { method: "POST", headers: attendee, body: JSON.stringify({ tickets: 1.5 }) })).response.status).toBe(400);
    expect((await ctx.request(`/api/events/${past.body.id}/book`, { method: "POST", headers: attendee, body: JSON.stringify({ tickets: 1 }) })).response.status).toBe(400);
  });

  it("lists only the current user's bookings and prevents double cancellation", async () => {
    const ctx = await startTestServer(); contexts.push(ctx);
    await registerAndLogin(ctx.request, "admin@example.com"); makeAdmin(ctx.db, "admin@example.com");
    const admin = await ctx.request("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "admin@example.com", password: "correct-horse-battery-staple" }) });
    const event = await ctx.request("/api/events", { method: "POST", headers: { authorization: `Bearer ${admin.body.token}` }, body: JSON.stringify({ eventCode: "LIST-2027", name: "Listing event", venue: "Town Hall", category: "Conference", startsAt: futureDate(), ticketPrice: 50, seatsAvailable: 3 }) });
    const owner = await registerAndLogin(ctx.request, "owner@example.com"); const other = await registerAndLogin(ctx.request, "other@example.com");
    const ownerHeaders = { authorization: `Bearer ${owner}` };
    const booking = await ctx.request(`/api/events/${event.body.id}/book`, { method: "POST", headers: ownerHeaders, body: JSON.stringify({ tickets: 1 }) });
    expect((await ctx.request("/api/bookings/me", { headers: ownerHeaders })).body).toHaveLength(1);
    expect((await ctx.request("/api/bookings/me", { headers: { authorization: `Bearer ${other}` } })).body).toHaveLength(0);
    expect((await ctx.request(`/api/bookings/${booking.body.id}/cancel`, { method: "POST", headers: ownerHeaders })).response.status).toBe(200);
    expect((await ctx.request(`/api/bookings/${booking.body.id}/cancel`, { method: "POST", headers: ownerHeaders })).response.status).toBe(409);
  });
});
