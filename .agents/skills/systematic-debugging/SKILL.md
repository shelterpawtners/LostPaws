---
name: systematic-debugging
description: Trace a material LostPaws defect or unexplained failure to its source within the active assignment.
---

# Systematic debugging for LostPaws

Start with the affected journey, environment, revision and expected behavior. Use the smallest safe evidence source that distinguishes a product problem from a setup problem. Follow the failing value or decision through the relevant boundary. Compare a working path and change one assumption at a time.

Use synthetic data for database or authorization diagnostics. Keep credentials and customer information out of diagnostics. Prefer an existing preview, CI result or focused check that answers the question. Run a broader suite when the assignment or repository gate calls for it. Record the cause, exact evidence and any remaining uncertainty in the assigned issue or pull request.

Adapted from Superpowers 7.0.2, `systematic-debugging`, with the upstream MIT notice next to this file.
