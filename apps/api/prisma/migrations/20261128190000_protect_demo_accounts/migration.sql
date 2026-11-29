ALTER TABLE "users" ADD COLUMN "is_demo" BOOLEAN NOT NULL DEFAULT false;

UPDATE "users"
SET "is_demo" = true
WHERE "deleted_at" IS NULL
  AND "email" IN (
    'guest@example.com', 'owner@example.com', 'admin@example.com',
    'ines@example.com', 'alex.morgan@example.com', 'amorgan@example.com', 'sam@example.com'
  );
