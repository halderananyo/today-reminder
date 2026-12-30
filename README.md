# Today

A task reminder that nags you politely until your work is done.

- **Windows app:** a small card pops up in the top-right corner of your screen when you sign in, reminds you every hour about tasks that are not done, and asks for new work at set times (default 2 pm, 7 pm and 12:30 am). If you have added nothing for the day, it asks every 15 minutes. A Today/Tomorrow switch moves to Tomorrow after 11 pm.
- **Phone app (optional):** the same list as a web app you add to your Home Screen, with push notifications, kept in sync with the PC app.

This is a personal project, shared as is, with no warranty. Early version: expect rough edges.

## Quick start: PC app only

1. Download `Today Setup x.y.z.exe` from the [Releases](../../releases) page and run it.
2. Windows may show a blue "SmartScreen" box because the app is not code-signed. Click **More info**, then **Run anyway**.
3. Look for the tray icon near the clock. Left-click shows the card. Right-click opens the full list, settings and Quit.

No account is needed. Your tasks are stored on your PC.

### Build it yourself

Install [Node.js](https://nodejs.org) (LTS), then:

```
cd app
npm install
npm start          # try it
npm run dist       # builds the installer into app/dist
```

## Optional: phone app and sync

You run your own small server on a free [Cloudflare](https://dash.cloudflare.com/sign-up) account. Nobody else can see your tasks, and you do not need a Mac or any paid account. Needs iOS 16.4 or newer for iPhone notifications.

```
cd server
npm install
npm run login                                  # opens a browser, click Allow
npx wrangler kv namespace create today-data    # prints an id
copy wrangler.example.toml wrangler.toml       # macOS/Linux: cp
```

Open `wrangler.toml` and replace `PASTE_THE_ID_HERE` with the id. Then:

```
npm run setup      # asks for your email, prints your ACCESS KEY
npm run deploy     # prints your address, like https://today.NAME.workers.dev
```

**iPhone:** open your address in Safari, tap Share, then Add to Home Screen. Open Today from the new icon, paste the access key, tap Connect, then **Turn on notifications**.
**Android:** open your address in Chrome, then Install app. Same steps after that.
**PC app:** tray icon, Open full list and settings, Phone sync. Enter your address and access key, then Connect.

Keep your access key private. It is the only thing protecting your list. `wrangler.toml` and `ACCESS-KEY.txt` hold your keys, are listed in `.gitignore`, and must never be committed.

## Known limits

- One server holds one person's list. For a second person, deploy a second copy with a different `name` in `wrangler.toml` and a new KV namespace.
- Cloudflare's free plan limits requests per day and writes per day, which is plenty for one or a few people.
- iPhone web notifications only work from the Home Screen icon and can occasionally be delayed by iOS.
- If the PC is offline, changes made on it are not saved to the server.

## Layout

- `app/`: Windows desktop app (Electron).
- `server/`: Cloudflare Worker (reminders, sync, push) and the phone web app in `server/public`.

MIT licensed. See `LICENSE`.
