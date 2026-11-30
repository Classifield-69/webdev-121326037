-- 002: клубове и членства (много-към-много users ↔ clubs с роля в клуба).
-- Клубовете идват от seed; първия организатор назначава авторът със скрипт (вариант A). Администратор няма.

CREATE TABLE clubs (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        text NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE club_memberships (
  user_id   integer NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  club_id   integer NOT NULL REFERENCES clubs (id) ON DELETE CASCADE,
  role      text NOT NULL DEFAULT 'member' CHECK (role IN ('organizer', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, club_id)             -- един човек влиза в клуба веднъж
);

-- PK започва с user_id; за „членовете на клуб X“ трябва индекс по club_id.
CREATE INDEX club_memberships_club_id_idx ON club_memberships (club_id);
