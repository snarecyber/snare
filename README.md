# Snare

A deception network: decoy services that look vulnerable, record everything attackers try, and never run
or relay any of it. Crypto-specific traps (an "open" Ethereum RPC node, bait `.env` files with canary keys)
sit next to the classic ones.

    npm run sensor     # all traps on high ports (ssh 2222, telnet 2323, redis 6380, web 8088, rpc 8545)
    npm run attack     # plays an attacker against them (local development only)

Safety rules the traps keep:
- attacker input is stored and answered from scripts, never executed; wget/curl are answered with a timeout
- no outbound connections at all (no Redis replication, no SSH forwarding, no downloads)
- per-IP and total connection caps, a byte cap and a time cap per session
- bait secrets are unique per requester (canaries): reuse anywhere ties the attempts together
