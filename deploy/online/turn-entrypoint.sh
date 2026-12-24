#!/bin/sh
set -eu
: "${TURN_SECRET:?Configure TURN_SECRET}"
: "${NEBULA_API_HOSTNAME:?Configure NEBULA_API_HOSTNAME}"
: "${PUBLIC_IP:?Configure PUBLIC_IP}"
umask 077
cat > /tmp/nebula-turn.conf <<EOF
listening-port=3478
min-port=49160
max-port=49260
external-ip=${PUBLIC_IP}${TURN_PRIVATE_IP:+/$TURN_PRIVATE_IP}
realm=${NEBULA_API_HOSTNAME}
use-auth-secret
static-auth-secret=${TURN_SECRET}
fingerprint
no-cli
no-multicast-peers
no-tls
no-dtls
total-quota=100
user-quota=8
log-file=stdout
EOF
exec turnserver -c /tmp/nebula-turn.conf
