CREATE TABLE players (token TEXT PRIMARY KEY, name TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE gusts (
  id INTEGER PRIMARY KEY,
  flight INTEGER NOT NULL,
  step INTEGER NOT NULL,
  at INTEGER NOT NULL,
  deadline INTEGER NOT NULL,
  height REAL NOT NULL,
  player TEXT NOT NULL,
  name TEXT NOT NULL,
  request_id TEXT NOT NULL,
  UNIQUE(player, request_id),
  UNIQUE(flight, step)
);
--> statement-breakpoint
CREATE TABLE flights (
  flight INTEGER PRIMARY KEY,
  started INTEGER NOT NULL,
  at INTEGER NOT NULL,
  deadline INTEGER NOT NULL,
  height REAL NOT NULL,
  steps INTEGER NOT NULL,
  last_player TEXT NOT NULL,
  last_name TEXT NOT NULL,
  last_id INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER track_gust AFTER INSERT ON gusts BEGIN
  INSERT INTO flights(flight, started, at, deadline, height, steps, last_player, last_name, last_id)
  VALUES(NEW.flight, NEW.at, NEW.at, NEW.deadline, NEW.height, NEW.step, NEW.player, NEW.name, NEW.id)
  ON CONFLICT(flight) DO UPDATE SET at=NEW.at, deadline=NEW.deadline, height=NEW.height,
  steps=NEW.step, last_player=NEW.player, last_name=NEW.name, last_id=NEW.id;
END;
