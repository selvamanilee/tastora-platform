-- Area search looks at the name, district and state together, which this index cannot serve.
DROP INDEX IF EXISTS "places_name_idx";
