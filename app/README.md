# Gear Desk

A desktop app in the gear-screen look (burnt khaki paper, paper page tabs, white paper cards) that holds:

- **Claude** – chats that run your own installed Claude Code in a folder you pick (it edits files there; follow-ups resume the same session)
- **Calendar** – your primary Google Calendar, 6 weeks ahead; add events by typing ("Dentist Tuesday 3pm"), delete, open in Google
- **Tasks** – Google Tasks: switch lists, add with due date, tick off, delete
- **Mail** – Gmail inbox/starred/sent, search, read, reply, write, archive, star, mark unread
- **Desk** – today at a glance: next events, unread mail, tasks due, Claude chats

## Run from source (Windows)

```
cd app
npm install
npm start
```

Build a Windows zip: `npm run dist:win` (output in `app/dist`).

## Setup inside the app

1. **Claude Code**: install it and run `claude` once in a terminal to sign in. The app finds `claude.exe` / `claude.cmd` on your PATH (or set the path in Settings).
2. **Google**: Settings > Google account walks you through creating your own OAuth client (Desktop app) in Google Cloud, then Sign in with Google. Tokens are stored encrypted with Windows DPAPI and only sent to Google.

## Limits

- Claude can't pause to ask permission; your permission mode (Settings) decides what's allowed, blocked tools are reported in the chat.
- Only chats started in this app are listed (not claude.ai or Claude desktop history). No attachments yet.
- Mail: latest 30 per view, plain-text sending, no attachments. Calendar: primary calendar only.
- Google "Testing" projects expire the sign-in every 7 days.
- The build is unsigned, so Windows SmartScreen warns on first run.

Fonts: Oswald and Barlow Condensed (SIL Open Font License, see `renderer/fonts`).
