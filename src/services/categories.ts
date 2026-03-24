import type { CompleteFn, GetApiKeyFn, ResolveModelFn } from "../types.js";
import type { Category, CategoryTag, MessageTag, ExtractedTag } from "../types.js";
import type { CategoryStore } from "../store/category-store.js";
import type { SummaryStore } from "../store/summary-store.js";
import type { LcmConfig } from "../db/config.js";

const CATEGORY_SUGGESTION_SYSTEM_PROMPT = `You are a category suggestion system for a conversation management system.
Your task is to suggest useful categories based on extracted tags.

Categories should be:
- Broad groupings that make sense for organizing conversation context
- Named with lowercase-with-hyphens (e.g., "debugging", "api-development", "file-operations")
- Include a brief description

A category is a group of related tags that represent a logical unit of context.`;

export class CategoryManager {
  private categoryStore: CategoryStore;
  private summaryStore: SummaryStore;
  private complete: CompleteFn;
  private getApiKey: GetApiKeyFn;
  private resolveModel: ResolveModelFn;
  private config: LcmConfig;

  constructor(params: {
    categoryStore: CategoryStore;
    summaryStore: SummaryStore;
    complete: CompleteFn;
    getApiKey: GetApiKeyFn;
    resolveModel: ResolveModelFn;
    config: LcmConfig;
  }) {
    this.categoryStore = params.categoryStore;
    this.summaryStore = params.summaryStore;
    this.complete = params.complete;
    this.getApiKey = params.getApiKey;
    this.resolveModel = params.resolveModel;
    this.config = params.config;
  }

  createCategory(input: {
    name: string;
    description?: string;
    tags?: string[];
    conversationId?: number | null;
  }): Category {
    return this.categoryStore.withTransaction(() => {
      const category = this.categoryStore.createCategory({
        name: input.name,
        description: input.description,
        conversationId: input.conversationId,
      });

      if (input.tags) {
        for (const tag of input.tags) {
          this.categoryStore.addTagToCategory(category.categoryId, tag, 1.0);
        }
      }

      return category;
    });
  }

  getCategory(categoryId: number): Category | null {
    return this.categoryStore.getCategoryById(categoryId);
  }

  listCategories(conversationId?: number | null): Category[] {
    return this.categoryStore.getCategories(conversationId);
  }

  updateCategory(
    categoryId: number,
    input: {
      name?: string;
      description?: string | null;
    },
  ): Category | null {
    return this.categoryStore.updateCategory(categoryId, input);
  }

  deleteCategory(categoryId: number): void {
    this.categoryStore.deleteCategory(categoryId);
  }

  addTagToCategory(categoryId: number, tagName: string, weight?: number): void {
    this.categoryStore.addTagToCategory(categoryId, tagName, weight ?? 1.0);
  }

  removeTagFromCategory(categoryId: number, tagName: string): void {
    this.categoryStore.removeTagFromCategory(categoryId, tagName);
  }

  getCategoryTags(categoryId: number): CategoryTag[] {
    return this.categoryStore.getCategoryTags(categoryId);
  }

  getMatchingCategoriesForTags(tagNames: string[], conversationId?: number | null): Category[] {
    return this.categoryStore.getMatchingCategoriesForTags(tagNames, conversationId);
  }

  tagMessage(messageId: number, tagName: string, confidence?: number): void {
    this.categoryStore.addMessageTag(messageId, tagName, confidence ?? 1.0);
  }

  untagMessage(messageId: number, tagName: string): void {
    this.categoryStore.removeMessageTag(messageId, tagName);
  }

  getMessageTags(messageId: number): MessageTag[] {
    return this.categoryStore.getMessageTags(messageId);
  }

  getConversationTags(conversationId: number, minConfidence?: number): Map<string, number[]> {
    return this.categoryStore.getTagsByConversation(conversationId, minConfidence ?? 0.0);
  }

  async suggestCategoriesFromTags(
    tags: string[],
    conversationId?: number | null,
  ): Promise<Category[]> {
    if (tags.length === 0) {
      return [];
    }

    const existingCategories = this.categoryStore.getCategories(conversationId);
    const existingTagSet = new Set<string>();
    for (const cat of existingCategories) {
      const catTags = this.categoryStore.getCategoryTags(cat.categoryId);
      for (const t of catTags) {
        existingTagSet.add(t.tagName);
      }
    }

    const newTags = tags.filter((t) => !existingTagSet.has(t));
    if (newTags.length === 0) {
      return [];
    }

    const prompt = `Based on these tags from a conversation: ${newTags.join(", ")}
Suggest 2-4 new categories that would be useful for organizing these tags.
Each category should have:
- A name (lowercase with hyphens)
- A brief description
- The tags that belong to this category

Respond with a JSON array of objects with format: [{"name": "category-name", "description": "...", "tags": ["tag1", "tag2"]}]`;

    try {
      const { provider, model } = this.resolveModel(this.config.summaryModel, this.config.summaryProvider);
      const apiKey = await this.getApiKey(provider, model);

      const result = await this.complete({
        provider,
        model,
        apiKey,
        messages: [
          { role: "system", content: CATEGORY_SUGGESTION_SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        maxTokens: 1000,
        temperature: 0.5,
      });

      const content = result.content;
      let jsonText = "";
      for (const block of content) {
        if (block.type === "text" && block.text) {
          jsonText += block.text;
        }
      }

      const suggestions = JSON.parse(jsonText);
      const createdCategories: Category[] = [];

      for (const suggestion of suggestions) {
        if (!suggestion.name || !Array.isArray(suggestion.tags)) continue;

        const category = this.categoryStore.getOrCreateCategory({
          name: suggestion.name.toLowerCase().replace(/\s+/g, "-"),
          description: suggestion.description,
          conversationId,
        });

        for (const tag of suggestion.tags) {
          this.categoryStore.addTagToCategory(category.categoryId, tag.toLowerCase().replace(/\s+/g, "-"), 1.0);
        }

        createdCategories.push(category);
      }

      return createdCategories;
    } catch (err) {
      console.error("[lcm] CategoryManager: failed to suggest categories:", err);
      return [];
    }
  }

  async processAndTagMessages(
    messageIds: number[],
    conversationId: number,
    tagExtractor: (messageIds: number[]) => Promise<Map<number, ExtractedTag[]>>,
  ): Promise<void> {
    if (messageIds.length === 0) return;

    const tagsByMessageId = await tagExtractor(messageIds);

    this.categoryStore.withTransaction(() => {
      for (const [messageId, tags] of tagsByMessageId) {
        for (const tag of tags) {
          this.categoryStore.addMessageTag(messageId, tag.tagName, tag.confidence);
        }
      }
    });
  }
}
