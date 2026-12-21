# Kapukai · DEMO-42 remedy rehearsal

**Can the person verify that $850 arrived and that both records were corrected?** The original ledger showed $580 on hold. Receipt alone answers only the first question.

This is a local simulation of a proposed AWS Step Functions workflow. Use the included fictional fixtures only. No cloud account, network, AI model, credentials or additional packages are required. Nothing sends money or messages, changes records, collects data or grants permission. AWS has not validated or run this definition.

## Run locally

From this folder with Python 3.10 or newer, run the five examples, inspect one full trace, then run the tests.

```sh
python3 -B replay.py
python3 -B replay.py --case human-receipt --json
python3 -B -m unittest -v
```

The JSON output contains the original sample, rule, readback results, proposed owner, next step and a local state trace. The interpreter handles only the constructs used here. It runs isolated copies sequentially to reproduce branch outputs. It does not model cloud performance or concurrency.

| Fixture | Expected outcome | Who acts next |
| --- | --- | --- |
| human-receipt | HOLD | Ledger custodian and portal custodian check their own records. |
| ai-stale | HOLD | Portal custodian checks why the obsolete version remains visible. |
| human-revoked | REVOKED | Supervisor reassesses permission. The original ALLOW decision remains visible. |
| hybrid-complete | DEMO_VERIFIED | Facilitator retains the reviewed example. |
| hybrid-reopened | REOPEN | Independent reviewer looks into a later portal regression. No action is replayed. |

## Decision rules

1. Preserve the supplied snapshot separately. Confirm the fixed notice N-01, ledger L-09, original discrepancy, reviewer mode and prior state. In this exercise, human, AI and hybrid describe the source of a suggestion. All face the same verification rules.
2. Require a supervisory grant, AUTH-16, for record correction C2 only. Denial, dispute, revocation, incorrect scope and missing evidence block completion. A run that stops early leaves the checks array empty.
3. Compare three evidence records independently. The person's March 15 receipt may predate correction. The March 17 ledger readback must correspond to AUTH-16 and C2. The March 18 portal view must reference that corrected ledger. The portal is a dependent copy and supplies evidence of propagation only. It cannot corroborate the original entitlement.
4. Require a separate March 19 review and current permission at that review. A failed check following prior verification reopens review. A new discrepancy never authorizes a duplicate payment.

**Limits.** The exercise checks exact fictional identifiers, amounts, versions, labels and status values. The numbers in identifiers encode the scripted event order. The workflow does not authenticate a person, check a digital signature, query live permission, prove chronology or establish that the original entitlement was valid. Each run evaluates one supplied snapshot. There is no durable history or automatic monitoring. The result DEMO_VERIFIED applies only to the scripted exercise. The operator would need independent source verification, explicit current authority, release approval, privacy and cost controls before considering cloud use.

## Regression record

Ten local tests passed on Python 3.12.16. The tests cover 24 combinations of three modes and eight evidence-presence patterns, plus 594 single-field removal or malformed-value checks across 33 fields and three modes. No incomplete pattern or malformed sample passed the final gate. With only the portal revision changed from C2 to C1, two of three source checks still passed and the overall result went on hold. Restoring C2 restored the baseline trace. The authority gate is a deliberate shared dependency. A functioning browser exercise needs no AWS runtime.

## AWS references

The JSONPath definition in `remedy.asl.json` uses [Choice](https://docs.aws.amazon.com/step-functions/latest/dg/state-choice.html) for ordered conditions with presence guards and defaults, [Parallel](https://docs.aws.amazon.com/step-functions/latest/dg/state-parallel.html) for the three readbacks, and [Pass](https://docs.aws.amazon.com/step-functions/latest/dg/state-pass.html) with [ResultPath](https://docs.aws.amazon.com/step-functions/latest/dg/input-output-resultpath.html) to keep results separate from the original evidence. The specific approval and proof rules are Kapukai design choices.
