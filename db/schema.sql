-- Cloudflare D1 schema for Seed of Attention v15 Endless JEPA Leaderboard & .brain Sharing
-- Designed for 1,000+ DAU well within <= 10% of Cloudflare Free Tier (5M reads / 100K writes / 5GB)

CREATE TABLE IF NOT EXISTS leaderboard_runs (
  id TEXT PRIMARY KEY,
  board TEXT NOT NULL,            -- 'endless' or 'daily:YYYY-MM-DD'
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,         -- composite score: sectors*10000 + bosses*4000 + distance_m
  sectors INTEGER NOT NULL,
  distance_m INTEGER NOT NULL,
  bosses INTEGER NOT NULL,
  elapsed_sec REAL NOT NULL,
  seed INTEGER NOT NULL,
  train_steps INTEGER NOT NULL,
  player_transitions INTEGER NOT NULL,
  avg_plan_ms REAL NOT NULL,
  checksum TEXT NOT NULL,
  has_brain INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lb_board_score
  ON leaderboard_runs (board, score DESC, elapsed_sec ASC);

CREATE TABLE IF NOT EXISTS shared_brains (
  run_id TEXT PRIMARY KEY,
  board TEXT NOT NULL,
  checksum TEXT NOT NULL,
  data_gz BLOB NOT NULL,          -- gzip-compressed v2 q16 SEEDBRN1 (~280-290KB); auto-pruned to Top 20 per board & 14d daily expiry
  byte_len INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_brains_board
  ON shared_brains (board, created_at DESC);
