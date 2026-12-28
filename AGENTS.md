# ZWEI repository workflow

- Use English throughout the repository, including identifiers, code comments, documentation, tests, user interface text, system emails, error messages, and commit and pull request messages. Preserve proper names and user-entered content as entered.
- Start each implementation task on a focused feature branch based on `main`.
- Use the repository owner's GitHub identity, Joest Homann (`JoestHomann`), for commits and GitHub actions. Ensure the configured identity matches the account before pushing.
- Make small, coherent commits with descriptive messages. Run `npm run check` before publishing changes, and `npm run test:browser` when a change affects sign-in, sharing, dates or saving.
- Push completed branches to `origin`, open a pull request against `main` and merge after the checks pass. Keep local `main` synchronized afterwards.
- Follow the product and architecture references in `docs/` when extending the app.

## Agentation annotations

`npm run dev` serves a visual feedback toolbar, and `.mcp.json` provides its MCP tools. When asked to work on annotations:

1. Call `agentation_get_all_pending`. The store is shared by every project on the computer, so handle only annotations whose URL belongs to this preview.
2. Call `agentation_acknowledge` before starting one. If a request is unclear, ask with `agentation_reply` and leave it open.
3. Make the change in `web/`, reload the preview and check it at phone and desktop width.
4. Call `agentation_resolve` with a one-line summary only after that check. Use `agentation_dismiss` with a reason for anything that will not be done.

Keep the toolbar out of `web/` and `server/`. See `docs/VISUAL-FEEDBACK.md`.
