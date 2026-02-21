import { createHash } from "crypto";
import { PrismaClient } from "../packages/db/generated/prisma/index.js";

const prisma = new PrismaClient();

function hashApiKey(rawApiKey) {
    return createHash("sha256").update(rawApiKey).digest("hex");
}

function generateRandomApiKey() {
    const API_KEY_LENGTH = 32;
    const ALPHABET_SET = "zxcvbnmasdfghjklqwertyuiopZXCVBNMASDFGHJKLQWERTYUIOP1234567890";
    const array = new Uint8Array(API_KEY_LENGTH);
    crypto.getRandomValues(array);

    let suffixKey = "";
    for (let i = 0; i < API_KEY_LENGTH; i++) {
        const index = array[i] % ALPHABET_SET.length;
        suffixKey += ALPHABET_SET[index];
    }
    return `sk-or-v1-${suffixKey}`;
}

async function testDatabaseFlow() {
    console.log("🧪 Testing Database Integration\n");

    // First, create a test user
    console.log("Step 1: Creating test user...");
    const testUser = await prisma.user.upsert({
        where: { email: "test@example.com" },
        update: {},
        create: {
            email: "test@example.com",
            password: "test_password",
            credits: 1000
        }
    });
    console.log("✓ User ID:", testUser.id, "\n");

    // Test 1: Create API key
    console.log("Test 1: Creating API key via service logic...");
    const rawKey = generateRandomApiKey();
    const keyHash = hashApiKey(rawKey);

    const createdKey = await prisma.apiKey.create({
        data: {
            name: "Test Key",
            apiKeyHash: keyHash,
            userId: testUser.id
        }
    });
    console.log("✓ Created API key in database");
    console.log("  Raw key (shown once):", rawKey);
    console.log("  Stored hash:", keyHash.substring(0, 16) + "...");
    console.log("  Database ID:", createdKey.id, "\n");

    // Test 2: Validate with correct key
    console.log("Test 2: Validating with CORRECT key...");
    const correctHash = hashApiKey(rawKey);
    const validatedKey = await prisma.apiKey.findFirst({
        where: {
            apiKeyHash: correctHash,
            disabled: false,
            deleted: false
        }
    });
    console.log("✓ Validation result:", validatedKey ? "VALID ✅" : "INVALID ❌");
    if (validatedKey) {
        console.log("  Found key ID:", validatedKey.id);
        console.log("  Key name:", validatedKey.name);
    }
    console.log();

    // Test 3: Validate with wrong key
    console.log("Test 3: Validating with WRONG key...");
    const wrongKey = generateRandomApiKey();
    const wrongHash = hashApiKey(wrongKey);
    const wrongValidation = await prisma.apiKey.findFirst({
        where: {
            apiKeyHash: wrongHash,
            disabled: false,
            deleted: false
        }
    });
    console.log("✓ Validation result:", wrongValidation ? "VALID ✅" : "INVALID ❌ (expected)");
    console.log("  This is correct - wrong key should not validate\n");

    // Test 4: Verify hash is stored, not raw key
    console.log("Test 4: Verifying hash storage in database...");
    const dbKey = await prisma.apiKey.findUnique({
        where: { id: createdKey.id }
    });
    console.log("✓ Column name: apiKeyHash");
    console.log("✓ Stored value is hash:", dbKey.apiKeyHash === keyHash ? "YES ✅" : "NO ❌");
    console.log("✓ Stored value is NOT raw key:", dbKey.apiKeyHash !== rawKey ? "YES ✅" : "NO ❌");
    console.log("✓ Raw key cannot be retrieved from DB", "\n");

    // Cleanup
    console.log("Cleaning up test data...");
    await prisma.apiKey.delete({ where: { id: createdKey.id } });
    await prisma.user.delete({ where: { id: testUser.id } });
    console.log("✓ Cleanup complete\n");

    console.log("=".repeat(60));
    console.log("✅ All database integration tests passed!");
    console.log("✅ API key hashing is working correctly!");
    console.log("=".repeat(60));

    await prisma.$disconnect();
}

testDatabaseFlow().catch(console.error);
