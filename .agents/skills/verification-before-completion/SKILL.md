---
name: verification-before-completion
description: Verify evidence before declaring a LostPaws change complete or recommending a release or handoff.
---

# Verification before completion

Match the evidence to the exact change and revision. For instruction or setup work, check discovery, version, file scope and how to undo the change. For an ordinary UI change, use the affected preview path and the existing CI result. For data, authentication and policy changes, preserve the required targeted database and security evidence. Reuse a current passing run for the exact revision when it covers the claim.

Record the tested revision, result, skipped checks, next owner and stopping condition in the exact issue or pull request. Retain separate evidence of merge, deployment and acceptance. A review, label or passing test supplies evidence for the owner's decision.

Adapted from Superpowers 7.0.2, `verification-before-completion`, with the upstream MIT notice next to this file.
