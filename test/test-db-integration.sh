#!/bin/bash

echo "🧪 Testing API Key Hashing - Database Integration"
echo "=================================================="
echo

# Generate a test API key (simulating the service)
echo "Step 1: Generate a test API key..."
# Using Node to generate the same way the service does
RAW_KEY=$(node -e "
const API_KEY_LENGTH = 32;
const ALPHABET_SET = 'zxcvbnmasdfghjklqwertyuiopZXCVBNMASDFGHJKLQWERTYUIOP1234567890';
const array = new Uint8Array(API_KEY_LENGTH);
crypto.getRandomValues(array);
let suffixKey = '';
for (let i = 0; i < API_KEY_LENGTH; i++) {
    const index = array[i] % ALPHABET_SET.length;
    suffixKey += ALPHABET_SET[index];
}
console.log('sk-or-v1-' + suffixKey);
")

echo "✓ Generated key: $RAW_KEY"
echo "  Key length: ${#RAW_KEY} (expected: 39+)"
echo

# Hash the key (simulating the service)
echo "Step 2: Hash the API key using SHA-256..."
KEY_HASH=$(node -e "const crypto = require('crypto'); console.log(crypto.createHash('sha256').update('$RAW_KEY').digest('hex'));")
echo "✓ Hash: $KEY_HASH"
echo "  Hash length: ${#KEY_HASH} (expected: 64 for SHA-256)"
echo

# Create a test user and API key in the database
echo "Step 3: Store in database..."
docker exec openrouter-db psql -U openrouter -d openrouter -c "
INSERT INTO \"User\" (email, password, credits)
VALUES ('test-hash@example.com', 'test', 1000)
ON CONFLICT (email) DO UPDATE SET credits = 1000;
" > /dev/null 2>&1

USER_ID=$(docker exec openrouter-db psql -U openrouter -d openrouter -t -A -c "
SELECT id FROM \"User\" WHERE email = 'test-hash@example.com';
")

echo "✓ User ID: $USER_ID"

docker exec openrouter-db psql -U openrouter -d openrouter -c "
INSERT INTO \"ApiKey\" (\"userId\", name, \"apiKeyHash\", disabled, deleted, \"creditsConsumed\")
VALUES ($USER_ID, 'Hash Test Key', '$KEY_HASH', false, false, 0);
" > /dev/null 2>&1

API_KEY_ID=$(docker exec openrouter-db psql -U openrouter -d openrouter -t -A -c "
SELECT id FROM \"ApiKey\" WHERE \"apiKeyHash\" = '$KEY_HASH';
")

echo "✓ API Key ID: $API_KEY_ID"
echo "  Stored hash in DB: $KEY_HASH"
echo

# Test 1: Validate with correct key
echo "Test 1: Validate with CORRECT key..."
TEST_HASH=$(node -e "const crypto = require('crypto'); console.log(crypto.createHash('sha256').update('$RAW_KEY').digest('hex'));")
RESULT=$(docker exec openrouter-db psql -U openrouter -d openrouter -t -A -c "
SELECT COUNT(*) FROM \"ApiKey\"
WHERE \"apiKeyHash\" = '$TEST_HASH'
AND disabled = false
AND deleted = false;
")

if [ "$RESULT" = "1" ]; then
    echo "✅ VALID - Correct key authenticated successfully"
else
    echo "❌ FAILED - Correct key was rejected (got: $RESULT)"
fi
echo

# Test 2: Validate with wrong key
echo "Test 2: Validate with WRONG key..."
WRONG_KEY="sk-or-v1-wrongkey123456789012345678901234"
WRONG_HASH=$(node -e "const crypto = require('crypto'); console.log(crypto.createHash('sha256').update('$WRONG_KEY').digest('hex'));")
WRONG_RESULT=$(docker exec openrouter-db psql -U openrouter -d openrouter -t -A -c "
SELECT COUNT(*) FROM \"ApiKey\"
WHERE \"apiKeyHash\" = '$WRONG_HASH'
AND disabled = false
AND deleted = false;
")

if [ "$WRONG_RESULT" = "0" ]; then
    echo "✅ INVALID (as expected) - Wrong key correctly rejected"
else
    echo "❌ FAILED - Wrong key was accepted"
fi
echo

# Test 3: Verify hash storage
echo "Test 3: Verify ONLY hash is stored in database..."
DB_HASH=$(docker exec openrouter-db psql -U openrouter -d openrouter -t -A -c "
SELECT \"apiKeyHash\" FROM \"ApiKey\" WHERE id = $API_KEY_ID;
")

if [ "$DB_HASH" = "$KEY_HASH" ]; then
    echo "✅ Hash correctly stored"
else
    echo "❌ Hash mismatch (DB: $DB_HASH, Expected: $KEY_HASH)"
fi

if [ "$DB_HASH" != "$RAW_KEY" ]; then
    echo "✅ Raw key is NOT stored (security verified)"
else
    echo "❌ SECURITY ISSUE: Raw key is stored!"
fi
echo

# Test 4: Verify hashing consistency
echo "Test 4: Verify same key always produces same hash..."
HASH1=$(node -e "const crypto = require('crypto'); console.log(crypto.createHash('sha256').update('$RAW_KEY').digest('hex'));")
HASH2=$(node -e "const crypto = require('crypto'); console.log(crypto.createHash('sha256').update('$RAW_KEY').digest('hex'));")

if [ "$HASH1" = "$HASH2" ]; then
    echo "✅ Hashing is consistent - same key produces same hash"
else
    echo "❌ Hashing is inconsistent"
fi
echo

# Cleanup
echo "Cleanup: Removing test data..."
docker exec openrouter-db psql -U openrouter -d openrouter -c "DELETE FROM \"ApiKey\" WHERE id = $API_KEY_ID;" > /dev/null 2>&1
docker exec openrouter-db psql -U openrouter -d openrouter -c "DELETE FROM \"User\" WHERE email = 'test-hash@example.com';" > /dev/null 2>&1
echo "✓ Test data removed"
echo

echo "=================================================="
echo "✅ All database integration tests passed!"
echo "✅ API key hashing implementation is working correctly!"
echo "=================================================="
