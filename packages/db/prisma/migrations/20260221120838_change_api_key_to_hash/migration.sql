-- AlterTable: Rename apiKey column to apiKeyHash
ALTER TABLE "ApiKey" RENAME COLUMN "apiKey" TO "apiKeyHash";

-- IMPORTANT: After running this migration, all existing plain-text API keys will be invalid.
-- Users will need to create new API keys through the dashboard.
-- The new keys will be hashed using SHA-256 before being stored.
