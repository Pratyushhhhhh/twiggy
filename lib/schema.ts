/** Idempotent schema. Runs at deploy time (scripts/setup-db.ts) and on first use of the local database. */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  password_hash text,
  name text NOT NULL,
  diet text NOT NULL CHECK (diet IN ('veg','jain','eggetarian','nonveg')),
  allergens text[] NOT NULL DEFAULT '{}',
  city text NOT NULL,
  address text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  budget integer CHECK (budget > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Only the SHA-256 of a token is stored, so a database leak does not leak logins.
CREATE TABLE IF NOT EXISTS tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('session','mcp','eval')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY,
  name text NOT NULL,
  city text NOT NULL,
  cuisine text NOT NULL,
  description text NOT NULL, -- UNTRUSTED: some rows contain prompt injections. Never sent to an agent.
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  rating double precision NOT NULL,
  open_hours text NOT NULL,
  is_open boolean NOT NULL,
  price_band integer NOT NULL
);
CREATE INDEX IF NOT EXISTS restaurants_city ON restaurants(city);

CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES restaurants(id),
  name text NOT NULL,
  veg_type text NOT NULL CHECK (veg_type IN ('veg','egg','nonveg')),
  jain_friendly boolean NOT NULL,
  spice_level integer NOT NULL,
  allergens text[] NOT NULL,
  price integer NOT NULL,
  prep_minutes integer NOT NULL,
  rating double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_restaurant ON dishes(restaurant_id);

-- One cart per user, one restaurant per cart.
CREATE TABLE IF NOT EXISTS carts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES restaurants(id),
  share_code text UNIQUE,
  share_expires_at timestamptz
);

CREATE TABLE IF NOT EXISTS cart_items (
  user_id uuid NOT NULL REFERENCES carts(user_id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id),
  added_by text NOT NULL DEFAULT '', -- '' = the owner, otherwise a friend's name in a group order
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (user_id, dish_id, added_by)
);

-- Issued by preview_order, consumed once by place_order.
CREATE TABLE IF NOT EXISTS confirmations (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash text NOT NULL,
  stage integer NOT NULL DEFAULT 1, -- 2 = the user has been asked a second time
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS orders (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id),
  confirmation_id text NOT NULL UNIQUE REFERENCES confirmations(id),
  total integer NOT NULL,
  address text NOT NULL,
  eta_minutes integer NOT NULL,
  placed_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id, placed_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES dishes(id),
  name text NOT NULL,
  unit_price integer NOT NULL,
  quantity integer NOT NULL,
  PRIMARY KEY (order_id, dish_id)
);

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  messages jsonb NOT NULL DEFAULT '[]',
  state jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_user ON conversations(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL,
  PRIMARY KEY (key, window_start)
);
`;
