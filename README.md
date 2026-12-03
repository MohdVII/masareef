# Masareef: private finance app for iPhone

An installable offline web app (PWA). It runs fully on the iPhone, stores all data on the device
(IndexedDB), makes no network requests, and needs no server, Mac or PC running.

## What it does
- **Accounts**: every place your money is kept (checking, savings, cash, credit cards, wallets, investments).
  The total balance updates automatically. Credit cards track what you owe.
- **Already paid** expenses/income, and **transfers** between accounts.
- **Scheduled** items (salary, rent, subscriptions) that can repeat weekly, every 2 weeks, monthly, quarterly or yearly.
  - *Record automatically* ON: posted on its date and your balance updates (good for salary and direct debits).
  - OFF: shows as upcoming or overdue until you tap **Paid**.
- **Overview**: total balance, **what's left after bills until your next payday**, this month's money in and out, and what's coming up.
- **Stats**: spending by category, a 6-month income vs. spending chart, daily spending, spending per account,
  biggest expenses, % saved, and change vs. last month.
- **Backup / restore** (JSON) and a CSV export for Numbers or Excel.
- **Quick add (🎤 button)**: say or type what you spent in English, Jordanian Arabic or Arabizi, e.g.
  “5 JD falafel at Hashem with cash”, “صرفت ليرتين ونص عالقهوة امبارح”, “dafa3t 15 lera kahraba mn el visa”.
  It picks out the amount (incl. ليرة/قرش/شلن/بريزة/fils, “ونص”, “الا ربع”), date, account, income/expense/transfer
  and category, shows editable cards, then saves. It learns from your corrections and past entries.
  Runs 100% on the phone (`parser.js`), with no AI service or download. Use the keyboard's 🎤 to dictate; switch the
  keyboard to العربية to dictate in Arabic. Give accounts **Nicknames** (e.g. “البنك, el bank”) so it recognizes them.

## Installing it on the iPhone (one time)

An iPhone can't install an app from a file on your PC. It has to load the app once from an `https://` address.
After that the app is cached on the phone and works offline, even in airplane mode.
The hosting only serves the app's code. **Your financial data never goes there.**

### Step 1: Put the files online (free, about 5 minutes) with GitHub Pages
1. Create a free account at github.com.
2. Click **New repository**, name it `masareef`, choose **Public**, then **Create**.
3. Click **uploading an existing file** and drag in *everything inside this folder*
   (`index.html`, `app.js`, `styles.css`, `sw.js`, `manifest.webmanifest`, and the `icons` folder). Then **Commit**.
4. In the repo, open **Settings → Pages**. Under *Build and deployment*, set Source to **Deploy from a branch**,
   Branch to **main** and **/ (root)**, then **Save**.
5. Wait about a minute. Your app's address will be `https://YOUR-USERNAME.github.io/masareef/`.

(Cloudflare Pages or Netlify work the same way if you prefer them.)

### Step 2: Add it to the Home Screen
1. On the iPhone, open that address in **Safari**.
2. Tap **Share** (the square with the arrow) → **Add to Home Screen**.
3. Make sure **Open as Web App** is on, then tap **Add**.
4. Open **Masareef** from the Home Screen once while you're online. It's now cached and works offline.

### Do I need to enable anything?
**No.** You don't need Developer Mode, a profile, sideloading, an Apple Developer account, or a Mac.
It doesn't expire after 7 days like a free sideloaded app would. It's standard Safari technology,
so iOS 26 → 27 updates don't affect it.

## Keeping your data safe
- Data lives only in the Home Screen app's own storage on this iPhone.
- **Removing the Masareef icon from the Home Screen deletes its data.** Back up regularly:
  **Settings tab → Back up data → Save to Files** (choose *On My iPhone* to keep it local,
  or iCloud Drive if you're fine with iCloud). The app reminds you every 30 days.
- To move to a new phone: install the app there, then **Restore from backup**.
- Data belongs to the web address. If you change hosts (a different URL), back up first and restore in the new install.

## Updating the app later
1. Edit the files.
2. In `sw.js`, bump `VERSION` (for example `masareef-v1` → `masareef-v2`).
3. Upload the changed files to the repo.
4. Open the app on the phone while online, then close and reopen it. The new version loads.
   Your data is not affected.

## Testing on the PC
From this folder, run `python -m http.server 8790` and open http://localhost:8790.
That copy has its own separate data, not your phone's.
