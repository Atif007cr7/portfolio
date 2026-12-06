---
title: Add an LLM API to a Flutter App Securely | Atif
h1: How to add an LLM API to a Flutter app securely: keys, a backend proxy and streaming
description: Never ship an AI API key in your Flutter app. Use a backend proxy with auth, rate limits and cost caps, then stream replies to the app, with code.
date: 2026-12-07
tags: Flutter, AI, Backend, FastAPI
cover: /assets/blog/use-llm-api-in-flutter-app-securely/cover.png
coverAlt: Secure LLM API in Flutter cover showing the app calling your own backend, which holds the API key, checks the user and limits usage before calling the model
services: ai-development, flutter-development
---

Never put an AI provider's API key inside a Flutter app. Anything shipped in an app can be extracted, and a leaked key lets anyone run up charges on your account. Instead, the app calls your own backend, the backend checks who the user is and how much they've used, adds the key, calls the model and streams the reply back to the app.

This post shows that setup end to end with a small FastAPI backend and a Flutter chat screen. The same design works with any model provider and any backend language.

## Why the key can't live in the app

It's tempting to call the model API directly from Flutter: one HTTP request and you're done. But:

- **Apps can be decompiled.** Obfuscation and `--dart-define` make extraction slightly harder, not impossible. Assume anything in the app is public.
- **Network traffic can be inspected** on a device the attacker controls.
- **You can't control usage.** With the key, anyone can call any model, with any prompt, as often as they like, on your bill.
- **You can't change anything without an app update.** Switching model, provider or prompt means waiting for every user to update.

The same rule applies to web apps: an API key in browser JavaScript is public.

## The architecture

1. The Flutter app signs the user in (Firebase Auth, your own auth, or anything that issues a token).
2. The app sends the message and the token to **your** backend.
3. The backend verifies the token, checks the user's quota and validates the input.
4. The backend builds the final prompt, including the system prompt, which stays on the server.
5. The backend calls the model with the key from an environment variable.
6. The reply streams back to the app, and the backend records usage.

## The backend: a small FastAPI proxy

Here's a minimal streaming endpoint using Anthropic's Python SDK as the example. Other providers' SDKs follow the same pattern.

```python app/main.py
import os
from anthropic import AsyncAnthropic
from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

app = FastAPI()
client = AsyncAnthropic(api_key=os.environ["ANTHROPIC_API_KEY"])

SYSTEM_PROMPT = "You are a helpful assistant for a recipe app. Answer cooking questions only."

class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)

@app.post("/chat")
async def chat(req: ChatRequest, user=Depends(current_user)):
    if not usage.allow(user.id):                  # daily quota per user
        raise HTTPException(429, "Daily limit reached")

    async def generate():
        async with client.messages.stream(
            model="claude-fable-5-2",
            max_tokens=800,                       # caps the cost of one reply
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": req.message}],
        ) as stream:
            async for text in stream.text_stream:
                yield text
            final = await stream.get_final_message()
            usage.record(user.id, final.usage.input_tokens, final.usage.output_tokens)

    return StreamingResponse(generate(), media_type="text/plain")
```

Things to notice:

- **The key comes from an environment variable**, never from code or the request.
- **`current_user`** verifies the auth token. Unauthenticated requests never reach the model.
- **Input is limited** in length, so nobody can send a huge prompt.
- **`max_tokens` caps each reply**, and `usage` enforces a daily quota per user.
- **The system prompt lives on the server**, so you can change it without an app release.

For the structure of a full FastAPI backend with authentication, see [FastAPI backend for a Flutter app](/blog/fastapi-backend-for-flutter-app).

## The Flutter side: streaming the reply

Streaming makes the app feel fast: text appears as it's generated instead of after a long wait. With the `http` package, send a streamed request and decode the chunks as they arrive:

```dart lib/chat/chat_api.dart
class ChatApi {
  ChatApi(this._baseUrl, this._tokenProvider);
  final String _baseUrl;
  final Future<String> Function() _tokenProvider;

  Stream<String> send(String message) async* {
    final request = http.Request('POST', Uri.parse('$_baseUrl/chat'))
      ..headers['Authorization'] = 'Bearer ${await _tokenProvider()}'
      ..headers['Content-Type'] = 'application/json'
      ..body = jsonEncode({'message': message});

    final response = await http.Client().send(request);
    if (response.statusCode == 429) throw const QuotaExceeded();
    if (response.statusCode != 200) throw ChatFailed(response.statusCode);

    yield* response.stream.transform(utf8.decoder);
  }
}
```

In the UI, append each chunk to the message being shown:

```dart lib/chat/chat_controller.dart
Future<void> ask(String text) async {
  final reply = StringBuffer();
  messages.add(Message.user(text));
  messages.add(Message.assistant(''));
  try {
    await for (final chunk in api.send(text)) {
      reply.write(chunk);
      messages.last = Message.assistant(reply.toString());
      notifyListeners();
    }
  } on QuotaExceeded {
    messages.last = Message.assistant("You've reached today's limit. Try again tomorrow.");
    notifyListeners();
  }
}
```

Keep the UI usable while streaming: let users scroll, show a stop button, and disable the send button until the reply finishes.

## Rate limits and cost control

AI costs scale with usage, and one abusive user or a bug in a loop can create a large bill. Layer your protections:

- **Per-user daily or monthly quotas** stored in your database
- **A global spending alert** at the provider and in your own monitoring
- **`max_tokens` on every request** and a cap on conversation length
- **Trimming old messages** from long chats, or summarising them, since every message in the history is sent and billed again
- **Choosing the smallest model that does the job well** for each feature

Log the input and output token counts for each request. Within a week you'll know your real cost per active user, which tells you whether your pricing works.

## Prompt injection and output safety

Users will try to make the assistant ignore its instructions. You can't fully prevent this with prompts alone, so limit what a successful attack can do:

- **Don't put secrets in the prompt.** Assume the system prompt can be revealed.
- **Give the model only the tools and data the current user is allowed to access.** If the model can call functions, check permissions in your code, not in the prompt.
- **Treat model output as untrusted input.** Never run it as code or SQL, and escape it before displaying it as HTML.
- **Add moderation** where your app's audience requires it, especially for apps used by children or the public.

## Privacy

Tell users in your privacy policy that their messages are sent to an AI provider, and check the provider's data retention and training terms. Don't send personal data the feature doesn't need. If your app is used in India, the Digital Personal Data Protection Act, 2023 applies to personal data you process; in other regions, local laws apply too.

## Handling failures

Model APIs can be slow, rate-limited or briefly down. Your app should:

- Show a clear message when a request fails, with a retry button
- Time out requests that take too long
- Keep the rest of the app working; an AI feature failing shouldn't break the screen around it
- Retry on the server with backoff for temporary errors, but never retry endlessly

## Testing the AI feature

AI features need two kinds of tests. The ordinary kind checks the plumbing: unauthenticated requests are rejected, quotas return 429, long inputs are refused, timeouts show the right message, and the app handles a stream that stops halfway. These are normal unit and widget tests with a fake API, and they should run in CI like everything else.

The second kind checks the quality of the answers. Collect a set of realistic questions, including off-topic ones and attempts to make the assistant break its rules, and write down what a good answer looks like. Run the set whenever you change the system prompt, the model or the provider, and compare the results before releasing. It doesn't need to be fancy; a spreadsheet of questions and notes is a good start. What matters is that you notice when a change makes answers worse before your users do.

## FAQ

### Can I use Firebase or a serverless function as the backend?

Yes. A Cloud Function, a serverless function or any small server can act as the proxy, as long as it verifies the user, keeps the key secret, limits usage and streams the response. Use whatever your app already runs on.

### Is it safe to store the API key with --dart-define or an .env file in the app?

No. Both end up inside the compiled app, where they can be extracted. They're fine for non-secret configuration, like your backend's URL, but not for provider API keys.

### Which model should I use for a chat feature in my app?

Start with a mid-sized, cheaper model, test it on real user questions, and move up only if quality isn't good enough. Keep the model name in server configuration so you can change it without an app update.

## Conclusion

Adding AI to a Flutter app safely comes down to one rule: the app talks to your backend, and only your backend talks to the model. That gives you authentication, quotas, cost caps, a private system prompt and the freedom to change providers, while streaming keeps the experience fast.

If you want an AI feature built into your app properly, see my [AI development](/ai-development) and [Flutter development](/flutter-development) services.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
