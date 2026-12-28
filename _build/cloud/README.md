# Keddie cloud (accounts and cloud saving)

Runs on Supabase. `001_accounts.sql` creates the tables, the rules for who can see and change what, and three functions (make a claim
link, claim a card, delete the account). Project "keddie" in Frankfurt (elldqzwzjctpetytonwq); loaded once as migration accounts_rounds_cards. Later changes go into a new numbered file, never into an
old one that has already run.

`test/on-supabase.sh` prints the same checks for the real database (they undo themselves).

`test/run.sh` loads all numbered files into an empty throwaway Postgres and checks the access rules. Run it before every change goes live.

Keys: the app only ever contains the project address and the publishable key, both are public by design. The secret key never goes into this repo.

`src/cloud.js` (one level up) keeps phone and account the same; it isn't connected to the app yet. `test/run-sync.sh` checks it with two phones
and one account against a throwaway database behind the same web interface Supabase uses. Copy the folder off /mnt/project-files first, that
drive can't run scripts.
