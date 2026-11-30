-- 001: потребители, Google идентичности, сесии.
-- Роля няма в users: ролите са по клуб (club_memberships, миграция 002). Администратор няма (SPEC, AC-14).

CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Един човек = един ред. Сервизът нормализира (lower + trim), базата го проверява.
  email         text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  -- scrypt хеш (Фаза 4). NULL за акаунт, създаден само през Google.
  password_hash text,
  display_name  text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 100),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE identities (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider   text NOT NULL CHECK (provider IN ('google')),
  subject    text NOT NULL,                  -- "sub" от Google ID token
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, subject),                -- една Google идентичност → един акаунт (AC-5)
  UNIQUE (user_id, provider)                 -- акаунтът има най-много една Google идентичност
);

CREATE TABLE sessions (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- SHA-256 на токена в hex. Самият токен е само в бисквитката sid / в MCP_TOKEN.
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at)
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);
