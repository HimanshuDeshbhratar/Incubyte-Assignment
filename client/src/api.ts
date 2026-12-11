export type Role = "USER" | "ADMIN";
export type User = { id: number; email: string; role: Role };
export type Event = { id: number; eventCode: string; name: string; venue: string; category: string; startsAt: string; ticketPrice: number; seatsAvailable: number };
export type Booking = { id: number; eventId: number; eventName: string; venue: string; startsAt: string; tickets: number; totalPrice: number; status: "CONFIRMED" | "CANCELLED"; bookedAt: string; cancelledAt: string | null };

const baseUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3000";
let token = localStorage.getItem("gatherly-token") ?? "";

export function setToken(nextToken: string) { token = nextToken; nextToken ? localStorage.setItem("gatherly-token", nextToken) : localStorage.removeItem("gatherly-token"); }

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...options.headers } });
  const body = await response.json().catch(() => null) as { error?: string } | T | null;
  if (!response.ok) throw new Error((body as { error?: string } | null)?.error ?? "Something went wrong. Please try again.");
  return body as T;
}
