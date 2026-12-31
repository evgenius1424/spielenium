# Remote protocol checks

Run from the repository root with Rust stable and the workspace dependencies installed.

```sh
cargo install --locked --version '=0.24.12' tla-checker
bash apps/remote/spec/check.sh
LARGE=1 TRACES=/tmp/remote-traces bash apps/remote/spec/check.sh
SEEDS=10000 pnpm --filter remote exec vitest run chaos
FIRST_SEED=6 SEEDS=1 pnpm --filter remote exec vitest run chaos
```

The runner first checks a bad invariant, a deadlock, unfair stuttering, an impossible eventuality on a loop, and the same progress action under weak fairness. This release reports exit 1 for several distinct failures. We require matching diagnostics. Every protocol model also has a negated reachability witness and one run per disabled guard. Only the deck sort trace is checked in, because the deck test reads it. Set TRACES to write the counterexample of every mutant run. Those inform hand-written schedules, not automatic refinement checks.

No symmetry or quick mode. Caps are 200,000 states and depth 200. Only completed positive runs count. Clocks are explicit ranks, never an enumeration of Nat. Counts below are reachable states for the positive configurations.

| Model       | Bounds and result                                                                                                                                         | Assumptions                                                                                                                                                          |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calibration | 2 states under fairness                                                                                                                                   | A continuously enabled advance eventually runs.                                                                                                                      |
| Digest      | Two replicas with different additions under the same winning clock, one exchange at a time, 25 states. Checks eventual agreement and no pulls when equal. | Collision-free content tokens. Strong fairness for both advertisement directions and weak fairness for comparison, pull and delivery. Failed attempts stutter.       |
| Gossip      | Two simultaneous offline writers, n=1, ordered writer IDs. Path/full counts for 2, 3 and local-only 4 nodes are 5/5, 11/17 and 19/65.                     | Eventual connection and weak fairness of a useful repair while divergence persists. Sets stand for contributions including marks. The head is implicit.              |
| Registers   | 728. Two devices, two snapshot slots, ranks 0–3. One optional offline edit, repeated join/leave, independent name, label and removal ranks.               | After edits and partitions cease, a successful two-way round is weakly fair. Deliveries can repeat or arrive stale. The slots abstract directions and fragmentation. |
| Deck        | 32. Three same-position additions in arbitrary order, one remove and one show.                                                                            | Safety only. Sorted insertion represents the canonical projection. A tombstone masks the item even if it arrives later.                                              |
| Transfer    | 10. One hash, two sources, one retry interval, verify and put separated.                                                                                  | Weak fairness of want, receive, check and put. The good peer stays available through the retry. Failure combines lack, leave and timeout.                            |
| Queue       | 106. Five hashes, four slots, one urgent selection.                                                                                                       | Eligible sources. Checks logical request capacity, not bytes already queued in SCTP.                                                                                 |
| Lifecycle   | 160. Two decks, one import, restore, one rival collector, crash/reload, saved counter 2–3.                                                                | Safety only. Completed puts are durable. Exclusive cleanup excludes the other collector.                                                                             |
| Connection  | 12. One half-open room, timeout, elapsed cooldown, leave, one failed join, replacement, late event and close.                                             | Weak fairness of probing, timeout, leaving and an eventually successful join unless closed.                                                                          |
| Stage       | 48. Two choices, pending preparation, reveal, load and blank.                                                                                             | After a final unblanked command, preparation, reveal and load are weakly fair. Assumes available decodable media.                                                    |

## Transport and implementation boundary

In @trystero-p2p/core 0.27.0, dist/peer.mjs calls createDataChannel("data") with default reliable ordered delivery. dist/room.mjs exitPeer checks currentDirect against the departing peer before removing the entry and emitting leave. dist/emitter.mjs invokes live listeners synchronously. An old direct connection closing inside the same room does not establish a stale leave for its replacement. The adapter fences callbacks by Room instance across rejoin. A bare peer ID supplied by a different Link implementation cannot identify a generation.

Loss abstracts send rejection, teardown and a receiver that has not registered the peer. The two independent rooms, retries and snapshots can duplicate and reorder application updates. The randomized harness deliberately allows even more reordering. Three engines run on a path or mesh with a partition, restart, duplicated and stale messages, one file, bad data, virtual time and a reliable drain. Control messages cross a JSON boundary on each delivery. The harness compares copied file contents, shuffles commands including backup restore and checks that a final heartbeat produces no replies or notifications. Separate schedules exercise SHA-256, eight files, source loss, sleeping peers and storage write prefixes. CI runs 64 seeds in the normal test task.

## Limits

These are separate bounded models. No proof connects the TypeScript or browser to the TLA+ actions. Mutants represent failure classes and do not encode all historical code. We did not exhaust every await, crash during migration, quota failure, stale-deck age, arbitrary concurrent reset/delete, unbounded retry, or combined topology and file schedule. The screen model checks local readiness, not pixels, autoplay policy, cross-fades or instant knowledge on another device. No progress guarantee covers a disconnected graph, permanently bad source, or a route requiring a phone to cache an original over its 50 MB limit.

Clocks identify writes per register. A merged snapshot can gain marks or items without changing its winning clock. UUID uniqueness, honest well-formed writers and successful storage are assumptions. Quota fallback is volatile. Wire validation limits malformed data and clock jumps, not abuse by authorized participants. A jump over one million operations needs an intermediate sync. The screen projects an unavailable live ID to null and retains the underlying intent for delayed decks. Local deletion forgets a deck, not a distributed ban on presenting it again.
