# Visual feedback with Agentation

[Agentation](https://agentation.com) adds a small toolbar to the local preview. Click any element, describe what should change, and a coding agent receives the note together with the element's selector, text and position.

## Review the app

Requires Node.js 24+ and a desktop browser. Agentation does not support phones, so use the phone-size frame to review mobile layouts.

```sh
npm ci
npm run dev
```

1. Open **http://127.0.0.1:4173/__qa-mobile.html** for the phone frame (320, 390 or 430 px), or **http://127.0.0.1:4173/** for the full window.
2. Sign in with one of the two connected test accounts, Alex or Sam. Their sign-in details are shown above the phone frame. They come with sample activities, a shared goal and an open workout proposal. Use a private window to be signed in as both at once. You can also register your own made-up account and open its verification link in the [test inbox](http://127.0.0.1:4173/__qa-mail.html).
3. The preview database is temporary. Stopping the preview deletes everything entered, and starting it creates fresh test accounts.

The preview listens on this computer only. Never enter real accounts or health data.

## Add annotations

1. Click the round toolbar button at the bottom right to start feedback mode.
2. Click an element, describe the change and press Enter. Hold Ctrl (Cmd on macOS) to select several elements, or drag to mark an area.
3. Press Escape to leave feedback mode and use the app normally. Annotations stay with the screen they were made on.

A green dot on the settings icon means the annotations are also being sent to the local Agentation server.

## Request the implementation

**Through MCP.** Keep `npm run dev` running and open a coding agent that reads `.mcp.json` in this repository on the same computer. Approve the `agentation` server from `.mcp.json` once, then ask:

> Implement my pending Agentation annotations.

For continuous work, ask it to "watch for Agentation annotations". Resolved annotations disappear from the page.

For Codex, register the same server once, from the repository folder:

```sh
codex mcp add agentation -- node node_modules/agentation-mcp/dist/cli.js server --mcp-only --http-url http://127.0.0.1:4747
```

**By copying.** Click **Copy feedback** in the toolbar and paste the Markdown into any chat. This is the way to hand annotations to a cloud session, which cannot reach the server on your computer.

## How it is kept out of production

- `scripts/qa-preview.mjs` adds the toolbar to the page as it serves it. Nothing in `web/` or `server/` refers to Agentation, so the production server has nothing to switch off.
- Agentation, React and esbuild are development dependencies. The production image installs with `--omit=dev` and does not contain the preview scripts.
- The preview refuses to start with `NODE_ENV=production`.
- `tests/feedback.test.mjs` and `npm run deploy:verify` check that production does not serve the toolbar.

ZWEI has no native mobile build. The installed iPhone app is the production web app, so the same exclusion applies.

## Options and storage

| Option | Purpose |
|---|---|
| `npm run dev -- --no-feedback` | Preview without the toolbar, for example for automated browser checks |
| `npm run dev -- --no-accounts` | Preview with an empty database |
| `npm run dev -- --feedback-port 4848` | Use another port for the Agentation server. Default `4747`. Change the URL in the MCP configuration to match. |

Annotations are stored in `~/.agentation/store.db` on this computer and survive a restart. The preview ignores the Agentation cloud key and webhook settings, so they are not forwarded. Set `AGENTATION_STORE=memory` to keep nothing.

`agentation-mcp` 1.3.2 depends on a zod 3 release with a known denial-of-service advisory ([GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)) and no compatible fix. It only affects the local development server. Agentation uses the PolyForm Shield license, which permits this use.
