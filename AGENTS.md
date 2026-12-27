# ZWEI repository workflow

- Start each implementation task on a focused feature branch based on `main`.
- Use the repository owner's GitHub identity, Joest Homann (`JoestHomann`), for commits and GitHub actions. Ensure the configured identity matches the account before pushing.
- Make small, coherent commits with descriptive messages. Run `npm run check` before publishing changes.
- Push completed branches to `origin`, open a pull request against `main` and merge after the checks pass. Keep local `main` synchronized afterwards.
- Follow the product and architecture references in `docs/` when extending the app.
