# FISCO BCOS verification - 2026-10-28

Core real-chain workflow passed on WSL2 Ubuntu 22.04, FISCO BCOS Air 3.16.4, non-SM EVM, chain ID 20200. Tested Web3 RPC: http://127.0.0.1:18546 (node1).

Deployment, election creation, eligibility, publication, browser-signed voting and independent event counting succeeded. Election #2 has one eligible voter and one vote for option #2. The immutable source/artifact was not redeployed during voting.

Contract: 0x32b252b0edbd4699375eFB3E1075fAEa8aEF2EAD

Vote: 0x2fc30ee74d9f51f2341c063f4c48e05d27d485247a4cdeadfa71215ba5b8ffd6, status 0x1, block 17.

Fixed-snapshot audit at block 17: contract 1, events 1, unique voters 1, tallies [0, 1, 0], no inconsistencies. Snapshot hash: 0xf3a170d7a06409e4232be475ec5ac6a96d4ff05d1ce99030798e89a9d70156f4. The user also confirmed the main application's audit shows these matching totals.

Read-only real-node simulations rejected changing a published eligibility list (RulesFrozen), publishing twice (AlreadyPublished), unauthorized organizer administration (NotAdmin), ineligible voting (NotEligible), and repeat voting (AlreadyVoted). The main UI disables voting after the successful ballot.

Compatibility fixes verified:
- Direct receipt polling avoids ethers parsing an oversized BCOS native nonce.
- feature_evm_timestamp must be enabled via the native administrator console, then another transaction advances its activation block.
- Publication has one in-page signing dialog. Wall-clock deadlines are checked both before preparing and after confirming a transaction; errors remain in the transaction panel.
- BCOS range log queries omitted recent events. Exact-block eth_getLogs calls with explicit topics: [] work; topics are filtered locally, including election IDs, wallet addresses, null wildcards and OR filters. ethers' empty-topic normalization is bypassed with raw RPC. Up to eight exact blocks are read concurrently. This costs more RPC requests for long histories.
- Public receipts can be read while a stored wallet is locked, or using a validated voter URL parameter. Neither enables signing.

Validation: 12 targeted network, RPC, receipt and exact-block log regression tests passed; production build passed. Browser receipt list now visibly contains election #2 / option #2 / block #17.

Final confirmations:
- Browser download completion: the user confirmed both vote-receipt-2.json and chainvote-audit-2.json were saved after receiving the exact UI steps. The automation download event timed out, so this confirmation is user-reported; file contents were not independently re-read.
- Verified post-deadline validation: PASSED after the user advanced block 18: phase 3 (Ended), VotingClosed returned for another vote, final tally [0, 1, 0] and one event. Snapshot hash: 0x80254dfed75ecc938d8624643038801e11184942d5e3e1644a6a085416c2fc1e. Air produces no idle blocks; the start snapshot was advanced in block 16 by reasserting the administrator's existing organizer role.
- Node recovery PASSED: after the old node0 process 5456 resisted TERM, the user ran the identity-checked recovery helper and restarted it as PID 6791. Logs showed synchronization through block 18. Browser RPC queries then confirmed all four ports 18545-18548 return the same block 18 hash: 0x80254dfed75ecc938d8624643038801e11184942d5e3e1644a6a085416c2fc1e. The native console can be pinned to node1 with FISCO_CONSOLE_RPC_PORT=20201 bash infra/fisco/console.sh.

The user's WSL commands started the chain and initialized features because the agent's shell could not enter WSL. No key or wallet password is needed for reading or auditing. Raw chain/runtime files and keys must not be distributed in source archives.

Machine-readable evidence: fisco-validation-20261028.json. Historical Ethereum tests are separate and are not FISCO validation.

Node0 recovery: the normal stop script timed out and the start script reported the same PID 5456. Added infra/fisco/recover-node0.py; default mode only inspects. --restart verifies both /proc cwd and executable, checks the process start time and uses pidfd-bound signals, tries TERM for 3 seconds and escalates to KILL only for that verified process, then runs the existing start script. No data files are deleted or rebuilt. Syntax was checked locally; the user executed live WSL recovery, and four-node synchronization was independently verified afterward.

Final outcome: the requested local FISCO workflow (deployment, create, eligibility, publish, vote, vote rejection checks, ended-state check, independent counting, receipt/report download and four-node synchronization) is verified. No outstanding requested checks remain. The idle-block and exact-block RPC performance characteristics documented above still apply.
