import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { z } from "zod";
import { query } from "./db";
import { CITIES, normalizeAllergens, normalizeCity, normalizeDiet, type Diet } from "./domain";
import { TwiggyError } from "./errors";

export type User = {
  id: string;
  email: string | null;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number | null;
};
const USER_COLUMNS = "u.id, u.email, u.name, u.diet, u.allergens, u.city, u.address, u.lat, u.lng, u.budget";

const SESSION_COOKIE = "twiggy_session";
const DAY = 24 * 60 * 60;
const TOKEN_LIFETIME = { session: 30 * DAY, mcp: 90 * DAY, eval: 30 * DAY };

// ---------- Input validation ----------

const diet = z.string().transform((v, ctx) => normalizeDiet(v) ?? (ctx.addIssue("diet must be veg, jain, eggetarian or nonveg"), z.NEVER));
const city = z.string().transform((v, ctx) => normalizeCity(v) ?? (ctx.addIssue(`city must be one of ${Object.keys(CITIES).join(", ")}`), z.NEVER));
const allergens = z.array(z.string().max(40)).max(20).transform(normalizeAllergens);
const budget = z.number().int().positive().max(100_000).nullish().transform((v) => v ?? null);

export const evalProfileInput = z.object({ diet: diet.default("nonveg"), allergens: allergens.default([]), city: city.default("Bengaluru"), budget });
export const profileInput = z.object({
  name: z.string().trim().min(1).max(60),
  diet,
  allergens,
  city,
  area: z.string().max(60),
  address: z.string().trim().min(3).max(200),
  budget,
});
export const signupInput = profileInput.extend({ email: z.email().max(200).toLowerCase(), password: z.string().min(8).max(200) });
export const loginInput = z.object({ email: z.string().max(200).toLowerCase(), password: z.string().max(200) });

const areaCoordinates = (cityName: string, area?: string) => CITIES[cityName].find((a) => a.area === area) ?? CITIES[cityName][0];

// ---------- Passwords ----------

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}

async function passwordMatches(password: string, stored: string) {
  const [salt, hash] = stored.split(":").map((h) => Buffer.from(h, "hex"));
  return timingSafeEqual(hash, await scryptAsync(password, salt, 64));
}
/** Checked when the email is unknown, so response time does not reveal who has an account. */
const DUMMY_HASH = `${"00".repeat(16)}:${"00".repeat(64)}`;

// ---------- Tokens ----------

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function issueToken(userId: string, kind: keyof typeof TOKEN_LIFETIME): Promise<string> {
  const token = `twg_${randomBytes(32).toString("base64url")}`;
  await query("INSERT INTO tokens (token_hash, user_id, kind, expires_at) VALUES ($1, $2, $3, now() + make_interval(secs => $4))", [
    sha256(token), userId, kind, TOKEN_LIFETIME[kind],
  ]);
  return token;
}

async function userForToken(token: string): Promise<User | null> {
  const rows = await query<User>(
    `SELECT ${USER_COLUMNS} FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = $1 AND t.expires_at > now()`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function userFromBearer(req: Request): Promise<User | null> {
  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  return match ? userForToken(match[1]) : null;
}

/** Bearer token (API clients) or session cookie (web app). */
export async function currentUser(req: Request): Promise<User> {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = req.headers.has("authorization") ? await userFromBearer(req) : cookie ? await userForToken(cookie) : null;
  if (!user) throw new TwiggyError("UNAUTHORIZED", "Please log in.", {}, 401);
  return user;
}

async function startSession(userId: string) {
  (await cookies()).set(SESSION_COOKIE, await issueToken(userId, "session"), {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: TOKEN_LIFETIME.session,
  });
}

// ---------- Accounts ----------

type NewUser = { email?: string; passwordHash?: string; name: string; diet: Diet; allergens: string[]; city: string; address: string; area?: string; budget: number | null };

async function createUser(u: NewUser): Promise<string> {
  const at = areaCoordinates(u.city, u.area);
  const rows = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash, name, diet, allergens, city, address, lat, lng, budget)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (email) DO NOTHING RETURNING id`,
    [u.email ?? null, u.passwordHash ?? null, u.name, u.diet, u.allergens, u.city, u.address, at.lat, at.lng, u.budget],
  );
  if (!rows[0]) throw new TwiggyError("EMAIL_TAKEN", "An account with this email already exists.", {}, 409);
  return rows[0].id;
}

export async function signup(input: z.infer<typeof signupInput>) {
  await startSession(await createUser({ ...input, passwordHash: await hashPassword(input.password) }));
}

export async function guestLogin() {
  const profile = evalProfileInput.parse({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  await startSession(await createUser({ ...profile, name: "Guest", address: "MG Road, Bengaluru", area: "MG Road" }));
}

export async function login({ email, password }: z.infer<typeof loginInput>) {
  await rateLimit(`login:${email}`, 10, 15 * 60);
  const [row] = await query<{ id: string; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = $1", [email]);
  const ok = await passwordMatches(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) throw new TwiggyError("BAD_LOGIN", "Wrong email or password.", {}, 401);
  await startSession(row.id);
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await query("DELETE FROM tokens WHERE token_hash = $1", [sha256(token)]);
  jar.delete(SESSION_COOKIE);
}

export async function updateProfile(userId: string, p: z.infer<typeof profileInput>) {
  const at = areaCoordinates(p.city, p.area);
  await query("UPDATE users SET name=$2, diet=$3, allergens=$4, city=$5, address=$6, lat=$7, lng=$8, budget=$9 WHERE id=$1", [
    userId, p.name, p.diet, p.allergens, p.city, p.address, at.lat, at.lng, p.budget,
  ]);
}

/** A fresh throwaway user for automated tests (POST /api/eval/token). */
export async function createEvalToken(p: z.infer<typeof evalProfileInput>): Promise<string> {
  const area = CITIES[p.city][0].area;
  return issueToken(await createUser({ ...p, name: "Test User", address: `${area}, ${p.city}`, area }), "eval");
}

// ---------- Rate limiting ----------

/** Fixed-window counter in Postgres, so it holds across serverless instances. */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const [row] = await query<{ hits: number }>(
    `INSERT INTO rate_limits (key, window_start, hits)
     VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2::int) * $2::int), 1)
     ON CONFLICT (key, window_start) DO UPDATE SET hits = rate_limits.hits + 1 RETURNING hits`,
    [key, windowSeconds],
  );
  if (row.hits > max) throw new TwiggyError("RATE_LIMITED", "Too many requests. Please wait a little and try again.", {}, 429);
}
export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
