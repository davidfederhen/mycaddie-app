# keddie.app
Short address for invite links: `keddie.app/@name`. With the iPhone app installed iOS opens the app, everybody else is sent to the web app with `?add=name`.
Setup, once: Cloudflare > Workers & Pages > Create > import this repository, name `keddie-links`, root directory `_build/links-worker`. Cloudflare then makes the address and its certificate by itself (wrangler.jsonc).
It deploys with every push to main. Test: `node test/worker.test.mjs`.
