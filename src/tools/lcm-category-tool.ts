import { Type } from "@sinclair/typebox";
import type { LcmContextEngine } from "../engine.js";
import type { Category, CategoryTag } from "../types.js";
import type { LcmDependencies } from "../types.js";
import type { AnyAgentTool } from "./common.js";
import { jsonResult } from "./common.js";
import { getLcmConnection } from "../db/connection.js";
import { CategoryStore } from "../store/category-store.js";
import { SummaryStore } from "../store/summary-store.js";

const LcmListCategoriesSchema = Type.Object({
  conversationId: Type.Optional(
    Type.Number({
      description: "Filter categories by conversation ID. If omitted, lists all global categories.",
    }),
  ),
});

const LcmCreateCategorySchema = Type.Object({
  name: Type.String({
    description: "Name of the category (lowercase with hyphens)",
  }),
  description: Type.Optional(
    Type.String({
      description: "Optional description of the category",
    }),
  ),
  tags: Type.Optional(
    Type.Array(
      Type.String({
        description: "Tags associated with this category",
      }),
    ),
  ),
  conversationId: Type.Optional(
    Type.Number({
      description: "Conversation-specific category (null for global)",
    }),
  ),
});

const LcmGetCategoryContextSchema = Type.Object({
  categoryId: Type.Number({
    description: "The category ID to get context for",
  }),
  tokenBudget: Type.Optional(
    Type.Number({
      description: "Token budget for context assembly (default: 128000)",
      minimum: 1,
    }),
  ),
});

const LcmTagMessageSchema = Type.Object({
  messageId: Type.Number({
    description: "The message ID to tag",
  }),
  tagName: Type.String({
    description: "The tag name to add",
  }),
  confidence: Type.Optional(
    Type.Number({
      description: "Confidence score (0-1, default: 1.0)",
      minimum: 0,
      maximum: 1,
    }),
  ),
});

export function createLcmListCategoriesTool(input: {
  deps: LcmDependencies;
  lcm: LcmContextEngine;
  sessionId?: string;
}): AnyAgentTool {
  return {
    name: "lcm_list_categories",
    label: "LCM List Categories",
    description:
      "List all categories in the LCM system. " +
      "Categories are groups of tags that organize conversation context " +
      "similar to a mind map structure.",
    parameters: LcmListCategoriesSchema,
    async execute(_toolCallId, params) {
      const p = params as Record<string, unknown>;
      const conversationId = p.conversationId as number | undefined;
      const config = input.deps.config;
      const db = getLcmConnection(config.databasePath);
      const categoryStore = new CategoryStore(db);

      const categories = categoryStore.getCategories(conversationId);
      const result: Array<{
        categoryId: number;
        name: string;
        description: string | null;
        tags: string[];
      }> = [];

      for (const cat of categories) {
        const tags = categoryStore.getCategoryTags(cat.categoryId);
        result.push({
          categoryId: cat.categoryId,
          name: cat.name,
          description: cat.description,
          tags: tags.map((t) => t.tagName),
        });
      }

      return jsonResult({ categories: result });
    },
  };
}

export function createLcmCreateCategoryTool(input: {
  deps: LcmDependencies;
  lcm: LcmContextEngine;
  sessionId?: string;
}): AnyAgentTool {
  return {
    name: "lcm_create_category",
    label: "LCM Create Category",
    description:
      "Create a new category in the LCM system. " +
      "Categories group related tags together for organizing conversation context.",
    parameters: LcmCreateCategorySchema,
    async execute(_toolCallId, params) {
      const p = params as Record<string, unknown>;
      const name = (p.name as string).trim().toLowerCase().replace(/\s+/g, "-");
      const description = p.description as string | undefined;
      const tags = p.tags as string[] | undefined;
      const conversationId = p.conversationId as number | undefined;

      const config = input.deps.config;
      const db = getLcmConnection(config.databasePath);
      const categoryStore = new CategoryStore(db);

      const category = categoryStore.withTransaction(() => {
        const cat = categoryStore.createCategory({
          name,
          description,
          conversationId,
        });
        if (tags) {
          for (const tag of tags) {
            categoryStore.addTagToCategory(cat.categoryId, tag.toLowerCase().replace(/\s+/g, "-"), 1.0);
          }
        }
        return cat;
      });

      const createdTags = categoryStore.getCategoryTags(category.categoryId);

      return jsonResult({
        category: {
          categoryId: category.categoryId,
          name: category.name,
          description: category.description,
          tags: createdTags.map((t) => t.tagName),
        },
      });
    },
  };
}

export function createLcmGetCategoryContextTool(input: {
  deps: LcmDependencies;
  lcm: LcmContextEngine;
  sessionId?: string;
}): AnyAgentTool {
  return {
    name: "lcm_category_context",
    label: "LCM Category Context",
    description:
      "Get assembled context for a specific category. " +
      "This retrieves messages and summaries filtered to a specific category " +
      "for focused context retrieval (like a mind map branch).",
    parameters: LcmGetCategoryContextSchema,
    async execute(_toolCallId, params) {
      const p = params as Record<string, unknown>;
      const categoryId = p.categoryId as number;
      const tokenBudget = typeof p.tokenBudget === "number" ? Math.floor(p.tokenBudget) : 128_000;

      const config = input.deps.config;
      const db = getLcmConnection(config.databasePath);
      const categoryStore = new CategoryStore(db);

      const category = categoryStore.getCategoryById(categoryId);
      if (!category) {
        return jsonResult({ error: "Category not found" });
      }

      const sessionId = input.sessionId;
      if (!sessionId) {
        return jsonResult({ error: "No session ID available" });
      }

      const result = await input.lcm.assemble({
        sessionId,
        messages: [],
        tokenBudget,
        categoryId,
      });

      const tags = categoryStore.getCategoryTags(categoryId);

      return jsonResult({
        category: {
          categoryId: category.categoryId,
          name: category.name,
          description: category.description,
          tags: tags.map((t) => t.tagName),
        },
        context: {
          messageCount: result.messages.length,
          estimatedTokens: result.estimatedTokens,
          messages: result.messages,
        },
      });
    },
  };
}

export function createLcmTagMessageTool(input: {
  deps: LcmDependencies;
  lcm: LcmContextEngine;
  sessionId?: string;
}): AnyAgentTool {
  return {
    name: "lcm_tag_message",
    label: "LCM Tag Message",
    description: "Add a tag to a specific message for categorization.",
    parameters: LcmTagMessageSchema,
    async execute(_toolCallId, params) {
      const p = params as Record<string, unknown>;
      const messageId = p.messageId as number;
      const tagName = (p.tagName as string).trim().toLowerCase().replace(/\s+/g, "-");
      const confidence = typeof p.confidence === "number" ? p.confidence : 1.0;

      const config = input.deps.config;
      const db = getLcmConnection(config.databasePath);
      const categoryStore = new CategoryStore(db);

      categoryStore.addMessageTag(messageId, tagName, confidence);

      return jsonResult({
        success: true,
        messageId,
        tagName,
        confidence,
      });
    },
  };
}

export function createLcmSuggestCategoriesTool(input: {
  deps: LcmDependencies;
  lcm: LcmContextEngine;
  sessionId?: string;
}): AnyAgentTool {
  const LcmSuggestCategoriesSchema = Type.Object({
    conversationId: Type.Optional(
      Type.Number({
        description: "Conversation ID to get tags from (uses current session if omitted)",
      }),
    ),
    minConfidence: Type.Optional(
      Type.Number({
        description: "Minimum tag confidence to consider (default: 0.5)",
        minimum: 0,
        maximum: 1,
      }),
    ),
  });

  return {
    name: "lcm_suggest_categories",
    label: "LCM Suggest Categories",
    description:
      "Suggest new categories based on existing tags in the conversation. " +
      "Uses AI to analyze tags and suggest useful category groupings.",
    parameters: LcmSuggestCategoriesSchema,
    async execute(_toolCallId, params) {
      const p = params as Record<string, unknown>;
      const conversationId = p.conversationId as number | undefined;
      const minConfidence = typeof p.minConfidence === "number" ? p.minConfidence : 0.5;

      const config = input.deps.config;
      const db = getLcmConnection(config.databasePath);
      const categoryStore = new CategoryStore(db);

      let convId = conversationId;
      if (!convId && input.sessionId) {
        const conversationStore = new (await import("../store/conversation-store.js")).ConversationStore(db);
        const conversation = await conversationStore.getConversationBySessionId(input.sessionId);
        convId = conversation?.conversationId;
      }

      if (!convId) {
        return jsonResult({ error: "No conversation ID available" });
      }

      const tagsByName = categoryStore.getTagsByConversation(convId, minConfidence);
      const tagNames = Array.from(tagsByName.keys());

      if (tagNames.length === 0) {
        return jsonResult({
          suggestions: [],
          message: "No tags found in conversation. Tag some messages first using lcm_tag_message.",
        });
      }

      return jsonResult({
        existingTags: tagNames,
        message: "Category suggestion requires AI integration - use the CategoryManager service for LLM-based suggestions",
      });
    },
  };
}
