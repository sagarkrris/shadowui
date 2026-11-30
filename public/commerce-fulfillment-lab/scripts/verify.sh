#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
checkout=http://127.0.0.1:8081
fulfillment=http://127.0.0.1:8084
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

fail() { printf '%s\n' "$1" >&2; exit 1; }
id() { uuidgen | tr '[:upper:]' '[:lower:]'; }
get_until() {
    local url=$1 pattern=$2 body
    for ((attempt=0; attempt<90; attempt++)); do
        if body=$(curl -fsS --max-time 2 "$url" 2>/dev/null) && [[ $body =~ $pattern ]]; then
            printf '%s\n' "$body"
            return
        fi
        sleep 1
    done
    fail "Timed out waiting for $pattern at $url"
}
expect_code() {
    local expected=$1 method=$2 url=$3 actual
    actual=$(curl -sS --max-time 10 -o "$scratch/body" -w '%{http_code}' -X "$method" "$url")
    [[ $expected == "$actual" ]] || fail "Expected $expected from $method $url, got $actual: $(cat "$scratch/body")"
}
wait_for_code() {
    local expected=$1 url=$2 actual
    for ((attempt=0; attempt<90; attempt++)); do
        if actual=$(curl -sS --max-time 2 -o /dev/null -w '%{http_code}' "$url" 2>/dev/null) && [[ $expected == "$actual" ]]; then
            return
        fi
        sleep 1
    done
    fail "Timed out waiting for HTTP $expected at $url"
}
expect_retry_in_logs() {
    local order=$1
    for ((attempt=0; attempt<30; attempt++)); do
        if docker compose logs --no-color fulfillment | grep -F "order=$order fulfillment=DUPLICATE" > /dev/null; then
            return
        fi
        sleep 1
    done
    fail "No duplicate delivery was recorded for $order"
}

approved=$(id)
cancelled=$(id)
order_status='"status"[[:space:]]*:[[:space:]]*'
wait_for_code 404 "$checkout/orders/$approved"
wait_for_code 404 "$fulfillment/fulfillments/$approved"
expect_code 404 PUT "$fulfillment/fulfillments/$approved"
expect_code 202 PUT "$checkout/orders/$approved?decision=APPROVE"
get_until "$checkout/orders/$approved" "${order_status}\"CONFIRMED\"" > /dev/null
expect_code 202 PUT "$fulfillment/fulfillments/$approved"
first=$(get_until "$fulfillment/fulfillments/$approved" "${order_status}\"PACKED\"")
expect_code 202 PUT "$fulfillment/fulfillments/$approved"
expect_retry_in_logs "$approved"
again=$(get_until "$fulfillment/fulfillments/$approved" "${order_status}\"PACKED\"")
[[ $first == "$again" ]] || fail "The duplicate changed the persisted result"

expect_code 202 PUT "$checkout/orders/$cancelled?decision=DECLINE"
get_until "$checkout/orders/$cancelled" "${order_status}\"CANCELLED\"" > /dev/null
expect_code 409 PUT "$fulfillment/fulfillments/$cancelled"
expect_code 404 GET "$fulfillment/fulfillments/$cancelled"
printf '%s\n' "PASS: confirmed checkout produced one stable packed result across duplicate RabbitMQ deliveries, and cancelled checkout never packed."
