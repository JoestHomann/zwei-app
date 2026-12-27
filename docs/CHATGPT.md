# Meal photos with ChatGPT

ZWEI can estimate the ingredients, weight, calories and nutrients of a dish from a photo. It uses the ChatGPT Plus or Pro plan of the person who connected it, so there is no API key and no extra charge. Usage counts towards the limits of that plan.

OpenAI offers this for [open-source apps that people host themselves](https://developers.openai.com/siwc/token-sharing-open-source). The sign-in must return to the computer that runs the browser, so it cannot be started in the app on a phone. Anthropic does not allow other apps to use Claude subscriptions.

## Local preview

```sh
npm run chatgpt -- connect --preview
```

Sign in to ChatGPT in the browser window and allow the use of your plan. Reload the preview and sign in as Alex. The connection stays on this computer in `~/.config/zwei/chatgpt-preview.json` and survives a restart of the preview.

## Production

1. On your own computer, connect the email address of your ZWEI account:

   ```sh
   npm run chatgpt -- connect you@example.net
   ```

2. Hand the connection to the server. Replace the host with yours:

   ```sh
   npm run -s chatgpt -- export you@example.net | ssh root@zwei.example.net "cd /opt/zwei && docker compose --env-file .env.production exec -T app node scripts/chatgpt.mjs import"
   ```

   The connection works in one place only, so this removes it from your computer. If the transfer fails, start again with step 1.

3. Open ZWEI. **Profile → Meal photos with ChatGPT** shows "Connected".

Each person connects their own ChatGPT account. A connection never applies to the partner.

## Privacy and operation

- The photo is reduced in size on the device, which also removes its location data. The server passes it to OpenAI and stores neither the photo nor the answer. The photo is then offered for saving the meal, where it can be removed; ZWEI stores it only if the person saves the meal with it. Requests are sent with `store: false`.
- Tokens are stored in `ZWEI_CHATGPT_FILE` (`/data/chatgpt.json` in the Compose setup), readable by the app only. They are not part of the database, its backups or the data export. After restoring a server, connect again.
- **Disconnect** in Profile, or deleting the ZWEI account, revokes the connection at OpenAI. You can also disconnect ZWEI in the ChatGPT settings.
- ZWEI uses the first model that OpenAI lists for the account. Set `ZWEI_CHATGPT_MODEL` to choose another one.
- Each account can evaluate up to 20 photos per hour.
- Estimates from a photo can be far off. ZWEI always shows them for review before adding them.
