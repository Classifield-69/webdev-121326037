-- 004: записвания — много-към-много users ↔ events (изискване на темата).
-- PK пази „веднъж на събитие“ (AC-8). Капацитетът се пази в сервиза с SELECT … FOR UPDATE (Фаза 3).
-- Свободни места = capacity − броя редове тук; не се пазят отделно, за да не се разминат.

CREATE TABLE registrations (
  user_id    integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id   integer NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);

CREATE INDEX registrations_event_id_idx ON registrations (event_id);   -- броене на заетите места
