---
title: RAG Explained for App Developers | Atif
h1: RAG explained for app developers: add "ask your documents" to your app
description: Retrieval-augmented generation in plain terms: chunking, embeddings, pgvector search, answers with sources, permissions and testing, with a simple setup.
date: 2026-12-07
tags: AI, RAG, Backend
cover: /assets/blog/rag-explained-for-app-developers/cover.png
coverAlt: RAG explained cover showing documents split into chunks, turned into embeddings, searched for a question and passed to the model with sources
services: ai-development, backend-development
---

Retrieval-augmented generation (RAG) lets an AI model answer questions using your own documents. When a user asks something, your backend searches your documents for the most relevant passages, adds them to the prompt, and asks the model to answer using only those passages and to cite them. The model doesn't need to be retrained; it just reads the right information at the right time.

This is how you build features like "ask our help centre", "search our policies" or "chat with the product manual" inside an app. In this post I explain each piece in plain terms, with a simple architecture you can build on PostgreSQL.

## Why not just ask the model?

A general model doesn't know your company's policies, your product's latest prices or your internal procedures. If you ask anyway, it may answer confidently and wrongly. RAG fixes that by giving the model the facts it needs for each question, and it makes answers checkable because you can show the sources.

## Do you even need RAG?

Before building anything, check the size of your content. Some current models accept very large inputs; Google's Gemini 4 Neon, for example, lists a 1 million token context window. If all your documents fit comfortably in the prompt, and they don't change per user, you might simply include them, using prompt caching if your provider supports it to reduce cost.

RAG becomes worthwhile when:

- The content is too large to send with every question
- Different users may see different documents
- The content changes often
- You want to show exactly which source an answer came from
- Cost per question matters, because sending less text costs less

## The pieces of a RAG system

### 1. Ingestion: get the text out

Collect your documents (PDFs, web pages, help articles, database records) and extract clean text. This step is unglamorous and decides a lot of the quality. Remove menus, footers and repeated headers. Keep titles, headings and the source URL or file name for every piece.

### 2. Chunking: split into passages

Split the text into chunks of a few paragraphs each. Chunks that are too small lose context; chunks that are too large dilute the search and waste prompt space. Split along headings and paragraphs rather than at a fixed character count, and include the document title and section heading with each chunk so it makes sense on its own.

### 3. Embeddings: turn text into vectors

An embedding model converts text into a list of numbers (a vector) that represents its meaning. Texts with similar meaning get vectors that are close together. You create one embedding per chunk and store it. Use the same embedding model for chunks and for questions, otherwise the vectors aren't comparable.

### 4. Storage: a vector index

You need a database that can find the nearest vectors quickly. If you already use PostgreSQL, the [pgvector](https://github.com/pgvector/pgvector) extension adds a vector column type and similarity search, so your chunks, their metadata and your app data live in one database:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE doc_chunks (
  id          uuid PRIMARY KEY,
  tenant_id   uuid NOT NULL,
  source_url  text NOT NULL,
  title       text NOT NULL,
  content     text NOT NULL,
  embedding   vector(1024) NOT NULL   -- size depends on the embedding model
);
```

Dedicated vector databases exist too, and they make sense at large scale. For most business apps, PostgreSQL with pgvector is simpler to run and enough.

### 5. Retrieval: find the relevant chunks

When a question comes in, embed it and find the closest chunks, filtered by what the user may see:

```sql
SELECT id, title, source_url, content
FROM doc_chunks
WHERE tenant_id = $1
ORDER BY embedding <=> $2      -- cosine distance to the question's embedding
LIMIT 6;
```

Vector search is good at meaning but can miss exact terms like product codes, error numbers or names. Combining it with ordinary keyword search, sometimes called hybrid search, usually improves results noticeably.

### 6. Generation: answer from the sources

Build a prompt with the retrieved chunks and clear instructions:

```text
Answer the user's question using only the sources below.
If the sources don't contain the answer, say you don't know and suggest contacting support.
Cite sources as [1], [2] after the sentences they support.

[1] Refund policy, section 2: ...
[2] Shipping FAQ: ...

Question: Can I return an item after 10 days?
```

Show the cited sources in the app as links, so users can check the answer. This one feature does a lot for trust.

## Permissions: the part people forget

If different users can see different documents, the retrieval step must filter by permission **before** anything reaches the model. Never retrieve everything and ask the model to "only use documents the user is allowed to see"; the model can't enforce access control. Store tenant, team or role information with each chunk, and filter in the SQL query, exactly like any other data access. I cover tenant isolation in more depth in [multi-tenant SaaS architecture lessons](/blog/multi-tenant-saas-architecture-lessons).

## Keeping the index fresh

Documents change. Plan for:

- Re-ingesting a document when it's edited, and deleting its old chunks
- Removing chunks when a document is deleted or unpublished
- Re-embedding everything if you switch embedding models

Store a content hash per document so you only re-embed what actually changed.

## Measuring quality

Don't judge a RAG system by trying a few questions. Build a test set of real questions with the expected answer and the document it should come from. Then measure two things separately:

1. **Retrieval:** did the right chunk appear in the results?
2. **Answer:** was the answer correct, complete and supported by the sources?

When answers are wrong, it's usually retrieval, not the model. Fix chunking, add keyword search or improve the documents before changing models. Re-run the test set after every change.

## Common mistakes

- **Skipping text cleanup.** Garbage in the chunks, like repeated headers or broken tables, means garbage in the answers.
- **Chunks with no context.** A chunk that says "this applies within 30 days" is useless without knowing which policy it belongs to. Prefix each chunk with its document title and heading.
- **Filtering permissions in the prompt.** Access control must happen in the database query.
- **Only vector search.** Exact codes, names and numbers often need keyword search too.
- **No "I don't know".** Without explicit instructions and testing, the model may answer from general knowledge when the sources don't cover a question.
- **Never re-testing.** Content and models change, so re-run your test set regularly.

## Putting it in a mobile or web app

The app never talks to the model or the vector database directly. It sends the question to your backend with the user's token; the backend checks permissions, retrieves, calls the model and streams the answer with its sources. That's the same secure pattern I describe in [adding an LLM API to a Flutter app securely](/blog/use-llm-api-in-flutter-app-securely).

## FAQ

### Is RAG better than fine-tuning?

They solve different problems. RAG gives the model facts at question time and is easy to update. Fine-tuning changes the model's behaviour or style and is harder to update. For answering questions from company documents, RAG is usually the right first choice.

### Can RAG stop the model from making things up?

It reduces it a lot, but not to zero. Instruct the model to answer only from sources and to say when it doesn't know, show citations, and test with questions whose answers aren't in your documents to check it refuses properly.

### How much does a RAG system cost to run?

Costs come from creating embeddings (mostly once, plus updates), storing vectors, and the model calls for each question. Sending a few relevant chunks instead of whole documents keeps per-question costs down. Estimate from your expected number of questions per month.

## Conclusion

RAG is a search system plus a model: extract and chunk your documents, embed them, store them with permissions, retrieve the best passages for each question and let the model answer from those, with citations. Most of the quality comes from clean text, good chunking, hybrid search and testing, not from the model choice.

If you want an "ask your documents" feature in your app or website, see my [AI development](/ai-development) and [backend development](/backend-development) services.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
