import { FormEvent, useEffect, useMemo, useState } from "react";
import { type Booking, type Event, request, type User } from "./api";

type Notice = { kind: "error" | "success"; text: string } | null;
type EventDraft = Omit<Event, "id">;
const emptyDraft: EventDraft = { eventCode: "", name: "", venue: "", category: "Concert", startsAt: "", ticketPrice: 0, seatsAvailable: 0 };

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

function localDate(value: string) { const date = new Date(value); const pad = (number: number) => String(number).padStart(2, "0"); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`; }
function isStarted(event: Event) { return new Date(event.startsAt).getTime() <= Date.now(); }

export default function App() {
  const [user, setUser] = useState<User | null>(() => JSON.parse(localStorage.getItem("gatherly-user") ?? "null"));
  const [events, setEvents] = useState<Event[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [activeView, setActiveView] = useState<"discover" | "bookings" | "admin">("discover");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [credentials, setCredentials] = useState({ email: "", password: "" });
  const [filters, setFilters] = useState({ name: "", venue: "", category: "", minPrice: "", maxPrice: "" });
  const [ticketCounts, setTicketCounts] = useState<Record<number, number>>({});
  const [draft, setDraft] = useState<EventDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [loading, setLoading] = useState(false);

  const isAdmin = user?.role === "ADMIN";
  const filteredEvents = useMemo(() => events.filter((event) =>
    (!filters.name || event.name.toLowerCase().includes(filters.name.toLowerCase())) &&
    (!filters.venue || event.venue.toLowerCase().includes(filters.venue.toLowerCase())) &&
    (!filters.category || event.category === filters.category) &&
    (!filters.minPrice || event.ticketPrice >= Number(filters.minPrice)) &&
    (!filters.maxPrice || event.ticketPrice <= Number(filters.maxPrice))), [events, filters]);

  async function loadEvents() {
    try { setEvents(await request<Event[]>("/api/events")); } catch (error) { setNotice({ kind: "error", text: (error as Error).message }); }
  }
  async function loadBookings() {
    try { setBookings(await request<Booking[]>("/api/bookings/me")); } catch (error) { setNotice({ kind: "error", text: (error as Error).message }); }
  }
  useEffect(() => { if (user) void loadEvents(); }, [user]);
  useEffect(() => { if (user && activeView === "bookings") void loadBookings(); }, [activeView, user]);

  async function submitAuth(event: FormEvent) {
    event.preventDefault(); setLoading(true); setNotice(null);
    try {
      if (authMode === "register") { await request("/api/auth/register", { method: "POST", body: JSON.stringify(credentials) }); setNotice({ kind: "success", text: "Account created. Please sign in." }); setAuthMode("login"); return; }
      const result = await request<{ token: string; user: User }>("/api/auth/login", { method: "POST", body: JSON.stringify(credentials) });
      localStorage.setItem("gatherly-user", JSON.stringify(result.user)); setUser(result.user); setNotice({ kind: "success", text: "Welcome back." });
    } catch (error) { setNotice({ kind: "error", text: (error as Error).message }); } finally { setLoading(false); }
  }
  function logout() { void request("/api/auth/logout", { method: "POST" }); localStorage.removeItem("gatherly-user"); setUser(null); setBookings([]); setNotice(null); }
  async function book(event: Event) {
    const tickets = ticketCounts[event.id] ?? 1; setLoading(true); setNotice(null);
    try { await request(`/api/events/${event.id}/book`, { method: "POST", body: JSON.stringify({ tickets }) }); setNotice({ kind: "success", text: `${tickets} ticket${tickets > 1 ? "s" : ""} reserved for ${event.name}.` }); await loadEvents(); }
    catch (error) { setNotice({ kind: "error", text: (error as Error).message }); } finally { setLoading(false); }
  }
  async function cancel(booking: Booking) {
    setLoading(true); setNotice(null);
    try { await request(`/api/bookings/${booking.id}/cancel`, { method: "POST" }); setNotice({ kind: "success", text: "Booking cancelled and seats released." }); await Promise.all([loadBookings(), loadEvents()]); }
    catch (error) { setNotice({ kind: "error", text: (error as Error).message }); } finally { setLoading(false); }
  }
  async function submitEvent(event: FormEvent) {
    event.preventDefault(); setLoading(true); setNotice(null);
    try {
      const payload = { ...draft, startsAt: new Date(draft.startsAt).toISOString(), ticketPrice: Number(draft.ticketPrice), seatsAvailable: Number(draft.seatsAvailable) };
      await request(editingId ? `/api/events/${editingId}` : "/api/events", { method: editingId ? "PUT" : "POST", body: JSON.stringify(payload) });
      setDraft(emptyDraft); setEditingId(null); setNotice({ kind: "success", text: editingId ? "Event updated." : "Event created." }); await loadEvents();
    } catch (error) { setNotice({ kind: "error", text: (error as Error).message }); } finally { setLoading(false); }
  }
  async function removeEvent(id: number) {
    if (!window.confirm("Delete this event? Events with bookings cannot be deleted.")) return;
    try { await request(`/api/events/${id}`, { method: "DELETE" }); setNotice({ kind: "success", text: "Event deleted." }); await loadEvents(); } catch (error) { setNotice({ kind: "error", text: (error as Error).message }); }
  }
  async function addSeats(id: number) {
    const input = window.prompt("How many seats would you like to add?"); const seats = Number(input);
    if (!Number.isInteger(seats) || seats < 1) return;
    try { await request(`/api/events/${id}/add-seats`, { method: "POST", body: JSON.stringify({ seats }) }); setNotice({ kind: "success", text: `${seats} seats added.` }); await loadEvents(); } catch (error) { setNotice({ kind: "error", text: (error as Error).message }); }
  }
  function edit(event: Event) { setEditingId(event.id); setDraft({ ...event, startsAt: localDate(event.startsAt) }); window.scrollTo({ top: 0, behavior: "smooth" }); }

  if (!user) return <main className="auth-shell"><section className="auth-pitch"><p className="eyebrow">GATHERLY</p><h1>Find your next good story.</h1><p>Book concerts, conferences and events that bring people together.</p><div className="pitch-points"><span>Secure booking</span><span>Real-time availability</span><span>Easy cancellation</span></div></section><section className="auth-card"><p className="eyebrow">{authMode === "login" ? "WELCOME BACK" : "JOIN GATHERLY"}</p><h2>{authMode === "login" ? "Sign in to explore." : "Create your account."}</h2><form onSubmit={submitAuth}><label>Email<input type="email" required value={credentials.email} onChange={(e) => setCredentials({ ...credentials, email: e.target.value })} placeholder="you@example.com" /></label><label>Password<input type="password" required minLength={8} value={credentials.password} onChange={(e) => setCredentials({ ...credentials, password: e.target.value })} placeholder="At least 8 characters" /></label><button className="primary" disabled={loading}>{loading ? "Please wait..." : authMode === "login" ? "Sign in" : "Create account"}</button></form>{notice && <Notice notice={notice} />}<button className="text-button" onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setNotice(null); }}>{authMode === "login" ? "New here? Create an account" : "Already have an account? Sign in"}</button></section></main>;

  return <main><header><a className="brand" onClick={() => setActiveView("discover")}>Gatherly<span>.</span></a><nav><button className={activeView === "discover" ? "active" : ""} onClick={() => setActiveView("discover")}>Discover</button><button className={activeView === "bookings" ? "active" : ""} onClick={() => setActiveView("bookings")}>My bookings</button>{isAdmin && <button className={activeView === "admin" ? "active" : ""} onClick={() => setActiveView("admin")}>Admin</button>}</nav><div className="account"><span>{user.email}</span><button className="logout" onClick={logout}>Log out</button></div></header><div className="container">{notice && <Notice notice={notice} />}
    {activeView === "discover" && <><section className="hero"><p className="eyebrow">UPCOMING EVENTS</p><h1>Make room for a great night.</h1><p>Explore events worth marking on the calendar.</p></section><section className="filters"><input placeholder="Search by event name" value={filters.name} onChange={(e) => setFilters({ ...filters, name: e.target.value })} /><input placeholder="Venue" value={filters.venue} onChange={(e) => setFilters({ ...filters, venue: e.target.value })} /><select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}><option value="">All categories</option>{[...new Set(events.map((event) => event.category))].map((category) => <option key={category}>{category}</option>)}</select><input aria-label="Minimum price" type="number" min="0" placeholder="Min price" value={filters.minPrice} onChange={(e) => setFilters({ ...filters, minPrice: e.target.value })} /><input aria-label="Maximum price" type="number" min="0" placeholder="Max price" value={filters.maxPrice} onChange={(e) => setFilters({ ...filters, maxPrice: e.target.value })} /></section><section className="event-grid">{filteredEvents.map((event) => <EventCard key={event.id} event={event} tickets={ticketCounts[event.id] ?? 1} onTickets={(tickets) => setTicketCounts({ ...ticketCounts, [event.id]: tickets })} onBook={() => void book(event)} disabled={loading} />)}{!filteredEvents.length && <p className="empty">No upcoming events match those filters.</p>}</section></>}
    {activeView === "bookings" && <section className="page-section"><p className="eyebrow">YOUR PLANS</p><h1>My bookings</h1><div className="booking-list">{bookings.map((booking) => <article className="booking" key={booking.id}><div><span className={`status ${booking.status.toLowerCase()}`}>{booking.status}</span><h3>{booking.eventName}</h3><p>{booking.venue} · {date.format(new Date(booking.startsAt))}</p></div><div className="booking-meta"><strong>{booking.tickets} ticket{booking.tickets > 1 ? "s" : ""} · {money.format(booking.totalPrice)}</strong>{booking.status === "CONFIRMED" && new Date(booking.startsAt) > new Date() && <button className="secondary" disabled={loading} onClick={() => void cancel(booking)}>Cancel booking</button>}</div></article>)}{!bookings.length && <p className="empty">You have no bookings yet. Find your next event in Discover.</p>}</div></section>}
    {activeView === "admin" && isAdmin && <section className="admin-grid"><form className="event-form" onSubmit={submitEvent}><p className="eyebrow">EVENT MANAGEMENT</p><h1>{editingId ? "Edit event" : "Create event"}</h1><div className="form-grid">{([ ["eventCode", "Event code", "text"], ["name", "Event name", "text"], ["venue", "Venue", "text"], ["category", "Category", "text"], ["startsAt", "Starts at", "datetime-local"], ["ticketPrice", "Ticket price (₹)", "number"], ["seatsAvailable", "Seats available", "number"]] as const).map(([key, label, type]) => <label key={key}>{label}<input type={type} required min={type === "number" ? 0 : undefined} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: type === "number" ? Number(e.target.value) : e.target.value })} /></label>)}</div><div className="button-row"><button className="primary" disabled={loading}>{editingId ? "Save changes" : "Create event"}</button>{editingId && <button type="button" className="secondary" onClick={() => { setEditingId(null); setDraft(emptyDraft); }}>Cancel edit</button>}</div></form><aside className="admin-events"><h2>Manage events</h2>{events.map((event) => <article key={event.id}><div><strong>{event.name}</strong><p>{event.eventCode} · {event.seatsAvailable} seats left</p></div><div className="actions"><button onClick={() => edit(event)}>Edit</button><button onClick={() => void addSeats(event.id)}>Add seats</button><button className="danger" onClick={() => void removeEvent(event.id)}>Delete</button></div></article>)}</aside></section>}
  </div></main>;
}

function Notice({ notice }: { notice: Exclude<Notice, null> }) { return <div className={`notice ${notice.kind}`}>{notice.text}</div>; }
function EventCard({ event, tickets, onTickets, onBook, disabled }: { event: Event; tickets: number; onTickets: (value: number) => void; onBook: () => void; disabled: boolean }) { const unavailable = event.seatsAvailable === 0 || isStarted(event); return <article className="event-card"><div className="event-top"><span>{event.category}</span><small>{event.eventCode}</small></div><h2>{event.name}</h2><p className="event-date">{date.format(new Date(event.startsAt))}</p><p>{event.venue}</p><div className="event-bottom"><div><strong>{money.format(event.ticketPrice)}</strong><small>{event.seatsAvailable} seats left</small></div><div className="book-control"><input aria-label={`Tickets for ${event.name}`} type="number" min="1" max={event.seatsAvailable} value={tickets} disabled={unavailable} onChange={(e) => onTickets(Math.max(1, Math.min(event.seatsAvailable, Number(e.target.value))))} /><button className="primary" disabled={disabled || unavailable} onClick={onBook}>{unavailable ? (isStarted(event) ? "Started" : "Sold out") : "Book"}</button></div></div></article>; }
