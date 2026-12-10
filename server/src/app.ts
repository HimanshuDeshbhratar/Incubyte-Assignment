import bcrypt from "bcryptjs";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { Database } from "./database.js";

type Role = "USER" | "ADMIN";
type AuthRequest = Request & { user?: { id: number; role: Role } };

const registrationSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
});
const eventSchema = z.object({
  eventCode: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  venue: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(80),
  startsAt: z.string().datetime({ offset: true }),
  ticketPrice: z.number().finite().min(0),
  seatsAvailable: z.number().int().min(0),
});
const ticketsSchema = z.object({ tickets: z.number().int().min(1) });
const seatsSchema = z.object({ seats: z.number().int().min(1) });

function eventDto(row: any) {
  return {
    id: row.id, eventCode: row.event_code, name: row.name, venue: row.venue,
    category: row.category, startsAt: row.starts_at, ticketPrice: row.ticket_price,
    seatsAvailable: row.seats_available, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof z.ZodError) return res.status(400).json({ error: "Invalid request", details: error.flatten() });
  if (error instanceof Error && /UNIQUE constraint failed: (users\.email|events\.event_code)/.test(error.message)) {
    return res.status(409).json({ error: error.message.includes("users.email") ? "Email is already registered" : "Event code already exists" });
  }
  console.error(error);
  return res.status(500).json({ error: "Internal server error" });
}

export function createApp(db: Database, jwtSecret: string) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const authenticate = (req: AuthRequest, res: Response, next: NextFunction) => {
    const token = req.header("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Authentication required" });
    try {
      const payload = jwt.verify(token, jwtSecret) as { sub: string; role: Role };
      req.user = { id: Number(payload.sub), role: payload.role };
      return next();
    } catch {
      return res.status(401).json({ error: "Invalid or expired token" });
    }
  };
  const adminOnly = (req: AuthRequest, res: Response, next: NextFunction) =>
    req.user?.role === "ADMIN" ? next() : res.status(403).json({ error: "Administrator access required" });

  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));

  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const { email, password } = registrationSchema.parse(req.body);
      const passwordHash = await bcrypt.hash(password, 12);
      const result = db.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(email.toLowerCase(), passwordHash);
      return res.status(201).json({ id: Number(result.lastInsertRowid), email: email.toLowerCase(), role: "USER" });
    } catch (error) { return next(error); }
  });

  app.post("/api/auth/login", async (req, res, next) => {
    try {
      const { email, password } = registrationSchema.parse(req.body);
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase()) as any;
      if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: "Invalid email or password" });
      const token = jwt.sign({ role: user.role }, jwtSecret, { subject: String(user.id), expiresIn: "2h" });
      return res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
    } catch (error) { return next(error); }
  });

  app.get("/api/events", authenticate, (_req, res) => {
    const rows = db.prepare("SELECT * FROM events WHERE starts_at > ? ORDER BY starts_at ASC").all(new Date().toISOString()) as any[];
    res.json(rows.map(eventDto));
  });

  app.get("/api/events/search", authenticate, (req, res) => {
    const q = req.query;
    const clauses = ["starts_at > ?"]; const values: (string | number)[] = [new Date().toISOString()];
    for (const [column, value] of [["name", q.name], ["venue", q.venue], ["category", q.category]] as const) {
      if (typeof value === "string" && value.trim()) { clauses.push(`${column} LIKE ?`); values.push(`%${value.trim()}%`); }
    }
    if (typeof q.from === "string") { clauses.push("starts_at >= ?"); values.push(q.from); }
    if (typeof q.to === "string") { clauses.push("starts_at <= ?"); values.push(q.to); }
    if (typeof q.minPrice === "string" && !Number.isNaN(Number(q.minPrice))) { clauses.push("ticket_price >= ?"); values.push(Number(q.minPrice)); }
    if (typeof q.maxPrice === "string" && !Number.isNaN(Number(q.maxPrice))) { clauses.push("ticket_price <= ?"); values.push(Number(q.maxPrice)); }
    const rows = db.prepare(`SELECT * FROM events WHERE ${clauses.join(" AND ")} ORDER BY starts_at ASC`).all(...values) as any[];
    res.json(rows.map(eventDto));
  });

  app.post("/api/events", authenticate, adminOnly, (req, res, next) => {
    try {
      const e = eventSchema.parse(req.body);
      const result = db.prepare("INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .run(e.eventCode, e.name, e.venue, e.category, e.startsAt, e.ticketPrice, e.seatsAvailable);
      const event = db.prepare("SELECT * FROM events WHERE id = ?").get(result.lastInsertRowid);
      return res.status(201).json(eventDto(event));
    } catch (error) { return next(error); }
  });

  app.put("/api/events/:id", authenticate, adminOnly, (req, res, next) => {
    try {
      const e = eventSchema.parse(req.body);
      const result = db.prepare("UPDATE events SET event_code=?, name=?, venue=?, category=?, starts_at=?, ticket_price=?, seats_available=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .run(e.eventCode, e.name, e.venue, e.category, e.startsAt, e.ticketPrice, e.seatsAvailable, Number(req.params.id));
      if (!result.changes) return res.status(404).json({ error: "Event not found" });
      return res.json(eventDto(db.prepare("SELECT * FROM events WHERE id = ?").get(req.params.id)));
    } catch (error) { return next(error); }
  });

  app.delete("/api/events/:id", authenticate, adminOnly, (req, res) => {
    const bookings = db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE event_id = ?").get(req.params.id) as { count: number };
    if (bookings.count) return res.status(409).json({ error: "Cannot delete an event with bookings" });
    const result = db.prepare("DELETE FROM events WHERE id = ?").run(req.params.id);
    return result.changes ? res.status(204).send() : res.status(404).json({ error: "Event not found" });
  });

  app.post("/api/events/:id/add-seats", authenticate, adminOnly, (req, res, next) => {
    try {
      const { seats } = seatsSchema.parse(req.body);
      const result = db.prepare("UPDATE events SET seats_available=seats_available + ?, updated_at=CURRENT_TIMESTAMP WHERE id=?").run(seats, req.params.id);
      if (!result.changes) return res.status(404).json({ error: "Event not found" });
      return res.json(eventDto(db.prepare("SELECT * FROM events WHERE id = ?").get(req.params.id)));
    } catch (error) { return next(error); }
  });

  app.post("/api/events/:id/book", authenticate, (req: AuthRequest, res, next) => {
    try {
      const { tickets } = ticketsSchema.parse(req.body);
      const event = db.prepare("SELECT * FROM events WHERE id = ?").get(Number(req.params.id)) as any;
      if (!event) return res.status(404).json({ error: "Event not found" });
      if (new Date(event.starts_at) <= new Date()) return res.status(400).json({ error: "Past events cannot be booked" });
      if (tickets > event.seats_available) return res.status(400).json({ error: "Not enough seats available" });
      db.exec("BEGIN");
      try {
        const booking = db.prepare("INSERT INTO bookings (user_id, event_id, tickets, total_price) VALUES (?, ?, ?, ?)")
          .run(req.user!.id, event.id, tickets, event.ticket_price * tickets);
        db.prepare("UPDATE events SET seats_available = seats_available - ?, updated_at=CURRENT_TIMESTAMP WHERE id = ?").run(tickets, event.id);
        db.exec("COMMIT");
        return res.status(201).json({ id: Number(booking.lastInsertRowid), eventId: event.id, tickets, totalPrice: event.ticket_price * tickets, status: "CONFIRMED" });
      } catch (error) { db.exec("ROLLBACK"); throw error; }
    } catch (error) { return next(error); }
  });

  app.get("/api/bookings/me", authenticate, (req: AuthRequest, res) => {
    const rows = db.prepare("SELECT b.*, e.name AS event_name, e.starts_at, e.venue FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.user_id=? ORDER BY b.booked_at DESC").all(req.user!.id) as any[];
    res.json(rows.map(row => ({ id: row.id, eventId: row.event_id, eventName: row.event_name, venue: row.venue, startsAt: row.starts_at, tickets: row.tickets, totalPrice: row.total_price, status: row.status, bookedAt: row.booked_at, cancelledAt: row.cancelled_at })));
  });

  app.post("/api/bookings/:id/cancel", authenticate, (req: AuthRequest, res) => {
    const booking = db.prepare("SELECT b.*, e.starts_at FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.id=?").get(Number(req.params.id)) as any;
    if (!booking) return res.status(404).json({ error: "Booking not found" });
    if (booking.user_id !== req.user!.id) return res.status(403).json({ error: "You can only cancel your own bookings" });
    if (booking.status === "CANCELLED") return res.status(409).json({ error: "Booking has already been cancelled" });
    if (new Date(booking.starts_at) <= new Date()) return res.status(400).json({ error: "Bookings cannot be cancelled after the event starts" });
    db.exec("BEGIN");
    try {
      db.prepare("UPDATE bookings SET status='CANCELLED', cancelled_at=CURRENT_TIMESTAMP WHERE id=?").run(booking.id);
      db.prepare("UPDATE events SET seats_available=seats_available + ?, updated_at=CURRENT_TIMESTAMP WHERE id=?").run(booking.tickets, booking.event_id);
      db.exec("COMMIT");
      return res.json({ id: booking.id, status: "CANCELLED" });
    } catch (error) { db.exec("ROLLBACK"); throw error; }
  });

  app.use(errorHandler);
  return app;
}
