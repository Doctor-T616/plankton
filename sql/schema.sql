PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS species (
  species_id TEXT PRIMARY KEY,
  scientific_name TEXT NOT NULL,
  chinese_name TEXT,
  major_group TEXT,
  taxonomic_rank TEXT,
  diagnostic_features TEXT,
  habitat_notes TEXT,
  similar_taxa TEXT,
  reference_sources TEXT,
  external_ids TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS observations (
  observation_id TEXT PRIMARY KEY,
  image_path TEXT NOT NULL,
  sample_id TEXT,
  species_id TEXT,
  confidence TEXT,
  magnification TEXT,
  location TEXT,
  collection_date TEXT,
  observer TEXT,
  preparation TEXT,
  features_seen TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (species_id) REFERENCES species(species_id)
);

CREATE VIRTUAL TABLE IF NOT EXISTS species_fts USING fts5(
  species_id UNINDEXED,
  scientific_name,
  chinese_name,
  major_group,
  diagnostic_features,
  habitat_notes,
  similar_taxa,
  notes
);
