import bcrypt from "bcryptjs";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { z } from "zod";
import type { Database } from "./database.js";

type Role = "USER" | "ADMIN";
type AuthRequest = Request & { user?: { id: number; role: Role } };

const credentialsSchema = z.object({ email: z.string().email().max(254), password: z.string().min(8).max(128) });
const eventSchema = z.object({
  eventCode: z.string().trim().min(2).max(40), name: z.string().trim().min(2).max(160),
  venue: z.string().trim().min(2).max(160), category: z.string().trim().min(2).max(80),
  startsAt: z.string().datetime({ offset: true }), ticketPrice: z.number().finite().min(0), seatsAvailable: z.number().int().min(0),
});
const ticketsSchema = z.object({ tickets: z.number().int().min(1) });
const seatsSchema = z.object({ seats: z.number().int().min(1) });

function eventDto(row: Record<string, unknown>) {
  return { id: row.id, eventCode: row.event_code, name: row.name, venue: row.venue, category: row.category,
    startsAt: row.starts_at, ticketPrice: row.ticket_price, seatsAvailable: row.seats_available,
    createdAt: row.created_at, updatedAt: row.updated_at };
}

function toId(value: string | string[]): number | null {
  if (typeof value !== "string") return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function readCookie(request: Request, name: string): string | undefined {
  const prefix = `${name}=`;
  return request.headers.cookie?.split(";").map((item) => item.trim()).find((item) => item.startsWith(prefix))?.slice(prefix.length);
}

export function createApp(db: Database, jwtSecret: string, clientOrigin = "http://localhost:5173") {
  const app = express();
  const origins = clientOrigin.split(",").map((origin) => origin.trim()).filter(Boolean);
  app.use(cors({ origin: origins, credentials: true }));
  app.use(express.json());
  app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many authentication attempts. Try again later." } }));

  const authenticate = (req: AuthRequest, res: Response, next: NextFunction) => {
    const token = req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? readCookie(req, "gatherly_session");
    if (!token) return res.status(401).json({ error: "Authentication required" });
    try {
      const payload = jwt.verify(token, jwtSecret) as { sub: string; role: Role };
      req.user = { id: Number(payload.sub), role: payload.role };
      return next();
    } catch { return res.status(401).json({ error: "Invalid or expired token" }); }
  };
  const adminOnly = (req: AuthRequest, res: Response, next: NextFunction) =>
    req.user?.role === "ADMIN" ? next() : res.status(403).json({ error: "Administrator access required" });

  app.get("/", (_req, res) => res.json({
    name: "Event Ticket Booking API",
    status: "running",
    health: "/api/health",
    auth: ["POST /api/auth/register", "POST /api/auth/login"],
  }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const { email, password } = credentialsSchema.parse(req.body);
      const normalizedEmail = email.toLowerCase();
      const result = db.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(normalizedEmail, await bcrypt.hash(password, 12));
      return res.status(201).json({ id: Number(result.lastInsertRowid), email: normalizedEmail, role: "USER" });
    } catch (error) { return next(error); }
  });
  app.post("/api/auth/login", async (req, res, next) => {
    try {
      const { email, password } = credentialsSchema.parse(req.body);
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase()) as Record<string, unknown> | undefined;
      if (!user || !(await bcrypt.compare(password, String(user.password_hash)))) return res.status(401).json({ error: "Invalid email or password" });
      const token = jwt.sign({ role: user.role }, jwtSecret, { subject: String(user.id), expiresIn: "2h" });
      res.cookie("gatherly_session", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 2 * 60 * 60 * 1000 });
      return res.json({ token, user: { id: user.id, email: user.email, role: user.role } });
    } catch (error) { return next(error); }
  });
  app.post("/api/auth/logout", (_req, res) => {
    res.clearCookie("gatherly_session", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" });
    return res.status(204).send();
  });

  app.get("/api/events", authenticate, (_req, res) => {
    const rows = db.prepare("SELECT * FROM events WHERE starts_at > ? ORDER BY starts_at").all(new Date().toISOString()) as Record<string, unknown>[];
    res.json(rows.map(eventDto));
  });
  app.get("/api/events/search", authenticate, (req, res) => {
    const clauses = ["starts_at > ?"]; const values: (string | number)[] = [new Date().toISOString()];
    for (const [column, value] of [["name", req.query.name], ["venue", req.query.venue], ["category", req.query.category]] as const) {
      if (typeof value === "string" && value.trim()) { clauses.push(`${column} LIKE ?`); values.push(`%${value.trim()}%`); }
    }
    for (const [column, value, operator] of [["starts_at", req.query.from, ">="], ["starts_at", req.query.to, "<="], ["ticket_price", req.query.minPrice, ">="], ["ticket_price", req.query.maxPrice, "<="]] as const) {
      if (typeof value === "string" && value) { const parsed = column === "ticket_price" ? Number(value) : value; if (typeof parsed === "number" && !Number.isFinite(parsed)) return res.status(400).json({ error: "Price filters must be numbers" }); clauses.push(`${column} ${operator} ?`); values.push(parsed); }
    }
    const rows = db.prepare(`SELECT * FROM events WHERE ${clauses.join(" AND ")} ORDER BY starts_at`).all(...values) as Record<string, unknown>[];
    res.json(rows.map(eventDto));
  });
  app.post("/api/events", authenticate, adminOnly, (req, res, next) => {
    try { const event = eventSchema.parse(req.body); const result = db.prepare("INSERT INTO events (event_code,name,venue,category,starts_at,ticket_price,seats_available) VALUES (?,?,?,?,?,?,?)").run(event.eventCode, event.name, event.venue, event.category, event.startsAt, event.ticketPrice, event.seatsAvailable); return res.status(201).json(eventDto(db.prepare("SELECT * FROM events WHERE id = ?").get(result.lastInsertRowid) as Record<string, unknown>)); } catch (error) { return next(error); }
  });
  app.put("/api/events/:id", authenticate, adminOnly, (req, res, next) => {
    try { const id = toId(req.params.id); if (!id) return res.status(404).json({ error: "Event not found" }); const event = eventSchema.parse(req.body); const result = db.prepare("UPDATE events SET event_code=?,name=?,venue=?,category=?,starts_at=?,ticket_price=?,seats_available=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(event.eventCode, event.name, event.venue, event.category, event.startsAt, event.ticketPrice, event.seatsAvailable, id); if (!result.changes) return res.status(404).json({ error: "Event not found" }); return res.json(eventDto(db.prepare("SELECT * FROM events WHERE id=?").get(id) as Record<string, unknown>)); } catch (error) { return next(error); }
  });
  app.delete("/api/events/:id", authenticate, adminOnly, (req, res) => { const id = toId(req.params.id); if (!id) return res.status(404).json({ error: "Event not found" }); const bookings = db.prepare("SELECT COUNT(*) AS count FROM bookings WHERE event_id=?").get(id) as { count: number }; if (bookings.count) return res.status(409).json({ error: "Cannot delete an event with bookings" }); return db.prepare("DELETE FROM events WHERE id=?").run(id).changes ? res.status(204).send() : res.status(404).json({ error: "Event not found" }); });
  app.post("/api/events/:id/add-seats", authenticate, adminOnly, (req, res, next) => { try { const id = toId(req.params.id); if (!id) return res.status(404).json({ error: "Event not found" }); const { seats } = seatsSchema.parse(req.body); if (!db.prepare("UPDATE events SET seats_available=seats_available+?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(seats, id).changes) return res.status(404).json({ error: "Event not found" }); return res.json(eventDto(db.prepare("SELECT * FROM events WHERE id=?").get(id) as Record<string, unknown>)); } catch (error) { return next(error); } });
  app.post("/api/events/:id/book", authenticate, (req: AuthRequest, res, next) => { try { const id = toId(req.params.id); const { tickets } = ticketsSchema.parse(req.body); const event = id && db.prepare("SELECT * FROM events WHERE id=?").get(id) as Record<string, unknown> | undefined; if (!event) return res.status(404).json({ error: "Event not found" }); if (new Date(String(event.starts_at)) <= new Date()) return res.status(400).json({ error: "Past events cannot be booked" }); if (tickets > Number(event.seats_available)) return res.status(400).json({ error: "Not enough seats available" }); db.exec("BEGIN"); try { const eventId = Number(event.id); const totalPrice = Number(event.ticket_price) * tickets; const booking = db.prepare("INSERT INTO bookings (user_id,event_id,tickets,total_price) VALUES (?,?,?,?)").run(req.user!.id, eventId, tickets, totalPrice); db.prepare("UPDATE events SET seats_available=seats_available-?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(tickets, eventId); db.exec("COMMIT"); return res.status(201).json({ id: Number(booking.lastInsertRowid), eventId, tickets, totalPrice, status: "CONFIRMED" }); } catch (error) { db.exec("ROLLBACK"); throw error; } } catch (error) { return next(error); } });
  app.get("/api/bookings/me", authenticate, (req: AuthRequest, res) => { const rows = db.prepare("SELECT b.*,e.name AS event_name,e.venue,e.starts_at FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.user_id=? ORDER BY b.booked_at DESC").all(req.user!.id) as Record<string, unknown>[]; res.json(rows.map((row) => ({ id: row.id, eventId: row.event_id, eventName: row.event_name, venue: row.venue, startsAt: row.starts_at, tickets: row.tickets, totalPrice: row.total_price, status: row.status, bookedAt: row.booked_at, cancelledAt: row.cancelled_at }))); });
  app.post("/api/bookings/:id/cancel", authenticate, (req: AuthRequest, res) => { const id = toId(req.params.id); const booking = id && db.prepare("SELECT b.*,e.starts_at FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.id=?").get(id) as Record<string, unknown> | undefined; if (!booking) return res.status(404).json({ error: "Booking not found" }); if (Number(booking.user_id) !== req.user!.id) return res.status(403).json({ error: "You can only cancel your own bookings" }); if (booking.status === "CANCELLED") return res.status(409).json({ error: "Booking has already been cancelled" }); if (new Date(String(booking.starts_at)) <= new Date()) return res.status(400).json({ error: "Bookings cannot be cancelled after the event starts" }); db.exec("BEGIN"); try { db.prepare("UPDATE bookings SET status='CANCELLED',cancelled_at=CURRENT_TIMESTAMP WHERE id=?").run(id); db.prepare("UPDATE events SET seats_available=seats_available+?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(Number(booking.tickets), Number(booking.event_id)); db.exec("COMMIT"); return res.json({ id, status: "CANCELLED" }); } catch (error) { db.exec("ROLLBACK"); throw error; } });
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => { if (error instanceof z.ZodError) return res.status(400).json({ error: "Invalid request", details: error.flatten() }); if (error instanceof Error && /UNIQUE constraint failed: (users\.email|events\.event_code)/.test(error.message)) return res.status(409).json({ error: error.message.includes("users.email") ? "Email is already registered" : "Event code already exists" }); console.error(error); return res.status(500).json({ error: "Internal server error" }); });
  return app;
}
