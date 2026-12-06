---
title: FastAPI Backend for a Flutter App: Auth & Structure | Atif
h1: Building a FastAPI backend for a Flutter app: project structure, auth and API design
description: How I structure a FastAPI backend for Flutter apps: folders, JWT access and refresh tokens, Pydantic schemas, errors, pagination and a Dart client.
date: 2026-12-07
tags: FastAPI, Flutter, Backend
cover: /assets/blog/fastapi-backend-for-flutter-app/cover.png
coverAlt: FastAPI backend for Flutter cover showing the app calling versioned REST endpoints with JWT tokens, backed by services and a SQL database
services: backend-development, api-integration
---

FastAPI is a good backend for Flutter apps: it's fast to build with, uses Python type hints for validation, and generates interactive API docs automatically. A clean setup has routers for HTTP, services for business logic and repositories for the database, short-lived JWT access tokens with refresh tokens, Pydantic schemas that define exactly what the app sends and receives, and consistent errors and pagination that the Flutter client can rely on.

I've used FastAPI behind Flutter apps, including an inventory management app with a SQL database. This post shows the structure and conventions I use, so the backend stays easy to change as the app grows.

## Project structure

```text
app/
  main.py              # creates the app, includes routers
  config.py            # settings from environment variables
  db.py                # engine and session
  models/              # SQLAlchemy tables
  schemas/             # Pydantic request and response models
  routers/             # HTTP endpoints, thin
  services/            # business logic
  repositories/        # database queries
  auth/                # tokens, password hashing, current_user
tests/
```

The rule I follow: **routers are thin**. They read the request, call a service and return a response. Business rules live in services, and database queries live in repositories. Then the same service can be used by an API endpoint, a background job and a test.

## Settings from the environment

Never hard-code secrets. Read them from environment variables with Pydantic settings:

```python app/config.py
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    database_url: str
    jwt_secret: str
    access_token_minutes: int = 15
    refresh_token_days: int = 30

settings = Settings()
```

Keep a `.env.example` in Git with dummy values, and the real `.env` out of it.

## Schemas: the contract with the app

Pydantic models define exactly what the Flutter app sends and receives. Keep request and response models separate from database models, so you never accidentally return a password hash or an internal field.

```python app/schemas/product.py
from pydantic import BaseModel, Field

class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    price_paise: int = Field(ge=0)
    sku: str | None = None

class ProductOut(BaseModel):
    id: str
    name: str
    price_paise: int
    sku: str | None
```

FastAPI validates every request against these models and returns a clear 422 error if something's wrong, before your code runs.

## Authentication with access and refresh tokens

For mobile apps, I use two tokens:

- A short-lived **access token** (minutes), sent with every request in the `Authorization` header
- A long-lived **refresh token** (days or weeks), used only to get a new access token, stored securely on the device

When the access token expires, the app silently calls the refresh endpoint. If the refresh token is revoked, for example after a password change or logout, the user signs in again.

```python app/auth/deps.py
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import jwt

bearer = HTTPBearer()

def current_user(creds: HTTPAuthorizationCredentials = Depends(bearer)) -> User:
    try:
        payload = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")
    if payload.get("type") != "access":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong token type")
    user = users.get(payload["sub"])
    if user is None or not user.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found")
    return user
```

A few rules that prevent common mistakes:

- Hash passwords with a slow algorithm made for passwords, such as Argon2 or bcrypt, never with plain SHA hashes
- Store refresh tokens (or their IDs) in the database so you can revoke them
- Rotate the refresh token each time it's used
- Rate-limit the login and OTP endpoints

If you use Firebase Authentication or another identity provider instead, the backend verifies that provider's ID token in `current_user`, and the rest of the structure stays the same.

## Routers and services

```python app/routers/products.py
from fastapi import APIRouter, Depends, Query

router = APIRouter(prefix="/v1/products", tags=["products"])

@router.get("", response_model=Page[ProductOut])
def list_products(
    cursor: str | None = None,
    limit: int = Query(20, ge=1, le=100),
    user: User = Depends(current_user),
    service: ProductService = Depends(get_product_service),
):
    return service.list_for_store(user.store_id, cursor=cursor, limit=limit)

@router.post("", response_model=ProductOut, status_code=201)
def create_product(
    body: ProductCreate,
    user: User = Depends(current_user),
    service: ProductService = Depends(get_product_service),
):
    return service.create(user, body)
```

Notice the `/v1` prefix. Mobile apps stay installed for months or years on some phones, so you can't change an endpoint's behaviour without breaking old versions. Version the API from the start, add new fields instead of renaming old ones, and only remove a version after old app versions are no longer in use.

## Consistent errors

The Flutter app needs to show meaningful messages. Return errors in one shape everywhere:

```json
{ "error": { "code": "out_of_stock", "message": "Only 3 left in stock" } }
```

Use HTTP status codes properly (400 for bad input, 401 unauthenticated, 403 not allowed, 404 not found, 409 conflict, 429 too many requests), and include a stable machine-readable `code` the app can switch on. Translate the human message in the app if you support several languages.

## Pagination

Lists grow. Paginate from day one, because adding it later breaks old app versions that expect the full list. For feeds and lists that change often, I prefer cursor-based pagination:

```json
{ "items": [ ... ], "next_cursor": "eyJpZCI6IjEyMyJ9" }
```

The app passes `next_cursor` to get the next page and stops when it's null. Cursors avoid duplicates and gaps when new items are added while the user scrolls.

## Idempotency for writes from mobile

Mobile networks drop requests. If the app retries "create order" after a timeout, the server may create two orders. For important writes, let the app send an `Idempotency-Key` header (a UUID per action), store it with the result, and return the stored result for repeats. My [offline-first POS app post](/blog/offline-first-flutter-pos-inventory-app) shows the same idea using client-generated IDs.

## The Flutter client

On the Dart side, I wrap all requests in one API client that adds the token, refreshes it on 401 and turns error responses into typed exceptions:

```dart lib/data/api_client.dart
class ApiClient {
  ApiClient(this._http, this._tokens);
  final http.Client _http;
  final TokenStore _tokens;

  Future<Map<String, dynamic>> get(String path) => _send('GET', path);

  Future<Map<String, dynamic>> _send(String method, String path, {Object? body, bool retried = false}) async {
    final request = http.Request(method, Uri.parse('$baseUrl$path'))
      ..headers['Authorization'] = 'Bearer ${await _tokens.access()}'
      ..headers['Content-Type'] = 'application/json';
    if (body != null) request.body = jsonEncode(body);

    final response = await http.Response.fromStream(await _http.send(request));
    if (response.statusCode == 401 && !retried && await _tokens.refresh()) {
      return _send(method, path, body: body, retried: true);
    }
    final json = response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode >= 400) throw ApiException.fromJson(response.statusCode, json);
    return json;
  }
}
```

Store tokens in secure storage (Keychain on iOS, Keystore-backed storage on Android), not in plain shared preferences.

## File uploads

Apps often upload photos, receipts or documents. Don't stream large files through your API server if you can avoid it. A cleaner pattern is for the app to ask the API for a short-lived, pre-signed upload URL for object storage (such as S3 or a compatible service), upload the file directly there, and then tell the API the file's key. The API checks the file type and size, links it to the right record and generates thumbnails in a background job. Never trust the file name or type the app sends; check the content on the server.

## Background jobs

Some work shouldn't happen inside the request the app is waiting for: sending emails and WhatsApp messages, generating PDFs and reports, resizing images, syncing with an accounting system or calling a slow AI model. Put these in a job queue processed by a separate worker. The endpoint saves the request, queues the job and returns quickly, and the app either polls for the result or receives a push notification when it's ready.

Jobs should be safe to retry, because workers crash and networks fail. Store a job status in the database, so support staff can see what's stuck and retry it.

## Logging and monitoring

When a user reports "the app says something went wrong", you need to find that request quickly. Log every request with a request ID, the user ID, the endpoint, the status code and the time it took, and return the request ID in a response header so the app can include it in error reports. Add error tracking so exceptions with stack traces reach you without anyone having to report them, and set up alerts for spikes in 5xx errors or slow responses. Never log passwords, tokens, OTPs or full payment details.

## Testing

FastAPI's test client makes API tests quick. I write tests for each endpoint's happy path, validation errors, permissions (user A can't see user B's data) and the auth flow, using a separate test database. Run them in CI on every push.

## Deployment

Run FastAPI with a production ASGI server behind a reverse proxy with HTTPS, apply database migrations with Alembic as part of deployment, and keep logs and error tracking from day one. My [DevOps and server management](/devops-server-management) service covers this part.

## FAQ

### Is FastAPI fast enough for a production mobile app?

For typical business apps, yes. Performance usually depends more on database queries, indexes and caching than on the framework. Profile slow endpoints and fix the queries first.

### FastAPI, Laravel, Node.js or Serverpod: which should I use?

All of them work well behind Flutter. FastAPI is great when you want Python, for example for AI and data features; Laravel when you want batteries-included PHP; Node.js for JavaScript teams; and Serverpod when you want Dart end to end.

### Should I use GraphQL instead of REST for a Flutter app?

REST is simpler to build, cache and debug, and it's enough for most apps. GraphQL helps when many different screens need different shapes of the same data. Start with REST unless you have that specific problem.

## Conclusion

A maintainable FastAPI backend for Flutter has thin routers, services for logic, repositories for data, Pydantic schemas as the contract, short-lived access tokens with refresh tokens, versioned endpoints, consistent errors, pagination and idempotent writes. Set these up on day one and the backend stays easy to extend as the app grows.

If you need a backend for your app, see my [backend development](/backend-development) and [API integration](/api-integration) services.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
