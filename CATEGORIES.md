# LCM Categories - Mind Map Style Context Organization

This document describes the categorization system added to LCM (Lossless Context Management) for organizing conversation context into separate DAGs, similar to a mind map structure.

## Overview

LCM Categories allow you to organize messages into named groups (categories), each with its own independent summarization DAG. This enables:

- **Focused context retrieval**: Get context for specific topics (e.g., "debugging", "api-calls")
- **Mind map organization**: Categories are groups of tags, forming a hierarchical structure
- **Separate DAG per category**: Each category maintains its own summary tree
- **Cross-category messages**: Messages can belong to multiple categories via tags

## Architecture

### Data Model

```
┌─────────────┐       ┌─────────────────┐       ┌──────────────┐
│ categories  │──────<│ category_tags   │       │ message_tags │
├─────────────┤       ├─────────────────┤       ├──────────────┤
│ category_id │       │ category_id (FK)│       │ message_id   │
│ name        │       │ tag_name        │       │ tag_name     │
│ description │       │ weight          │       │ confidence   │
│ conversation_id      └─────────────────┘       └──────────────┘
│ deleted_at  │
└─────────────┘

┌─────────────┐
│ summaries   │
├─────────────┤
│ summary_id  │
│ category_id │ (FK, optional - ties summary to a category DAG)
│ ...
└─────────────┘
```

### Tables

| Table | Description |
|-------|-------------|
| `categories` | Named groups for organizing context |
| `category_tags` | Tags that belong to a category (with weights) |
| `message_tags` | Tags extracted from or assigned to messages |
| `summaries.category_id` | Optional category association for summaries |

### Core Components

1. **CategoryStore** (`src/store/category-store.ts`)
   - CRUD operations for categories
   - Tag management for categories and messages
   - Query messages by tags

2. **TagExtractor** (`src/services/tagger.ts`)
   - LLM-based extraction of tags from messages
   - Stores tags with confidence scores

3. **CategoryManager** (`src/services/categories.ts`)
   - High-level category operations
   - LLM-powered category suggestions
   - Message tagging workflow

## Workflow

### 1. Creating Categories

```typescript
// Via tool
lcm_create_category(name="debugging", description="Error handling", tags=["error", "exception", "stacktrace"])
```

Categories can be:
- **Global**: Available across all conversations
- **Conversation-specific**: Limited to a specific conversation

### 2. Tagging Messages

Tags can be added in two ways:

**Manual tagging:**
```typescript
lcm_tag_message(messageId=123, tagName="error", confidence=1.0)
```

**LLM auto-extraction:**
The TagExtractor analyzes messages and extracts relevant tags:
- What type of operation (debugging, refactoring, testing)
- Technologies involved (git, docker, react)
- Intent/outcome (bug-fix, feature-request)

### 3. Context Assembly with Categories

When assembling context, you can filter by category:

```typescript
// Single category
assemble({ sessionId, tokenBudget, categoryId: 1 })

// Multiple categories (union)
assemble({ sessionId, tokenBudget, includeCategories: [1, 2, 3] })

// All categories (default)
assemble({ sessionId, tokenBudget })
```

The assembler returns messages and summaries that match the category filter.

## Tools

| Tool | Description |
|------|-------------|
| `lcm_list_categories` | List all categories (optionally filtered by conversation) |
| `lcm_create_category` | Create a new category with tags |
| `lcm_category_context` | Get assembled context for a specific category |
| `lcm_tag_message` | Manually tag a message |
| `lcm_suggest_categories` | Get existing tags (requires AI integration for suggestions) |

## Example Usage

### Creating a Debugging Category

```typescript
// Create category
lcm_create_category(
  name="debugging",
  description="Debugging and error handling",
  tags=["error", "exception", "stacktrace", "trace"]
)

// Tag a message manually
lcm_tag_message(messageId=42, tagName="error")

// Get debugging context
lcm_category_context(categoryId=1, tokenBudget=50000)
```

### Mind Map Structure

```
                    [ROOT]
                       │
     ┌─────────────────┼─────────────────┐
     │                 │                 │
 [Debugging]      [API Calls]      [File Changes]
     │                 │                 │
  {error,          {request,        {file-edit,
   stacktrace,      response,         rename,
   exception}       rate_limit}       move}
```

Each node represents a category with its own independent DAG for summarization.

## Implementation Notes

### Tag Extraction

Tags are extracted via LLM with the following characteristics:
- Lowercase with hyphens (e.g., "error-handling")
- Max 10 tags per message
- Confidence score (0-1)

### Cross-Category Messages

A message can belong to multiple categories if it has multiple matching tags. The context assembly includes the message in all matching category contexts.

### Category-Scoped Summaries

Summaries can be associated with a specific category via `category_id` on the summary record. This enables:
- Category-specific compaction
- Separate summarization DAGs per category

### Backward Compatibility

- Default behavior (no category filter) returns all context
- Existing conversations work without changes
- Categories are opt-in

## Future Enhancements

- **Auto-tagging pipeline**: Automatically extract tags on message ingest
- **LLM category suggestions**: AI suggests useful categories based on conversation content
- **Category deletion**: Soft delete preserves historical data
- **Tag vocabulary**: Curated list of known tags for consistency
