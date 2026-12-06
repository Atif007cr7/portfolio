---
title: WhatsApp Business API for Bookings & Alerts | Atif
h1: Using the WhatsApp Business API for bookings and notifications: a developer's guide
description: Send booking confirmations and reminders with the WhatsApp Business Platform: templates, the 24-hour window, webhooks, opt-in and per-message pricing.
date: 2026-12-07
tags: WhatsApp, Automation, Backend
cover: /assets/blog/whatsapp-business-api-booking-notifications/cover.png
coverAlt: WhatsApp Business API cover showing a booking confirmation template, a reminder, the 24-hour customer service window and a webhook to the backend
services: api-integration, business-automation
---

To send booking confirmations and reminders on WhatsApp from your own system, you use the WhatsApp Business Platform's Cloud API. Your backend sends pre-approved **template messages** for anything the business starts, such as confirmations, reminders and follow-ups, and receives customer replies through a **webhook**. When a customer messages you, a 24-hour customer service window opens, and during it you can reply with normal free-form messages. Meta charges per message.

I integrate WhatsApp into booking systems and AI booking bots for appointment businesses. This guide covers the parts you need to get right, with the rules checked against Meta's own documentation.

## WhatsApp Business app vs the Business Platform

The free **WhatsApp Business app** on a phone is for manual chatting. The **WhatsApp Business Platform** (the API) is for software: sending messages from your booking system, connecting a bot, or letting several staff members reply from a shared inbox. This post is about the platform.

You can use the Cloud API directly from Meta, or go through a Business Solution Provider (BSP) that adds dashboards, inboxes and support on top. Going direct gives more control; a BSP can be faster to set up and easier for non-technical teams.

## The rules that shape your design

### The 24-hour customer service window

According to Meta's [pricing documentation](https://developers.facebook.com/docs/whatsapp/pricing), when a user messages the business, a 24-hour customer service window starts, and it resets each time the user messages again. While the window is open, the business can send non-template messages. When it's closed, the business can only send template messages.

In practice:

- A customer asks "do you have a slot tomorrow?" and the bot or staff can reply normally
- A reminder the day before an appointment, when the customer hasn't messaged recently, must be a template
- Your backend must track when each customer last messaged, so it knows which kind of message it can send

### Template messages

Templates are message formats you submit for approval in advance, with placeholders for variable details. For example:

> Hi {{1}}, your {{2}} appointment at {{3}} is confirmed for {{4}}. Reply CHANGE to reschedule.

Templates belong to categories, such as utility (confirmations, reminders, updates), marketing (offers, promotions) and authentication (one-time passwords). Choose the category honestly: a "reminder" that's really a promotion can be rejected or recategorised. Keep templates short, clear and specific.

### Pricing

Meta's pricing page states that since 1 July 2025, Meta charges on a per-message basis, replacing the earlier conversation-based model. Rates depend on the template category and the recipient's country, and Meta has updated the rules for specific categories since then, including changes effective 1 October 2026. Check the [current pricing page](https://developers.facebook.com/docs/whatsapp/pricing) before quoting costs to a client, and build cost tracking into your system.

### Opt-in

WhatsApp requires that people agree to receive messages from the business. Collect opt-in clearly, for example a checkbox on the booking form saying the customer will receive booking updates on WhatsApp, store when and how they agreed, and make it easy to opt out. Messaging people who didn't agree leads to blocks and reports, which can lower your number's quality rating and limit your sending.

## Setting up

The main steps, in order:

1. Create a Meta Business account and complete business verification
2. Create an app in Meta's developer dashboard and add the WhatsApp product
3. Add and verify the phone number the business will send from
4. Create a system user and a permanent access token for your server
5. Submit your message templates for approval
6. Configure your webhook URL and subscribe to message events

Business verification and template approval can take time, so start them early in the project.

## Sending a template message

Your backend sends messages with an HTTP request to the Graph API's messages endpoint for your phone number ID. A booking confirmation looks like this:

```python app/whatsapp.py
import httpx

async def send_booking_confirmation(phone: str, name: str, service: str, when: str):
    payload = {
        "messaging_product": "whatsapp",
        "to": phone,                          # international format, digits only
        "type": "template",
        "template": {
            "name": "booking_confirmed",
            "language": {"code": "en"},
            "components": [{
                "type": "body",
                "parameters": [
                    {"type": "text", "text": name},
                    {"type": "text", "text": service},
                    {"type": "text", "text": when},
                ],
            }],
        },
    }
    async with httpx.AsyncClient(timeout=10) as client:
        r = await client.post(
            f"https://graph.facebook.com/{API_VERSION}/{PHONE_NUMBER_ID}/messages",
            headers={"Authorization": f"Bearer {ACCESS_TOKEN}"},
            json=payload,
        )
    r.raise_for_status()
    return r.json()["messages"][0]["id"]      # store this to match status updates
```

Store the returned message ID with the booking. Status webhooks later tell you whether it was sent, delivered, read or failed.

## Receiving messages with a webhook

Meta calls your webhook URL for incoming messages and status updates. Two things are essential.

**Verification:** when you register the URL, Meta sends a GET request with a challenge that you must echo back if the verify token matches yours.

**Signature checking:** every POST carries an `X-Hub-Signature-256` header, an HMAC of the raw request body using your app secret. Verify it before trusting the payload:

```python app/webhook.py
import hashlib, hmac
from fastapi import FastAPI, Request, HTTPException, Response

app = FastAPI()

@app.get("/webhooks/whatsapp")
def verify(request: Request):
    q = request.query_params
    if q.get("hub.mode") == "subscribe" and q.get("hub.verify_token") == VERIFY_TOKEN:
        return Response(q.get("hub.challenge"), media_type="text/plain")
    raise HTTPException(403)

@app.post("/webhooks/whatsapp")
async def receive(request: Request):
    body = await request.body()
    expected = "sha256=" + hmac.new(APP_SECRET.encode(), body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, request.headers.get("X-Hub-Signature-256", "")):
        raise HTTPException(400)
    queue.enqueue(body)        # process in the background, reply fast
    return {"ok": True}
```

Respond quickly and process messages in a background job. Webhooks can be retried, so handle each message ID only once, the same idempotency idea I use for payment webhooks in my [Razorpay Flutter tutorial](/blog/razorpay-flutter-integration).

## A booking flow that works

Here's the flow I use for appointment businesses:

1. **Booking created** in the app, website or by staff, with WhatsApp opt-in
2. **Confirmation** sent immediately as a utility template, with the date, time and a "reply to change" note
3. **Reminder** sent a set time before the appointment, also a template, with quick-reply buttons such as "Confirm" and "Reschedule"
4. **Customer replies** and the 24-hour window opens, so a person or an AI assistant can handle the change in normal conversation
5. **Follow-up** after the visit, such as a review request, only if the customer agreed to that kind of message

If you add an AI assistant at step 4, it should use tools that read and write the real booking system, never guess availability. I explain that design in [how I build AI booking bots](/blog/ai-booking-bot-for-appointment-businesses).

## Common mistakes

- **Sending free-form messages outside the window,** which fail; always check the window first
- **No opt-in records,** which makes complaints hard to answer
- **Phone numbers in the wrong format;** normalise to international format when you save them
- **Ignoring failed status webhooks,** so the business thinks reminders went out when they didn't
- **Long, vague templates** that get rejected or ignored by customers
- **Processing webhooks slowly** inside the request, causing retries and duplicates

## FAQ

### Can I send bulk promotional messages with the API?

You can send marketing templates to customers who opted in to receive them, within your messaging limits and WhatsApp's policies. Sending unwanted promotions quickly leads to blocks and lower quality ratings, so be selective.

### Do I need a separate phone number for the API?

Plan on a dedicated business number for the platform and check Meta's current onboarding options for numbers already used in the WhatsApp Business app. The number must be able to receive a verification code during setup.

### Can a WhatsApp bot handle bookings fully automatically?

Yes, if it's connected to the real booking system and can check availability and create bookings through your backend. Keep an easy handover to staff for unusual requests and complaints.

## Conclusion

WhatsApp works well for booking confirmations and reminders when you design around its rules: templates for messages the business starts, free-form replies inside the 24-hour window, clear opt-in, verified webhooks, idempotent processing and per-message cost tracking. Get those right and WhatsApp becomes a reliable channel your customers already use.

If you'd like WhatsApp connected to your booking system or app, see my [API integration](/api-integration) and [business automation](/business-automation) services.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
