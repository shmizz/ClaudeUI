# ClaudeUI

A custom look for Claude, inspired by old game gear screens: burnt khaki paper notes, dark square buttons and soft typewriter sounds.

## Gear Desk (app)

A standalone desktop app with Claude Code, Google Calendar, Google Tasks and Gmail in one window, in the gear-screen look. See [app/README.md](app/README.md).

## gear-screen (older theme mod)

A Claude mod that reskins Claude Code sessions in the Claude desktop and mobile apps:

- Dark gear-panel colors in dark mode, khaki paper in light mode
- Your messages as khaki paper notes with a folded corner, Claude's on a whitish sheet
- Tool call rows styled as dark square buttons
- Soft typewriter cues on send, tool calls and done (turn on with the speaker icon in the session title bar)

It can't change fonts beyond generic families, add textures, change the app's layout, or restyle the message box and permission prompts.

## Install

At the prompt of a Claude Code session:

```
/plugin install gear-screen --marketplace shmizz/ClaudeUI
```

From a shell:

```
claude plugin install gear-screen --marketplace shmizz/ClaudeUI
```

Answer `y` to add the marketplace, then pick a scope (user scope applies it to every session).
