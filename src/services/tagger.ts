import type { CompleteFn, GetApiKeyFn, ResolveModelFn } from "../types.js";
import type { ExtractedTag } from "../types.js";
import type { MessageRecord } from "../store/conversation-store.js";
import type { LcmConfig } from "../db/config.js";

const TAG_EXTRACTION_SYSTEM_PROMPT = `You are a tag extraction system for a conversation management system.
Your task is to analyze messages and extract relevant tags that describe the content.

Tags should be:
- Lowercase with hyphens (e.g., "error-handling", "api-call", "file-edit")
- Specific and meaningful
- Relevant to understanding the conversation

Extract up to 10 tags per message that best describe:
- What type of operation is happening (e.g., "debugging", "refactoring", "testing")
- What tools or technologies are involved (e.g., "git", "docker", "react")
- What the intent or outcome is (e.g., "bug-fix", "feature-request", "documentation")

Respond with a JSON array of tag strings.`;

export class TagExtractor {
  private complete: CompleteFn;
  private getApiKey: GetApiKeyFn;
  private resolveModel: ResolveModelFn;
  private config: LcmConfig;

  constructor(params: {
    complete: CompleteFn;
    getApiKey: GetApiKeyFn;
    resolveModel: ResolveModelFn;
    config: LcmConfig;
  }) {
    this.complete = params.complete;
    this.getApiKey = params.getApiKey;
    this.resolveModel = params.resolveModel;
    this.config = params.config;
  }

  async extractTags(messages: MessageRecord[]): Promise<Map<number, ExtractedTag[]>> {
    if (messages.length === 0) {
      return new Map();
    }

    const tagMap = new Map<number, ExtractedTag[]>();

    const messageTexts = messages
      .map((m) => `[Message ${m.messageId}] ${m.role}: ${m.content.slice(0, 500)}`)
      .join("\n\n");

    const prompt = `Extract tags from these conversation messages:\n\n${messageTexts}\n\nRespond with a JSON object mapping message IDs to their tags. Format: {"messageId": ["tag1", "tag2"], ...}`;

    try {
      const { provider, model } = this.resolveModel(this.config.summaryModel, this.config.summaryProvider);
      const apiKey = await this.getApiKey(provider, model);

      const result = await this.complete({
        provider,
        model,
        apiKey,
        messages: [
          { role: "system", content: TAG_EXTRACTION_SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        maxTokens: 2000,
        temperature: 0.3,
      });

      const content = result.content;
      let jsonText = "";
      for (const block of content) {
        if (block.type === "text" && block.text) {
          jsonText += block.text;
        }
      }

      const parsed = JSON.parse(jsonText);

      for (const [msgIdStr, tags] of Object.entries(parsed)) {
        const msgId = parseInt(msgIdStr, 10);
        if (isNaN(msgId) || !Array.isArray(tags)) continue;

        const extractedTags: ExtractedTag[] = tags
          .filter((t): t is string => typeof t === "string" && t.length > 0)
          .map((tagName) => ({
            tagName: tagName.toLowerCase().replace(/\s+/g, "-"),
            confidence: 0.8,
          }));

        tagMap.set(msgId, extractedTags);
      }
    } catch (err) {
      console.error("[lcm] TagExtractor: failed to extract tags:", err);
    }

    for (const msg of messages) {
      if (!tagMap.has(msg.messageId)) {
        tagMap.set(msg.messageId, []);
      }
    }

    return tagMap;
  }

  async extractTagsFromText(text: string): Promise<ExtractedTag[]> {
    const prompt = `Extract tags from this text:\n\n${text.slice(0, 2000)}\n\nRespond with a JSON array of tag strings.`;

    try {
      const { provider, model } = this.resolveModel(this.config.summaryModel, this.config.summaryProvider);
      const apiKey = await this.getApiKey(provider, model);

      const result = await this.complete({
        provider,
        model,
        apiKey,
        messages: [
          { role: "system", content: TAG_EXTRACTION_SYSTEM_PROMPT },
          { role: "user", content: prompt },
        ],
        maxTokens: 500,
        temperature: 0.3,
      });

      const content = result.content;
      let jsonText = "";
      for (const block of content) {
        if (block.type === "text" && block.text) {
          jsonText += block.text;
        }
      }

      const tags = JSON.parse(jsonText);
      return (tags as string[])
        .filter((t): t is string => typeof t === "string" && t.length > 0)
        .map((tagName) => ({
          tagName: tagName.toLowerCase().replace(/\s+/g, "-"),
          confidence: 0.8,
        }));
    } catch (err) {
      console.error("[lcm] TagExtractor: failed to extract tags from text:", err);
      return [];
    }
  }
}
