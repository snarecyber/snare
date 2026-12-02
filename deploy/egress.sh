#!/bin/sh
# Drop every NEW connection that starts inside the traps network, so a trap can never be used to reach out.
# Replies to inbound attackers (ESTABLISHED) still flow. Idempotent; run after Docker starts.
set -e
SUBNET=172.31.250.0/24
iptables -C DOCKER-USER -s $SUBNET -m conntrack --ctstate NEW -j DROP 2>/dev/null || iptables -I DOCKER-USER -s $SUBNET -m conntrack --ctstate NEW -j DROP
echo "snare egress block in place"
