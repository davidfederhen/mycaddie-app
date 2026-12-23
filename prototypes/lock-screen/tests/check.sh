#!/bin/sh
# Runs the card's scoring rules. Needs only the Swift compiler (Mac or Linux), no iPhone.
set -e
cd "$(dirname "$0")/.."
out=$(mktemp -d)
swiftc -swift-version 5 Shared/LockRound.swift tests/main.swift -o "$out/check"
"$out/check"
