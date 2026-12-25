#!/bin/sh
# Checks the rules of the lock screen card. Needs only a Swift compiler, no Xcode: sh native/tests/lock-card.sh
set -e
cd "$(dirname "$0")"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
swiftc -swift-version 5 ../ios/App/LockCard/LockRound.swift main.swift -o "$out/check"
"$out/check"
