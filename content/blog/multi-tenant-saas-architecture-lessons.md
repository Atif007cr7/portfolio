---
title: Multi-Tenant SaaS: Lessons From a Salon App | Atif
h1: Multi-tenant SaaS architecture: lessons from building a salon booking platform
description: How to design a multi-tenant SaaS: tenant isolation in the database, per-tenant settings, roles, time zones, billing and onboarding, from a salon platform.
date: 2026-12-07
tags: SaaS, Architecture, Backend
cover: /assets/blog/multi-tenant-saas-architecture-lessons/cover.png
coverAlt: Multi-tenant SaaS architecture cover showing several salons sharing one app and backend, with each salon's data kept separate by tenant ID
services: web-app-development, backend-development
---

A multi-tenant SaaS serves many businesses from one codebase and one deployment, while keeping each business's data completely separate. For most small and medium SaaS products, the right starting point is a shared database where every table has a `tenant_id`, enforced in one central place in the backend, and ideally by the database itself. Get that rule right on day one, because fixing a data leak between customers later is far harder than designing it out.

I built a salon booking SaaS, where each salon signs up, sets up its services and staff, and takes bookings from its own customers. This post covers the decisions that mattered most, and the mistakes I'd warn anyone about.

## What "tenant" means

A tenant is one paying customer of your SaaS: one salon, one clinic, one school. Inside a tenant there are users (owner, managers, staff) and the tenant's own customers. Sometimes a tenant has several branches, which adds a level below the tenant.

Decide early what a tenant is in your product. For a salon platform I treat the business as the tenant and branches as a child entity, because the owner wants one login, one bill and reports across all branches.

## Three ways to isolate data

| Approach | How it works | Good for | Downsides |
|---|---|---|---|
| Shared tables | Every row has `tenant_id` | Most small and medium SaaS | One missing filter can leak data |
| Schema per tenant | Same database, one schema each | Moderate number of tenants with stricter isolation | Migrations run per schema |
| Database per tenant | Separate database each | Large or regulated customers | Most expensive to operate |

I started with shared tables, which is what I'd recommend to most founders. It's the cheapest to run, the simplest to migrate and the easiest to report across. You can move a large customer to its own database later if they need it.

## Enforcing tenant isolation

The danger with shared tables is a single query that forgets `WHERE tenant_id = ?`. One forgotten filter on one endpoint can show one salon's customers to another. So the rule should never depend on remembering.

### Resolve the tenant once, per request

Every authenticated request carries the user's identity. The backend looks up which tenant that user belongs to and stores it in the request context. Endpoints never accept a tenant ID from the client for data access; a user who sends someone else's tenant ID must get nothing.

### Filter in one place

Use a data access layer that adds the tenant filter automatically. In an ORM, that might be a base repository or query scope that every model uses. Here's the idea in Python:

```python app/db/tenant.py
class TenantRepository:
    def __init__(self, session, tenant_id: str):
        self.session = session
        self.tenant_id = tenant_id

    def query(self, model):
        return self.session.query(model).filter(model.tenant_id == self.tenant_id)

    def add(self, obj):
        obj.tenant_id = self.tenant_id   # never trust a tenant_id from the request body
        self.session.add(obj)
```

### Let the database enforce it too

PostgreSQL's row-level security (RLS) can enforce the same rule inside the database: you set the current tenant on the connection, and a policy hides every row from other tenants. Even if a developer writes a raw query without the filter, the database returns nothing it shouldn't. It adds some complexity to connection handling, but for data as personal as customer bookings, I think it's worth it.

### Test for leaks

I write tests that create two tenants with similar data, log in as tenant A and call every endpoint with tenant B's IDs. Every one must return "not found". This test suite is the one I'd keep even if I deleted all the others.

## Unique constraints include the tenant

A classic bug: a unique constraint on `phone` in the customers table. Then a customer who visits two different salons can only exist in one of them. Uniqueness in a multi-tenant app is almost always per tenant: `UNIQUE (tenant_id, phone)`, `UNIQUE (tenant_id, service_name)`. Check every unique index with this in mind.

## Roles and permissions

A salon owner, a branch manager and a stylist need different access. I keep roles simple and fixed at first:

- **Owner:** everything, including billing and staff management
- **Manager:** bookings, customers and reports for assigned branches
- **Staff:** their own schedule and bookings

Permissions are checked on the server for every action, not just hidden in the UI. Resist building a fully custom permission editor until customers clearly need it; it's a lot of work and easy to get wrong.

## Per-tenant settings

Each salon has different opening hours, holidays, slot lengths, cancellation rules, tax settings and message templates. Store these as structured settings per tenant (and per branch where it differs), with sensible defaults so a new salon can start taking bookings in minutes.

Avoid putting tenant-specific behaviour in code, like `if tenant == 'xyz'`. Once you start, every special case becomes permanent. Make it a setting or say no.

## Time zones and dates

Even in a single-country product, store timestamps in UTC and keep each tenant's time zone as a setting. Calculate "today's bookings" and opening hours in the tenant's zone. It costs nothing at the start and saves a painful migration if you ever sign a customer abroad. Store dates of appointments together with the time zone used to book them.

## Onboarding

The first ten minutes decide whether a trial user becomes a customer. A good onboarding flow:

1. Sign up with business name and owner details
2. Pick a template (salon, spa, barber), which pre-fills common services
3. Add staff and working hours
4. Share a booking link
5. Make a test booking

Everything else, like branding, taxes and integrations, can wait until after the first booking.

## Billing and plan limits

Plans usually differ by number of branches, staff or messages. Keep plan limits as data, checked in one service, not scattered through the code. Decide early what happens when a payment fails: a grace period, then read-only access, never sudden deletion of a business's data.

For Indian customers, recurring payments through a payment gateway have their own rules for mandates and authentication. I covered the payment side in my [Razorpay Flutter integration tutorial](/blog/razorpay-flutter-integration), and the same server-side verification principles apply to subscriptions.

## Notifications and AI on top

Once the core is solid, the features customers love are reminders on WhatsApp and SMS, and increasingly an AI assistant that answers customers and books slots. Both should respect the tenant's settings and use the tenant's own message templates. I explain the bot side in [how I build AI booking bots](/blog/ai-booking-bot-for-appointment-businesses).

## Operating a SaaS

- **Per-tenant logging:** every log line includes the tenant ID, so you can investigate one customer's issue quickly.
- **Backups and restore:** test restoring a single tenant's data, not only the whole database. Someone will delete their services list by accident.
- **Data export and deletion:** let a tenant export their data and delete their account. It builds trust and is increasingly a legal expectation.
- **Noisy neighbours:** rate-limit per tenant so one busy customer can't slow down everyone else.

## FAQ

### Should I start with a database per tenant for security?

Usually not. A shared database with a central tenant filter, row-level security and leak tests is secure enough for most SaaS products and far cheaper to run. Offer a dedicated database later as a premium option if large customers require it.

### Which backend stack is best for a multi-tenant SaaS?

Any mainstream stack works: Laravel, FastAPI, Node.js or Serverpod with PostgreSQL. What matters more is enforcing tenant isolation in one place and testing it. Pick the stack your team knows best.

### How do I handle a customer with many branches?

Model branches as children of the tenant. Users belong to the tenant and get access to specific branches. Reports can then be per branch or across the whole business.

## Conclusion

Multi-tenancy is mostly about discipline: resolve the tenant once per request, filter in one place, let the database enforce it too, make unique constraints per tenant, and test for leaks constantly. Add per-tenant settings, UTC timestamps, simple roles and clear billing rules, and you have a foundation that can grow from a few customers to many.

If you're building a SaaS product, my [web app development](/web-app-development) and [backend development](/backend-development) services cover the full platform.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
