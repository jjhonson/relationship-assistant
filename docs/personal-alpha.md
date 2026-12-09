# Personal alpha: From memory to meaningful connection

This document sets out the product intent and owner acceptance criteria for the private single-owner alpha. The [README](../README.md) describes the current implementation.

## What problem are we solving?

Interesting things happen in our lives, and we know people who might appreciate them, benefit from them, or share the interest. But the connections between those moments and those people often get lost in the work of remembering, preparing, following up, and keeping track.

Relationship Assistant aims to reduce that work without taking the human part out of the relationship. It should suggest **relevant subjects, ideas, shared context, or contributions** for a one-to-one connection. It should not tell people to contact someone merely to satisfy a cadence, and it is not trying to become a sales CRM.

## The experience we want

1. **Remember:** A quick text or selected photo creates or enriches a person and dated memories. Missing facts stay missing; ambiguous names require care.
2. **Notice:** From a person or a meaningful personal moment, find a small number of credible reasons to connect, based on actual evidence. 'Nothing worth suggesting right now' is a valid result.
3. **Connect:** Help prepare a specific one-to-one interaction. The person remains in control of what to say, how to say it, and whether to send.
4. **Learn:** Record what really happened, from a new message, conversation or deliberately captured note. Distinguish planned, sent, scheduled, and occurred.
5. **Improve:** The accumulated record makes future interactions more natural, not just more frequent.

## Memory and correction

An original note can remain pending when interpretation fails. A deliberately selected image can contribute transcribed text and visible observations alongside the owner's own words. The app discards the original image. A pasted third-party conversation has a different retention policy. Its receipt holds bounded structured observations with provenance. Dates, speaker labels and the selected person matter to the meaning of each item. [Capture clarification](product/home-capture-clarification.md)

Completing an owner promise, dismissing a suggestion and correcting a false interpretation have different consequences. A dismissal applies to the suggestion and its evidence. An explicit edit can remain authoritative after the original source is removed. Connection history distinguishes prepared, sent, replied, scheduled and occurred. The owner confirms the event and date. An unsent draft supplies no evidence of contact. [Worked examples](product/relationship-depth-outcomes.md)

## Interpreting the fictional benchmark

The benchmark pairs invented message threads with an as-of date and an independent expected result. The evaluator checks source citations, dates, open commitments and permitted classifications. Ambiguous relationships can have several defensible interpretations. Tags and suggested subjects also need human judgment. The owner's own relationship goals stay outside inference. The development-only benchmark endpoint uses a model when explicitly configured. The ordinary test suite uses fixtures. [Benchmark cases](../src/lib/inference-benchmark.ts) · [Prompt contract](../src/lib/inference-prompt.ts)

## Personal-alpha acceptance test

Using a small curated set of real relationships, we should be able to open a person, get a credible suggestion sourced to actual history or a meaningful moment, decide to act (or not), and then record the result. At least one person-first and one moment-first experience should be live rather than scripted. We will judge success by whether the product enables a valuable human connection that might otherwise have been missed, not by the number of recommendations or messages.

Before the private pilot expands beyond a few records, relationship memory must live outside the disposable Codespace environment, with a documented migration, independent backup, and verified restore.

## Future idea: relationship progress, not activity scoring

The owner may later explore goal progress or thoughtfully designed gamification. Do not equate relationship depth with contact frequency, gamify private information, or imply that every relationship must advance. This is deferred until the closed-loop product can distinguish proposed, sent, replied, and meaningful outcomes, and until there is actual use evidence.

## Non-goals for the alpha

- Autonomous or bulk outbound messaging; sales pipeline follow-up; contact-frequency quotas.
- Full passive ingestion of email, social platforms or browsing history, or permission scopes beyond what the user separately authorizes.
- Polished visual design, subscriptions, commercial onboarding, multi-tenant account management, or a generalized social graph.
- Publishing private people, correspondence, original cards, raw transcripts, private test data or API keys as development artifacts.

## How this repository documents progress

Product issues identify outcomes and tradeoffs. Small PRs carry code, tests, and decisions. Public examples use synthetic people and content. The contribution graph is a byproduct of doing real work, not a metric to optimize through filler commits.
