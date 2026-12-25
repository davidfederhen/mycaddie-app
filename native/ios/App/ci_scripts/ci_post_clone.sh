#!/bin/sh
# Xcode Cloud runs this right after it clones the repo. It gets Node and copies the web app into the iPhone
# shell, because Xcode Cloud only has Apple's own tools and node_modules/, www/ and public/ are not in git.
set -e

NODE_VERSION=24.24.0
case "$(uname -m)" in
  arm64)  ARCH=arm64; SHA=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14 ;;
  x86_64) ARCH=x64;   SHA=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272 ;;
  *) echo "Unknown Mac type: $(uname -m)"; exit 1 ;;
esac

TOOLS=$(mktemp -d)
curl -fsSL --retry 5 --retry-all-errors -o "$TOOLS/node.tar.gz" \
  "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-darwin-$ARCH.tar.gz"
echo "$SHA  $TOOLS/node.tar.gz" | shasum -a 256 -c -
tar -xzf "$TOOLS/node.tar.gz" -C "$TOOLS"
export PATH="$TOOLS/node-v$NODE_VERSION-darwin-$ARCH/bin:$PATH"
node -v

cd "$(dirname "$0")/../../.."   # native/
npm ci --fetch-retries=5
npm run sync
test -s ios/App/App/public/index.html
echo "Web app copied into the iPhone shell."
