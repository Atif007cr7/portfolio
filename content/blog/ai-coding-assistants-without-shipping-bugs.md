---
title: Using AI Coding Assistants Without Shipping Bugs | Atif
h1: How to use AI coding assistants without shipping bugs: a working developer's workflow
description: A practical workflow for coding with AI assistants and agents: small tasks, good context, tests first, careful review, security checks and client privacy.
date: 2026-12-07
tags: AI, Careers, Testing
cover: /assets/blog/ai-coding-assistants-without-shipping-bugs/cover.png
coverAlt: AI coding assistant workflow cover showing a loop of small task, context, tests, AI draft, human review and CI before merging
services: ai-development, web-app-development
---

AI coding assistants make you faster only if you treat their output like a pull request from a fast but inexperienced colleague: give them small, clear tasks with the right context, ask for tests, read every line of the diff, run it yourself, and check the security-sensitive parts by hand. The bugs come from accepting large changes you haven't understood.

I use AI assistants and coding agents every day for Flutter apps, backends and automation. This is the workflow that keeps my speed up without letting AI-written bugs reach clients.

## Why AI-written bugs are sneaky

AI-generated code usually looks clean, follows the style of the file and compiles. That's exactly why its mistakes are easy to miss. In my own work, the typical problems are:

- **Plausible but wrong logic,** like an off-by-one in date ranges or a time zone ignored
- **Missing edge cases:** empty lists, null values, network failures, duplicate requests
- **Inconsistent security:** an authorisation check on one endpoint but not its sibling
- **Invented APIs:** a method or package option that doesn't exist, or exists in a different version
- **Quiet scope creep:** changes to files you didn't ask about, "while it was there"

None of these are rare among human developers either. The difference is volume: AI produces code quickly, so you can accept a lot of unreviewed code quickly.

## 1. Give small, specific tasks

"Build the orders feature" produces a large, hard-to-review change. "Add an endpoint `POST /v1/orders/{id}/cancel` that only works for orders in `pending` status, returns 409 otherwise, and records who cancelled it" produces something you can check in a few minutes.

A good task description includes:

- What should change, and where
- Inputs, outputs and error cases
- Constraints: "don't change the public API", "use the existing repository class"
- How you'll know it works: the tests that should pass

This is the same skill as writing a good ticket for a junior developer, and it's one of the skills I mention in [how AI is changing developer jobs](/blog/how-ai-is-changing-developer-jobs).

## 2. Give the right context

Assistants do much better when they can see the relevant code: the model classes, the repository it should use, an existing endpoint to copy the style from, and your project conventions. Many tools support a project instructions file where you describe the architecture, commands and rules once. Keep it short and current.

Don't give the whole repository when one folder will do. Too much irrelevant context can make results worse, not better.

## 3. Ask for a plan before code

For anything bigger than a small function, ask the assistant to outline its plan first: which files it will touch, what it will add, and what it's unsure about. Reviewing a five-line plan is much faster than reviewing a 400-line diff, and you can correct a wrong approach before any code exists.

## 4. Tests first, or at least tests together

Tests are the best defence against plausible-but-wrong code. Two approaches work well:

- **You write the test, AI writes the code.** You define the behaviour precisely; the assistant makes it pass.
- **AI writes code and tests, you review the tests first.** Check that the tests actually test the edge cases, not just the happy path. AI-written tests sometimes assert whatever the code currently does, bugs included.

A quick check: break the code on purpose and see if a test fails. If nothing fails, the tests aren't protecting you. My [Flutter testing strategy](/blog/flutter-testing-strategy) post covers which tests to write for apps.

## 5. Review every line, with a checklist

I read AI diffs the way I'd review a colleague's pull request, with a few extra questions:

- Does it do exactly what I asked, and nothing else?
- Do the methods, packages and options it uses actually exist in the versions we use?
- What happens with empty, null, very large or duplicate input?
- What happens when the network or database fails?
- Is authorisation checked on the server for every action?
- Are errors handled and logged, not silently swallowed?
- Would I be able to explain this code to someone else?

If I can't explain it, I don't merge it. I either ask the assistant to simplify it or rewrite it myself.

## 6. Run it yourself

Compiling isn't working. Run the app, call the endpoint, tap through the screen, try the failure cases. For Flutter apps, that means a real device for anything involving performance, permissions or layout on small screens.

## 7. Be extra careful in these areas

Some code deserves a slow, manual review no matter who wrote it:

- **Authentication and authorisation**
- **Payments**, including signature verification and webhooks; see my [Razorpay integration tutorial](/blog/razorpay-flutter-integration) for what correct looks like
- **Database migrations,** especially ones that delete or transform data
- **Cryptography and secrets handling**
- **Anything with customers' personal data**

In these areas, I often write the core logic myself and use the assistant for the surrounding code and tests.

## 8. Watch dependencies

Assistants sometimes suggest packages that are outdated, unmaintained or don't exist. Attackers have started publishing malicious packages under names that AI tools tend to invent. Before adding any dependency:

- Check it exists on the official registry (pub.dev, PyPI, npm)
- Check who publishes it, when it was last updated and how widely it's used
- Prefer the platform's built-in features or well-known packages

## 9. Keep secrets and client code safe

- Never paste API keys, passwords or production data into an AI tool
- Check whether your client allows their code to be sent to third-party AI services, and which ones; some contracts don't
- Use your tool's settings to exclude secret files from context
- Prefer business or enterprise plans with clear data terms for client work

## 10. Let agents work, but in a sandbox

Coding agents can now run commands, edit many files and open pull requests. That's useful for well-defined tasks like upgrading a dependency or adding tests. Give them:

- A branch, never your main branch directly
- Limited permissions: no production credentials, no deploy rights
- A clear definition of done, ideally passing tests
- A human review before merge, with CI running the full test suite

## Keep commits small

Commit after each small, reviewed step. If the next AI change goes wrong, you can throw it away without losing good work. Small commits also make it easy to find which change introduced a bug.

## FAQ

### Do AI coding assistants make code worse?

They can, if you accept large changes without review. Used with small tasks, good context, tests and careful review, they speed up the boring parts and leave you more time for the parts that need thought.

### Should I tell clients I use AI tools?

I think so, especially if their code goes to a third-party service. Some clients are happy with it, some have rules about which tools are allowed, and some don't allow it at all. Asking first avoids problems later.

### Which tasks should I never give to an AI assistant?

There's no hard list, but be most careful with security, payments, data migrations and anything you don't understand well enough to review. If you can't judge whether the output is right, you shouldn't ship it.

## Conclusion

AI assistants are excellent at producing a first draft. Your job is everything around the draft: a clear task, the right context, a plan, tests that would catch the bug, a line-by-line review, running the code, and extra care with security and dependencies. Keep changes small and reviewed, and you get the speed without the bugs.

If you need a developer who uses AI tools responsibly, see my [AI development](/ai-development) and [web app development](/web-app-development) services.

**Need a Flutter app or AI automation?** [Hire me](/#contact) and tell me what you're building. I'll reply with honest next steps.
