# LCM Categories - Mind Map Style Context Organization

This document describes the categorization system added to LCM (Lossless Context Management) for organizing conversation context into separate DAGs, similar to a mind map structure.

## Overview

LCM Categories allow you to organize messages into named groups (categories), each with its own independent summarization DAG. This enables:

- **Focused context retrieval**: Get context for specific topics (e.g., "dsa", "hip-hop-production")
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
// Learning data structures & algorithms
lcm_create_category(
  name="dsa",
  description="Data structures and algorithms",
  tags=["array", "linked-list", "tree", "graph", "sorting", "dynamic-programming", "leetcode"]
)

// Music production - hip-hop
lcm_create_category(
  name="hip-hop-production",
  description="Hip-hop music production",
  tags=["beat-making", "sampling", "drums", "bass", "mixing", "fl-studio"]
)

// Cooking - baking specialty
lcm_create_category(
  name="baking",
  description="Baking and pastry",
  tags=["bread", "pastry", "cake", "temperature", "fermentation", "substitutions"]
)
```

Categories can be:
- **Global**: Available across all conversations
- **Conversation-specific**: Limited to a specific conversation

### 2. Tagging Messages

Tags can be added in two ways:

**Manual tagging:**
```typescript
lcm_tag_message(messageId=123, tagName="binary-tree", confidence=1.0)
```

**LLM auto-extraction:**
The TagExtractor analyzes messages and extracts relevant tags based on content.

### 3. Context Assembly with Categories

```typescript
// Single category
assemble({ sessionId, tokenBudget, categoryId: 1 })

// Multiple categories (union)
assemble({ sessionId, tokenBudget, includeCategories: [1, 2, 3] })

// All categories (default)
assemble({ sessionId, tokenBudget })
```

## Tools

| Tool | Description |
|------|-------------|
| `lcm_list_categories` | List all categories (optionally filtered by conversation) |
| `lcm_create_category` | Create a new category with tags |
| `lcm_category_context` | Get assembled context for a specific category |
| `lcm_tag_message` | Manually tag a message |
| `lcm_suggest_categories` | Get existing tags (requires AI integration for suggestions) |

## Real-World Examples

### Example 1: Learning Programming

```
┌─────────────────────┐
│   [Learning]        │
└──────────┬──────────┘
           │
     ┌─────┼─────┬──────────────┐
     │     │     │              │
┌────▼┐ ┌──▼──┐ ┌─▼────┐   ┌───▼────┐
│ DSA │ │Algo │ │Projects│   │ System │
└─────┘ └─────┘ └───────┘   │ Design │
     │     │     │           └─────────┘
  {array, {sort, {todo-app,│  {api,
   linked  binary  api}     scale,
   -list,  search}          redis}
   tree,
   graph}
```

```typescript
// Creating learning categories
lcm_create_category(name="dsa", tags=["array", "linked-list", "tree", "graph", "hash-table"])
lcm_create_category(name="algorithms", tags=["sorting", "searching", "dynamic-programming", "greedy"])
lcm_create_category(name="projects", tags=["todo-app", "api", "database", "testing"])
lcm_create_category(name="system-design", tags=["api", "scale", "cache", "database", "queue"])

// Get DSA context only
lcm_category_context(categoryId=1, tokenBudget=30000)
```

### Example 2: Music Production

```
┌─────────────────────┐
│   [Music]           │
└──────────┬──────────┘
           │
     ┌─────┼─────┬──────────────┐
     │     │     │              │
┌────▼┐ ┌──▼──┐ ┌─▼────┐   ┌───▼────┐
│HipHop│ │Rock │ │Mixing│   │ Song   │
└─────┘ └─────┘ └───────┘   │Writing │
     │     │     │           └─────────┘
  {beat, {guitar,{eq,
   drum   bass,  compression,
   sample vocal}  reverb}
   melody}
```

```typescript
lcm_create_category(name="hip-hop-beats", tags=["beat-making", "sampling", "drums", "bass", "melody", "fl-studio"])
lcm_create_category(name="rock-production", tags=["guitar", "bass", "drums", "amps", "pro-tools"])
lcm_create_category(name="mixing", tags=["eq", "compression", "reverb", "mixing", "mastering"])
lcm_create_category(name="songwriting", tags=["lyrics", "melody", "chords", "hook", "arrangement"])

lcm_category_context(categoryId=2, tokenBudget=50000)  // Get only mixing context
```

### Example 3: Cooking

```
┌─────────────────────┐
│   [Cooking]         │
└──────────┬──────────┘
           │
     ┌─────┼─────┬──────────────┐
     │     │     │              │
┌────▼┐ ┌──▼──┐ ┌─▼────┐   ┌───▼────┐
│Baking│ │Everyday│ │Cuisine│   │ Kitchen│
└─────┘ └─────┘ └───────┘   │ Tips   │
     │     │     │           └─────────┘
  {bread,{stir- {asian,  {knife
   cake   fry,   italian,  skills,
   pastry pasta} french}   timing,
              }    temp
              }    control}
```

```typescript
lcm_create_category(name="baking", tags=["bread", "pastry", "cake", "cookies", "temperature", "fermentation"])
lcm_create_category(name="everyday-cooking", tags=["stir-fry", "pasta", "rice", "quick-meals", "one-pot"])
lcm_create_category(name="cuisine-specific", tags=["italian", "french", "asian", "mexican", "indian"])
lcm_create_category(name="kitchen-tips", tags=["knife-skills", "temperature", "timing", "substitutions"])
```

### Example 4: Multi-Topic Research

A single conversation might span completely unrelated topics:

```
┌─────────────────────┐
│   [Research]        │
└──────────┬──────────┘
           │
     ┌─────┼─────┬──────────────┐
     │     │     │              │
┌────▼┐ ┌──▼──┐ ┌─▼────┐   ┌───▼────┐
│Books│ │Music│ │Cooking│   │Health  │
└─────┘ └─────┘ └───────┘   └────────┘
  {fic- {hip- {italian, {sleep,
   tion,  hop,   baking,   nutrition,
   non-  beat    recipe,   exercise}
   fic,   making} saving}
```

Each category gets its own independent summarization:

```typescript
// Get only book recommendations context
lcm_category_context(categoryId=1, tokenBudget=20000)

// Get cooking + music context (union)
lcm_category_context(includeCategories=[3, 2], tokenBudget=30000)
```

## Cross-Category Messages

A message can belong to multiple categories if it has multiple matching tags:

```
Message: "I used a binary search tree to optimize the database query"

Tags: ["binary-tree", "database", "optimization"]

Categories: ["dsa", "system-design", "performance"]
```

The context assembly includes the message in all matching category contexts.

## Implementation Notes

### Tag Extraction

Tags are extracted via LLM with the following characteristics:
- Lowercase with hyphens (e.g., "dynamic-programming")
- Max 10 tags per message
- Confidence score (0-1)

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
