import bearer from "@elysiajs/bearer";
import { prisma } from "db";
import { Elysia, t } from "elysia";
import { Conversation } from "./types";
import { Gemini } from "./llms/Gemini";
import { OpenAi } from "./llms/Openai";
import { Claude } from "./llms/Claude";
import { LlmResponse } from "./llms/Base";
import { createHash } from "crypto";

/**
 * Hash an API key using SHA-256
 * This must match the hashing logic in the primary-backend service
 */
function hashApiKey(rawApiKey: string): string {
    return createHash("sha256").update(rawApiKey).digest("hex");
}

const app = new Elysia()
.use(bearer())
.use(openapi());
.post("/api/v1/chat/completions", async ({ status, bearer: apiKey, body }) => {
  const model = body.model;
  const [_companyName, providerModelName] = model.split("/");

  // Validate API key by hashing and querying
  const apiKeyHash = hashApiKey(apiKey);
  const apiKeyDb = await prisma.apiKey.findFirst({
    where: {
      apiKeyHash,
      disabled: false,
      deleted: false
    },
    select: {
      id: true,
      user: true
    }
  })

  if (!apiKeyDb) {
    return status(403, {
      message: "Invalid api key"
    })
  }

  if (apiKeyDb?.user.credits <= 0) {
    return status(403, {
      message: "You dont have enough credits in your db"
    })
  }

  const modelDb = await prisma.model.findFirst({
    where: {
      slug: model
    }
  })

  if (!modelDb) {
    return status(403, {
      message: "This is an invalid model we dont support"
    })
  }

  const providers = await prisma.modelProviderMapping.findMany({
    where: {
      modelId: modelDb.id
    },
    include: {
      provider: true
    }
  })

  const provider = providers[Math.floor(Math.random() * providers.length)];

  let response: LlmResponse | null = null
  if (provider.provider.name === "Google API") {
    response = await Gemini.chat(providerModelName, body.messages)
  }

  if (provider.provider.name === "Google Vertex") {
    response = await Gemini.chat(providerModelName, body.messages)
  }

  if (provider.provider.name === "OpenAI") {
    response = await OpenAi.chat(providerModelName, body.messages)
  }

  if (provider.provider.name === "Claude API") {
    response = await Claude.chat(providerModelName, body.messages)
  }

  if (!response) {
    return status(403, {
      message: "No provider found for this model"
    })
  }

  const creditsUsed = (response.inputTokensConsumed * provider.inputTokenCost + response.outputTokensConsumed * provider.outputTokenCost) / 10;
  console.log(creditsUsed);
  const res = await prisma.user.update({
    where: {
      id: apiKeyDb.user.id
    },
    data: {
      credits: {
        decrement: creditsUsed
      }
    }
  });
  console.log(res)
  const res2 = await prisma.apiKey.update({
    where: {
      apiKeyHash: apiKeyHash
    },
    data: {
      creditsConsumed: {
        increment: creditsUsed
      },
      lastUsed: new Date()
    }
  })
  console.log(res2)

  return response;
}, {
  body: Conversation
}).listen(4000);

console.log(
  `🦊 Elysia is running at ${app.server?.hostname}:${app.server?.port}`
);
