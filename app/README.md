# Workspace

A desktop app in the gear-screen look (burnt khaki paper, paper page tabs, white paper cards) that holds:

- **Claude** – chats that run your own installed Claude Code in a folder you pick (it edits files there; follow-ups resume the same session)
- **Calendar** – all your Google calendars (show/hide each), agenda, week view, month picker, any date range; create and edit events with guests, Google Meet link, location and notes; answer invites (Yes/Maybe/No); delete
- **Tasks** – Google Tasks: switch lists, add with due date, tick off, delete
- **Mail** – Gmail conversations for every folder and label, search with Gmail syntax; read with inline images; open or save attachments; reply, reply all, forward; rich text (bold, lists, links, quotes) with your Gmail signature; Cc/Bcc, attachments up to 25 MB; open, edit and send drafts; undo send; send later; snooze; filters; create labels; keyboard shortcuts; several Gmail accounts
- **Maps** – Google map and directions (drive, transit, walk, bike) inside the app, places from your calendar, Home/Work, recent searches; needs a free Maps Embed API key
- **Roadmap** – career skill radar for AI cybersecurity: pick a target role (AI Security Engineer, AI Red Teamer, ML Security Researcher, AI-powered SOC Analyst, AI Governance & Risk), tick milestones, see your gaps and next steps
- **Desk** – today at a glance: next events, unread mail, tasks due, Claude chats
- **Tray** – closing the window keeps it in the tray: notifications for new mail (every account) and event reminders, click opens the item; unread badge; optional start with Windows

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
- Only chats started in this app are listed. No attachments in Claude chats yet.
- Mail: Gmail's API has no snooze or scheduled send, so the app does them while it is running (tray counts); they don't appear in Gmail's own Snoozed/Scheduled folders. No category tabs or confidential mode.
- Calendar: editing a repeating event changes only that one time.
- Maps: embedded map, search and directions only. Live traffic, saved places in your Google account and navigation stay in Google Maps. Google requires a billing account on the project for the key (the Embed API is free).
- Nothing runs after Quit. Notification action buttons aren't used (click to open only). Google "Testing" projects expire the sign-in every 7 days.
- The build is unsigned, so Windows SmartScreen warns on first run.

Fonts: Oswald and Barlow Condensed (SIL Open Font License, see `renderer/fonts`).
