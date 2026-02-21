import { prisma } from "db"
import { createHash } from "crypto"

const API_KEY_LENGTH = 32;
const ALPHABET_SET = "zxcvbnmasdfghjklqwertyuiopZXCVBNMASDFGHJKLQWERTYUIOP1234567890";

/**
 * Hash an API key using SHA-256
 * @param rawApiKey - The raw API key to hash
 * @returns The hex-encoded SHA-256 hash
 */
function hashApiKey(rawApiKey: string): string {
    return createHash("sha256").update(rawApiKey).digest("hex");
}

/**
 * Generate a cryptographically random API key
 * @returns A random 32-byte API key with prefix
 */
function generateRandomApiKey(): string {
    const array = new Uint8Array(API_KEY_LENGTH);
    crypto.getRandomValues(array);

    let suffixKey = "";
    for (let i = 0; i < API_KEY_LENGTH; i++) {
        const index = array[i] % ALPHABET_SET.length;
        suffixKey += ALPHABET_SET[index];
    }
    return `sk-or-v1-${suffixKey}`;
}

export abstract class ApiKeyService {

    /**
     * Create a new API key for a user
     * Generates a random 32-byte key, hashes it, and stores only the hash
     * The raw key is returned once and cannot be retrieved again
     */
    static async createApiKey(name: string, userId: number): Promise<{
        id: string,
        apiKey: string
    }> {
        const rawApiKey = generateRandomApiKey();
        const apiKeyHash = hashApiKey(rawApiKey);

        const apiKeyDb = await prisma.apiKey.create({
            data: {
                name,
                apiKeyHash,
                userId
            }
        })

        return {
            id: apiKeyDb.id.toString(),
            apiKey: rawApiKey  // Return raw key only once
        }
    }

    /**
     * Validate an API key by hashing it and checking against stored hashes
     * @param rawApiKey - The raw API key from the request header
     * @returns The API key record if valid, null otherwise
     */
    static async validateApiKey(rawApiKey: string): Promise<{
        id: number;
        userId: number;
        name: string;
        disabled: boolean;
        deleted: boolean;
        lastUsed: Date | null;
        creditsConsumed: number;
        user: {
            id: number;
            email: string;
            password: string;
            credits: number;
        };
    } | null> {
        const apiKeyHash = hashApiKey(rawApiKey);

        return await prisma.apiKey.findFirst({
            where: {
                apiKeyHash,
                disabled: false,
                deleted: false
            },
            select: {
                id: true,
                userId: true,
                name: true,
                disabled: true,
                deleted: true,
                lastUsed: true,
                creditsConsumed: true,
                user: true
            }
        });
    }

    /**
     * Update API key credits consumed and last used timestamp
     * @param apiKeyHash - The hash of the API key
     * @param creditsUsed - The number of credits to add
     */
    static async updateApiKeyUsage(apiKeyHash: string, creditsUsed: number) {
        await prisma.apiKey.update({
            where: {
                apiKeyHash
            },
            data: {
                creditsConsumed: {
                    increment: creditsUsed
                },
                lastUsed: new Date()
            }
        });
    }

    static async getApiKeys(userId: number) {
        const apiKeys = await prisma.apiKey.findMany({
            where: {
                userId: userId,
                deleted: false
            }
        })

        return apiKeys.map(apiKey => ({
            id: apiKey.id.toString(),
            // Note: We no longer return the API key hash or raw key
            // Users only see the ID and name
            name: apiKey.name,
            credisConsumed: apiKey.creditsConsumed,
            lastUsed: apiKey.lastUsed,
            disabled: apiKey.disabled
        }))
    }

    static async updateApiKeyDisabled(apiKeyId: number, userId: number, disabled: boolean) {
        await prisma.apiKey.update({
            where: {
                id: apiKeyId,
                userId
            },
            data: {
                disabled
            }
        })
    }

    static async delete(id: number, userId: number) {
        await prisma.apiKey.update({
            where: {
                id,
                userId
            },
            data: {
                deleted: true
            }
        })
    }
}