-- 003: тагове, събития, връзка събитие ↔ таг.
-- Тук не се проверява: „не повече записвания от capacity“, „не в миналото“, „създава само организатор“ —
-- CHECK не вижда други редове и не може да ползва now(); това са правила в сервиза (Фаза 3).

CREATE TABLE tags (
  id   integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Затворен списък от seed; draftService (Фаза 5) проверява таговете от модела срещу него.
  name text NOT NULL UNIQUE CHECK (name = lower(btrim(name)) AND char_length(name) BETWEEN 1 AND 30)
);

CREATE TABLE events (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  club_id     integer NOT NULL REFERENCES clubs (id) ON DELETE CASCADE,
  -- RESTRICT: организатор със събития не може да изчезне тихо заедно с авторството им.
  created_by  integer NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  title       text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  summary     text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 280),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 5000),
  starts_at   timestamptz NOT NULL,
  place       text NOT NULL CHECK (char_length(btrim(place)) BETWEEN 1 AND 200),
  capacity    integer NOT NULL CHECK (capacity BETWEEN 1 AND 1000),   -- AC-12
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()                      -- сервизът го обновява при редакция
);

CREATE INDEX events_starts_at_idx ON events (starts_at);                  -- предстоящи от всички клубове (AC-2)
CREATE INDEX events_club_id_starts_at_idx ON events (club_id, starts_at); -- филтър по клуб

CREATE TABLE event_tags (
  event_id integer NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  tag_id   integer NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, tag_id)
);

CREATE INDEX event_tags_tag_id_idx ON event_tags (tag_id);
