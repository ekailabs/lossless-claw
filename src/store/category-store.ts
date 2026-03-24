import type { DatabaseSync } from "node:sqlite";
import type { Category, CategoryTag, MessageTag } from "../types.js";

export class CategoryStore {
  constructor(private readonly db: DatabaseSync) {}

  createCategory(input: {
    name: string;
    description?: string;
    conversationId?: number | null;
  }): Category {
    const stmt = this.db.prepare(`
      INSERT INTO categories (name, description, conversation_id)
      VALUES (?, ?, ?)
    `);
    const result = stmt.run(input.name, input.description ?? null, input.conversationId ?? null);
    return this.getCategoryById(Number(result.lastInsertRowid))!;
  }

  getCategoryById(categoryId: number): Category | null {
    const stmt = this.db.prepare(`
      SELECT category_id, name, description, conversation_id, created_at, deleted_at
      FROM categories
      WHERE category_id = ? AND deleted_at IS NULL
    `);
    const row = stmt.get(categoryId) as {
      category_id: number;
      name: string;
      description: string | null;
      conversation_id: number | null;
      created_at: string;
      deleted_at: string | null;
    } | undefined;
    if (!row) return null;
    return {
      categoryId: row.category_id,
      name: row.name,
      description: row.description,
      conversationId: row.conversation_id,
      createdAt: new Date(row.created_at),
      deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
    };
  }

  getCategoryByName(name: string, conversationId?: number | null): Category | null {
    let sql = `
      SELECT category_id, name, description, conversation_id, created_at, deleted_at
      FROM categories
      WHERE name = ? AND deleted_at IS NULL
    `;
    const params: (string | number | null)[] = [name];
    if (conversationId !== undefined) {
      sql += ` AND (conversation_id = ? OR conversation_id IS NULL)`;
      params.push(conversationId ?? null);
    }
    sql += ` LIMIT 1`;
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...params) as {
      category_id: number;
      name: string;
      description: string | null;
      conversation_id: number | null;
      created_at: string;
      deleted_at: string | null;
    } | undefined;
    if (!row) return null;
    return {
      categoryId: row.category_id,
      name: row.name,
      description: row.description,
      conversationId: row.conversation_id,
      createdAt: new Date(row.created_at),
      deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
    };
  }

  getCategories(conversationId?: number | null): Category[] {
    let sql = `
      SELECT category_id, name, description, conversation_id, created_at, deleted_at
      FROM categories
      WHERE deleted_at IS NULL
    `;
    const params: (number | null)[] = [];
    if (conversationId !== undefined) {
      sql += ` AND (conversation_id = ? OR conversation_id IS NULL)`;
      params.push(conversationId ?? null);
    }
    sql += ` ORDER BY name ASC`;
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as Array<{
      category_id: number;
      name: string;
      description: string | null;
      conversation_id: number | null;
      created_at: string;
      deleted_at: string | null;
    }>;
    return rows.map((row) => ({
      categoryId: row.category_id,
      name: row.name,
      description: row.description,
      conversationId: row.conversation_id,
      createdAt: new Date(row.created_at),
      deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
    }));
  }

  updateCategory(categoryId: number, input: {
    name?: string;
    description?: string | null;
  }): Category | null {
    const sets: string[] = [];
    const params: (string | number | null)[] = [];
    if (input.name !== undefined) {
      sets.push(`name = ?`);
      params.push(input.name);
    }
    if (input.description !== undefined) {
      sets.push(`description = ?`);
      params.push(input.description);
    }
    if (sets.length === 0) {
      return this.getCategoryById(categoryId);
    }
    params.push(categoryId);
    const stmt = this.db.prepare(`
      UPDATE categories SET ${sets.join(", ")} WHERE category_id = ? AND deleted_at IS NULL
    `);
    stmt.run(...params);
    return this.getCategoryById(categoryId);
  }

  deleteCategory(categoryId: number): void {
    const stmt = this.db.prepare(`
      UPDATE categories SET deleted_at = datetime('now') WHERE category_id = ?
    `);
    stmt.run(categoryId);
  }

  addTagToCategory(categoryId: number, tagName: string, weight: number = 1.0): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO category_tags (category_id, tag_name, weight)
      VALUES (?, ?, ?)
    `);
    stmt.run(categoryId, tagName, weight);
  }

  removeTagFromCategory(categoryId: number, tagName: string): void {
    const stmt = this.db.prepare(`
      DELETE FROM category_tags WHERE category_id = ? AND tag_name = ?
    `);
    stmt.run(categoryId, tagName);
  }

  getCategoryTags(categoryId: number): CategoryTag[] {
    const stmt = this.db.prepare(`
      SELECT category_id, tag_name, weight FROM category_tags WHERE category_id = ?
    `);
    const rows = stmt.all(categoryId) as Array<{
      category_id: number;
      tag_name: string;
      weight: number;
    }>;
    return rows.map((row) => ({
      categoryId: row.category_id,
      tagName: row.tag_name,
      weight: row.weight,
    }));
  }

  getMatchingCategoriesForTags(tagNames: string[], conversationId?: number | null): Category[] {
    if (tagNames.length === 0) return [];
    const placeholders = tagNames.map(() => "?").join(", ");
    let sql = `
      SELECT DISTINCT c.category_id, c.name, c.description, c.conversation_id, c.created_at, c.deleted_at
      FROM categories c
      JOIN category_tags ct ON ct.category_id = c.category_id
      WHERE ct.tag_name IN (${placeholders}) AND c.deleted_at IS NULL
    `;
    const params: (string | number | null)[] = [...tagNames];
    if (conversationId !== undefined) {
      sql += ` AND (c.conversation_id = ? OR c.conversation_id IS NULL)`;
      params.push(conversationId ?? null);
    }
    sql += ` ORDER BY c.name ASC`;
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...params) as Array<{
      category_id: number;
      name: string;
      description: string | null;
      conversation_id: number | null;
      created_at: string;
      deleted_at: string | null;
    }>;
    return rows.map((row) => ({
      categoryId: row.category_id,
      name: row.name,
      description: row.description,
      conversationId: row.conversation_id,
      createdAt: new Date(row.created_at),
      deletedAt: row.deleted_at ? new Date(row.deleted_at) : null,
    }));
  }

  addMessageTag(messageId: number, tagName: string, confidence: number = 1.0): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO message_tags (message_id, tag_name, confidence)
      VALUES (?, ?, ?)
    `);
    stmt.run(messageId, tagName, confidence);
  }

  removeMessageTag(messageId: number, tagName: string): void {
    const stmt = this.db.prepare(`
      DELETE FROM message_tags WHERE message_id = ? AND tag_name = ?
    `);
    stmt.run(messageId, tagName);
  }

  getMessageTags(messageId: number): MessageTag[] {
    const stmt = this.db.prepare(`
      SELECT message_id, tag_name, confidence, created_at FROM message_tags WHERE message_id = ?
    `);
    const rows = stmt.all(messageId) as Array<{
      message_id: number;
      tag_name: string;
      confidence: number;
      created_at: string;
    }>;
    return rows.map((row) => ({
      messageId: row.message_id,
      tagName: row.tag_name,
      confidence: row.confidence,
      createdAt: new Date(row.created_at),
    }));
  }

  getMessagesByTag(tagName: string, conversationId: number, limit: number = 100): number[] {
    const stmt = this.db.prepare(`
      SELECT mt.message_id FROM message_tags mt
      JOIN messages m ON m.message_id = mt.message_id
      WHERE mt.tag_name = ? AND m.conversation_id = ?
      ORDER BY m.created_at DESC LIMIT ?
    `);
    const rows = stmt.all(tagName, conversationId, limit) as Array<{ message_id: number }>;
    return rows.map((row) => row.message_id);
  }

  getTagsByConversation(conversationId: number, minConfidence: number = 0.0): Map<string, number[]> {
    const stmt = this.db.prepare(`
      SELECT mt.tag_name, mt.message_id FROM message_tags mt
      JOIN messages m ON m.message_id = mt.message_id
      WHERE m.conversation_id = ? AND mt.confidence >= ?
    `);
    const rows = stmt.all(conversationId, minConfidence) as Array<{
      tag_name: string;
      message_id: number;
    }>;
    const tagMap = new Map<string, number[]>();
    for (const row of rows) {
      const existing = tagMap.get(row.tag_name) ?? [];
      existing.push(row.message_id);
      tagMap.set(row.tag_name, existing);
    }
    return tagMap;
  }

  getOrCreateCategory(input: {
    name: string;
    description?: string;
    conversationId?: number | null;
  }): Category {
    const existing = this.getCategoryByName(input.name, input.conversationId);
    if (existing) return existing;
    return this.createCategory(input);
  }

  withTransaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
}
